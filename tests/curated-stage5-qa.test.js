import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { recipes } from '../data/recipes.js';
import { safeCandidates,generateWeek,replaceMeal,menuMealTypesForStage } from '../src/features/meals/planner.js';
import { mealsView,groupRecipeVariants } from '../src/ui/meals.js';

const legacy=recipes.filter(recipe=>recipe.curated!==true);
const curated=recipes.filter(recipe=>recipe.curated===true);
const priorHash='6dbd025deaf8b91719883b55e842a2c2386438ef05fc4c486297c18103ee2e51';
const date='2026-07-20',babyId='qa-curated';
const labels={breakfast:'\u65e9\u9910',lunch:'\u5348\u9910',dinner:'\u665a\u9910'};
const nonempty=value=>typeof value==='string'&&value.trim().length>0;
const flat=week=>week.days.flatMap(day=>day.meals);
const idMap=new Map(recipes.map(recipe=>[String(recipe.id),recipe]));
const fields=recipe=>[recipe.group,recipe.protein,recipe.vegetable,recipe.staple,recipe.name,...recipe.ingredients,...recipe.allergens].filter(value=>typeof value==='string');
const matched=(recipe,token)=>fields(recipe).some(value=>value.includes(token));
function createOptions(extra={}){
  let n=0;
  return {babyId,stage:'stage5',startDate:date,mealTypes:menuMealTypesForStage(recipes,'stage5'),random:()=>0.37,createId:()=>`qa-curated-${++n}`,...extra};
}

test('legacy catalog equals backed-up r39 780 original objects and IDs; curated adds only distinct stage5 identities',()=>{
  assert.equal(legacy.length,780);
  assert.equal(createHash('sha256').update(JSON.stringify(legacy)).digest('hex'),priorHash,'legacy contents and order must remain identical to verified r39 checkpoint');
  assert.ok(curated.length>0,'actual curated collection has records; no arbitrary target count imposed');
  assert.equal(recipes.length,legacy.length+curated.length);
  assert.equal(new Set(recipes.map(recipe=>String(recipe.id))).size,recipes.length);
  assert.ok(curated.every(recipe=>recipe.stage==='stage5'));
  assert.ok(legacy.every(recipe=>recipe.curated!==true));
});

test('curated recipes carry complete local provenance, executable steps, explicitly tagged slots and declared allergens',()=>{
  for(const recipe of curated){
    assert.match(String(recipe.id),/^stage5-curated-/);
    assert.ok(nonempty(recipe.name),recipe.id);
    assert.ok(nonempty(recipe.age)&&/12|1\s*\u5c81/.test(recipe.age)&&/24|2\s*\u5c81/.test(recipe.age),recipe.id);
    assert.ok(nonempty(recipe.stageName)&&nonempty(recipe.group)&&typeof recipe.protein==='string'&&nonempty(recipe.staple),recipe.id);
    assert.ok(recipe.source&&typeof recipe.source==='object',recipe.id);
    for(const field of ['title','url','portion','adaptation'])assert.ok(nonempty(recipe.source[field]),`${recipe.id} source.${field}`);
    const url=new URL(recipe.source.url);
    assert.equal(url.protocol,'https:');
    assert.ok(url.hostname&&url.pathname!=='/',recipe.id);
    assert.ok(Array.isArray(recipe.ingredients)&&recipe.ingredients.length>=2&&recipe.ingredients.every(nonempty),recipe.id);
    assert.ok(Array.isArray(recipe.steps)&&recipe.steps.length>=2&&recipe.steps.every(nonempty),recipe.id);
    assert.ok(nonempty(recipe.sizeGuide)&&nonempty(recipe.softnessTest),recipe.id);
    assert.ok(Array.isArray(recipe.allergens)&&recipe.allergens.every(nonempty),recipe.id);
    assert.ok(Array.isArray(recipe.mealSlots)&&recipe.mealSlots.length>0&&recipe.mealSlots.every(slot=>Object.values(labels).includes(slot)),recipe.id);
    assert.equal(new Set(recipe.mealSlots).size,recipe.mealSlots.length);
  }
  // This only checks record structure; original source contents, nutrition and suitability are independently reviewed.
});

test('current stage5 auto-menu only uses the curated source-marked set and genuine allowed slots',()=>{
  const allowed=safeCandidates(recipes,{stage:'stage5'});
  assert.ok(allowed.length>0);
  assert.ok(allowed.every(recipe=>recipe.curated===true));
  const mealTypes=menuMealTypesForStage(recipes,'stage5');
  const breakfast=curated.some(recipe=>recipe.mealSlots.includes(labels.breakfast));
  assert.equal(mealTypes.includes('breakfast'),breakfast);
  const week=generateWeek(recipes,createOptions());
  assert.equal(flat(week).length,7*mealTypes.length);
  for(const meal of flat(week)){
    const recipe=idMap.get(String(meal.recipeId));
    assert.ok(recipe?.curated===true,'no legacy fallback');
    assert.equal(recipe.stage,'stage5');
    assert.ok(recipe.mealSlots.includes(labels[meal.mealType]),`${recipe.id} selected in unsupported slot`);
  }
  const older=generateWeek(recipes,createOptions({stage:'stage4',mealTypes:menuMealTypesForStage(recipes,'stage4')}));
  assert.equal(flat(older).length,21);
  assert.ok(flat(older).every(meal=>idMap.get(String(meal.recipeId))?.stage==='stage4'));
});

test('stage5 known-ingredient and declared allergen exclusions are never relaxed into legacy or unsafe candidates',()=>{
  for(const token of ['\u86cb','\u86cb\u7c7b','\u5976','\u5976\u5236\u54c1','\u4e73\u5236\u54c1','\u5c0f\u9ea6','\u9762\u7c89','\u9c7c','\u7532\u58f3\u7c7b']){
    const remaining=curated.filter(recipe=>!matched(recipe,token));
    if(!remaining.length){
      assert.throws(()=>safeCandidates(recipes,{stage:'stage5',excluded:[token]}));
      continue;
    }
    const candidates=safeCandidates(recipes,{stage:'stage5',excluded:[token]});
    assert.ok(candidates.every(recipe=>recipe.curated===true&&!matched(recipe,token)),token);
  }
  const allNames=curated.map(recipe=>recipe.name);
  assert.throws(()=>safeCandidates(recipes,{stage:'stage5',excluded:allNames}));
  assert.throws(()=>generateWeek(recipes,createOptions({excluded:allNames})));
  assert.throws(()=>safeCandidates(legacy,{stage:'stage5'}),'legacy-only stage5 cannot enter auto-menu');
  const invalidSource={...curated[0],id:'qa-invalid-source',source:{...curated[0].source,url:'javascript:alert(1)'}};
  const missingSource={...curated[0],id:'qa-missing-source',source:undefined};
  const missingSlots={...curated[0],id:'qa-missing-slots',mealSlots:[]};
  for(const bad of [invalidSource,missingSource,missingSlots])
    assert.throws(()=>safeCandidates([...legacy,bad],{stage:'stage5'}),'invalid source metadata or no explicit meal slots rejected');
});

test('old stage5 menu can replace a planned legacy meal with a curated slot without touching its other stored actual records',()=>{
  const oldRecipe=idMap.get('506'),oldOther=idMap.get('554');
  assert.notEqual(oldRecipe.curated,true);
  const original={id:'qa-legacy-menu',babyId,stage:'stage5',startDate:date,relaxedRules:[],days:[
    {date,meals:[{id:'qa-old-target',babyId,recipeId:506,name:oldRecipe.name,status:'planned',mealType:'lunch'},
      {id:'qa-keep',babyId,recipeId:554,name:oldOther.name,status:'eaten',mealType:'dinner',actualMeal:{
        name:'QA historical actual',occurredAt:'2026-07-20T12:30:00+08:00',amount:'85g',note:'',
        createdAt:'2026-07-20T12:30:00+08:00',updatedAt:'2026-07-20T12:30:00+08:00'
      }}]}
  ]};
  const before=structuredClone(original);
  const updated=replaceMeal(original,'qa-old-target',recipes,createOptions());
  assert.deepEqual(original,before,'no mutation of old data');
  assert.ok(idMap.get(String(flat(updated)[0].recipeId))?.curated===true);
  assert.ok(idMap.get(String(flat(updated)[0].recipeId)).mealSlots.includes(labels.lunch));
  assert.deepEqual(flat(updated)[1],flat(before)[1]);
});

test('stage5 library separates curated source links from original 120 variants and keeps historical render intact',()=>{
  const current=groupRecipeVariants(curated,{stage:'stage5'});
  const old=groupRecipeVariants(legacy,{stage:'stage5'});
  assert.equal(current.flatMap(group=>group.variants).length,curated.length);
  assert.ok(current.every(group=>group.variants.every(recipe=>recipe.curated===true)));
  assert.equal(old.length,42);
  assert.equal(old.flatMap(group=>group.variants).length,120);
  assert.ok(old.every(group=>group.variants.every(recipe=>recipe.curated!==true)));
  const currentHtml=mealsView({recipes,stage:'stage5'});
  assert.match(currentHtml,/id="recipe-collection"/);
  assert.match(currentHtml,/data-curated="true"/);
  assert.match(currentHtml,/data-recipe-source/);
  const historical=mealsView({recipes,stage:'stage5',recipeBrowser:{stage:'stage5',collection:'legacy'},preferences:{favorites:[506],excluded:[],disliked:[]}});
  assert.match(historical,/data-id="506"/);
  assert.doesNotMatch(historical,/data-curated="true"/);
});
