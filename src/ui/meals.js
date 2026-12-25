import{esc}from'./render.js';
import{localDateKey}from'../core/dates.js';
import{cleanRecipeName,mealSummary,presentMeal}from'../features/meals/presentation.js';
import{recipeShape}from'../features/meals/recipe-details.js';
import{menuRange,normalizeMenu}from'../features/meals/week-menu.js';
import{historyMenus}from'../features/meals/menu-browser.js';
import{menuMealTypesForStage,menuCandidateCatalog,isCuratedStage5Recipe}from'../features/meals/planner.js';

import{resolveMealPlan}from'../features/meals/preferences.js';

const mealTypeLabels={breakfast:'早餐',lunch:'午餐',dinner:'晚餐'};
const nutritionNameHint=name=>String(name||'').includes('高铁')?'<small class="meal-meta">原菜谱名称，营养未核对</small>':'';
const actualMealIso=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-](\d{2}):(\d{2}))$/;

function actualMealDate(value){
  if(typeof value!=='string')return null;
  const match=actualMealIso.exec(value);
  if(!match)return null;
  const[,year,month,day,hour,minute,second,fraction='',zone,offsetHour,offsetMinute]=match;
  if(zone!=='Z'&&(Number(offsetHour)>23||Number(offsetMinute)>59))return null;
  const parts=[year,month,day,hour,minute,second].map(Number),local=new Date(0);
  local.setUTCFullYear(parts[0],parts[1]-1,parts[2]);
  local.setUTCHours(parts[3],parts[4],parts[5],Number(fraction.slice(0,3).padEnd(3,'0')));
  if(local.getUTCFullYear()!==parts[0]||local.getUTCMonth()!==parts[1]-1||local.getUTCDate()!==parts[2]||local.getUTCHours()!==parts[3]||local.getUTCMinutes()!==parts[4]||local.getUTCSeconds()!==parts[5])return null;
  const date=new Date(value);
  return Number.isNaN(date.getTime())?null:date;
}

function actualMealState(meal){
  if(!Object.hasOwn(meal,'actualMeal'))return{kind:'absent'};
  const actualMeal=meal.actualMeal,isObject=actualMeal&&typeof actualMeal==='object'&&!Array.isArray(actualMeal);
  const date=isObject?actualMealDate(actualMeal.occurredAt):null,createdAt=isObject&&Object.hasOwn(actualMeal,'createdAt')?actualMealDate(actualMeal.createdAt):null;
  if(!isObject||typeof actualMeal.name!=='string'||!actualMeal.name.trim()||!date||!createdAt)return{kind:'damaged'};
  return{kind:'valid',actualMeal,date};
}

function actualMealSummary(state){
  if(state.kind==='absent')return'';
  if(state.kind==='damaged')return'<section class="actual-meal-summary" aria-label="实际进食记录"><strong class="actual-meal-title">实际进食记录已损坏</strong><span>时间未知</span></section>';
  const{actualMeal,date}=state;
  const amount=typeof actualMeal.amount==='string'&&actualMeal.amount.trim()?`<span class="actual-meal-amount">份量：${esc(actualMeal.amount)}</span>`:'';
  const note=typeof actualMeal.note==='string'&&actualMeal.note.trim()?`<span class="actual-meal-note">备注：${esc(actualMeal.note)}</span>`:'';
  const local=date.toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  return`<section class="actual-meal-summary" aria-label="实际进食记录"><strong class="actual-meal-title">实际吃了：${esc(actualMeal.name.trim())}</strong><time datetime="${esc(date.toISOString())}">${esc(local)}</time>${amount}${note}</section>`;
}

function weeklyMeal(meal,recipe,{editable=true,menuId}={}){
  const item=presentMeal(meal,recipe);
  const actualState=actualMealState(meal),ids=`data-id="${esc(meal.id)}" data-menu-id="${esc(menuId)}"`;
  const deleteActual=`<button class="danger" data-action="delete-actual-meal" ${ids}>删除实际进食</button>`;
  const actualActions=editable?(actualState.kind==='valid'?`<div class="actual-meal-actions"><button data-action="edit-actual-meal" ${ids}>编辑实际进食</button>${deleteActual}</div>`:actualState.kind==='damaged'?`<div class="actual-meal-actions">${deleteActual}</div>`:`<div class="actual-meal-actions"><button data-action="add-actual-meal" ${ids}>记录实际进食</button></div>`):'';
  const actions=editable?`<div class="button-row"><button data-action="replace-meal" data-id="${esc(meal.id)}" data-menu-id="${esc(menuId)}">换一道</button><button data-action="meal-status" data-id="${esc(meal.id)}" data-menu-id="${esc(menuId)}" data-status="${meal.status==='eaten'?'planned':'eaten'}">${meal.status==='eaten'?'恢复':'已吃'}</button><button data-action="meal-status" data-id="${esc(meal.id)}" data-menu-id="${esc(menuId)}" data-status="${meal.status==='skipped'?'planned':'skipped'}">${meal.status==='skipped'?'恢复':'跳过'}</button></div>`:'';
  return`<div class="meal-row planned-meal-row"><div class="meal-copy"><div class="meal-heading"><b>${esc(item.name)}</b><span class="meal-type">${mealTypeLabels[meal.mealType]||'餐次'}</span><span class="meal-status ${item.statusClass}">${item.status}</span></div>${nutritionNameHint(item.name)}<small class="meal-amounts">${isCuratedStage5Recipe(recipe)?'原方参考：':''}${esc(item.amounts)}</small>${item.meta?`<small class="meal-meta">${esc(item.meta)}</small>`:''}${curatedSourceSummary(recipe)}${isCuratedStage5Recipe(recipe)?recipeDetails(recipeShape(recipe),recipe):''}${actualMealSummary(actualState)}${actualActions}</div>${actions}</div>`;
}

function detailList(items,fallback){
  return items.length?`<ul>${items.map(item=>`<li>${esc(item)}</li>`).join('')}</ul>`:`<p class="recipe-detail-fallback">${esc(fallback)}</p>`;
}

function curatedSourceSummary(recipe){
  if(!isCuratedStage5Recipe(recipe))return '';
  const source=recipe.source,allergens=Array.isArray(recipe.allergens)&&recipe.allergens.length?recipe.allergens.join('、'):'未标注常见过敏原（不代表无过敏原）';
  return `<div class="recipe-source"><span class="meal-meta">原制作份数：${esc(source.portion)}（非宝宝单餐建议）</span><span class="meal-meta">过敏原提示：${esc(allergens)}</span><span class="meal-meta">参考来源：<a data-recipe-source href="${esc(source.url)}" target="_blank" rel="noopener noreferrer">${esc(source.title)}</a></span></div>`;
}
function sourceTextWithLinks(value){
  return String(value||'').split(/(https:\/\/[^\s；;，,。！？）<>"']+)/gu).map(part=>{
    if(!part.startsWith('https://'))return esc(part);
    try{
      const uri=new URL(part);if(uri.protocol!=='https:'||uri.username||uri.password)return esc(part);
      const name=uri.pathname.includes('preparing-food-safely')?'NHS 安全处理食物':uri.pathname.includes('food-and-drinks-to-avoid')?'NHS 应避免的食物':uri.pathname.includes('food-allergies')?'NHS 食物过敏参考':uri.hostname+' 补充参考';
      return `<a href="${esc(part)}" target="_blank" rel="noopener noreferrer">${esc(name)}</a>`;
    }catch{return esc(part)}
  }).join('');
}
function curatedAdaptation(recipe){
  if(!isCuratedStage5Recipe(recipe))return '';
  return `<section><h4>来源参考与适龄调整</h4><p>${sourceTextWithLinks(recipe.source.adaptation)}</p><p class="meal-meta">确认食材已耐受并核对包装配料；做熟、去刺，调整成适合宝宝的软烂大小，坐直进食并由成人看护。参考食谱不构成营养或个体安全保证。</p></section>`;
}

function recipeDetails(recipe,source){
  const allergens=recipe.allergens.length?recipe.allergens.join('、'):(isCuratedStage5Recipe(source)?'未标注常见过敏原（不代表无过敏原）':recipe.chewingLevel?'未标注常见过敏原':'过敏原信息待补充');
  const storage=typeof recipe.storage==='string'&&recipe.storage.trim()?recipe.storage.trim():'保存方式待补充';
  const freezingValue=typeof source?.freezerFriendly==='boolean'?source.freezerFriendly:(typeof source?.freezable==='boolean'?source.freezable:null);
  const freezing=freezingValue===true?'可冷冻':freezingValue===false?'不建议冷冻':'冷冻信息待补充';
  const eatingMethod=recipe.chewingLevel?(recipe.fingerFood?'适合手抓':'建议使用餐具喂食'):'进食方式待补充';
  return`<details class="recipe-details"><summary>查看完整做法与安全提示</summary><div class="recipe-detail-grid"><section><h4>配料与用量</h4>${detailList(recipe.ingredients||[],'配料用量待补充')}</section><section><h4>制作步骤</h4>${detailList(recipe.steps,'详细做法待补充')}</section><section><h4>入口尺寸</h4><p>${esc(recipe.sizeGuide||'尺寸指导待补充')}</p></section><section><h4>软硬度测试</h4><p>${esc(recipe.softnessTest||'软硬度测试待补充')}</p></section><section><h4>过敏原</h4><p>${esc(allergens)}</p></section><section><h4>替换建议</h4>${detailList(recipe.substitutions,'替换建议待补充')}</section><section><h4>适用方式</h4><p>${eatingMethod}${recipe.mealSlots.length?` · ${esc(recipe.mealSlots.join('、'))}`:' · 餐次建议待补充'}</p></section><section><h4>保存说明</h4><p>${esc(storage)}</p></section><section><h4>冷冻</h4><p>${freezing}</p></section>${curatedAdaptation(source)}</div></details>`;
}

export function recipeMatchesFilters(recipe,{stage='all',query='',chewingLevel='all',fingerFood='all'}={}){
  const shaped=recipeShape(recipe);
  const search=[cleanRecipeName(shaped.name||''),...(shaped.ingredients||[])].filter(Boolean).join(' ').toLowerCase();
  const hasFingerFood=typeof recipe?.fingerFood==='boolean';
  return(stage==='all'||shaped.stage===stage)&&(!query||search.includes(String(query).trim().toLowerCase()))&&(chewingLevel==='all'||shaped.chewingLevel===chewingLevel)&&(fingerFood==='all'||hasFingerFood&&shaped.fingerFood===(fingerFood==='yes'));
}

// Browsing groups only: preserve original recipe IDs, ingredients and stage eligibility.
// Apply every existing filter first, so a group never exposes a nonmatching variant.
export function groupRecipeVariants(recipes,filters={},preferences={}){
  const favorites=new Set(preferences.favorites||[]),disliked=preferences.disliked||[],groups=new Map();
  recipes.forEach((recipe,index)=>{
    if(!recipeMatchesFilters(recipe,filters))return;
    const shaped=recipeShape(recipe),stage=shaped.stage||'legacy';
    const name=typeof shaped.name==='string'?cleanRecipeName(shaped.name).trim():'';
    // Unnamed/damaged records must not collapse merely because their fallback headings match.
    const key=JSON.stringify(name?[stage,name]:[stage,'unnamed',index]);
    if(!groups.has(key))groups.set(key,{stage,name:name||'未命名食谱',variants:[]});
    groups.get(key).variants.push(recipe);
  });
  return [...groups.values()].map(group=>{
    const variants=group.variants;
    const favoriteIndex=variants.findIndex(recipe=>favorites.has(recipe?.id));
    const neutralIndex=variants.findIndex(recipe=>!disliked.includes(recipe?.vegetable));
    const preferredIndex=favoriteIndex>=0?favoriteIndex:neutralIndex>=0?neutralIndex:0;
    return{...group,representative:variants[preferredIndex],others:variants.filter((_,index)=>index!==preferredIndex)};
  });
}

function recipeActions(recipe,{favorites,disliked}){
  const dislikeButton=recipe.vegetable?`<button data-action="dislike-food" data-id="${esc(recipe.id)}">${disliked.includes(recipe.vegetable)?'取消不喜欢':'不喜欢'}</button>`:'';
  return`<div class="button-row wrap"><button data-action="favorite-recipe" data-id="${esc(recipe.id)}">${favorites.has(recipe.id)?'已收藏':'收藏'}</button>${dislikeButton}</div>`;
}

function recipeContent(source,options,{showAllIngredients=false}={}){
  const recipe=recipeShape(source),summary=mealSummary(recipe);
  const ingredients=showAllIngredients?(recipe.ingredients||[]).join(' · '):summary.amounts||(recipe.ingredients||[]).slice(0,2).join(' · ');
  return`<p>${isCuratedStage5Recipe(source)?'原方用料参考：':''}${esc(ingredients||'食材用量待补充')}</p><small class="meal-meta">${esc(summary.meta||'食谱摘要待补充')}</small>${curatedSourceSummary(source)}${recipeDetails(recipe,source)}${recipeActions(recipe,options)}`;
}

function recipeGroupCard(group,options){
  const {representative,others,variants,name}=group,recipe=recipeShape(representative);
  const search=[cleanRecipeName(recipe.name||''),...(recipe.ingredients||[])].filter(Boolean).join(' ').toLowerCase();
  const allDisliked=variants.every(item=>options.disliked.includes(item?.vegetable));
  const otherHtml=others.length?`<details class="recipe-details recipe-variants"><summary>其他搭配 ${others.length} 种</summary>${others.map((source,index)=>{
    const shaped=recipeShape(source),originalSuffix=typeof shaped.name==='string'?shaped.name.match(/·(搭配\d+)$/)?.[1]:null;
    const title=originalSuffix||`其他配方 ${index+1}`;
    return`<section class="recipe-variant recipe-details" data-recipe-id="${esc(shaped.id)}"><h4>${esc(title)}</h4>${recipeContent(source,options,{showAllIngredients:true})}<small class="meal-meta">配方编号 ${esc(shaped.id)}</small></section>`;
  }).join('')}</details>`:'';
  return`<article data-curated="${isCuratedStage5Recipe(representative)?'true':'false'}" data-stage="${esc(recipe.stage||'legacy')}" data-chewing-level="${esc(recipe.chewingLevel||'legacy')}" data-finger-food="${recipe.fingerFood?'yes':'no'}" data-search="${esc(search)}" data-recipe-id="${esc(recipe.id)}" class="recipe-card ${allDisliked?'is-disliked':''}"><span>${esc(recipe.stageName||'阶段信息待补充')}${isCuratedStage5Recipe(representative)?' · 精选':''}</span><h3>${esc(name)}</h3>${nutritionNameHint(name)}${recipeContent(representative,options,{showAllIngredients:others.length>0})}${otherHtml}</article>`;
}

export function mealsView({week,weeks=[],menuBrowser={},recipes=[],stage='stage4',shopping=[],preferences={},recipeBrowser={}}){
  const favorites=new Set(preferences.favorites||[]),disliked=preferences.disliked||[],byId=new Map(recipes.map(recipe=>[recipe.id,recipe]));
  const filters={stage:recipeBrowser.stage||stage,query:recipeBrowser.query||'',chewingLevel:recipeBrowser.chewingLevel||'all',fingerFood:recipeBrowser.fingerFood||'all'},limit=Math.max(1,Number(recipeBrowser.limit)||24);
  const stage5Browsing=filters.stage==='stage5',collection=recipeBrowser.collection==='legacy'?'legacy':'curated';
  const browsing=stage5Browsing?recipes.filter(recipe=>recipe.stage==='stage5'&&(collection==='legacy'?recipe.curated!==true:isCuratedStage5Recipe(recipe))):recipes;
  const matched=groupRecipeVariants(browsing,filters,preferences),shown=matched.slice(0,limit),matchingVariants=matched.reduce((count,group)=>count+group.variants.length,0),selected=(value,current)=>value===current?' selected':'';
  const eligible=menuCandidateCatalog(recipes,stage),hasBreakfast=menuMealTypesForStage(eligible,stage).includes('breakfast');
  const generationMissing=stage==='stage5'&&!eligible.length;
  let plan,planError='';try{plan=resolveMealPlan(preferences,menuMealTypesForStage(eligible,stage))}catch(error){planError=error.message}
  const planSummary=plan?`<div class="meal-plan-stats"><div><strong>${plan.milkCount}</strong><span>顿奶餐</span></div><div><strong>${plan.mealTypes.length}</strong><span>顿辅食 · ${plan.mealTypes.map(slot=>mealTypeLabels[slot]).join(' / ')}</span></div></div>`:`<p class="muted">${esc(planError)}</p>`;
  const generateLabel=preferences.mealPlan&&plan?`生成7天${plan.mealTypes.length}餐菜单`:stage==='stage5'?(hasBreakfast?'生成7天精选菜单':'生成7天精选午晚餐'):(hasBreakfast?'生成7天菜单':'生成7天午晚餐');
  const history=week?historyMenus(weeks,{babyId:week.babyId,date:week.startDate??week.days?.[0]?.date}):[...weeks].sort((a,b)=>String(b.startDate||'').localeCompare(String(a.startDate||''))),mode=menuBrowser.mode==='history'?'history':'current';
  const chosen=mode==='history'?history.find(menu=>menu.id===menuBrowser.selectedId):week,shownMenu=normalizeMenu(chosen),editable=mode==='current'||Boolean(menuBrowser.editingHistory);
  const breakfastReason='早餐暂无已标注食谱，本次仅生成午晚餐';
  const chosenFallback=Array.isArray(shownMenu?.relaxedRules)&&shownMenu.relaxedRules.includes(breakfastReason);
  const breakfastHint=generationMissing?'<p class="muted">当前阶段暂无已核对的精选食谱，请手工安排。</p>':chosenFallback?`<p class="muted">${breakfastReason}</p>`:hasBreakfast?'':'<p class="muted">早餐暂无已标注食谱</p>';
  const curatedMode=stage==='stage5'?'<p class="muted">12–24个月新菜单及换菜仅从精选食谱选择。来源参考与适龄调整不代表营养或个体安全保证。</p>':'';
  const collectionControl=stage5Browsing?`<div class="recipe-collection-row"><label for="recipe-collection">12–24个月菜谱</label><select id="recipe-collection"><option value="curated"${selected('curated',collection)}>精选食谱</option><option value="legacy"${selected('legacy',collection)}>原有配方</option></select><p class="muted">${collection==='legacy'?'原有配方保留供查阅、收藏及历史菜单；新菜单与换菜不使用原有配方。':'有来源参考的精选食谱，可展开查看份数、做法、适龄处理与过敏原。'}</p></div>`:'';
  const repeatReason='可选菜式不足，部分菜名或菜式重复';
  const menuRules=Array.isArray(shownMenu?.relaxedRules)?shownMenu.relaxedRules:[];
  const rotationLabels=[['相似主食轮换','相似主食'],['主食轮换','主食'],['同日类别轮换','同日类别']].filter(([rule])=>menuRules.includes(rule)).map(([,label])=>label);
  const menuHints=[menuRules.includes(repeatReason)?repeatReason:'',rotationLabels.length?`部分轮换偏好未满足：${rotationLabels.join('、')}`:''].filter(Boolean);
  const repeatHint=menuHints.length?`<p class="muted">${menuHints.join('；')}</p>`:'';
  let shownRangeHtml='';try{const range=menuRange(shownMenu?.startDate);shownRangeHtml=`<p class="menu-range">${esc(range.startDate)} 至 ${esc(range.endDate)}</p>`}catch{}
  const shownDays=Array.isArray(shownMenu?.days)?shownMenu.days:[];
  const today=localDateKey();
  const dateInfo=value=>{
    if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return{day:'—',weekday:'未知日期',label:'日期未知'};
    const date=new Date(value+'T12:00:00');
    if(!Number.isFinite(date.getTime())||localDateKey(date)!==value)return{day:'—',weekday:'未知日期',label:'日期未知'};
    const weekday=date.toLocaleDateString('zh-CN',{weekday:'short'});
    return{day:String(date.getDate()),weekday,label:`${date.getMonth()+1}月${date.getDate()}日 · ${weekday}`};
  };
  // Native anchors jump to the real day in the existing week list. Nothing is
  // regenerated, hidden or changed in storage when a date is selected.
  const dateNav=shownDays.length?`<nav class="menu-date-strip" aria-label="按日期跳转菜单">${shownDays.map((day,index)=>{const info=dateInfo(day?.date);return`<a class="menu-date-chip${day?.date===today?' is-today':''}" href="#menu-day-${index}" aria-label="${esc(info.label)}"${day?.date===today?' aria-current="date"':''}><span>${esc(info.weekday)}</span><strong>${esc(info.day)}</strong></a>`}).join('')}</nav>`:'';
  const weekHtml=shownDays.map((day,index)=>{const info=dateInfo(day?.date),meals=Array.isArray(day?.meals)?day.meals:[];return`<article class="day-card meal-week-card" id="menu-day-${index}" tabindex="-1"><div class="meal-day-heading"><h3>${esc(info.label)}</h3>${day?.date===today?'<span class="meal-day-today">今天</span>':''}</div>${meals.length?meals.map(meal=>meal&&typeof meal==='object'?weeklyMeal(meal,byId.get(meal.recipeId),{editable,menuId:shownMenu.id}):'<p class="muted">餐食记录已损坏。</p>').join(''):'<p class="muted">这一天暂无餐食。</p>'}</article>`}).join('')||`<div class="empty">${mode==='history'?'请选择历史菜单。':'还没有当前7天菜单。'}</div>`;
  const historyHtml=history.map(menu=>{let range;try{range=menuRange(menu.startDate)}catch{range={startDate:menu.startDate||'日期未知',endDate:'日期未知'}}return`<button data-action="select-history" data-id="${esc(menu.id)}" aria-pressed="${mode==='history'&&menu.id===menuBrowser.selectedId}">${esc(range.startDate)} 至 ${esc(range.endDate)}</button>`}).join('')||'<div class="empty">暂无历史菜单。</div>';
  const menuNav=`<div class="menu-tabs"><button data-action="menu-current" aria-pressed="${mode==='current'}">当前7天菜单</button><button data-action="menu-history" aria-pressed="${mode==='history'}">历史菜单</button></div>${shownRangeHtml}<div class="history-list" ${mode==='history'?'':'hidden'}>${historyHtml}</div>`;
  const historyEdit=mode==='history'&&shownMenu&&!menuBrowser.editingHistory?'<button class="button secondary" data-action="edit-history">修改记录</button>':'';
  const shoppingHtml=shopping.length?shopping.map(item=>`<label class="shopping-row"><input type="checkbox" data-action="toggle-shopping" data-id="${esc(item.id)}" ${item.done?'checked':''}><span>${esc(item.name)}${item.referenceOnly===true?'<small class="meal-meta"> · 用量待确认</small>':' × '+esc(item.quantity||1)}</span><button type="button" data-action="stock-shopping" data-id="${esc(item.id)}">${item.inStock?'取消库存':'家里有'}</button></label>`).join(''):'<div class="empty">生成菜单后可自动整理清单。</div>';
  const more=shown.length<matched.length?`<button class="button secondary recipe-load-more" data-action="load-more-recipes">加载更多</button>`:'';
  return`<div class="page-stack store-page meals-page"><section class="page-title store-page-header"><p class="eyebrow">辅食计划</p><h2>${mode==='history'?'历史菜单':'今天的菜单'}</h2><p class="page-tagline">每天一份，按自己的节奏。</p></section><section class="panel meal-plan-panel"><div class="section-heading"><div><p class="eyebrow">宝宝的每日节奏</p><h2>餐次设置</h2></div><button class="button secondary" data-action="meal-plan-settings">调整</button></div>${planSummary}<p class="muted">设置用于下次生成菜单，奶餐不计入辅食菜谱。</p></section><section class="panel meal-menu-panel meal-list-section"><div class="section-heading"><h2>菜单计划</h2></div>${menuNav}${dateNav}<div class="toolbar meal-menu-toolbar"><button class="button primary" data-action="generate-menu">${generateLabel}</button><button class="button secondary" data-action="build-shopping">生成买菜清单</button>${historyEdit}</div><p class="muted">排除食材是绝对规则，安全候选为空时不会强行生成。</p>${breakfastHint}${curatedMode}${repeatHint}<div class="week-grid">${weekHtml}</div></section><section class="panel shopping-panel"><div class="section-heading"><h2>买菜清单</h2><button class="text-button" data-action="add-shopping">添加</button></div>${shopping.some(item=>item.referenceOnly===true)?'<p class="muted">精选菜谱仅整理参考食材，未换算宝宝单餐或家庭购买总量，请按原制作份数核对调整。</p>':''}<div class="shopping-list">${shoppingHtml}</div></section><section class="panel recipe-library-panel"><div class="section-heading"><h2>食谱库</h2><span>显示 ${shown.length} / ${matched.length} 道菜式${matchingVariants>matched.length?` · ${matchingVariants} 个配方`:''}</span></div>${collectionControl}<p class="muted">同阶段同名菜式合并浏览，实际配料以具体食谱为准。</p><div class="recipe-filter-row"><input id="recipe-search" type="search" value="${esc(filters.query)}" placeholder="搜索菜名或食材" aria-label="搜索菜名或食材"><select id="recipe-stage" aria-label="食谱阶段"><option value="${esc(stage)}"${selected(stage,filters.stage)}>当前阶段</option><option value="all"${selected('all',filters.stage)}>全部阶段</option></select><select id="recipe-chewing-level" aria-label="咀嚼难度"><option value="all"${selected('all',filters.chewingLevel)}>全部咀嚼难度</option><option value="beginner-chewing"${selected('beginner-chewing',filters.chewingLevel)}>咀嚼入门</option><option value="advanced-chewing"${selected('advanced-chewing',filters.chewingLevel)}>咀嚼进阶</option></select><select id="recipe-finger-food" aria-label="手指食物"><option value="all"${selected('all',filters.fingerFood)}>全部进食方式</option><option value="yes"${selected('yes',filters.fingerFood)}>手指食物</option><option value="no"${selected('no',filters.fingerFood)}>非手指食物</option></select></div><div id="recipe-list" class="recipe-grid">${shown.length?shown.map(group=>recipeGroupCard(group,{favorites,disliked})).join(''):'<div class="empty">没有符合筛选条件的食谱。</div>'}</div>${more}</section></div>`;
}
