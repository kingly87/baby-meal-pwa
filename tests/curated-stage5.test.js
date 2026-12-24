import test from 'node:test';
import assert from 'node:assert/strict';
import { recipes, legacyRecipes, curatedStage5Recipes } from '../data/recipes.js';
import { isCuratedStage5Recipe, menuCandidateCatalog, menuMealTypesForStage, safeCandidates, generateWeek, replaceMeal } from '../src/features/meals/planner.js';
import { generateCurrentMenu } from '../src/app.js';
import { mealsView,groupRecipeVariants } from '../src/ui/meals.js';
import { buildShoppingList } from '../src/features/meals/shopping.js';
import { runReplaceMenuMutation } from '../src/features/meals/menu-browser.js';
import { MemoryRepository } from '../src/db.js';

const date='2026-12-25';
const flat=week=>week.days.flatMap(day=>day.meals);
const slotLabel={breakfast:'早餐',lunch:'午餐',dinner:'晚餐'};
const opts=(overrides={})=>({babyId:'b1',stage:'stage5',startDate:date,mealTypes:['breakfast','lunch','dinner'],random:()=>0.37,...overrides});

test('23 sourced stage5 recipes are additions, legacy 780 IDs retain old content and order',()=>{
  assert.equal(legacyRecipes.length,780);
  assert.equal(curatedStage5Recipes.length,23);
  assert.equal(recipes.length,803);
  assert.deepEqual(recipes.slice(0,780),legacyRecipes);
  assert.equal(new Set(recipes.map(r=>String(r.id))).size,803);
  assert.equal(legacyRecipes.filter(r=>r.stage==='stage5').length,120);
  assert.equal(groupRecipeVariants(legacyRecipes,{stage:'stage5'}).length,42);
  assert.ok(curatedStage5Recipes.every(isCuratedStage5Recipe));
  for(const recipe of curatedStage5Recipes){
    assert.ok(Array.isArray(recipe.ingredients)&&recipe.ingredients.length,recipe.id);
    assert.ok(Array.isArray(recipe.steps)&&recipe.steps.length,recipe.id);
    assert.ok(typeof recipe.id==='string'&&recipe.id.startsWith('stage5-curated-'));
  }
  assert.equal(curatedStage5Recipes.filter(r=>r.mealSlots.includes('早餐')).length,8);
  assert.equal(curatedStage5Recipes.filter(r=>r.mealSlots.includes('午餐')).length,15);
});
test('planner and application generate stage5 only from source-marked, explicit slot recipes',async()=>{
 assert.deepEqual(menuCandidateCatalog(recipes,'stage5'),curatedStage5Recipes);
 assert.deepEqual(safeCandidates(recipes,{stage:'stage5'}),curatedStage5Recipes);
 assert.throws(()=>safeCandidates(legacyRecipes,{stage:'stage5'}),/精选/);
 assert.throws(()=>generateWeek(legacyRecipes,opts({mealTypes:['lunch','dinner']})),/精选/);
 const invalid={...curatedStage5Recipes[0],id:'invalid-source',source:{...curatedStage5Recipes[0].source,url:'javascript:alert(1)'}};
 assert.ok(!isCuratedStage5Recipe(invalid));
 assert.throws(()=>safeCandidates([...legacyRecipes,invalid],{stage:'stage5'}),/精选/);
 assert.deepEqual(menuMealTypesForStage(recipes,'stage5'),['breakfast','lunch','dinner']);
 const selected=generateWeek(recipes,opts());
 assert.equal(flat(selected).length,21);
 for(const meal of flat(selected)){const recipe=recipes.find(r=>r.id===meal.recipeId);assert.ok(isCuratedStage5Recipe(recipe));assert.ok(recipe.mealSlots.includes(slotLabel[meal.mealType]))}
 const excludes=curatedStage5Recipes.filter(r=>r.mealSlots.includes('早餐')).map(r=>r.name);
 assert.throws(()=>generateWeek(recipes,opts({excluded:excludes})),/早餐/);
 assert.throws(()=>safeCandidates(recipes,{stage:'stage5',excluded:curatedStage5Recipes.map(r=>r.name)}),/精选/);
 const repo=new MemoryRepository(),baby={id:'b1',stage:'stage5'};
 let saved=false;
 await assert.rejects(generateCurrentMenu({repository:repo,weeks:[],baby,recipes:legacyRecipes,date,save:async()=>{saved=true}}),/精选/);
 assert.equal(saved,false);
 const menu=await generateCurrentMenu({repository:repo,weeks:[],baby,recipes,date,save:async()=>{saved=true}});
 assert.equal(saved,true);assert.equal(flat(menu).length,21);
 assert.ok(flat(menu).every(meal=>curatedStage5Recipes.some(r=>r.id===meal.recipeId)));
});
test('explicit replacement resolves the old numeric ID but only selects curated current stage5 and retains actual meal',async()=>{
 const legacy=legacyRecipes.find(r=>r.id===506),oldActual={name:'实际吃过',occurredAt:'2026-12-24T12:30:00Z',amount:'一小碗',note:'',createdAt:'2026-12-24T12:30:00Z',updatedAt:'2026-12-24T12:30:00Z'};
 const old={id:'w1',babyId:'b1',stage:'stage5',startDate:date,days:[{date,meals:[{id:'m1',recipeId:legacy.id,name:legacy.name,status:'eaten',mealType:'lunch',actualMeal:oldActual}]}]};
 const repo=new MemoryRepository({weeklyMenus:[old],foodPreferences:[{id:'b1',babyId:'b1',excluded:[],favorites:[506],disliked:[]}]});
 const changed=await runReplaceMenuMutation({repository:repo,store:{activeBabyId:'b1',activeBaby:{stage:'stage5'}},menuId:'w1',mealId:'m1',catalog:recipes,refresh:async()=>{},notify:()=>{}});
 assert.ok(changed);
 const meal=flat(await repo.get('weeklyMenus','w1'))[0];
 assert.ok(curatedStage5Recipes.some(r=>r.id===meal.recipeId&&r.mealSlots.includes('午餐')));
 assert.deepEqual(meal.actualMeal,oldActual);
 assert.equal(old.days[0].meals[0].recipeId,506);
 assert.throws(()=>replaceMeal(old,'m1',legacyRecipes,{stage:'stage5'}),/精选/);
});
test('stage5 browse defaults to curated, source/portion/food safety visible; explicit original recipes still browseable and favorite IDs intact',()=>{
 const html=mealsView({recipes,stage:'stage5',preferences:{favorites:[506]},recipeBrowser:{limit:100}});
 assert.match(html,/id="recipe-collection"/);
 assert.match(html,/<option value="curated" selected>精选食谱/);
 assert.match(html,/data-curated="true"/);
 assert.doesNotMatch(html,/data-curated="false"/);
 assert.match(html,/data-recipe-source href="https:\/\//);
 assert.match(html,/原制作份数/);assert.match(html,/非宝宝单餐建议/);
 assert.match(html,/来源参考与适龄调整/);assert.match(html,/核对包装配料/);
 assert.match(html,/不代表营养或个体安全保证/);
 assert.doesNotMatch(html,/data-action="favorite-recipe" data-id="506"/);
 const legacy=mealsView({recipes,stage:'stage5',preferences:{favorites:[506]},recipeBrowser:{collection:'legacy',limit:100}});
 assert.match(legacy,/<option value="legacy" selected>原有配方/);
 assert.match(legacy,/42 道菜式 · 120 个配方/);
 assert.match(legacy,/data-action="favorite-recipe" data-id="506">已收藏/);
 assert.doesNotMatch(legacy,/data-curated="true"/);
 const other=mealsView({recipes,stage:'stage4',recipeBrowser:{limit:2}});
 assert.doesNotMatch(other,/id="recipe-collection"/);
});
test('curated batch ingredients remain reference names, never fabricated shopping quantity; prior-only quantities stay unchanged',()=>{
 const newRecipe={...curatedStage5Recipes[0],id:'batch',ingredients:['鸡蛋 2只（家庭配方）','水 半碗','米饭 100g']};
 const oldRecipe={id:77,stage:'stage5',ingredients:['鸡蛋 15g','牛肉 20g']};
 const week={babyId:'b1',days:[{meals:[{recipeId:'batch',status:'planned'},{recipeId:77,status:'planned'}]}]};
 let id=0;
 const shopping=buildShoppingList(week,[oldRecipe,newRecipe],()=>String(++id));
 assert.equal(shopping.find(x=>x.name==='鸡蛋').quantity,null);
 assert.equal(shopping.find(x=>x.name==='鸡蛋').referenceOnly,true);
 assert.equal(shopping.find(x=>x.name==='水').referenceOnly,true);
 assert.equal(shopping.find(x=>x.name==='牛肉').quantity,1);
 const html=mealsView({stage:'stage5',recipes,shopping});
 assert.match(html,/鸡蛋<small class="meal-meta"> · 用量待确认/);
 assert.match(html,/精选菜谱仅整理参考食材/);
 assert.doesNotMatch(html,/鸡蛋 × 1/);
 const prior=buildShoppingList({babyId:'b1',days:[{meals:[{recipeId:77},{recipeId:77}]}]},[oldRecipe],()=>String(++id));
 assert.equal(prior.find(x=>x.name==='鸡蛋').quantity,2);
 assert.ok(prior.every(x=>!Object.hasOwn(x,'referenceOnly')));
});
