import{localDateKey}from'../core/dates.js';
import{buildDiaryFacts}from'../features/diary/facts.js';
import{generateCuratedDiaryDraft,buildDiaryRecordCard,combineCuratedBody,curatedDraftOrigin}from'../features/diary/curated.js';
import{generateFamilyDiary,readAiConfig,saveAiConfig}from'../features/diary/ai-client.js';
import{getDiary,listDiaries,saveDiary}from'../features/diary/repository.js';
import{esc}from'./render.js';
// R81-fix-v1
function sanitizeFamilyFacts(facts){if(!facts||typeof facts!=='object')return facts;const entries=Array.isArray(facts.entries)?facts.entries:[];const privateIds=new Set(entries.filter(e=>e?.private===true).map(e=>e.id).filter(Boolean));const next={babyId:facts.babyId,date:facts.date,babyName:facts.babyName,entries:entries.filter(e=>e?.private!==true)};if(facts.storyContext&&typeof facts.storyContext==='object'){const events=Array.isArray(facts.storyContext.events)?facts.storyContext.events.filter(ev=>ev&&typeof ev==='object'&&ev.private!==true&&!privateIds.has(ev.id)&&!privateIds.has(ev.entryId)&&!privateIds.has(ev.eventId)&&!privateIds.has(ev.sourceId)):facts.storyContext.events;next.storyContext={...facts.storyContext,events};}return next;}
function hasAiConfig(){try{return Boolean(readAiConfig());}catch{return false;}}

const styles={parent:'父母视角',baby:'宝宝第一人称',storybook:'绘本风'};
const reviewStageLabels={original:'原稿校验',recovery:'恢复阶段',final:'复审阶段',client:'本机复验'};
const quoteReviewCodes=new Set(['quote_unclosed','quote_count','quote_mismatch','quote_speaker']);
function formatAiReviewSummary(review){
  if(!review||typeof review!=='object')return '';
  const stage=reviewStageLabels[review.stage];
  if(!stage)return '';
  const parts=[stage];
  if(Array.isArray(review.sourceIds)&&review.sourceIds.length)parts.push('来源 '+review.sourceIds.join('、'));
  if(quoteReviewCodes.has(review.code)&&Number.isSafeInteger(review.expected)&&Number.isSafeInteger(review.actual)&&Number.isSafeInteger(review.final)){
    const finalText=review.outcome==='rejected'?'无终稿':`终稿 ${review.final}`;
    parts.push(`引语数 来源主线 ${review.expected} / 原稿 ${review.actual} / ${finalText}`);
  }
  if(typeof review.version==='string'&&review.version.trim())parts.push('版本 '+review.version.trim());
  if(review.outcome==='rejected')return '复盘：'+parts.join(' · ');
  if(review.outcome==='repaired')return 'AI 草稿已自动修正并通过核对（'+parts.join(' · ')+'）';
  return '';
}
const dateIsValid=value=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+'T12:00:00');
  return !Number.isNaN(date.getTime())&&localDateKey(date)===value;
};
const errorText=error=>error?.message||String(error);

// Editor state survives unrelated app renders; asynchronous results are scoped to one baby and day.
export function createDiarySession({repository,now=()=>new Date(),confirm=globalThis.confirm,notify=()=>{},read=getDiary,list=listDiaries,build=buildDiaryFacts,generate=generateCuratedDiaryDraft,generateAI=generateFamilyDiary,write=saveDiary,onChange=()=>{}}){
  let state={},epoch=0,paused=false;
  const blank=(babyId=null,date=localDateKey(now()),babyName="",birthday="")=>({babyId,babyName,birthday,date,editing:false,selectedStyle:'parent',style:'parent',title:'',body:'',facts:null,curated:null,origin:null,review:null,aiReview:null,saved:false,savedDates:[],dirty:false,busy:false,loaded:false,status:'',error:''});
  state=blank();
  function update(values,reason='draw'){Object.assign(state,values);onChange(reason)}
  const current=token=>token===epoch&&!paused;
  function canLeave(){
    if(state.busy){notify('日记正在处理，请稍候');return false}
    return !state.dirty||confirm('当前日记尚未保存，确定放弃这次修改？');
  }
  async function load(babyId,date,babyName=state.babyName,birthday=state.birthday){
    if(!babyId||!dateIsValid(date)||date>localDateKey(now()))return false;
    const token=++epoch;
    state=blank(babyId,date,babyName,birthday);
    update({busy:true,status:'正在读取本地日记…'});
    try{
      const [record,records]=await Promise.all([read(repository,{babyId,date}),list(repository,{babyId})]);
      if(!current(token))return false;
      if(record&&(record.babyId!==babyId||record.date!==date))throw new Error('日记与当前宝宝或日期不匹配');
      const savedDates=[...new Set(records.filter(item=>item.babyId===babyId&&dateIsValid(item.date)&&item.date<=localDateKey(now())).map(item=>item.date))].sort().reverse();
      const style=record&&Object.hasOwn(styles,record.style)?record.style:'parent';
      update({loaded:true,busy:false,savedDates,saved:Boolean(record),selectedStyle:style,style,title:record?.title||'',body:record?.body||'',facts:record?.facts||null,curated:record?.curated?{...record.curated}:null,origin:record?.origin||null,status:''});
      return true;
    }catch(error){if(current(token))update({busy:false,loaded:false,status:'',error:'读取日记失败：'+errorText(error)});return false}
  }
  async function setBaby(babyId,babyName,birthday=""){
    if(paused||!babyId)return false;
    if(state.babyId===babyId){if(state.babyName!==babyName||state.birthday!==birthday)update({babyName,birthday});return true}
    return load(babyId,localDateKey(now()),babyName,birthday);
  }
  async function setDate(date){
    if(paused||!dateIsValid(date)||date>localDateKey(now())){update({error:'请选择有效的今天或过去日期。'});return false}
    if(date===state.date){onChange('draw');return true}
    if(!canLeave()){onChange('draw');return false}
    return load(state.babyId,date);
  }
  function edit(field,value){
    if(paused||state.busy||!state.loaded)return;
    if(state.curated){
      if(field!=='reflection')return;
      const nextReflection=String(value??'').slice(0,300);
      if(state.curated.reflection===nextReflection)return;
      const curated={...state.curated,reflection:nextReflection};
      const body=combineCuratedBody(curated.lockedBody,nextReflection);
      update({curated,body,dirty:true,error:'',status:''},'edit');
      return;
    }
    if(!['title','body'].includes(field))return;
    if(state[field]!==value)update({[field]:value,...(state.origin==='family-ai'&&(field==='title'||field==='body')?{origin:'family-edited'}:{}),dirty:true,error:'',status:''},'edit');
  }
  function beginEdit(){if(!paused&&state.loaded&&!state.busy)update({editing:true,error:''},'editing')}
  function preview(){if(!state.busy)update({editing:false},'preview')}
  function chooseStyle(style){if(state.loaded&&!state.busy&&Object.hasOwn(styles,style))update({selectedStyle:style},'edit')}
  async function generateDraft(mode='local'){
    if(paused||state.busy||!state.loaded)return false;
    if((state.saved||state.dirty||state.body||state.title)&&!confirm('生成新草稿会替换当前编辑内容，已保存日记在再次保存前保持不变。继续吗？'))return false;
    const token=++epoch,{babyId,date,selectedStyle}=state;
    let latestAiReview=null;
    update({busy:true,error:'',review:null,aiReview:null,status:'正在整理当天真实记录…'});
    try{
      const facts=await build(repository,{babyId,date,now:now()});
      if(!current(token))return false;
      if(facts?.babyId!==babyId||facts?.date!==date||!Array.isArray(facts.entries))throw new Error('读取到不匹配的记录');
      if(mode==='ai')update({status:'等待确认后生成 AI 日记…'});
      const draft=mode==='ai'?await generateAI(facts,{style:selectedStyle,confirm,onReview:info=>{if(current(token))latestAiReview=info;}}):generate(facts,{style:selectedStyle});
      if(!current(token))return false;
      if(!draft){update({busy:false,status:'已取消 AI 生成，原稿保留。'});return false}
      if(typeof draft.title!=='string'||typeof draft.body!=='string'||draft.style!==selectedStyle)throw new Error('生成的草稿格式不正确');
      // A completed sleep ending at midnight (or a real sleep start) can be
      // represented in the timeline without a nonzero daily-summary slice.
      const storyEntries=facts.storyContext?.version===1&&Array.isArray(facts.storyContext.events)?facts.storyContext.events:facts.entries;
      const hasPublic=storyEntries.some(entry=>entry&&entry.private!==true);
      // Pass any optional comparison context through unchanged; the repository
      // validates and retains only its permitted, minimal derived evidence.
      const curated=draft.curated?{...draft.curated}:null;
      const origin=curated?null:(draft.origin==='family-ai'||draft.origin==='family-edited'?draft.origin:null);
      const nextFacts=origin==='family-ai'?sanitizeFamilyFacts(facts):facts;
      update({busy:false,editing:false,style:draft.style,title:draft.title,body:draft.body,facts:nextFacts,curated,origin,aiReview:mode==='ai'?latestAiReview:null,dirty:true,status:hasPublic?'':'这一天暂无可用于日记的记录，可点击编辑补充。'},'generated');
      return true;
    }catch(error){if(current(token))update({busy:false,error:'生成草稿失败：'+errorText(error),review:mode==='ai'?(error?.review||null):null,aiReview:mode==='ai'?latestAiReview:null,status:''},'generate-error');return false}
  }
  async function save(){
    if(paused||state.busy||!state.loaded)return false;
    const {babyId,babyName,date,title,body,style,facts,curated}=state;
    if(!title.trim()||!body.trim()){update({error:'请填写标题和正文后保存。'});return false}
    // Do not invent source facts for manually written text.
    const cleanCurated=curated?{...curated,reflection:String(curated.reflection||'').trim()}:null;
    const savedBody=cleanCurated?combineCuratedBody(cleanCurated.lockedBody,cleanCurated.reflection):body.trim();
    const input={babyId,date,title:title.trim(),body:savedBody,style,facts:facts||{babyId,date,babyName,entries:[]},...(cleanCurated?{curated:cleanCurated}:state.origin?{origin:state.origin}:{})};
    const token=++epoch;
    update({busy:true,error:'',status:'正在保存…'});
    try{
      await write(repository,input);
      if(!current(token))return false;
      update({busy:false,editing:false,saved:true,dirty:false,title:input.title,body:input.body,facts:input.facts,curated:cleanCurated,savedDates:[...new Set([date,...state.savedDates])].sort().reverse(),status:'日记已保存。'},'saved');
      return true;
    }catch(error){if(current(token))update({busy:false,error:'保存日记失败：'+errorText(error),status:'未保存，编辑内容已保留。'});return false}
  }
  function reset(){epoch++;state=blank();onChange('draw')}
  return{state:()=>({...state,savedDates:[...state.savedDates]}),shouldWarn:()=>state.dirty||state.busy,setBaby,setDate,edit,beginEdit,preview,chooseStyle,generateDraft,save,canLeave,reset,retry:()=>!state.busy&&state.babyId?load(state.babyId,state.date):false,
    pause(){paused=true;reset()},resume(){paused=false}};
}

// Summaries deliberately use only recognised, non-private evidence labels from the fact snapshot.
export function diarySummary(facts){
  const seen=new Set(),actual=[],marked=[],sleeps=[];let milk=0,milkCount=0,minutes=0,short=0;
  const numeric=/^喝奶 (\d+(?:\.\d+)?) ml$/;
  const sleepLabel=/^(?:小睡|夜间睡眠|睡眠) (\d+) 分钟$/;
  for(const item of Array.isArray(facts?.entries)?facts.entries:[]){
    if(!item||item.private===true||typeof item.id!=='string'||typeof item.label!=='string'||String(item.detail||'').includes('备注：'))continue;
    const key=item.kind+':'+item.id;if(seen.has(key))continue;seen.add(key);
    if(item.kind==='milk'&&item.id.startsWith('dailyRecords:')){
      const match=numeric.exec(item.label);if(match&&Number.isFinite(Number(match[1]))){milk+=Number(match[1]);milkCount++}
    }else if(item.kind==='sleep'&&item.id.startsWith('sleepSessions:')){
      const match=sleepLabel.exec(item.label);const start=typeof item.occurredAt==='string'&&/T/.test(item.occurredAt)?Date.parse(item.occurredAt):NaN;
      if(match&&Number.isSafeInteger(Number(match[1]))&&Number(match[1])>0){const duration=Number(match[1]);minutes+=duration;sleeps.push({start,duration,short:false})}
      else if(/^(?:小睡|夜间睡眠|睡眠) 不足 1 分钟$/.test(item.label)){short++;sleeps.push({start,duration:0,short:true})}
    }else if(item.kind==='meal'&&item.id.startsWith('weeklyMenus:')){
      if(item.label.startsWith('实际餐食记录：')&&item.label.slice(7).trim())actual.push(item.label.slice(7).trim());
      else if(item.label.startsWith('菜单已标记吃过：')&&item.label.slice(8).trim())marked.push(item.label.slice(8).trim());
    }
  }
  const cards=[];
  if(milkCount&&Number.isFinite(milk))cards.push({kind:'milk',label:'已记录奶量',value:new Intl.NumberFormat('zh-CN',{maximumFractionDigits:2}).format(milk)+' ml',detail:milkCount+' 次记录'});
  if(sleeps.length){
    // Facts use rounded minutes; if another start is within the rounding uncertainty,
    // do not claim an exact sum for possibly overlapping naps.
    const ordered=sleeps.slice().sort((a,b)=>a.start-b.start);
    let overlaps=ordered.length>1&&(ordered.some(item=>!Number.isFinite(item.start))||!Number.isSafeInteger(minutes));
    let latestEnd=-Infinity;
    for(const item of ordered){
      if(!Number.isFinite(item.start))continue;
      if(item.start<latestEnd)overlaps=true;
      latestEnd=Math.max(latestEnd,item.start+(item.short?60000:item.duration*60000+30000));
    }
    const main=minutes>=60?Math.floor(minutes/60)+' 小时'+(minutes%60?' '+minutes%60+' 分':''):minutes?minutes+' 分钟':'';
    const count=ordered.length+' 段已结束记录';
    if(overlaps)cards.push({kind:'sleep',label:'睡眠',value:ordered.length+' 段记录',detail:'时段可能重叠或时间缺失，合计待核对'});
    else if(short===ordered.length)cards.push({kind:'sleep',label:'睡眠',value:short===1?'不足 1 分钟':short+' 段短睡眠记录',detail:short===1?count:'单段不足 1 分钟，未合计时长'});
    else if(main)cards.push({kind:'sleep',label:'记录睡眠',value:main,detail:count+(short?' · 另有短睡眠未计入':'')});
  }
  const actualNames=[...new Set(actual)],markedNames=[...new Set(marked)].filter(name=>!actualNames.includes(name));
  if(actualNames.length)cards.push({kind:'meal',label:'实际辅食 / 餐食',value:actualNames.join('、'),detail:'实际餐食记录'});
  if(markedNames.length)cards.push({kind:'menu',label:'菜单勾选',value:markedNames.join('、'),detail:'标记吃过，未记录实际用餐'});
  return cards;
}
export function diaryAge(birthday,date){
  if(!dateIsValid(birthday)||!dateIsValid(date)||birthday>date)return '';
  const [y,m,d]=date.split('-').map(Number),[birthYear,birthMonth,birthDay]=birthday.split('-').map(Number);
  const anniversaryDay=Math.min(birthDay,new Date(Date.UTC(y,m,0)).getUTCDate());
  const months=(y-birthYear)*12+m-birthMonth-(d<anniversaryDay?1:0);
  if(months>0)return months+' 个月';
  const days=Math.round((Date.parse(date+'T00:00:00Z')-Date.parse(birthday+'T00:00:00Z'))/86400000);
  return Number.isFinite(days)&&days>=0?'出生第 '+(days+1)+' 天':'';
}
function pageDate(date){
  if(!dateIsValid(date))return '';
  const [year,month,day]=date.split('-').map(Number);
  const weekday=new Date(date+'T12:00:00').toLocaleDateString('zh-CN',{weekday:'long'});
  return year+' 年 '+month+' 月 '+day+' 日 · '+weekday;
}
function recordCardHtml(facts){
  if(!facts)return '';
  const card=buildDiaryRecordCard(facts);
  if(!card.items.length&&!card.comparisons.length&&!card.totals.length)return '';
  const list=card.items.length?`<ul class="diary-record-list">${card.items.map(item=>`<li><span class="diary-record-time">${esc(item.time)}</span><span>${esc(item.text)}</span></li>`).join('')}</ul>`:'';
  const totals=card.totals.length?`<div class="diary-record-section"><h4>今日汇总</h4><ul>${card.totals.map(line=>`<li>${esc(line)}</li>`).join('')}</ul></div>`:'';
  const comparisons=card.comparisons.length?`<div class="diary-record-section"><h4>可信对比</h4><ul>${card.comparisons.map(line=>`<li>${esc(line)}</li>`).join('')}</ul></div>`:'';
  return `<details id="diary-record-card" class="diary-record-card"><summary>今天的小记录</summary><div class="diary-record-content">${list}${totals}${comparisons}</div></details>`;
}
export function diaryView(state,{today=localDateKey()}={}){
  const editable=state.loaded&&!state.busy,locked=editable?'':' disabled',busy=state.busy?' disabled':'';
  const hasStory=Boolean(state.title.trim()||state.body.trim()),editing=state.editing===true,isCurated=Boolean(state.curated);
  const origin=hasStory?(state.origin==='family-ai'||state.origin==='family-edited'?state.origin:curatedDraftOrigin(state.curated)):'empty';const isFamily=origin==='family-ai'||origin==='family-edited';
  const canSave=editable&&Boolean(state.title.trim()&&state.body.trim());
  const showSave=editing||state.dirty;
  const age=diaryAge(state.birthday,state.date);
  const savedText=state.dirty?'未保存的草稿':state.saved?'已保存':'';
  const firstAction=!hasStory&&!editing?`<button id="diary-generate" type="button" class="button diary-outline"${locked}>整理今日事实</button><button id="diary-edit" class="button diary-outline" type="button"${locked}>自己写</button>`:'';
  const originBanner=editing?'':origin==='family-ai'?`<p class="diary-origin-banner" data-diary-origin="family-ai">AI生成·请核对 · 标题与正文可自由编辑。</p>`:origin==='family-edited'?`<p class="diary-origin-banner" data-diary-origin="family-edited">家长已编辑 · 标题与正文可继续修改或保存。</p>`:origin==='local'?`<p class="diary-origin-banner" data-diary-origin="local">本地事实整理（非 AI 成稿）· 仅按当天真实记录整理，未自动生成套话感想。</p>`:origin==='ai'?`<p class="diary-origin-banner" data-diary-origin="ai">旧版辅助整理 · 事实句已按当天记录锁定，感想可自由修改。</p>`:'';
  const reflectionHint=!editing&&isCurated&&!String(state.curated?.reflection||'').trim()?`<p class="diary-reflection-hint">感想留空：点击「编辑感想」写下你此刻的真实感受。</p>`:'';
  const story=editing
    ?(isCurated
      ?`<div class="diary-editor"><div class="diary-locked-preview"><p class="diary-locked-note">标题与以下事实句已由当天记录自动锁定，不可篡改；仅感想可编辑或清空。</p><h3>${esc(state.title)}</h3><div class="diary-story-body">${esc(state.curated.lockedBody)}</div></div><label for="diary-reflection">感想（可编辑或清空）</label><textarea id="diary-reflection" rows="4" maxlength="300" placeholder="写下此刻的感受、愿望，或留空…"${locked}>${esc(state.curated.reflection)}</textarea><button id="diary-reflection-clear" type="button" class="button diary-outline"${locked}>清空感想</button></div>`
      :`<div class="diary-editor"><label for="diary-entry-title">标题</label><input id="diary-entry-title" type="text" value="${esc(state.title)}" placeholder="给今天起一个名字"${locked}><label for="diary-body">正文</label><textarea id="diary-body" rows="8" placeholder="写下值得记住的小事…"${locked}>${esc(state.body)}</textarea></div>`)
    :hasStory?`${originBanner}<header class="diary-story-cover"><h3 id="diary-story-title" class="diary-story-title" tabindex="-1">${esc(state.title||'无标题')}</h3></header><div id="diary-story-body" class="diary-story-body">${esc(state.body)}</div>${reflectionHint}`
    :`<div class="diary-blank"><span class="diary-blank-mark" aria-hidden="true">✳</span><h3>每一天，都值得记下</h3><p>把日常里的小事，写成属于这一天的回忆。</p></div>`;
  const moreGenerate=hasStory||editing?`<button id="diary-generate" type="button" class="button diary-outline"${locked}>重新整理本地事实</button>`:'';
  const editAction=hasStory&&!editing?`<button id="diary-edit" type="button" class="button diary-outline"${locked}>${isCurated?'编辑感想':'编辑日记'}</button>`:editing?`<button id="diary-preview" type="button" class="button diary-outline"${locked}>预览日记</button>`:'';
  const dataCard=(isCurated||isFamily)&&state.facts?recordCardHtml(state.facts):'';
  return `<div class="diary-heading"><div><p class="eyebrow">平凡日子里的小小回忆</p><h2 id="diary-title">成长日记</h2></div><span class="diary-heading-mark" aria-hidden="true">✦</span></div>
    <div class="diary-selectors"><label for="diary-date">日期<input id="diary-date" type="date" value="${esc(state.date)}" max="${esc(today)}"${busy}></label><label for="diary-history">往期日记<select id="diary-history"${busy}${state.savedDates.length?'':' disabled'}><option value="">${state.savedDates.length?'选择往期':'暂无往期'}</option>${state.savedDates.map(date=>`<option value="${esc(date)}"${date===state.date?' selected':''}>${esc(date)}</option>`).join('')}</select></label></div>
    <article class="diary-paper${editing?' diary-paper-editing':''}" aria-label="日记书页"><header class="diary-paper-meta"><div><time datetime="${esc(state.date)}">${esc(pageDate(state.date))}</time>${age?`<span class="diary-age">${esc(age)}</span>`:''}</div><span id="diary-saved" class="diary-badge" data-diary-status="${state.dirty?'draft':state.saved?'saved':'empty'}"${savedText?'':' hidden'}>${savedText}</span></header>
    <div class="diary-story">${story}</div></article>
    <div id="diary-status" class="diary-status" role="status" aria-live="polite"${state.status?'':' hidden'}>${esc(state.status)}</div><p id="diary-error" class="dialog-error" role="alert" style="white-space:pre-line;overflow-wrap:anywhere"${state.error?'':' hidden'}>${esc(state.error)}</p>${formatAiReviewSummary(state.aiReview)?`<p id="diary-ai-review" class="diary-status" data-review-outcome="${esc(state.aiReview.outcome)}">${esc(formatAiReviewSummary(state.aiReview))}</p>`:''}
    ${state.review?`<details class="diary-tools"><summary>查看 AI 待校对稿（未通过核对）</summary><div class="diary-tools-content"><p>这不是最终日记，可能存在时间、数值、顺序或虚构内容。请对照实际记录，必要时手动编辑；原稿和已保存日记未被替换。</p><h3>${esc(state.review.title)}</h3><div class="diary-story-body">${esc(state.review.body)}</div></div></details>`:''}
    <button id="diary-retry" class="button diary-outline" type="button"${!state.loaded&&!state.busy&&state.error?'':' hidden'}>重新读取</button>
    <p id="diary-ai-hint" class="diary-ai-hint"${hasAiConfig()?' hidden':''}>未配置 AI 服务，请在「文风与更多 → AI 服务设置」中配置</p><div class="diary-actions"><button id="diary-ai" type="button" class="button diary-main"${locked}>AI 生成日记</button>${firstAction}<button id="diary-save" type="button" class="button diary-main"${showSave?'':' hidden'}${canSave?'':' disabled'}>保存日记</button>${editAction}</div>
    <details id="diary-tools" class="diary-tools"><summary>文风与更多</summary><div class="diary-tools-content"><label for="diary-style">草稿风格</label><select id="diary-style"${locked}>${Object.entries(styles).map(([key,label])=>`<option value="${key}"${key===state.selectedStyle?' selected':''}>${label}</option>`).join('')}</select>${moreGenerate}<p>本地模板沿一天的时间线、结合可用的往日记录生成草稿，不联网。默认不写入私密记录，可自行编辑。</p><details><summary>AI 服务设置</summary><label for="diary-ai-url">服务地址</label><input id="diary-ai-url" type="url" placeholder="https://…"><label for="diary-ai-token">日记访问码（非 API Key）</label><input id="diary-ai-token" type="password" autocomplete="off"><button id="diary-ai-config" type="button" class="button diary-outline"${locked}>保存到本机</button><button id="diary-ai-clear" type="button" class="button diary-outline"${locked}>清除设置</button><p id="diary-ai-status" role="status"></p><p>访问码仅保存于此设备的浏览器中，不会进入备份。请勿在共用设备保存。仅主动点击 AI 生成并确认发送内容后联网；本地模板和手动编辑保持可用。</p></details></div></details>
    ${dataCard}`;
}

export function createDiaryPanel({repository,document=globalThis.document,now=()=>new Date(),notify=()=>{},confirm=globalThis.confirm,build=buildDiaryFacts,generate=generateCuratedDiaryDraft,generateAI=generateFamilyDiary}){
  let panel=null;
  const session=createDiarySession({repository,now,notify,confirm,build,generate,generateAI,onChange:draw});
  function draw(reason){
    if(!panel)return;
    const state=session.state(),q=selector=>panel.querySelector(selector);
    if(reason==='edit'){
      const status=q('#diary-status');status.textContent=state.status;status.hidden=!state.status;
      const error=q('#diary-error');error.textContent=state.error;error.hidden=!state.error;
      const save=q('#diary-save');save.disabled=!state.loaded||state.busy||!state.title.trim()||!state.body.trim();save.hidden=!state.editing&&!state.dirty;
      const badge=q('#diary-saved');badge.textContent=state.dirty?'未保存的草稿':state.saved?'已保存':'';badge.hidden=!badge.textContent;badge.dataset.diaryStatus=state.dirty?'draft':state.saved?'saved':'empty';
      return;
    }
    const toolsOpen=q('#diary-tools')?.open;
    panel.innerHTML=diaryView(state,{today:localDateKey(now())});
    if(toolsOpen&&!['generated','saved','editing','preview'].includes(reason))q('#diary-tools').open=true;
    if(q('#diary-story-title'))q('#diary-story-title').textContent=state.title||'无标题';
    if(q('#diary-story-body'))q('#diary-story-body').textContent=state.body;
    q('#diary-date').onchange=event=>session.setDate(event.target.value);
    q('#diary-history').onchange=event=>{if(event.target.value)session.setDate(event.target.value)};
    q('#diary-style').onchange=event=>session.chooseStyle(event.target.value);
    if(q('#diary-entry-title'))q('#diary-entry-title').oninput=event=>session.edit('title',event.target.value);
    if(q('#diary-body'))q('#diary-body').oninput=event=>session.edit('body',event.target.value);
    if(q('#diary-reflection'))q('#diary-reflection').oninput=event=>session.edit('reflection',event.target.value);
    if(q('#diary-reflection-clear'))q('#diary-reflection-clear').onclick=()=>{session.edit('reflection','');const input=q('#diary-reflection');if(input)input.value=''};
    if(q('#diary-edit'))q('#diary-edit').onclick=()=>session.beginEdit();
    if(q('#diary-preview'))q('#diary-preview').onclick=()=>session.preview();
    if(reason==='editing')(q('#diary-reflection')||q('#diary-entry-title'))?.focus({preventScroll:true});
    if(reason==='generate-error'){
      const errorEl=q('#diary-error');
      if(errorEl&&!errorEl.hidden)errorEl.scrollIntoView?.({block:'center'});
    }
    q('#diary-generate').onclick=()=>session.generateDraft();
    q('#diary-ai').onclick=()=>session.generateDraft('ai');
    let aiConfig=readAiConfig();
    const updateAiStatus=()=>{
      q('#diary-ai-status').textContent=aiConfig?'已配置，访问码不显示。':'尚未配置 AI 服务。';const hintEl=q('#diary-ai-hint');if(hintEl){hintEl.hidden=Boolean(aiConfig);hintEl.textContent='未配置 AI 服务，请在「文风与更多 → AI 服务设置」中配置';}
      q('#diary-ai-token').placeholder=aiConfig?'已保存，修改地址时请重新输入':'请输入访问码';
    };
    if(aiConfig)q('#diary-ai-url').value=aiConfig.endpoint;
    updateAiStatus();
    q('#diary-ai-config').onclick=()=>{try{
      const endpoint=q('#diary-ai-url').value.trim();
      const entered=q('#diary-ai-token').value.trim();
      const token=entered||((aiConfig&&endpoint===aiConfig.endpoint)?aiConfig.token:'');
      aiConfig=saveAiConfig({endpoint,token});q('#diary-ai-token').value='';q('#diary-ai-url').value=aiConfig.endpoint;updateAiStatus();notify('AI 服务设置已保存到本机，退出后无需重填');
    }catch(error){notify(errorText(error))}};
    q('#diary-ai-clear').onclick=()=>{try{saveAiConfig(null);aiConfig=null;q('#diary-ai-url').value='';q('#diary-ai-token').value='';updateAiStatus();notify('AI 设置已清除')}catch(error){notify(errorText(error))}};
    q('#diary-save').onclick=()=>session.save();
    q('#diary-retry').onclick=()=>session.retry();
  }
  function attach(host,baby){
      if(!host||!baby?.id)return;
      const previous=session.state();
      if(previous.babyId&&previous.babyId!==baby.id&&session.shouldWarn()){
        // A different browser tab may switch the shared active-baby setting.
        // Never show an old baby’s pending draft under the new baby’s heading.
        const notice=document.createElement("section");notice.className="panel diary-panel";
        notice.innerHTML='<h2>成长日记</h2><p role="status">另一位宝宝有尚未保存或正在处理的日记。可切换回原宝宝继续，或主动放弃草稿后打开当前日记。</p><button class="button secondary" type="button">打开当前宝宝日记</button>';
        notice.querySelector("button").onclick=()=>{if(session.canLeave()){session.reset();attach(host,baby)}};
        host.replaceChildren(notice);return false;
      }
      if(!panel){panel=document.createElement('section');panel.className='panel diary-panel';panel.setAttribute('aria-labelledby','diary-title');draw('draw')}
      // Move the existing panel instead of replacing input nodes on background refresh.
      if(panel.parentNode!==host)host.replaceChildren(panel);
      return session.setBaby(baby.id,baby.name,baby.birthday||"");
  }
  return{attach,
    prepareBabySwitch(babyId){if(session.state().babyId===babyId)return true;if(!session.canLeave())return false;session.reset();return true},
    canLeave:session.canLeave,shouldWarn:session.shouldWarn,reset:session.reset,pause:session.pause,resume:session.resume
  };
}
