export function isExcluded(recipe, excluded = []) {
  return excluded.some(food => recipe.group === food || recipe.protein === food || recipe.ingredients.some(item => item.includes(food)));
}

export function recipeWeight(recipe, { favorites = [], disliked = [], groupCounts = {} } = {}) {
  let weight = 4;
  if (favorites.includes(recipe.id)) weight += 6;
  if (disliked.some(food => recipe.name.includes(food) || recipe.ingredients.some(item => item.includes(food)))) weight = 1;
  weight = Math.max(1, weight - (groupCounts[recipe.group] || 0));
  return weight;
}

export function resolveRecipeId(rawId,catalog=[]){
  return catalog.find(recipe=>String(recipe.id)===String(rawId))?.id;
}

export function toggleRecipeFavorite(preferences={},rawId,catalog=[]){
  const id=resolveRecipeId(rawId,catalog);
  if(id===undefined)throw new Error('找不到食谱');
  const favorites=new Set(preferences.favorites||[]);
  favorites.has(id)?favorites.delete(id):favorites.add(id);
  return{...preferences,favorites:[...favorites]};
}

export function toggleRecipeDislike(preferences={},rawId,catalog=[]){
  const id=resolveRecipeId(rawId,catalog),recipe=catalog.find(item=>item.id===id),food=recipe?.vegetable;
  if(id===undefined||typeof food!=='string'||!food.trim())throw new Error('食谱缺少可标记的蔬菜');
  const disliked=new Set(preferences.disliked||[]);
  disliked.has(food)?disliked.delete(food):disliked.add(food);
  return{...preferences,disliked:[...disliked]};
}

export async function persistRecipePreference(repository,babyId,rawId,catalog,action,updatedAt=new Date().toISOString()){
  const current=await repository.get('foodPreferences',babyId)||{id:babyId,babyId,excluded:[],disliked:[],favorites:[]};
  const next=action==='favorite'?toggleRecipeFavorite(current,rawId,catalog):action==='dislike'?toggleRecipeDislike(current,rawId,catalog):null;
  if(!next)throw new Error('不支持的食谱偏好操作');
  return repository.put('foodPreferences',{...next,updatedAt});
}



export const MEAL_SLOTS=['breakfast','lunch','dinner'];
export function validateMealPlan(plan){
  if(!plan||typeof plan!=='object'||!Number.isInteger(plan.milkCount)||plan.milkCount<0||plan.milkCount>12||!Array.isArray(plan.mealTypes)||!plan.mealTypes.length||plan.mealTypes.some(slot=>!MEAL_SLOTS.includes(slot))||new Set(plan.mealTypes).size!==plan.mealTypes.length)throw new Error('请选择至少一顿辅食，奶餐次数须为 0–12 的整数');
  return {milkCount:plan.milkCount,mealTypes:MEAL_SLOTS.filter(slot=>plan.mealTypes.includes(slot))};
}
export function resolveMealPlan(preferences={},supported=MEAL_SLOTS){
  const plan=validateMealPlan(preferences.mealPlan??{milkCount:2,mealTypes:supported});
  if(plan.mealTypes.some(slot=>!supported.includes(slot)))throw new Error('当前阶段不支持已选餐次，请先调整餐次设置');
  return plan;
}
export function isValidMealPlan(plan){try{validateMealPlan(plan);return true}catch{return false}}
