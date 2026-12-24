import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyRecipes as recipes } from '../data/recipes.js';
import { groupRecipeVariants, mealsView } from '../src/ui/meals.js';

const recipe=(id,name,ingredients,extra={})=>({id,name,ingredients,stage:'stage4',stageName:'stage4',vegetable:'carrot',...extra});
const source=[recipe(1,'Porridge',['rice','carrot'],{steps:['wash','cook'],chewingLevel:'beginner-chewing',fingerFood:false}),
  recipe('two','Porridge·搭配2',['rice','pumpkin','apple'],{steps:['steam','mix'],vegetable:'pumpkin',chewingLevel:'advanced-chewing',fingerFood:true}),
  recipe(3,'Porridge',['rice','broccoli'],{stage:'stage5',stageName:'stage5',vegetable:'broccoli'}),
  recipe(4,'Other',['tomato'],{fingerFood:true,chewingLevel:'advanced-chewing'})];
const cardCount=html=>(html.match(/class="recipe-card /g)||[]).length;

 test('same display name groups only within its stage; all source recipes remain stable and browsable',()=>{
  const before=structuredClone(source);
  const groups=groupRecipeVariants(source,{stage:'all'});
  assert.equal(groups.length,3);
  assert.deepEqual(groups.map(g=>[g.stage,g.name,g.variants.map(r=>r.id)]),[
    ['stage4','Porridge',[1,'two']],['stage5','Porridge',[3]],['stage4','Other',[4]]
  ]);
  assert.deepEqual(groups[0].others.map(r=>r.id),['two']);
  assert.deepEqual(source,before);
});

test('group representative prefers an exact favorite without losing another recipe or conflating dislike',()=>{
  const group=groupRecipeVariants(source,{stage:'stage4'},{favorites:['two'],disliked:['carrot']})[0];
  assert.equal(group.representative.id,'two');
  assert.equal(group.others[0].id,1);
  const html=mealsView({recipes:source,stage:'stage4',preferences:{favorites:['two'],disliked:['carrot']}});
  assert.match(html,/data-recipe-id="two" class="recipe-card/);
  assert.match(html,/data-action="favorite-recipe" data-id="two">已收藏/);
  assert.match(html,/data-action="dislike-food" data-id="1">取消不喜欢/);
  assert.match(html,/其他搭配 1 种/);
  assert.match(html,/实际配料以具体食谱为准/);
  assert.match(html,/rice · pumpkin · apple/);
  assert.match(html,/rice · carrot/);
  assert.match(html,/<li>steam<\/li>/);
  assert.match(html,/<li>wash<\/li>/);
  assert.equal(cardCount(html),2);
});

test('stage, ingredient query, chewing and finger-food filters run before grouping, never leaking excluded variants',()=>{
  const filters={stage:'stage4',query:'pumpkin',chewingLevel:'advanced-chewing',fingerFood:'yes'};
  const groups=groupRecipeVariants(source,filters,{favorites:[1]});
  assert.equal(groups.length,1);
  assert.equal(groups[0].representative.id,'two');
  assert.deepEqual(groups[0].others,[]);
  const html=mealsView({recipes:source,stage:'stage4',recipeBrowser:{...filters,limit:24},preferences:{favorites:[1]}});
  assert.equal(cardCount(html),1);
  assert.match(html,/data-recipe-id="two"/);
  assert.doesNotMatch(html,/data-action="favorite-recipe" data-id="1"|data-recipe-id="3"|其他搭配/);
  assert.match(html,/显示 1 \/ 1 道菜式/);
  assert.match(mealsView({recipes:source,stage:'stage4',recipeBrowser:{query:'notfound'}}),/没有符合筛选条件的食谱/);
});

test('pagination limits groups rather than variants, and every matching ID is accessible including duplicate ingredient lists',()=>{
  const catalog=[recipe(1,'Cottage pie',['potato']),recipe(2,'Cottage pie·搭配2',['potato']),recipe(3,'Cottage pie·搭配3',['carrot']),recipe(4,'Mash',['pumpkin']),recipe(5,'Mash·搭配2',['pear'])];
  const html=mealsView({recipes:catalog,stage:'stage4',recipeBrowser:{limit:1}});
  assert.equal(cardCount(html),1);
  assert.match(html,/显示 1 \/ 2 道菜式 · 5 个配方/);
  assert.match(html,/data-action="load-more-recipes"/);
  assert.match(html,/<details class="recipe-details recipe-variants"><summary>其他搭配 2 种/);
  for(const id of [1,2,3])assert.match(html,new RegExp(`data-action="favorite-recipe" data-id="${id}"`));
  assert.doesNotMatch(html,/data-action="favorite-recipe" data-id="4"/);
  const all=mealsView({recipes:catalog,stage:'stage4',recipeBrowser:{limit:2}});
  assert.equal(cardCount(all),2);
  assert.doesNotMatch(all,/data-action="load-more-recipes"/);
  assert.deepEqual([...all.matchAll(/data-action="favorite-recipe" data-id="(\d+)"/g)].map(m=>Number(m[1])),[1,2,3,4,5]);
});

test('real catalog grouped display counts preserve all recipe IDs per stage',()=>{
  const expected={stage1:[120,37],stage2:[120,78],stage3:[120,30],stage4:[300,222],stage5:[120,42]};
  for(const [stage,[rawCount,groupCount]] of Object.entries(expected)){
    const groups=groupRecipeVariants(recipes,{stage});
    assert.equal(groups.length,groupCount,stage);
    const variants=groups.flatMap(group=>group.variants);
    assert.equal(variants.length,rawCount,stage);
    assert.deepEqual(new Set(variants.map(r=>r.id)),new Set(recipes.filter(r=>r.stage===stage).map(r=>r.id)),stage);
  }
});

test('weekly generation label follows original active stage breakfast metadata, not current browsing filter',()=>{
  const catalog=[recipe(1,'Porridge',['rice'],{stage:'stage1'}),recipe(2,'Toast',['bread'],{stage:'stage4',mealSlots:['早餐']})];
  const legacy=mealsView({recipes:catalog,stage:'stage1',recipeBrowser:{stage:'all'}});
  assert.match(legacy,/data-action="generate-menu">生成7天午晚餐<\/button>/);
  assert.match(legacy,/早餐暂无已标注食谱/);
  const modern=mealsView({recipes:catalog,stage:'stage4',recipeBrowser:{stage:'all',query:'unknown'}});
  assert.match(modern,/data-action="generate-menu">生成7天菜单<\/button>/);
  assert.doesNotMatch(modern,/早餐暂无已标注食谱/);
});

test('a selected historical menu preserves the recorded breakfast fallback reason after the baby stage changes',()=>{
  const old={id:'old-menu',babyId:'b1',stage:'stage1',startDate:'2026-12-01',days:[],relaxedRules:['早餐暂无已标注食谱，本次仅生成午晚餐']};
  const catalog=[recipe(1,'Toast',['bread'],{stage:'stage4',mealSlots:['早餐']})];
  const html=mealsView({recipes:catalog,stage:'stage4',weeks:[old],menuBrowser:{mode:'history',selectedId:'old-menu'}});
  assert.match(html,/data-action="generate-menu">生成7天菜单<\/button>/);
  assert.match(html,/早餐暂无已标注食谱，本次仅生成午晚餐/);
});

test('limited candidate relaxations are visible on selected menus without weakening filters',()=>{
  const menu={id:'m1',babyId:'b1',stage:'stage4',startDate:'2026-12-24',days:[],relaxedRules:['可选菜式不足，部分菜名或菜式重复']};
  const catalog=[recipe(1,'Toast',['bread'],{mealSlots:['早餐']})];
  const html=mealsView({recipes:catalog,stage:'stage4',week:menu});
  assert.match(html,/可选菜式不足，部分菜名或菜式重复/);
});

test('nutrition claims in legacy recipe names are explicitly identified as unverified while original names and ingredients remain',()=>{
  const catalog=[recipe(1,'牛肉高铁米糊',['牛肉','燕麦米糊'])];
  const menu={id:'m1',babyId:'b1',stage:'stage4',startDate:'2026-12-24',days:[{date:'2026-12-24',meals:[{id:'m2',recipeId:1,name:'牛肉高铁米糊',status:'planned',mealType:'lunch'}]}]};
  const html=mealsView({recipes:catalog,stage:'stage4',week:menu});
  assert.match(html,/<h3>牛肉高铁米糊<\/h3><small class="meal-meta">原菜谱名称，营养未核对<\/small>/);
  assert.match(html,/燕麦米糊/);
  assert.equal((html.match(/原菜谱名称，营养未核对/g)||[]).length,2);
});

test('known relaxed rotation preferences are displayed accurately without implying safety exclusions were relaxed',()=>{
  const menu={id:'m1',babyId:'b1',stage:'stage4',startDate:'2026-12-24',days:[],relaxedRules:['可选菜式不足，部分菜名或菜式重复','相似主食轮换','同日类别轮换','unrecognized detail']};
  const html=mealsView({stage:'stage4',week:menu});
  assert.match(html,/可选菜式不足，部分菜名或菜式重复；部分轮换偏好未满足：相似主食、同日类别/);
  assert.match(html,/排除食材是绝对规则/);
  assert.doesNotMatch(html,/unrecognized detail/);
});
