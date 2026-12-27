import{esc,formatTime,formatTimelineDate}from'./render.js';
import{momentsView}from'./moments.js';
import{localDateKey}from'../core/dates.js';
import{isValidAdCount,parseDailyRecordTime}from'../features/records/records.js';

// Summarize only valid events on the requested local calendar day. Empty records
// mean zero recorded, not that a baby necessarily had no milk or bowel movement.
const digestTypes=['milk','water','stool','urine','ad'];
const digestCountTypes=new Set(['stool','urine','ad']);
const numberText=value=>Number(value).toLocaleString('zh-CN',{useGrouping:false,maximumFractionDigits:6});
export function dailyRecordDigest(records=[],today=localDateKey(),now=new Date()){
  const digest=Object.fromEntries(digestTypes.map(type=>[type,{value:0,count:0,lastAt:null}]));
  const until=now instanceof Date?now.getTime():Number.NaN;if(!Number.isFinite(until))return digest;
  for(const record of Array.isArray(records)?records:[]){
    if(!record||!Object.hasOwn(digest,record.type)||typeof record.occurredAt!=='string'||typeof record.value!=='number'||!Number.isFinite(record.value)||record.value<0)continue;
    if(digestCountTypes.has(record.type)&&(!Number.isInteger(record.value)||record.value<=0))continue;
    let when;
    if(record.type==='ad'){
      if(!isValidAdCount(record.value)||record.unit!=='次'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(record.occurredAt))continue;
      try{when=parseDailyRecordTime(record.occurredAt)}catch{continue}
    }else when=new Date(record.occurredAt);
    if(!Number.isFinite(when.getTime())||when.getTime()>until||localDateKey(when)!==today)continue;
    const metric=digest[record.type];metric.value+=record.value;metric.count++;
    if(!metric.lastAt||when.getTime()>new Date(metric.lastAt).getTime())metric.lastAt=when.toISOString();
  }
  return digest;
}
const digestLabels={milk:'今日奶量',water:'今日喝水',stool:'今日便便',urine:'今日尿尿',ad:'今日 AD 记录'};
export function dailyDigestMarkup(digest,type,{unavailable=false,label=digestLabels[type]}={}){
  const data=digest?.[type]||{value:0,count:0,lastAt:null},value=unavailable?'暂不可用':numberText(data.value),unit=digestCountTypes.has(type)?'次':'ml';
  const note=unavailable?'记录读取失败':data.lastAt?('上次 '+formatTime(data.lastAt)):'今日暂无记录';
  return`<div class="store-stat"><span class="store-stat-label label">${esc(label)}</span><strong class="store-stat-value">${esc(value)}${unavailable?'':`<small class="store-stat-unit"> ${unit}</small>`}</strong><small class="store-stat-note">${esc(note)}</small></div>`;
}
function quickButton(type,label,{secondary=false,route=false,aria=label}={}){
  return`<button class="store-quick${secondary?' store-quick-secondary':''}" ${route?'data-route-link':'data-quick'}="${type}" aria-label="${esc(aria)}"><span class="quick-symbol" aria-hidden="true">+</span><span>${esc(label)}</span></button>`;
}

export function todayView({baby={name:'宝宝'},primary,next,sleepMinutes=0,sleepUnavailable=false,timeline=[],moments=[],records=[],recordsUnavailable=false,today=localDateKey(),now=new Date()}={}) {
  const task=primary,state=task?.status==='overdue'?'已逾期':task?.status==='current'?'正在进行':task?'下一项计划':'今天暂时没有安排';
  const taskTime=task?.plannedAt&&Number.isFinite(new Date(task.plannedAt).getTime())?formatTime(task.plannedAt):'时间待确认';
  const nextTime=next?.plannedAt&&Number.isFinite(new Date(next.plannedAt).getTime())?formatTime(next.plannedAt):'时间待确认';
  const actions=task?`<div class="hero-actions story-actions"><button class="button primary-inverse" data-action="complete-task" data-id="${esc(task.id)}">完成</button><button class="button ghost-inverse" data-action="task-more" data-id="${esc(task.id)}">更多操作</button></div>`:'';
  const sleepValue=sleepUnavailable?'暂不可用':`${(sleepMinutes/60).toFixed(1)} 小时`,sleepNote=sleepUnavailable?'睡眠记录读取失败':'含进行中的睡眠（截至当前）',digest=dailyRecordDigest(records,today,now);
  const primaryQuick=[['milk','喝奶'],['meals','实际进食'],['water','喝水'],['stool','记录便便'],['ad','记录 AD'],['sleep','补记睡眠']].map(([type,label])=>quickButton(type,label,{route:type==='meals'})).join('');
  const secondaryQuick=[['urine','记录尿尿'],['new-food','新食材'],['reminder','提醒事项']].map(([type,label])=>quickButton(type,label,{secondary:true})).join('');
  return`<div class="page-stack store-page today-page">
    ${momentsView({moments,babyId:baby.id,today,section:'entry'})}
    <section id="current-task-card" class="hero-card store-story-card ${task?.type==='sleep'?'hero-sleep':''}">
      <div class="story-cover"><div class="story-kicker card-kicker"><span>${esc(state)}</span></div><div class="story-copy"><h2>${esc(task?.title||`${baby.name}的轻松一天`)}</h2>${task?`<strong class="story-time">${esc(taskTime)}</strong><p>按实际节奏调整这项计划。</p>`:'<p>从下方记录生活，或在“我的”设置作息模板。</p>'}</div></div>
      ${actions}
      <div id="next-task-card" class="next-task-card"><div><span class="label">下一个事项</span><strong>${esc(next?.title||'暂无')}</strong><small>${next?esc(nextTime):'享受当下'}</small></div><button class="text-button" data-route-link="meals">看今日菜单 →</button></div>
    </section>
    <section class="store-digest"><div class="section-heading"><h2>今日记录</h2><button class="text-button" data-route-link="records">全部记录 →</button></div>
      <div class="store-stat-grid">
        <div id="sleep-summary" class="store-stat"><span class="store-stat-label label">今日睡眠</span><strong class="store-stat-value">${esc(sleepValue)}</strong><small class="store-stat-note">${esc(sleepNote)}</small></div>
        ${dailyDigestMarkup(digest,'milk',{unavailable:recordsUnavailable})}${dailyDigestMarkup(digest,'stool',{unavailable:recordsUnavailable})}${dailyDigestMarkup(digest,'ad',{unavailable:recordsUnavailable})}
      </div><p class="today-secondary-stats">${recordsUnavailable?'今日喝水暂不可用 · 尿尿暂不可用':`今日喝水 ${esc(numberText(digest.water.value))} ml · 尿尿 ${esc(numberText(digest.urine.value))} 次`}</p>
    </section>
    <section id="quick-actions" class="panel store-action-panel"><div class="section-heading"><h2>快捷记录</h2><button class="text-button" data-route-link="records">更多 →</button></div><div class="quick-grid store-quick-grid">${primaryQuick}</div><div class="quick-grid store-quick-grid record-secondary-grid">${secondaryQuick}</div></section>
    ${momentsView({moments,babyId:baby.id,today,section:'records'})}
    <section id="today-timeline" class="panel store-timeline-card"><div class="section-heading"><h2>成长时间线</h2><button class="text-button" data-route-link="growth">查看全部</button></div><div class="timeline">${timeline.length?timeline.slice(0,6).map(item=>`<article><time>${esc(formatTimelineDate(item.date))}</time><p>${esc(item.title)}</p></article>`).join(''):'<div class="empty">还没有记录，从今天的第一条开始吧。</div>'}</div></section>
  </div>`;
}
