import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMealPlan,resolveMealPlan } from '../src/features/meals/preferences.js';
import { generateCurrentMenu } from '../src/app.js';
import { recipes } from '../data/recipes.js';
import { MemoryRepository } from '../src/db.js';
import { createBackup,previewBackup } from '../src/features/backup/backup.js';
import { mealsView } from '../src/ui/meals.js';
const plan={milkCount:2,mealTypes:['lunch','dinner']};
test('meal plan is canonical and rejects invalid counts, duplicate or unsupported slots',()=>{
 assert.deepEqual(validateMealPlan({milkCount:2,mealTypes:['dinner','lunch']}),plan);
 for(const bad of [{milkCount:-1,mealTypes:['lunch']},{milkCount:1.5,mealTypes:['lunch']},{milkCount:13,mealTypes:['lunch']},{milkCount:2,mealTypes:[]},{milkCount:2,mealTypes:['lunch','lunch']},{milkCount:2,mealTypes:['snack']}])assert.throws(()=>validateMealPlan(bad));
 assert.deepEqual(resolveMealPlan({},['lunch','dinner']),plan);
 assert.throws(()=>resolveMealPlan({mealPlan:{milkCount:2,mealTypes:['breakfast']}},['lunch','dinner']));
});
test('per-baby plan generates selected slots for all seven days without adding milk or editing another baby',async()=>{
 const repository=new MemoryRepository();let i=0;
 const week=await generateCurrentMenu({repository,weeks:[],baby:{id:'b1',stage:'stage5'},recipes,date:'2026-12-25',preferences:{mealPlan:plan},createId:()=>`m${++i}`});
 assert.equal(week.days.length,7);assert.equal(week.days.flatMap(d=>d.meals).length,14);
 for(const day of week.days)assert.deepEqual(day.meals.map(m=>m.mealType),plan.mealTypes);
 assert.ok(!week.relaxedRules.includes('早餐暂无已标注食谱，本次仅生成午晚餐'));
 assert.equal((await repository.list('weeklyMenus',{babyId:'b2'})).length,0);
 const one=await generateCurrentMenu({repository,weeks:[],baby:{id:'b2',stage:'stage5'},recipes,date:'2026-12-25',preferences:{mealPlan:{milkCount:3,mealTypes:['dinner']}},createId:()=>`m${++i}`});
 assert.ok(one.days.every(day=>day.meals.length===1&&day.meals[0].mealType==='dinner'));
});
test('new meal plans survive backup validation while malformed ones are rejected',async()=>{
 const repository=new MemoryRepository();await repository.put('babies',{id:'b1',name:'Synthetic'});
 await repository.put('foodPreferences',{id:'b1',babyId:'b1',excluded:[],disliked:[],favorites:[],mealPlan:plan});
 const backup=await createBackup(repository);assert.equal(previewBackup(JSON.stringify(backup)).babyCount,1);
 backup.data.foodPreferences[0].mealPlan.milkCount=-1;assert.throws(()=>previewBackup(JSON.stringify(backup)));
 delete backup.data.foodPreferences[0].mealPlan;assert.equal(previewBackup(JSON.stringify(backup)).babyCount,1);
});
test('meals page exposes saved per-day plan and settings; unsupported plan can be corrected',()=>{
 const html=mealsView({recipes,stage:'stage5',preferences:{mealPlan:plan}});
 assert.match(html,/data-action="meal-plan-settings"/);assert.match(html,/生成7天2餐菜单/);assert.match(html,/午餐 \/ 晚餐/);
 const unsupported=mealsView({recipes,stage:'stage1',preferences:{mealPlan:{milkCount:2,mealTypes:['breakfast']}}});assert.match(unsupported,/请先调整餐次设置/);
});
