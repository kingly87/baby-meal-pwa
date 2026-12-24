import test from 'node:test';
import assert from 'node:assert/strict';
import { toggleRecipeFavorite, toggleRecipeDislike, persistRecipePreference } from '../src/features/meals/preferences.js';
import { legacyRecipes as recipes } from '../data/recipes.js';
import { safeCandidates, generateWeek, replaceMeal, recipeDisplayIdentity, recipeDishIdentity, recipeStapleFamily, menuMealTypesForStage } from '../src/features/meals/planner.js';
import { buildShoppingList } from '../src/features/meals/shopping.js';

test('excluded foods and stage are hard constraints', () => {
  const stage4 = safeCandidates(recipes, { stage: 'stage4', excluded: ['牛肉'] });
  assert.ok(stage4.length > 0);
  assert.ok(stage4.every(r => r.stage === 'stage4' && r.group !== '牛肉' && r.ingredients.every(x => !x.includes('牛肉'))));
  assert.throws(() => safeCandidates(recipes, { stage: 'stage4', excluded: ['牛肉','鸡肉','猪肉','鱼','虾','豆腐','蛋','鸡蛋'] }), /没有安全可用的食谱/);
});

test('weekly generation creates stable meals without bypassing exclusions', () => {
  let sequence = 0;
  const week = generateWeek(recipes, { babyId: 'b1', stage: 'stage3', startDate: '2026-07-20', mealTypes: ['lunch', 'dinner'], excluded: ['虾'], random: () => .1, createId: () => `m${++sequence}` });
  assert.equal(week.days.length, 7);
  assert.equal(week.days.flatMap(d => d.meals).length, 14);
  assert.equal(new Set(week.days.flatMap(d => d.meals).map(m => m.id)).size, 14);
  assert.ok(week.days.flatMap(d => d.meals).every(m => m.group !== '虾'));
  assert.ok(Array.isArray(week.relaxedRules));
});

test('replacement stays safe and shopping list aggregates ingredients', () => {
  let sequence = 0;
  const week = generateWeek(recipes, { babyId: 'b1', stage: 'stage2', startDate: '2026-07-20', mealTypes: ['lunch'], excluded: ['蛋'], random: () => .2, createId: () => `m${++sequence}` });
  const changed = replaceMeal(week, week.days[0].meals[0].id, recipes, { stage: 'stage2', excluded: ['蛋'], random: () => .8 });
  assert.equal(changed.days[0].meals[0].id, week.days[0].meals[0].id);
  assert.notEqual(changed.days[0].meals[0].recipeId, undefined);
  const shopping = buildShoppingList(changed, recipes, () => `s${++sequence}`);
  assert.ok(shopping.length > 0);
  assert.ok(shopping.every(item => item.babyId === 'b1' && item.quantity > 0));
});

function generatedRecipeIds(catalog, overrides = {}) {
  let sequence = 0;
  return generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', mealTypes: ['lunch'],
    random: () => 0, createId: () => `m${++sequence}`, ...overrides
  }).days.flatMap(day => day.meals).map(meal => meal.recipeId);
}

const mealSlotRecipe = (id, mealSlots, extra = {}) => rotationRecipe(
  id,
  extra.group || `group-${id}`,
  extra.texture || `texture-${id}`,
  extra.cookingMethod || `method-${id}`,
  { mealSlots, ...extra }
);

test('default weekly menu creates breakfast lunch and dinner in stable order', () => {
  let sequence = 0;
  const catalog = [
    mealSlotRecipe('breakfast', ['早餐']),
    mealSlotRecipe('lunch', ['午餐']),
    mealSlotRecipe('dinner', ['晚餐'])
  ];
  const week = generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11',
    random: () => 0, createId: () => `id-${++sequence}`
  });
  const meals = week.days.flatMap(day => day.meals);
  assert.equal(meals.length, 21);
  assert.deepEqual(week.days[0].meals.map(meal => meal.mealType), ['breakfast', 'lunch', 'dinner']);
  assert.deepEqual(week.days[0].meals.map(meal => meal.slot), [0, 1, 2]);
  assert.equal(new Set(meals.map(meal => meal.id)).size, 21);
});

test('breakfast requires an explicit breakfast meal slot', () => {
  const catalog = [
    mealSlotRecipe('breakfast', ['早餐']),
    mealSlotRecipe('legacy', undefined),
    mealSlotRecipe('lunch', ['午餐'])
  ];
  const week = generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', mealTypes: ['breakfast'],
    random: () => .99, createId: () => crypto.randomUUID()
  });
  assert.ok(week.days.flatMap(day => day.meals).every(meal => meal.recipeId === 'breakfast'));
});

test('weekly generation fails clearly when no safe breakfast exists', () => {
  const catalog = [mealSlotRecipe('lunch', ['午餐', '晚餐'])];
  assert.throws(() => generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', createId: () => 'unused'
  }), /早餐/);
});

test('lunch and dinner accept legacy recipes but reject breakfast-only recipes', () => {
  const catalog = [
    mealSlotRecipe('breakfast-only', ['早餐']),
    mealSlotRecipe('legacy', undefined)
  ];
  const week = generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', mealTypes: ['lunch', 'dinner'],
    random: () => 0, createId: (() => { let id = 0; return () => `id-${++id}`; })()
  });
  assert.ok(week.days.flatMap(day => day.meals).every(meal => meal.recipeId === 'legacy'));
  const emptySlotsWeek = generateWeek([mealSlotRecipe('empty-slots', [])], {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', mealTypes: ['dinner'],
    random: () => 0, createId: () => crypto.randomUUID()
  });
  assert.ok(emptySlotsWeek.days.flatMap(day => day.meals).every(meal => meal.recipeId === 'empty-slots'));
});

test('meal slot filtering never bypasses stage or exclusions', () => {
  const catalog = [
    mealSlotRecipe('excluded-breakfast', ['早餐'], { ingredients: ['牛肉'] }),
    mealSlotRecipe('wrong-stage-breakfast', ['早餐'], { stage: 'stage3' }),
    mealSlotRecipe('safe-breakfast', ['早餐'], { ingredients: ['鸡肉'] })
  ];
  const week = generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', mealTypes: ['breakfast'],
    excluded: ['牛肉'], random: () => 0, createId: () => crypto.randomUUID()
  });
  assert.ok(week.days.flatMap(day => day.meals).every(meal => meal.recipeId === 'safe-breakfast'));
});

test('same-day meals prefer different groups when safe candidates exist', () => {
  const catalog = [
    mealSlotRecipe('breakfast', ['早餐'], { group: 'grain' }),
    mealSlotRecipe('lunch-grain', ['午餐'], { group: 'grain' }),
    mealSlotRecipe('lunch-protein', ['午餐'], { group: 'protein' }),
    mealSlotRecipe('dinner-grain', ['晚餐'], { group: 'grain' }),
    mealSlotRecipe('dinner-veg', ['晚餐'], { group: 'vegetable' })
  ];
  const week = generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', random: () => 0,
    createId: (() => { let id = 0; return () => `id-${++id}`; })()
  });
  assert.equal(new Set(week.days[0].meals.map(meal => meal.group)).size, 3);
});

test('replacement preserves the target meal type and its safety rules', () => {
  const catalog = [
    mealSlotRecipe('breakfast-1', ['早餐']),
    mealSlotRecipe('breakfast-2', ['早餐']),
    mealSlotRecipe('lunch', ['午餐'])
  ];
  const week = generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', mealTypes: ['breakfast'],
    random: () => 0, createId: (() => { let id = 0; return () => `id-${++id}`; })()
  });
  const target = week.days[0].meals[0];
  const changed = replaceMeal(week, target.id, catalog, { stage: 'stage4', random: () => .99 });
  assert.equal(changed.days[0].meals[0].mealType, 'breakfast');
  assert.equal(changed.days[0].meals[0].recipeId, 'breakfast-2');
});

test('replacement infers and upgrades legacy two-meal lunch and dinner slots', () => {
  const catalog = [
    mealSlotRecipe('current-lunch', ['午餐']),
    mealSlotRecipe('current-dinner', ['晚餐']),
    mealSlotRecipe('breakfast-only', ['早餐']),
    mealSlotRecipe('new-lunch', ['午餐']),
    mealSlotRecipe('new-dinner', ['晚餐'])
  ];
  const week = { days: [{ meals: [
    { id: 'legacy-lunch', recipeId: 'current-lunch' },
    { id: 'legacy-dinner', recipeId: 'current-dinner' }
  ] }] };
  const lunchChanged = replaceMeal(week, 'legacy-lunch', catalog, { stage: 'stage4', random: () => 0 });
  const dinnerChanged = replaceMeal(week, 'legacy-dinner', catalog, { stage: 'stage4', random: () => 0 });
  assert.equal(lunchChanged.days[0].meals[0].mealType, 'lunch');
  assert.equal(lunchChanged.days[0].meals[0].recipeId, 'new-lunch');
  assert.equal(dinnerChanged.days[0].meals[1].mealType, 'dinner');
  assert.equal(dinnerChanged.days[0].meals[1].recipeId, 'new-dinner');
});

test('replacement infers a legacy three-meal slot but preserves an explicit unknown meal type', () => {
  const catalog = [
    mealSlotRecipe('current', ['早餐']),
    mealSlotRecipe('new-breakfast', ['早餐']),
    mealSlotRecipe('lunch-only', ['午餐'])
  ];
  const legacyWeek = { days: [{ meals: [
    { id: 'target', recipeId: 'current' },
    { id: 'lunch' },
    { id: 'dinner' }
  ] }] };
  const upgraded = replaceMeal(legacyWeek, 'target', catalog, { stage: 'stage4', random: () => 0 });
  assert.equal(upgraded.days[0].meals[0].mealType, 'breakfast');
  assert.equal(upgraded.days[0].meals[0].recipeId, 'new-breakfast');

  const unknownWeek = { days: [{ meals: [{ id: 'unknown', recipeId: 'current', mealType: 'snack' }] }] };
  const preserved = replaceMeal(unknownWeek, 'unknown', catalog, { stage: 'stage4', random: () => 0 });
  assert.equal(preserved.days[0].meals[0].mealType, 'snack');
});

test('explicit legacy mealCount maps one and two meals to lunch and dinner', () => {
  const catalog = [
    mealSlotRecipe('breakfast', ['早餐']),
    mealSlotRecipe('lunch', ['午餐']),
    mealSlotRecipe('dinner', ['晚餐'])
  ];
  const twoMealWeek = generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', mealCount: 2,
    random: () => 0, createId: (() => { let id = 0; return () => `id-${++id}`; })()
  });
  const oneMealWeek = generateWeek(catalog, {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11', mealCount: 1,
    random: () => 0, createId: (() => { let id = 0; return () => `one-${++id}`; })()
  });
  assert.deepEqual(twoMealWeek.days[0].meals.map(meal => meal.mealType), ['lunch', 'dinner']);
  assert.deepEqual(oneMealWeek.days[0].meals.map(meal => meal.mealType), ['lunch']);
});

test('legacy mealCount calls generate from real stage1 to stage3 catalogs without breakfast slots', () => {
  for (const stage of ['stage1', 'stage2', 'stage3']) {
    let sequence = 0;
    const oneMealWeek = generateWeek(recipes, {
      babyId: 'b1', stage, startDate: '2026-08-11', mealCount: 1,
      random: () => 0, createId: () => `${stage}-one-${++sequence}`
    });
    const twoMealWeek = generateWeek(recipes, {
      babyId: 'b1', stage, startDate: '2026-08-11', mealCount: 2,
      random: () => 0, createId: () => `${stage}-two-${++sequence}`
    });
    assert.equal(oneMealWeek.days.flatMap(day => day.meals).length, 7, stage);
    assert.ok(oneMealWeek.days.flatMap(day => day.meals).every(meal => meal.mealType === 'lunch'), stage);
    assert.equal(twoMealWeek.days.flatMap(day => day.meals).length, 14, stage);
    assert.deepEqual(twoMealWeek.days[0].meals.map(meal => meal.mealType), ['lunch', 'dinner'], stage);
  }
});

test('weekly generation does not mutate inputs', () => {
  const catalog = [
    mealSlotRecipe('breakfast', ['早餐']),
    mealSlotRecipe('lunch', ['午餐']),
    mealSlotRecipe('dinner', ['晚餐'])
  ];
  const options = {
    babyId: 'b1', stage: 'stage4', startDate: '2026-08-11',
    excluded: [], favorites: [], disliked: [], random: () => 0,
    createId: (() => { let id = 0; return () => `id-${++id}`; })()
  };
  const catalogBefore = structuredClone(catalog);
  const optionListsBefore = structuredClone({ excluded: options.excluded, favorites: options.favorites, disliked: options.disliked });
  generateWeek(catalog, options);
  assert.deepEqual(catalog, catalogBefore);
  assert.deepEqual({ excluded: options.excluded, favorites: options.favorites, disliked: options.disliked }, optionListsBefore);
});

const rotationRecipe = (id, group, texture, cookingMethod, extra = {}) => ({
  id, stage: 'stage4', name: `recipe-${id}`, group, texture, cookingMethod,
  staple: `${id}-staple`, protein: '', ingredients: [], ...extra
});

test('weekly menu avoids a recently used group when an alternative exists', () => {
  const catalog = [
    rotationRecipe(1, '饭团', '软团', '蒸'),
    rotationRecipe(2, '饭团', '颗粒饭', '焖'),
    rotationRecipe(3, '肉丸', '软丸', '煮')
  ];
  assert.deepEqual(generatedRecipeIds(catalog).slice(0, 3), [1, 3, 2]);
});

test('recent group diversity outranks staple rotation', () => {
  const catalog = [
    rotationRecipe(1, '饭团', '软团', '蒸', { staple: '米饭' }),
    rotationRecipe(2, '肉丸', '软丸', '煮', { staple: '米饭' }),
    rotationRecipe(3, '饭团', '颗粒饭', '焖', { staple: '面条' })
  ];
  assert.deepEqual(generatedRecipeIds(catalog).slice(0, 2), [1, 2]);
});

test('weekly menu further avoids recent texture and cooking method', () => {
  const catalog = [
    rotationRecipe(1, '饭团', '软团', '蒸'),
    rotationRecipe(2, '面条', '软团', '煮'),
    rotationRecipe(3, '馄饨', '颗粒馅', '蒸'),
    rotationRecipe(4, '肉丸', '软丸', '焖')
  ];
  assert.deepEqual(generatedRecipeIds(catalog).slice(0, 2), [1, 4]);
});

test('shape rotation safely relaxes when candidates are scarce', () => {
  const catalog = [rotationRecipe(1, '饭团', '软团', '蒸')];
  const ids = generatedRecipeIds(catalog);
  assert.equal(ids.length, 7);
  assert.ok(ids.every(id => id === 1));
});

test('shape rotation is deterministic for the same inputs', () => {
  const catalog = [
    rotationRecipe(1, '饭团', '软团', '蒸'),
    rotationRecipe(2, '肉丸', '软丸', '煮'),
    rotationRecipe(3, '面条', '碎面', '焖')
  ];
  assert.deepEqual(generatedRecipeIds(catalog), generatedRecipeIds(catalog));
});

test('shape diversity never overrides stage or exclusion constraints', () => {
  const catalog = [
    rotationRecipe(1, '饭团', '软团', '蒸', { ingredients: ['牛肉'] }),
    rotationRecipe(2, '肉丸', '软丸', '煮', { stage: 'stage3' }),
    rotationRecipe(3, '饭团', '软团', '蒸', { ingredients: ['鸡肉'] })
  ];
  const ids = generatedRecipeIds(catalog, { excluded: ['牛肉'] });
  assert.ok(ids.every(id => id === 3));
});

test('legacy recipes without texture or cooking method still rotate by known fields', () => {
  const catalog = [
    { id: 1, stage: 'stage4', name: 'legacy rice', group: '饭团', staple: '米饭', ingredients: [] },
    { id: 2, stage: 'stage4', name: 'legacy noodles', group: '面条', staple: '面', ingredients: [] }
  ];
  assert.deepEqual(generatedRecipeIds(catalog).slice(0, 2), [1, 2]);
});

test('meal replacement recommends a different recent shape when available', () => {
  const catalog = [
    rotationRecipe(1, '饭团', '软团', '蒸'),
    rotationRecipe(2, '饭团', '颗粒饭', '焖'),
    rotationRecipe(3, '肉丸', '软丸', '煮')
  ];
  const week = {
    babyId: 'b1',
    days: [{ date: '2026-08-11', meals: [
      { id: 'previous', recipeId: 1, group: '饭团', texture: '软团', cookingMethod: '蒸' },
      { id: 'target', recipeId: 1, group: '饭团', texture: '软团', cookingMethod: '蒸' }
    ] }]
  };
  const changed = replaceMeal(week, 'target', catalog, { stage: 'stage4', random: () => 0 });
  assert.equal(changed.days[0].meals[1].recipeId, 3);
});

test('shape rotation keeps a candidate that improves only texture', () => {
  const catalog = [
    rotationRecipe(1, '饭团', '软团', '蒸'),
    rotationRecipe(3, '肉丸', '软团', '蒸'),
    rotationRecipe(2, '面条', '碎面', '蒸')
  ];
  assert.deepEqual(generatedRecipeIds(catalog).slice(0, 2), [1, 2]);
});

test('shape rotation keeps a candidate that improves only cooking method', () => {
  const catalog = [
    rotationRecipe(1, '饭团', '软团', '蒸'),
    rotationRecipe(3, '肉丸', '软团', '蒸'),
    rotationRecipe(2, '面条', '软团', '煮')
  ];
  assert.deepEqual(generatedRecipeIds(catalog).slice(0, 2), [1, 2]);
});

test('missing legacy shape fields do not receive a false diversity advantage', () => {
  const catalog = [
    rotationRecipe(1, '饭团', '软团', '蒸'),
    rotationRecipe(2, '面条', '软团', '蒸'),
    { id: 3, stage: 'stage4', name: 'legacy', group: '肉丸', staple: '肉', ingredients: [] }
  ];
  assert.deepEqual(generatedRecipeIds(catalog).slice(0, 2), [1, 2]);
});

test('meal replacement rejects an unknown meal id', () => {
  const catalog = [rotationRecipe(1, '饭团', '软团', '蒸')];
  assert.throws(
    () => replaceMeal({ days: [{ meals: [] }] }, 'missing', catalog, { stage: 'stage4' }),
    /找不到要替换的餐次/
  );
});
test('favorite persistence keeps the catalog recipe id type for V2 string ids', () => {
  const recipe=recipes.find(item=>typeof item.id==='string');
  assert.ok(recipe);
  const selected=toggleRecipeFavorite({favorites:[]},String(recipe.id),recipes);
  assert.deepEqual(selected.favorites,[recipe.id]);
  assert.equal(typeof selected.favorites[0],'string');
  assert.deepEqual(toggleRecipeFavorite(selected,String(recipe.id),recipes).favorites,[]);
});

test('favorite and dislike interactions persist using the V2 string catalog id', async () => {
  const recipe=recipes.find(item=>typeof item.id==='string'&&item.vegetable);
  const writes=[];
  const repository={async get(){return{id:'baby-1',babyId:'baby-1',favorites:[],disliked:[]}},async put(store,value){writes.push({store,value});return value}};
  await persistRecipePreference(repository,'baby-1',String(recipe.id),recipes,'favorite','2026-08-12T00:00:00.000Z');
  await persistRecipePreference(repository,'baby-1',String(recipe.id),recipes,'dislike','2026-08-12T00:00:00.000Z');
  assert.equal(writes[0].store,'foodPreferences');
  assert.deepEqual(writes[0].value.favorites,[recipe.id]);
  assert.equal(typeof writes[0].value.favorites[0],'string');
  assert.deepEqual(writes[1].value.disliked,[recipe.vegetable]);
  assert.deepEqual(toggleRecipeDislike({disliked:[]},String(recipe.id),recipes).disliked,[recipe.vegetable]);
});

const varietyRecipe=(id,name,protein,vegetable,staple,extra={})=>({
  id,name,stage:'stage4',group:protein,protein,vegetable,staple,texture:staple,
  ingredients:[protein+' 10g',vegetable+' 15g',staple+' 20g'],...extra
});
const varietyOptions=(overrides={})=>{
  let n=0;
  return {babyId:'synthetic',stage:'stage4',startDate:'2026-12-25',mealTypes:['lunch'],
    random:()=>0,createId:()=>String(++n),...overrides};
};
const allWeekMeals=week=>week.days.flatMap(day=>day.meals);

test('display identity removes generated variant labels; actual identity ignores portions and optional fruit but not real dish form',()=>{
  const first=varietyRecipe(1,'鸡肉土豆软饭','鸡肉','土豆','软饭',{ingredients:['鸡肉 10g','土豆 15g','软饭 20g','苹果 可作为当日水果搭配']});
  const duplicate=varietyRecipe(2,'鸡肉土豆软饭·搭配2','鸡肉','土豆','软饭',{ingredients:['鸡肉 15g','土豆 20g','软饭 30g','梨 可作为当日水果搭配']});
  const alias={...duplicate,id:3,name:'软饭配鸡肉土豆'};
  const other={...first,id:4,vegetable:'南瓜'};
  assert.equal(recipeDisplayIdentity(first),recipeDisplayIdentity(duplicate));
  assert.equal(recipeDishIdentity(first),recipeDishIdentity(alias));
  assert.notEqual(recipeDishIdentity(first),recipeDishIdentity(other));
  assert.equal(recipeStapleFamily({staple:'软烂炖饭'}),recipeStapleFamily({staple:'宝宝盖饭'}));
  assert.notEqual(recipeStapleFamily({staple:'软烂炖饭'}),recipeStapleFamily({staple:'软面条'}));
  const legacy={name:'A',ingredients:['鸡肉 10g','土豆 15g','熟软米饭 20g','梨 可作为当日水果搭配'],texture:'软饭'};
  const legacyAlias={name:'B',ingredients:['熟软米饭 30g','苹果 可作为当日水果搭配','鸡肉 12g','土豆 20g'],texture:'软饭'};
  assert.equal(recipeDishIdentity(legacy),recipeDishIdentity(legacyAlias));
});

test('same title with different ingredients stays eligible until safety and slot filters have been applied',()=>{
  const excluded=varietyRecipe(1,'同名软饭','鸡肉','土豆','软饭',{ingredients:['牛肉 5g'],mealSlots:['早餐']});
  const wrongStage=varietyRecipe(2,'同名软饭·搭配2','鸡肉','南瓜','软饭',{stage:'stage3',mealSlots:['早餐']});
  const wrongSlot=varietyRecipe(3,'同名软饭·搭配3','鸡肉','胡萝卜','软饭',{mealSlots:['晚餐']});
  const allergen=varietyRecipe(4,'同名软饭·搭配4','鸡肉','西兰花','软饭',{mealSlots:['早餐'],allergens:['小麦']});
  const safe=varietyRecipe(5,'同名软饭·搭配5','鸡肉','莴笋','软饭',{mealSlots:['早餐'],allergens:[]});
  const catalog=[excluded,wrongStage,wrongSlot,allergen,safe];
  assert.ok(safeCandidates(catalog,{stage:'stage4',excluded:['牛肉','小麦']}).every(item=>![1,2,4].includes(item.id)));
  const week=generateWeek(catalog,varietyOptions({mealTypes:['breakfast'],excluded:['牛肉','小麦']}));
  assert.ok(allWeekMeals(week).every(meal=>meal.recipeId===5));
  assert.ok(week.relaxedRules.some(rule=>rule.includes('菜式重复')));
});

test('distinct dishes are selected before same-name and same-core aliases even when weights prefer duplicates',()=>{
  const first=varietyRecipe(1,'鸡肉土豆软饭','鸡肉','土豆','软饭');
  const sameName=varietyRecipe(2,'鸡肉土豆软饭·搭配2','鸡肉','南瓜','软饭');
  const sameDish={...first,id:3,name:'土豆鸡肉饭'};
  const fresh=Array.from({length:7},(_,i)=>varietyRecipe(10+i,'新菜'+i,'protein'+i,'vegetable'+i,'staple'+i));
  const catalog=[first,sameName,sameDish,...fresh];
  const week=generateWeek(catalog,varietyOptions({favorites:[1,2,3]}));
  const meals=allWeekMeals(week).map(meal=>catalog.find(item=>item.id===meal.recipeId));
  assert.equal(new Set(meals.map(recipeDisplayIdentity)).size,7);
  assert.equal(new Set(meals.map(recipeDishIdentity)).size,7);
  assert.ok(!week.relaxedRules.some(rule=>rule.includes('菜式重复')));
});

test('raw duplicate rows do not gain extra lottery probability and safe preferred variants retain original IDs',()=>{
  const duplicateRows=Array.from({length:12},(_,i)=>varietyRecipe(i+1,'重复菜'+(i?'·搭配'+(i+1):''),'鸡肉','土豆','软饭',{fruit:String(i)}));
  const other=varietyRecipe(99,'不同菜','猪肉','南瓜','软面条');
  const catalog=[...duplicateRows,other];
  // Equal weights for two identities: .75 should land on the second dish,
  // not on one of twelve near-identical rows as the old algorithm did.
  const week=generateWeek(catalog,varietyOptions({random:()=>.75}));
  assert.equal(week.days[0].meals[0].recipeId,99);
  const favorite=generateWeek(catalog,varietyOptions({favorites:[12],random:()=>0}));
  assert.equal(favorite.days[0].meals[0].recipeId,12);
  const dislikeCatalog=[
    varietyRecipe(1,'同名菜','鸡肉','土豆','软饭'),
    varietyRecipe(2,'同名菜·搭配2','鸡肉','南瓜','软饭'),
  ];
  const dislikedPlan=generateWeek(dislikeCatalog,varietyOptions({disliked:['土豆'],random:()=>0}));
  assert.equal(dislikedPlan.days[0].meals[0].recipeId,2);
});

test('lookahead reserves scarce breakfast identities instead of consuming them during other slots',()=>{
  const shared=Array.from({length:7},(_,i)=>varietyRecipe(i+1,'早餐菜'+i,'breakP'+i,'breakV'+i,'breakS'+i,{mealSlots:['早餐','午餐','晚餐']}));
  const other=Array.from({length:14},(_,i)=>varietyRecipe(i+20,'其他菜'+i,'otherP'+i,'otherV'+i,'otherS'+i,{mealSlots:['午餐','晚餐']}));
  const week=generateWeek([...shared,...other],varietyOptions({mealTypes:['breakfast','lunch','dinner']}));
  const meals=allWeekMeals(week);
  assert.equal(meals.length,21);
  assert.equal(new Set(meals.map(meal=>recipeDisplayIdentity(meal))).size,21);
  assert.ok(meals.filter(meal=>meal.mealType==='breakfast').every(meal=>shared.some(r=>r.id===meal.recipeId)));
  assert.ok(!week.relaxedRules.some(rule=>rule.includes('菜式重复')));
});

test('when dishes are exhausted, reuse is flagged and excluded alternatives are not resurrected',()=>{
  const allowed=varietyRecipe(1,'鸡肉软饭','鸡肉','土豆','软饭');
  const variant={...allowed,id:2,name:'鸡肉软饭·搭配2'};
  const unsafe=varietyRecipe(3,'别的菜','牛肉','南瓜','软面条');
  const week=generateWeek([allowed,variant,unsafe],varietyOptions({excluded:['牛肉']}));
  assert.ok(allWeekMeals(week).every(meal=>meal.recipeId!==3));
  assert.equal(new Set(allWeekMeals(week).map(recipeDisplayIdentity)).size,1);
  assert.ok(week.relaxedRules.some(rule=>rule.includes('菜式重复')));
});

test('replacement avoids current title/core, other used dishes and current similar staple where alternatives exist; preserves meal snapshots',()=>{
  const current=varietyRecipe(1,'鸡肉土豆饭','鸡肉','土豆','家庭软饭');
  const currentVariant={...current,id:2,name:'鸡肉土豆饭·搭配2'};
  const sameDish={...current,id:3,name:'土豆鸡肉饭'};
  const used=varietyRecipe(4,'猪肉南瓜面','猪肉','南瓜','软面条');
  const usedAlias={...used,id:5,name:'南瓜猪肉面'};
  const similar=varietyRecipe(6,'豆腐胡萝卜饭','豆腐','胡萝卜','宝宝盖饭');
  const fresh=varietyRecipe(7,'豆腐西兰花小饼','豆腐','西兰花','蔬菜小饼');
  const unsafe=varietyRecipe(8,'过敏面','猪肉','南瓜','软面条',{allergens:['小麦']});
  const catalog=[current,currentVariant,sameDish,used,usedAlias,similar,fresh,unsafe];
  const actualMeal={name:'家常菜',amount:'半碗',occurredAt:'2026-12-25T12:00:00+08:00'};
  const week={babyId:'synthetic',days:[{date:'2026-12-25',meals:[
    {id:'target',recipeId:1,status:'eaten',mealType:'lunch',name:current.name,actualMeal},
    {id:'other',recipeId:4,status:'eaten',mealType:'dinner',name:used.name,actualMeal:{name:'实际其他餐'}}
  ]}]};
  const before=structuredClone(week);
  const changed=replaceMeal(week,'target',catalog,{stage:'stage4',excluded:['小麦'],random:()=>0});
  assert.equal(changed.days[0].meals[0].recipeId,7);
  assert.equal(changed.days[0].meals[0].status,'eaten');
  assert.deepEqual(changed.days[0].meals[0].actualMeal,actualMeal);
  assert.deepEqual(changed.days[0].meals[1],before.days[0].meals[1]);
  assert.deepEqual(week,before);
});

test('replacement explicitly refuses a different ID that would merely repeat the same dish',()=>{
  const recipe=varietyRecipe(1,'鸡肉软饭','鸡肉','土豆','软饭');
  const catalog=[recipe,{...recipe,id:2,name:'鸡肉软饭·搭配2'},{...recipe,id:3,name:'土豆鸡肉饭'}];
  const week={days:[{meals:[{id:'target',recipeId:1,mealType:'lunch'}]}]};
  assert.throws(()=>replaceMeal(week,'target',catalog,{stage:'stage4'}),/没有其他安全食谱可以替换/);
});

test('stage helper only offers tagged breakfast; explicit breakfast still fails rather than relaxing exclusions or slot metadata',()=>{
  for(const stage of ['stage1','stage2','stage3']) {
    assert.deepEqual(menuMealTypesForStage(recipes,stage),['lunch','dinner']);
    assert.throws(()=>generateWeek(recipes,varietyOptions({stage,mealTypes:['breakfast']})),/早餐/);
  }
  assert.deepEqual(menuMealTypesForStage(recipes,'stage4'),['breakfast','lunch','dinner']);
  const catalog=[
    varietyRecipe(1,'早餐','鸡肉','土豆','软饭',{mealSlots:['早餐'],allergens:['鸡蛋']}),
    varietyRecipe(2,'午饭','猪肉','南瓜','软面条',{mealSlots:['午餐','晚餐']})
  ];
  assert.deepEqual(menuMealTypesForStage(catalog,'stage4'),['breakfast','lunch','dinner']);
  assert.throws(()=>generateWeek(catalog,varietyOptions({mealTypes:menuMealTypesForStage(catalog,'stage4'),excluded:['鸡蛋']})),/早餐/);
});

test('real catalog menus across seeded trials use distinct display and core dishes without changing catalog IDs',()=>{
  const byId=new Map(recipes.map(recipe=>[recipe.id,recipe]));
  const rand=seed=>()=>((seed=(seed*1664525+1013904223)>>>0)/2**32);
  for(const stage of ['stage1','stage2','stage3','stage4']){
    const mealTypes=menuMealTypesForStage(recipes,stage);
    for(let seed=1;seed<=8;seed++){
      const week=generateWeek(recipes,varietyOptions({stage,mealTypes,random:rand(seed)}));
      const selected=allWeekMeals(week).map(meal=>byId.get(meal.recipeId));
      assert.equal(selected.length,7*mealTypes.length);
      assert.ok(selected.every(recipe=>recipe.stage===stage));
      assert.equal(new Set(selected.map(recipeDisplayIdentity)).size,selected.length);
      assert.equal(new Set(selected.map(recipeDishIdentity)).size,selected.length);
      assert.ok(!week.relaxedRules.some(rule=>rule.includes('菜式重复')));
    }
  }
});

test('explicit contradictory dish name, staple and vegetable labels cannot bypass excluded foods',()=>{
  const catalog=[
    varietyRecipe(1,'牛肉口蘑软饭','鸡肉','土豆','软饭',{ingredients:['鸡肉 10g','土豆 15g']}),
    varietyRecipe(2,'鸡肉南瓜小饼','鸡肉','南瓜','小麦面粉饼',{ingredients:['鸡肉 10g','南瓜 15g']}),
    varietyRecipe(3,'鸡肉小饼','鸡肉','鸡蛋','小饼',{ingredients:['鸡肉 10g']}),
    varietyRecipe(4,'明确可选菜','猪肉','南瓜','软面条',{ingredients:['猪肉 10g','南瓜 15g']})
  ];
  const week=generateWeek(catalog,varietyOptions({excluded:['牛肉','小麦','鸡蛋']}));
  assert.ok(allWeekMeals(week).every(meal=>meal.recipeId===4));
});

test('stage5 legacy recipes remain browseable but cannot be silently chosen by the planner',()=>{
  assert.throws(()=>safeCandidates(recipes,{stage:'stage5'}),/精选/);
  assert.throws(()=>generateWeek(recipes,varietyOptions({stage:'stage5',mealTypes:['lunch','dinner']})),/精选/);
});
