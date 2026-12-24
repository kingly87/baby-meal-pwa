import { recipes as baseRecipes } from './recipes-base.js';
import { buildStage4RecipesV2 } from './stage4-recipes-v2.js';
import { curatedAsian } from './curated-stage5-asian.js';
import { curatedBreakfast } from './curated-stage5-breakfast.js';
import { curatedMain } from './curated-stage5-main.js';

const legacyStage4=baseRecipes.filter(recipe=>recipe.stage==='stage4');

export const legacyRecipes=[
  ...baseRecipes.filter(recipe=>recipe.stage!=='stage4'),
  ...buildStage4RecipesV2(legacyStage4)
].sort((left,right)=>{
  const leftId=typeof left.id==='number'?left.id:Number.MAX_SAFE_INTEGER;
  const rightId=typeof right.id==='number'?right.id:Number.MAX_SAFE_INTEGER;
  return leftId-rightId;
});

// Existing catalog objects/IDs and order remain unchanged; new reviewed entries are appended.
export const curatedStage5Recipes=[...curatedAsian,...curatedBreakfast,...curatedMain];
export const recipes=[...legacyRecipes,...curatedStage5Recipes];
