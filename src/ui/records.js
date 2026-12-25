import{esc,formatTimelineDate}from'./render.js';
import{dailyRecordDigest,dailyDigestMarkup}from'./today.js';
import{localDateKey}from'../core/dates.js';
const labels={milk:'奶量',water:'喝水',stool:'便便',urine:'尿尿',ad:'吃 AD'};
const historyTypeRank={record:0,sleep:1,observation:2,reminder:3};
function historyTime(value){
  if(typeof value!=='string'||!value.trim())return Number.NaN;
  const normalized=value.trim(),dateOnly=/^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  if(dateOnly){
    const year=Number(dateOnly[1]),month=Number(dateOnly[2]),day=Number(dateOnly[3]);
    const parsed=new Date(0);
    parsed.setFullYear(year,month-1,day);
    parsed.setHours(0,0,0,0);
    if(parsed.getFullYear()!==year||parsed.getMonth()!==month-1||parsed.getDate()!==day)return Number.NaN;
    return parsed.getTime();
  }
  const parsed=Date.parse(normalized);
  return Number.isFinite(parsed)?parsed:Number.NaN;
}
function historyItem(type,id,time,html){return{sortTime:historyTime(time),typeRank:historyTypeRank[type],id:String(id??''),html}}
function compareHistoryItems(left,right){
  const leftValid=Number.isFinite(left.sortTime),rightValid=Number.isFinite(right.sortTime);
  if(leftValid!==rightValid)return leftValid?-1:1;
  if(leftValid&&left.sortTime!==right.sortTime)return right.sortTime-left.sortTime;
  if(left.typeRank!==right.typeRank)return left.typeRank-right.typeRank;
  return left.id<right.id?-1:left.id>right.id?1:0;
}
export function recordsView({records=[],sleeps=[],observations=[],reminders=[],dataError='',recordsUnavailable=Boolean(dataError),sleepUnavailable=false,today=localDateKey(),now=new Date()}={}) {
  const rows=records.map(item=>historyItem('record',item.id,item.occurredAt,`<article class="meal-row record-row"><div><b>${labels[item.type]||esc(item.type)} · ${esc(item.value)}${['stool','urine','ad'].includes(item.type)?' 次':''}</b><small>${esc(formatTimelineDate(item.occurredAt))}</small></div><div class="button-row"><button data-action="edit-record" data-id="${esc(item.id)}">编辑</button><button data-action="delete-record" data-id="${esc(item.id)}">删除</button></div></article>`));
  const sleepRows=sleeps.filter(item=>item.endAt).map(item=>historyItem('sleep',item.id,item.startAt,`<article class="meal-row record-row"><div><b>${esc(item.type==='night'?'夜间睡眠':item.type==='nap'?'午间小睡':'睡眠记录')} · ${esc(item.durationMinutes)} 分钟</b><small>${esc(formatTimelineDate(item.startAt))}</small></div><div class="button-row"><button data-action="edit-sleep" data-id="${esc(item.id)}">编辑</button><button data-action="delete-sleep" data-id="${esc(item.id)}">删除</button></div></article>`));
  const foodRows=observations.map(item=>historyItem('observation',item.id,item.date,`<article class="meal-row record-row"><div><b>新食物 · ${esc(item.name)}</b><small>观察至 ${esc(item.observeUntil)} · 已记 ${item.reactions?.length||0} 天</small></div><div class="button-row"><button data-action="add-reaction" data-id="${esc(item.id)}">记录反应</button><button data-action="delete-observation" data-id="${esc(item.id)}">删除</button></div></article>`));
  const reminderRows=reminders.map(item=>historyItem('reminder',item.id,item.dueDate,`<article class="meal-row record-row"><div><b>${esc(item.title)}</b><small>${esc(item.dueDate)} · ${item.completedAt?'已完成':'待提醒'}</small></div><div class="button-row">${item.completedAt?'':`<button data-action="complete-reminder" data-id="${esc(item.id)}">完成</button>`}<button data-action="delete-reminder" data-id="${esc(item.id)}">删除</button></div></article>`));
  const active=sleeps.find(item=>!item.endAt),history=[...rows,...sleepRows,...foodRows,...reminderRows].sort(compareHistoryItems).map(item=>item.html).join(''),errorStatus=dataError?`<p class="empty" role="status">${esc(dataError)}</p>`:'';
  const startTime=active?new Date(active.startAt).getTime():Number.NaN,activeMinutes=Number.isFinite(startTime)?Math.max(0,Math.floor((now.getTime()-startTime)/60000)):0,sleepStatus=sleepUnavailable?'暂不可用':active?(activeMinutes?`已睡 ${activeMinutes} 分钟`:'正在睡眠'):'尚未开始';
  const sleepAction=active?`<button class="sleep-main-action" data-action="sleep-end" data-id="${esc(active.id)}" ${sleepUnavailable?'disabled':''}>结束睡眠</button>`:`<button class="sleep-main-action" data-action="sleep-start" ${sleepUnavailable?'disabled':''}>开始睡眠</button>`;
  const digest=dailyRecordDigest(records,today,now),quick=(type,label,secondary=false,route=false)=>`<button class="store-quick feature-card${secondary?' store-quick-secondary':''}" ${route?'data-route-link':'data-record'}="${type}" aria-label="${esc(label)}"><span class="quick-symbol" aria-hidden="true">+</span><b>${esc(label)}</b></button>`;
  const primary=[['milk','喝奶'],['water','喝水'],['stool','记录便便'],['ad','记录 AD'],['meals','实际进食']].map(([type,label])=>quick(type,label,false,type==='meals')).join('');
  const secondary=[['urine','记录尿尿'],['new-food','新食材'],['reminder','提醒']].map(([type,label])=>quick(type,label,true)).join('');
  return`<div class="page-stack store-page records-page">
    <section class="page-title store-page-header"><p class="eyebrow">随手记下今天</p><h2>日常记录</h2><p class="page-tagline">把今天做过的事留在这里。</p></section>
    <div class="store-stat-grid records-overview">${dailyDigestMarkup(digest,'milk',{unavailable:recordsUnavailable})}${dailyDigestMarkup(digest,'water',{unavailable:recordsUnavailable})}${dailyDigestMarkup(digest,'stool',{unavailable:recordsUnavailable})}${dailyDigestMarkup(digest,'ad',{unavailable:recordsUnavailable})}</div>
    <section class="panel store-action-panel"><div class="section-heading"><h2>添加记录</h2><span>按实际发生时间</span></div><div class="record-feature-grid store-quick-grid">${primary}</div><div class="record-secondary-grid store-quick-grid">${secondary}</div></section>
    <section class="panel sleep-card"><div class="section-heading"><h2>睡眠计时</h2><span class="sleep-status">${esc(sleepStatus)}</span></div><p class="store-card-description">${sleepUnavailable?'睡眠记录读取失败，请稍后重试。':'夜间与午睡分别记录。'}</p><div class="sleep-controls">${sleepAction}<button class="sleep-secondary-action text-button" data-record="sleep">补记睡眠</button></div></section>
    <section id="record-editor" class="panel record-history-card"><div class="section-heading"><h2>最近记录与提醒</h2><span>编辑 / 删除</span></div>${errorStatus||(history||'<p class="muted">还没有记录。</p>')}</section>
  </div>`;
}
