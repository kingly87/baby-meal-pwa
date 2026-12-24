import test from 'node:test';
import assert from 'node:assert/strict';
import { recipes } from '../data/recipes.js';
import { generateWeek,replaceMeal,safeCandidates,recipeDisplayIdentity,recipeDishIdentity,menuMealTypesForStage } from '../src/features/meals/planner.js';
import { groupRecipeVariants,recipeMatchesFilters,mealsView } from '../src/ui/meals.js';
import { cleanRecipeName } from '../src/features/meals/presentation.js';

const byId=new Map(recipes.map(recipe=>[String(recipe.id),recipe]));
const legacyRecipes=recipes.filter(recipe=>recipe.curated!==true);
const flat=week=>week.days.flatMap(day=>day.meals);
const date='2026-07-20';
const numericId=recipe=>String(recipe?.id);
function rng(seed){
  let state=seed;
  return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
}
function options(stage,seed=1,extra={}){
  let id=0;
  return {babyId:'qa-food',stage,startDate:date,mealTypes:menuMealTypesForStage(recipes,stage),random:rng(seed),createId:()=>stage+'-'+seed+'-'+(++id),...extra};
}
function assertUnique(week){
  const actual=flat(week).map(meal=>byId.get(String(meal.recipeId)));
  assert.ok(actual.every(Boolean),'all original recipe IDs resolve');
  assert.equal(new Set(actual.map(recipeDisplayIdentity)).size,actual.length,'no repeated display name with sufficient candidates');
  assert.equal(new Set(actual.map(recipeDishIdentity)).size,actual.length,'no repeated core dish with sufficient candidates');
}
function exactForbidden(recipe,excluded){
  return excluded.some(token=>recipe.group===token||recipe.protein===token
    ||(recipe.ingredients||[]).some(item=>item.includes(token))
    ||(recipe.allergens||[]).includes(token));
}
test('real catalog keeps original 780 IDs; stage5 42 visible dish names retain 120 variants and filter before group',()=>{
  assert.equal(legacyRecipes.length,780);
  assert.equal(new Set(legacyRecipes.map(numericId)).size,780);
  const stage5=legacyRecipes.filter(recipe=>recipe.stage==='stage5');
  assert.equal(stage5.length,120);
  const all=groupRecipeVariants(legacyRecipes,{stage:'stage5',collection:'legacy'});
  assert.equal(all.length,42);
  assert.deepEqual(all.flatMap(group=>group.variants.map(numericId)).sort(),stage5.map(numericId).sort());
  const group=all.find(group=>group.variants.some(recipe=>recipe.id===506));
  assert.deepEqual(group.variants.map(recipe=>recipe.id).sort((a,b)=>a-b),[482,506,554,578]);
  const preferred=groupRecipeVariants(legacyRecipes,{stage:'stage5',collection:'legacy'},{favorites:[506]}).find(item=>item.variants.some(recipe=>recipe.id===506));
  assert.equal(preferred.representative.id,506);
  const query='\u84dd\u8393';
  const matched=groupRecipeVariants(legacyRecipes,{stage:'stage5',query,collection:'legacy'});
  const specific=matched.find(item=>item.variants.some(recipe=>recipe.id===506));
  assert.deepEqual(specific.variants.map(recipe=>recipe.id),[506]);
  assert.ok(matched.every(item=>item.variants.every(recipe=>recipeMatchesFilters(recipe,{stage:'stage5',query}))));
  const stage4=groupRecipeVariants(recipes,{stage:'stage4',fingerFood:'yes'});
  assert.ok(stage4.length>0);
  assert.ok(stage4.every(item=>item.variants.every(recipe=>recipe.stage==='stage4'&&recipe.fingerFood===true)));
  const allStages=groupRecipeVariants(legacyRecipes,{stage:'all',collection:'legacy'});
  assert.ok(allStages.every(item=>new Set(item.variants.map(recipe=>recipe.stage)).size===1));
  assert.equal(allStages.flatMap(group=>group.variants).length,780);
});

test('real non-curated stages retain their meal schedules, stage4 makes twenty-one distinct labelled dishes with strict exclusions',()=>{
  assert.deepEqual(menuMealTypesForStage(recipes,'stage4'),['breakfast','lunch','dinner']);
  for(const stage of ['stage1','stage2','stage3']) assert.deepEqual(menuMealTypesForStage(recipes,stage),['lunch','dinner']);
  for(const [stage,count,excluded] of [
    ['stage4',21,['\u7532\u58f3\u7c7b']]
  ]){
    for(let seed=1;seed<=8;seed++){
      const result=generateWeek(recipes,options(stage,seed,{excluded}));
      assert.equal(flat(result).length,count,`${stage} seed ${seed}`);
      assertUnique(result);
      for(const meal of flat(result)){
        const recipe=byId.get(String(meal.recipeId));
        assert.equal(recipe.stage,stage);
        assert.ok(!exactForbidden(recipe,excluded),'excluded ingredient/allergen was selected');
        if(meal.mealType==='breakfast') assert.ok(recipe.mealSlots?.includes('\u65e9\u9910'));
      }
      if(stage==='stage5')assert.ok(flat(result).every(meal=>meal.mealType==='lunch'||meal.mealType==='dinner'));
      if(stage==='stage4')assert.equal(flat(result).filter(meal=>meal.mealType==='breakfast').length,7);
    }
  }
});

test('metadata-only excluded allergens cannot enter safe candidates; no breakfast fallback after exclusion',()=>{
  // Every labelled breakfast in the actual stage4 catalog contains egg; lunch/dinner candidates remain.
  const safe=safeCandidates(recipes,{stage:'stage4',excluded:['\u86cb']});
  assert.ok(safe.length>0);
  assert.ok(safe.every(recipe=>!recipe.mealSlots?.includes('\u65e9\u9910')));
  assert.throws(()=>generateWeek(recipes,options('stage4',1,{excluded:['\u86cb']})),/\u65e9\u9910/);
  const token='QA_METADATA_ONLY';
  const safeRecipe={...recipes.find(recipe=>recipe.stage==='stage4'&&recipe.id===361),allergens:[]};
  const forbidden={...recipes.find(recipe=>recipe.stage==='stage4'&&recipe.id===362),allergens:[token]};
  assert.deepEqual(safeCandidates([safeRecipe,forbidden],{stage:'stage4',excluded:[token]}).map(recipe=>recipe.id),[361]);
  assert.throws(()=>safeCandidates([forbidden],{stage:'stage4',excluded:[token]}));
});

test('same-name fruit variants are one dish for weekly rotation; scarcity is explicitly relaxed, never counted as a real replacement',()=>{
  const subset=legacyRecipes.filter(recipe=>[242,254,266,278].includes(recipe.id));
  assert.equal(subset.length,4);
  assert.equal(new Set(subset.map(recipeDisplayIdentity)).size,1);
  assert.equal(new Set(subset.map(recipeDishIdentity)).size,1);
  const week=generateWeek(subset,options('stage3',3,{mealTypes:['lunch','dinner']}));
  assert.equal(flat(week).length,14);
  assert.ok(week.relaxedRules.some(rule=>/\u91cd\u590d|\u4e0d\u8db3/.test(rule)),'scarcity is explicit rather than silently promising no repetition');
  assert.match(mealsView({week,recipes,stage:'stage3'}),/\u53ef\u9009\u83dc\u5f0f\u4e0d\u8db3[^<>]*\u91cd\u590d/,'scarcity warning is visible in menu HTML');
  assert.throws(()=>replaceMeal(week,flat(week)[0].id,subset,{...options('stage3',2),random:()=>0}));
});

test('replacement finds an unused real dish when possible, leaves every non-target meal and actual food evidence unchanged',()=>{
  const excluded=['\u7532\u58f3\u7c7b'];
  const week=generateWeek(recipes,options('stage4',12,{excluded}));
  const meals=flat(week),target=meals[0],keep=meals[1];
  keep.actualMeal={name:'QA actual eaten record',occurredAt:'2026-07-20T12:30:00+08:00',amount:'85g',note:'QA note',createdAt:'2026-07-20T12:30:00+08:00',updatedAt:'2026-07-20T12:30:00+08:00'};
  const before=structuredClone(week);
  const changed=replaceMeal(week,target.id,recipes,{...options('stage4',20),excluded});
  assert.deepEqual(week,before,'input not mutated');
  const updated=flat(changed),newTarget=updated.find(item=>item.id===target.id);
  assert.notEqual(newTarget.recipeId,target.recipeId);
  assert.notEqual(recipeDisplayIdentity(byId.get(String(newTarget.recipeId))),recipeDisplayIdentity(byId.get(String(target.recipeId))));
  assert.notEqual(recipeDishIdentity(byId.get(String(newTarget.recipeId))),recipeDishIdentity(byId.get(String(target.recipeId))));
  assert.ok(!exactForbidden(byId.get(String(newTarget.recipeId)),excluded));
  assertUnique(changed);
  assert.deepEqual(updated.filter(item=>item.id!==target.id),flat(before).filter(item=>item.id!==target.id));
  assert.deepEqual(updated.find(item=>item.id===keep.id).actualMeal,keep.actualMeal);
});

test('legacy numeric recipe id still displays its original meal and actual record without exposing duplicate suffix',()=>{
  const recipe=byId.get('506');
  const week={id:'qa-old-menu',babyId:'qa-old',stage:'stage5',startDate:date,days:[{date,meals:[{
    id:'old-meal',recipeId:506,name:recipe.name,status:'eaten',mealType:'lunch',
    actualMeal:{name:'QA OLD ACTUAL',occurredAt:'2026-07-20T12:30:00+08:00',amount:'80g',note:'',createdAt:'2026-07-20T12:30:00+08:00',updatedAt:'2026-07-20T12:30:00+08:00'}
  }]}]};
  const before=structuredClone(week);
  const html=mealsView({week,recipes,stage:'stage5'});
  assert.ok(html.includes(cleanRecipeName(recipe.name)));
  assert.ok(html.includes('QA OLD ACTUAL'));
  assert.deepEqual(week,before);
  assert.ok(html.includes('data-id="old-meal"'));
});
