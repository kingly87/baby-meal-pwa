function ingredientName(value) { return value.replace(/\s+\d.*$/u, '').replace(/\s+适量.*$/u, '').trim(); }
// Curated recipes use source batch quantities. Extract a reference ingredient
// name when a quantity is clearly delimited, but never turn source amounts
// or meal occurrences into a shopping total.
function curatedIngredientName(value){
  return value.split(/\s+(?=约?\d|适量|少量|少许|半|[一二三四五六七八九十两][个只块片碗杯匙份根条砖斤两])/u)[0].trim();
}
export function buildShoppingList(week, catalog, createId = () => crypto.randomUUID()) {
  const recipes = new Map(catalog.map(recipe => [recipe.id, recipe]));
  const counts = new Map();
  for (const meal of week.days.flatMap(day => day.meals).filter(meal => meal.status !== 'skipped')) {
    const recipe=recipes.get(meal.recipeId);
    const referenceOnly=recipe?.curated===true&&recipe?.stage==='stage5';
    for (const raw of recipe?.ingredients || []) {
      if(typeof raw!=='string')continue;
      const name=referenceOnly?curatedIngredientName(raw):ingredientName(raw);
      if(!name)continue;
      const previous=counts.get(name)||{quantity:0,referenceOnly:false};
      counts.set(name,{quantity:previous.quantity+(referenceOnly?0:1),referenceOnly:previous.referenceOnly||referenceOnly});
    }
  }
  return [...counts].map(([name,item]) => ({ id: createId(), babyId: week.babyId, name, quantity:item.referenceOnly?null:item.quantity,...(item.referenceOnly?{referenceOnly:true}:{}),done:false,inStock:false,custom:false,createdAt: new Date().toISOString(),updatedAt: new Date().toISOString() }));
}
