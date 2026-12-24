import { isExcluded, recipeWeight } from './preferences.js';
import { cleanRecipeName } from './presentation.js';

const isoDate = date => date.toISOString().slice(0, 10);
const addDays = (date, days) => { const value = new Date(date + 'T12:00:00Z'); value.setUTCDate(value.getUTCDate() + days); return isoDate(value); };
const DEFAULT_MEAL_TYPES = ['breakfast', 'lunch', 'dinner'];
const MEAL_SLOT_LABELS = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
const REPEAT_RULE = '可选菜式不足，部分菜名或菜式重复';
const canonical = value => typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/gu, '').toLowerCase() : '';

/** A planner identity, not a catalog edit or a safety/ingredient inference. */
export function recipeDisplayIdentity(recipe = {}) {
  const raw = typeof recipe.name === 'string' ? recipe.name.trim().normalize('NFKC') : '';
  return canonical(cleanRecipeName(raw)) || 'id:' + String(recipe.id ?? recipe.recipeId ?? '');
}

function coreIngredients(recipe) {
  if (!Array.isArray(recipe.ingredients)) return [];
  return [...new Set(recipe.ingredients
    .filter(item => typeof item === 'string' && !item.includes('可作为当日水果搭配'))
    .map(item => canonical(item.trim().replace(/\s+(?:\d.*|适量|少许|可选)$/u, ''))))].filter(Boolean).sort();
}

/** Ignore optional fruit, serving amounts and generated method variants when
 * identifying the same core dish. Different names can still be the same dish.
 * When fields are missing, don't invent similarity from a missing value.
 */
export function recipeDishIdentity(recipe = {}) {
  const combo = [recipe.protein, recipe.vegetable, recipe.staple].map(canonical);
  if (combo.every(Boolean)) return 'combo:' + JSON.stringify(combo);
  const ingredients = coreIngredients(recipe);
  const form = canonical(recipe.staple) || canonical(recipe.texture);
  if (ingredients.length >= 2 && form) return 'ingredients:' + JSON.stringify([form, ...ingredients]);
  return 'name:' + recipeDisplayIdentity(recipe);
}

/** A broad rotation preference, not equivalence and never an eligibility rule. */
export function recipeStapleFamily(recipe = {}) {
  const value = canonical(recipe.staple) || canonical(recipe.texture);
  if (!value) return '';
  if (/馄饨/u.test(value)) return '馄饨';
  if (/饺子|水饺/u.test(value)) return '饺子';
  if (/肉丸|鱼丸|软丸/u.test(value)) return '丸';
  if (/肉饼|鱼饼/u.test(value)) return '肉鱼饼';
  if (/蛋羹|蒸蛋/u.test(value)) return '蛋羹';
  if (/面条|意面|乌冬|碎面|宝宝面|煮面|软面/u.test(value)) return '面';
  if (/米糊|米粉|泥糊|稠泥|粥/u.test(value)) return '米糊粥';
  if (/饭|米饭/u.test(value)) return '饭';
  if (/蒸糕|软饼|小饼|糕/u.test(value)) return '糕饼';
  if (/豆腐/u.test(value)) return '豆腐';
  if (/燕麦|早餐杯/u.test(value)) return '燕麦';
  if (/手指/u.test(value)) return '手指食物';
  return value;
}

/** The UI can use this to offer only catalog-supported automatic slots.
 * Direct planner calls still default to three meals and reject missing slots.
 * This examines the stage catalog BEFORE exclusions, so exclusions must never
 * quietly remove an otherwise-supported breakfast from a requested plan.
 */
// Curated eligibility is explicit metadata, not an inferred age/safety guarantee.
export function isCuratedStage5Recipe(recipe){
  if(recipe?.stage!=='stage5'||recipe.curated!==true||!Array.isArray(recipe.mealSlots)||!recipe.mealSlots.length
     ||!recipe.mealSlots.every(slot=>Object.values(MEAL_SLOT_LABELS).includes(slot)))return false;
  const source=recipe.source;
  if(!source||!['title','url','portion','adaptation'].every(key=>typeof source[key]==='string'&&source[key].trim()))return false;
  try{const uri=new URL(source.url);return uri.protocol==='https:'&&!uri.username&&!uri.password}catch{return false}
}
export function menuCandidateCatalog(catalog,stage){
  return stage==='stage5'?catalog.filter(isCuratedStage5Recipe):catalog;
}

export function menuMealTypesForStage(catalog, stage) {
  return menuCandidateCatalog(catalog,stage).some(recipe => recipe.stage === stage && Array.isArray(recipe.mealSlots)
    && recipe.mealSlots.includes(MEAL_SLOT_LABELS.breakfast))
    ? [...DEFAULT_MEAL_TYPES] : ['lunch', 'dinner'];
}

export function safeCandidates(catalog, { stage, excluded = [] }) {
  // Preserve existing exclusion rules and also honor explicitly declared
  // allergens and explicit name/staple/vegetable labels. Ambiguous catalog
  // metadata can only shrink eligibility, never widen it.
  const eligible=menuCandidateCatalog(catalog,stage);
  if(stage==='stage5'&&!eligible.length)throw new Error('当前阶段暂无已核对的精选食谱，请手工安排');
  const safe = eligible.filter(recipe => recipe.stage === stage && !isExcluded(recipe, excluded)
    && ![recipe.name, recipe.staple, recipe.vegetable, ...(Array.isArray(recipe.allergens) ? recipe.allergens : [])]
      .some(field => typeof field === 'string' && excluded.some(food => field.includes(food))));
  if (!safe.length) throw new Error(stage==='stage5'?'当前忌口条件下没有可选精选食谱，请核对已设条件或手工安排。':'当前阶段没有安全可用的食谱，请核对已设定的忌口条件，或手工安排适合宝宝的餐食。');
  return safe;
}

function candidatesForMealType(candidates, mealType) {
  const label = MEAL_SLOT_LABELS[mealType];
  if (!label) return candidates;
  if (mealType === 'breakfast') return candidates.filter(recipe => Array.isArray(recipe.mealSlots) && recipe.mealSlots.includes(label));
  return candidates.filter(recipe => !Array.isArray(recipe.mealSlots) || recipe.mealSlots.length === 0 || recipe.mealSlots.includes(label));
}

function resolveMealTypes(options) {
  if (Object.hasOwn(options, 'mealTypes')) return options.mealTypes;
  if (Object.hasOwn(options, 'mealCount')) {
    const mealCount = Math.min(3, Math.max(1, Math.ceil(options.mealCount)));
    return mealCount === 1 ? ['lunch'] : mealCount === 2 ? ['lunch', 'dinner'] : DEFAULT_MEAL_TYPES;
  }
  return DEFAULT_MEAL_TYPES;
}

function legacyMealType(meals, index) {
  if (meals.length === 2) return ['lunch', 'dinner'][index];
  if (meals.length === 3) return DEFAULT_MEAL_TYPES[index];
}

function profile(recipe) {
  return {
    recipe,
    nameKey: recipeDisplayIdentity(recipe),
    dishKey: recipeDishIdentity(recipe),
    family: recipeStapleFamily(recipe),
    group: recipe.group,
    staple: canonical(recipe.staple),
    texture: recipe.texture,
    cookingMethod: recipe.cookingMethod,
    protein: canonical(recipe.protein),
    vegetable: canonical(recipe.vegetable)
  };
}

const bump = (counts, key) => counts.set(key, (counts.get(key) || 0) + 1);
const mark = (rules, rule) => { if (!rules.includes(rule)) rules.push(rule); };
function leastUsed(pool, field, counts) {
  const minimum = Math.min(...pool.map(item => counts.get(item[field]) || 0));
  return pool.filter(item => (counts.get(item[field]) || 0) === minimum);
}

function preferUnseen(pool, names, dishes, relaxedRules) {
  const fresh = pool.filter(item => !names.has(item.nameKey) && !dishes.has(item.dishKey));
  if (fresh.length) return fresh;
  mark(relaxedRules, REPEAT_RULE);
  // Exhaustion prioritizes visible title variety; then choose the least
  // repeated actual dish. Never return a candidate from outside the safe slot.
  return leastUsed(leastUsed(pool, 'nameKey', names), 'dishKey', dishes);
}

/** Look ahead only at future slots. Identical future meal types share the same
 * safe candidate pool, so Hall's deficiency across subsets of meal types gives
 * the maximum possible number of unused identities we can still allocate.
 * This avoids greedily consuming a scarce breakfast recipe during lunch.
 */
function preserveFutureVariety(pool, futureTypes, poolsByType, seen, field) {
  if (pool.length < 2 || !futureTypes.length) return pool;
  const counts = new Map();
  for (const type of futureTypes) bump(counts, type);
  const types = [...counts.keys()];
  // Public app has three known slots; protect callers with a custom wide list.
  if (types.length > 6) return pool;
  const available = types.map(type => new Set(poolsByType.get(type)
    .map(item => item[field]).filter(key => !seen.has(key))));
  const constraints = [];
  for (let mask = 1; mask < 2 ** types.length; mask++) {
    const union = new Set();
    let demand = 0;
    for (let i = 0; i < types.length; i++) if ((mask & (1 << i)) !== 0) {
      demand += counts.get(types[i]);
      for (const key of available[i]) union.add(key);
    }
    constraints.push({ demand, union });
  }
  const deficits = new Map();
  function score(key) {
    if (!deficits.has(key)) {
      deficits.set(key, Math.max(0, ...constraints.map(({ demand, union }) =>
        demand - union.size + (union.has(key) ? 1 : 0))));
    }
    return deficits.get(key);
  }
  const minimum = Math.min(...pool.map(item => score(item[field])));
  return pool.filter(item => score(item[field]) === minimum);
}

function clampRandom(random) {
  return Math.min(.999999, Math.max(0, random()));
}

/** Choose the dish group, not every raw duplicate as a separate lottery entry.
 * Each connected name/core group gets only its strongest preference weight.
 * Keep every eligible variant until selection so favorites, dislike and
 * possibly different ingredients remain attached to their original IDs.
 */
function weightedPick(list, options) {
  const parents = list.map((_, index) => index);
  function root(index) {
    while (parents[index] !== index) { parents[index] = parents[parents[index]]; index = parents[index]; }
    return index;
  }
  function join(a, b) { parents[root(b)] = root(a); }
  const names = new Map(), dishes = new Map();
  list.forEach((item, index) => {
    if (names.has(item.nameKey)) join(names.get(item.nameKey), index);
    else names.set(item.nameKey, index);
    if (dishes.has(item.dishKey)) join(dishes.get(item.dishKey), index);
    else dishes.set(item.dishKey, index);
  });
  const groups = new Map();
  list.forEach((item, index) => {
    const key = root(index), weight = recipeWeight(item.recipe, options);
    if (!groups.has(key)) groups.set(key, { weight: 0, variants: [] });
    const group = groups.get(key);
    if (weight > group.weight) { group.weight = weight; group.variants = [item]; }
    else if (weight === group.weight) group.variants.push(item);
  });
  const choices = [...groups.values()];
  const total = choices.reduce((sum, group) => sum + group.weight, 0);
  let cursor = clampRandom(options.random) * total;
  let chosen = choices.at(-1);
  for (const group of choices) { cursor -= group.weight; if (cursor < 0) { chosen = group; break; } }
  return chosen.variants.length === 1 ? chosen.variants[0]
    : chosen.variants[Math.floor(clampRandom(options.random) * chosen.variants.length)];
}

function noveltyScore(item, recent, fields) {
  return fields.reduce((score, field) => {
    const value = item[field], known = recent.map(shape => shape[field]).filter(Boolean);
    return score + (value && known.length && !known.includes(value) ? 1 : 0);
  }, 0);
}
function highestNovelty(pool, recent, fields) {
  if (!pool.length || !recent.length) return pool;
  const scores = pool.map(item => noveltyScore(item, recent, fields));
  const best = Math.max(...scores);
  return best > 0 ? pool.filter((item, i) => scores[i] === best) : pool;
}
function avoidRecent(pool, recent, field, rule, rules) {
  const known = recent.map(item => item[field]).filter(Boolean);
  if (!known.length) return pool;
  const alternatives = pool.filter(item => item[field] && !known.includes(item[field]));
  if (alternatives.length) return alternatives;
  if (pool.some(item => item[field] && known.includes(item[field]))) mark(rules, rule);
  return pool;
}
function preferDailyGroup(pool, day, rules) {
  const groups = day.map(item => item.group).filter(Boolean);
  if (!groups.length) return pool;
  const alternatives = pool.filter(item => item.group && !groups.includes(item.group));
  if (alternatives.length) return alternatives;
  if (pool.some(item => item.group && groups.includes(item.group))) mark(rules, '同日类别轮换');
  return pool;
}
function preferRotation(pool, recent, rules) {
  pool = highestNovelty(pool, recent, ['group']);
  pool = avoidRecent(pool, recent, 'family', '相似主食轮换', rules);
  pool = highestNovelty(pool, recent, ['texture', 'cookingMethod']);
  pool = avoidRecent(pool, recent, 'staple', '主食轮换', rules);
  return highestNovelty(pool, recent, ['protein', 'vegetable']);
}

export function generateWeek(catalog, options) {
  const { babyId, stage, startDate, excluded = [], favorites = [], disliked = [], random = Math.random, createId = () => crypto.randomUUID() } = options;
  const mealTypes = resolveMealTypes(options);
  const candidates = safeCandidates(catalog, { stage, excluded });
  const candidatesByMealType = new Map(mealTypes.map(mealType => {
    const pool = candidatesForMealType(candidates, mealType);
    if (!pool.length) throw new Error('没有安全可用的' + (MEAL_SLOT_LABELS[mealType] || mealType) + '食谱');
    return [mealType, pool.map(profile)];
  }));
  const days = [], groupCounts = Object.create(null), recent = [];
  const relaxedRules = [], names = new Map(), dishes = new Map();
  const slots = Array.from({ length: 7 }, () => mealTypes).flat();
  let slotIndex = 0;
  for (let day = 0; day < 7; day++) {
    const meals = [], dayProfiles = [];
    for (let slot = 0; slot < mealTypes.length; slot++) {
      const mealType = mealTypes[slot];
      let pool = preferUnseen(candidatesByMealType.get(mealType), names, dishes, relaxedRules);
      const futureTypes = slots.slice(++slotIndex);
      pool = preserveFutureVariety(pool, futureTypes, candidatesByMealType, names, 'nameKey');
      pool = preserveFutureVariety(pool, futureTypes, candidatesByMealType, dishes, 'dishKey');
      pool = preferDailyGroup(pool, dayProfiles, relaxedRules);
      pool = preferRotation(pool, recent.slice(-2), relaxedRules);
      const item = weightedPick(pool, { favorites, disliked, groupCounts, random });
      const recipe = item.recipe;
      bump(names, item.nameKey); bump(dishes, item.dishKey);
      groupCounts[recipe.group] = (groupCounts[recipe.group] || 0) + 1;
      recent.push(item); dayProfiles.push(item);
      meals.push({ id: createId(), babyId, recipeId: recipe.id, name: recipe.name, group: recipe.group, staple: recipe.staple, texture: recipe.texture, cookingMethod: recipe.cookingMethod, status: 'planned', mealType, slot, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    }
    days.push({ date: addDays(startDate, day), meals });
  }
  return { id: createId(), babyId, stage, startDate, days, relaxedRules, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
}

function storedProfile(meal, catalog) {
  const recipe = catalog.find(item => item.id === meal.recipeId)
    || catalog.find(item => meal.recipeId != null && String(item.id) === String(meal.recipeId));
  return profile(recipe || { ...meal, id: meal.recipeId ?? meal.id });
}

export function replaceMeal(week, mealId, catalog, options) {
  const allMeals = week.days.flatMap(day => day.meals);
  const targetIndex = allMeals.findIndex(meal => meal.id === mealId);
  if (targetIndex < 0) throw new Error('找不到要替换的餐次');
  const targetDay = week.days.find(day => day.meals.some(meal => meal.id === mealId));
  const targetMealIndex = targetDay.meals.findIndex(meal => meal.id === mealId);
  const targetMeal = targetDay.meals[targetMealIndex];
  const mealType = targetMeal.mealType ?? legacyMealType(targetDay.meals, targetMealIndex);
  let safe = safeCandidates(catalog, options);
  if (mealType) safe = candidatesForMealType(safe, mealType);

  const current = storedProfile(targetMeal, catalog);
  // A same-name variant, or the same actual dish under another title, is not
  // an effective replacement. If there is no distinct safe dish, say so.
  let candidates = safe.map(profile).filter(item =>
    (targetMeal.recipeId == null || String(item.recipe.id) !== String(targetMeal.recipeId))
    && item.nameKey !== current.nameKey && item.dishKey !== current.dishKey);
  if (!candidates.length) throw new Error('没有其他安全食谱可以替换（当前可选项没有不同菜式）');

  const neighbors = allMeals.slice(Math.max(0, targetIndex - 2), targetIndex + 3)
    .filter(meal => meal.id !== mealId).map(meal => storedProfile(meal, catalog));
  const other = allMeals.filter(meal => meal.id !== mealId).map(meal => storedProfile(meal, catalog));
  const daily = targetDay.meals.filter(meal => meal.id !== mealId).map(meal => storedProfile(meal, catalog));
  const names = new Map(), dishes = new Map(), groupCounts = Object.create(null);
  for (const item of other) {
    bump(names, item.nameKey); bump(dishes, item.dishKey);
    groupCounts[item.group] = (groupCounts[item.group] || 0) + 1;
  }
  const relaxedRules = Array.isArray(week.relaxedRules) ? [...week.relaxedRules] : [];
  candidates = preferUnseen(candidates, names, dishes, relaxedRules);
  // First prefer a genuinely different staple family from the replaced dish,
  // then avoid nearby meals where possible. These are only soft preferences.
  candidates = avoidRecent(candidates, [current], 'family', '相似主食轮换', relaxedRules);
  candidates = preferDailyGroup(candidates, daily, relaxedRules);
  candidates = preferRotation(candidates, neighbors, relaxedRules);
  const recipe = weightedPick(candidates, { ...options, groupCounts, random: options.random || Math.random }).recipe;
  return { ...week, relaxedRules, days: week.days.map(day => ({ ...day, meals: day.meals.map(meal => meal.id === mealId ? { ...meal, ...(mealType != null ? { mealType } : {}), recipeId: recipe.id, name: recipe.name, group: recipe.group, staple: recipe.staple, texture: recipe.texture, cookingMethod: recipe.cookingMethod, updatedAt: new Date().toISOString() } : { ...meal }) })), updatedAt: new Date().toISOString() };
}

export function setMealStatus(week, mealId, status) { if (!['planned','eaten','skipped'].includes(status)) throw new Error('无效餐次状态'); return { ...week, days: week.days.map(day => ({ ...day, meals: day.meals.map(meal => meal.id === mealId ? { ...meal, status, updatedAt: new Date().toISOString() } : { ...meal }) })), updatedAt: new Date().toISOString() }; }
