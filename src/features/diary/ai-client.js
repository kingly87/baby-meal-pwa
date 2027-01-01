import {buildAiDiaryPayload} from './writer.js';
import {buildCuratedAiRequest,buildCuratedNarrativeRequest} from './curated.js';
export const AI_CONFIG_KEY='baby-diary-ai-device-v1';
const sessionKey='baby-diary-ai-session-v1';
const NAME_MARKER='【宝宝称呼】';
const AMOUNT_TOKEN_RE=/^(?:\d+(?:\.\d+)?(?:ml|g|分钟|份|碗|勺)|无效)$/;
const TIME_TOKEN_RE=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const MAX_AMOUNT_DIFF_ITEMS=6;
const MAX_AMOUNT_TOKENS_PER_ITEM=6;
const MAX_TIME_ITEMS=6;
const SCENE_WHITELIST=new Set(['清晨的阳光','阳光正好','落在你的脸上','餐椅','摸了摸','肚子微微鼓起','咂了咂嘴','眼神里','眼神中','睡得香','第一次尝试']);
function formatTokenList(list){
  if(!list.length)return '无';
  if(list.length<=MAX_AMOUNT_TOKENS_PER_ITEM)return list.join('、');
  return list.slice(0,MAX_AMOUNT_TOKENS_PER_ITEM).join('、')+` 等共 ${list.length} 项`;
}
function formatAmountDiff(diff){
  if(!Array.isArray(diff)||!diff.length||diff.length>100)return '';
  const valid=[];
  for(const item of diff){
    if(!item||typeof item!=='object'||Array.isArray(item))return '';
    const time=item.time===null?null:(typeof item.time==='string'&&TIME_TOKEN_RE.test(item.time)?item.time:undefined);
    if(time===undefined||!Array.isArray(item.expected)||!Array.isArray(item.actual)||item.expected.length>60||item.actual.length>60)return '';
    if(!item.expected.every(x=>typeof x==='string'&&AMOUNT_TOKEN_RE.test(x))||!item.actual.every(x=>typeof x==='string'&&AMOUNT_TOKEN_RE.test(x)))return '';
    valid.push({time,expected:item.expected,actual:item.actual});
  }
  const shown=valid.slice(0,MAX_AMOUNT_DIFF_ITEMS).map(item=>{
    const label=item.time||'其他';
    return `${label} 应为 ${formatTokenList(item.expected)}（草稿为 ${formatTokenList(item.actual)}）`;
  });
  const remaining=valid.length-shown.length;
  if(remaining>0)shown.push(`另有 ${remaining} 处数量差异未展开`);
  return shown.join('\n');
}
function isSafeTimeList(list){
  return Array.isArray(list)&&list.length<=100&&list.every(x=>typeof x==='string'&&TIME_TOKEN_RE.test(x));
}
function formatTimeList(list){
  const shown=list.slice(0,MAX_TIME_ITEMS).join('、');
  const remaining=list.length-MAX_TIME_ITEMS;
  return remaining>0?`${shown}（另有 ${remaining} 个）`:shown;
}
function formatCheckDetail(error,detail){
  if(!detail||typeof detail!=='object'||Array.isArray(detail))return '';
  if(error==='time_check'){
    if(detail.kind!=='time')return '';
    if(Object.hasOwn(detail,'unparseable')){
      const map={input:'原记录中有无法解析的时间',draft:'草稿中有无法解析的时间',both:'原记录和草稿中均有无法解析的时间'};
      return Object.hasOwn(map,detail.unparseable)?map[detail.unparseable]:'';
    }
    if(!isSafeTimeList(detail.missing)||!isSafeTimeList(detail.extra))return '';
    const missing=[...new Set(detail.missing)],extra=[...new Set(detail.extra)];
    if(!missing.length&&!extra.length)return '';
    const lines=[];
    if(missing.length)lines.push('缺少时间：'+formatTimeList(missing));
    if(extra.length)lines.push('多出时间：'+formatTimeList(extra));
    return lines.join('\n');
  }
  if(error==='order_check'){
    if(detail.kind!=='order')return '';
    if(detail.reason==='swapped'){
      if(typeof detail.expectedBefore!=='string'||!TIME_TOKEN_RE.test(detail.expectedBefore)||typeof detail.expectedAfter!=='string'||!TIME_TOKEN_RE.test(detail.expectedAfter)||detail.expectedBefore===detail.expectedAfter)return '';
      return `${detail.expectedBefore} 与 ${detail.expectedAfter} 先后颠倒（应先 ${detail.expectedBefore} 后 ${detail.expectedAfter}）`;
    }
    if(detail.reason==='same_time'){
      if(typeof detail.time!=='string'||!TIME_TOKEN_RE.test(detail.time))return '';
      if(detail.after===undefined||detail.after===null||detail.after===detail.time)return `同一时间 ${detail.time} 未按序出现`;
      if(typeof detail.after!=='string'||!TIME_TOKEN_RE.test(detail.after))return '';
      return `同一时间 ${detail.time} 未在 ${detail.after} 后按序出现`;
    }
    return '';
  }
  if(error==='question_check'){
    if(detail.kind!=='question')return '';
    const max=detail.max===undefined?2:detail.max;
    if(!Number.isSafeInteger(detail.count)||!Number.isSafeInteger(max)||max<0||max>10||detail.count<=max||detail.count>1000)return '';
    return `草稿包含 ${detail.count} 个问句（最多 ${max} 个）`;
  }
  if(error==='scene_check'){
    if(detail.kind!=='scene'||!Array.isArray(detail.matched)||!detail.matched.length||detail.matched.length>20)return '';
    if(!detail.matched.every(x=>typeof x==='string'&&SCENE_WHITELIST.has(x)))return '';
    const matched=[...new Set(detail.matched)];
    return '命中未记录场景词：'+matched.join('、');
  }
  return '';
}
function applyLocalName(draft,babyName){
  const name=String(babyName||'').trim().slice(0,40)||'宝宝';
  const replace=text=>text.replaceAll(NAME_MARKER,()=>name);
  let title=replace(draft.title),body=replace(draft.body);
  if(name!=='宝宝'&&!title.includes(name)&&!body.includes(name)){
    title=title.startsWith('宝宝')?name+title.slice(2):name+' · '+title;
  }
  if(title.length>120)title=title.slice(0,120);
  if(body.length>3000)throw new Error('AI 日记字数过长，原稿保留。');
  return {title,body};
}
export function validateAiConfig(value){
  const endpoint=new URL(value?.endpoint||'');
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||endpoint.pathname!=='/api/diary')throw new Error('请输入以 /api/diary 结尾的 HTTPS 日记服务地址');
  const token=String(value?.token||'').trim();
  if(token.length<24||token.length>200)throw new Error('请输入日记服务访问码（不是百炼 API Key）');
  return {endpoint:endpoint.href,token};
}
export function readAiConfig(storage,legacy){
  try{
    storage??=globalThis.localStorage;
    const saved=storage?.getItem(AI_CONFIG_KEY);
    if(saved!==null&&saved!==undefined)return validateAiConfig(JSON.parse(saved));
  }catch{return null}
  try{return validateAiConfig(JSON.parse((legacy??globalThis.sessionStorage)?.getItem(sessionKey)))}catch{return null}
}
export function saveAiConfig(value,storage,legacy){
  storage??=globalThis.localStorage;
  legacy??=globalThis.sessionStorage;
  if(!value){storage?.removeItem(AI_CONFIG_KEY);legacy?.removeItem(sessionKey);return null}
  const config=validateAiConfig(value);
  if(!storage)throw new Error('本机存储不可用，无法保存 AI 设置。');
  storage.setItem(AI_CONFIG_KEY,JSON.stringify(config));
  legacy?.removeItem(sessionKey);
  return config;
}
export async function generateAiDiary(facts,{style,confirm=globalThis.confirm,config=readAiConfig(),fetcher=globalThis.fetch}={}){
  if(!config)throw new Error('请先在「文风与更多」配置 AI 日记服务地址和访问码。');
  const payload={...buildAiDiaryPayload(facts,{style}),localNamePlaceholder:true};
  const normalized=validateAiConfig(config);
  if(!confirm('是否将下列时间线发送给日记服务（Cloudflare）及阿里云百炼 Qwen 生成草稿？不发送完整备份、照片、生日、宝宝ID或姓名字段。宝宝称呼仅在本机替换。请检查食物名称及已选入日记的随手记文字，不要包含姓名、住址、健康等私人信息。\n服务地址：'+normalized.endpoint+'\n\n'+payload.lines.join('\n')))return null;
  let response;
  try{response=await fetcher(normalized.endpoint,{method:'POST',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/json','Authorization':'Bearer '+normalized.token},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)})}
  catch{throw new Error('AI 服务暂时无法连接，草稿未变更。')}
  if(!response.ok){
    let error,review,amountDiff,checkDetail;
    if([400,403,422,429,502,503].includes(response.status)){
      try{const result=await response.json();error=result?.error;review=result?.review;amountDiff=result?.amountDiff;checkDetail=result?.checkDetail}catch{/* Non-JSON gateway errors remain generic. */}
    }
    if(response.status===429){
      if(error==='rate_limited')throw new Error('AI 请求过于频繁，请等约一分钟后手动重试；原稿保留。');
      if(error==='quota')throw new Error('AI 生成额度已用完。');
      if(error==='provider_limit')throw new Error('AI 模型服务暂时限流，请稍后再试；原稿保留。');
      throw new Error('AI 请求暂时受限，请稍后再试或使用本地模板；原稿保留。');
    }
    if(response.status===503&&error==='rate_limit_unavailable')throw new Error('AI 服务安全检查暂不可用，请稍后再试或使用本地模板；原稿保留。');
    if(response.status===403){
      if(error==='access')throw new Error('日记访问码不正确，请检查 AI 服务设置。');
      if(error==='origin')throw new Error('当前页面未获日记服务授权。');
      if(error==='free_tier_or_access')throw new Error('Qwen 免费额度或模型授权受限，请检查百炼控制台。');
      throw new Error('AI 服务访问未授权，原稿保留。');
    }
    if(response.status===422){
      const reasons={incomplete:'模型输出未完成',format_check:'模型返回格式异常',question_check:'问句过多',scene_check:'草稿含未记录的场景',amount_check:'数量与时间线不符',time_check:'时间与时间线不符',order_check:'事件顺序与时间线不符',facts_or_style_check:'时间、数量或问句检查未通过'};
      const reason=Object.hasOwn(reasons,error)?reasons[error]:'草稿未通过检查';
      const detailText=error==='amount_check'?formatAmountDiff(amountDiff):formatCheckDetail(error,checkDetail);
      const failure=new Error(detailText?'AI '+reason+'，原稿保留。\n'+detailText:'AI '+reason+'，原稿保留。');
      if(['question_check','scene_check','amount_check','time_check','order_check'].includes(error)&&typeof review?.title==='string'&&typeof review?.body==='string'&&review.title.trim()&&review.body.trim()&&review.title.length<=120&&review.body.length<=3000){
        failure.review=applyLocalName(review,facts.babyName);
      }
      throw failure;
    }
    if(response.status===400&&error==='bad_payload')throw new Error('时间线格式或长度不符合 AI 服务要求，原稿保留。');
    if(response.status===503&&error==='quota_unavailable')throw new Error('AI 额度服务暂不可用，原稿保留。');
    if(response.status===502)throw new Error('Qwen 模型服务响应异常，原稿保留。');
    throw new Error('AI 生成失败，请稍后再试或使用本地模板。');
  }
  const draft=await response.json();
  if(!draft||typeof draft.title!=='string'||typeof draft.body!=='string'||!draft.title.trim()||!draft.body.trim()||draft.title.length>120||draft.body.length>3000)throw new Error('AI 返回格式异常，原稿保留。');
  return {...applyLocalName(draft,facts.babyName),style};
}
export async function generateCuratedAiDiary(facts,{style='parent',confirm=globalThis.confirm,config=readAiConfig(),fetcher=globalThis.fetch}={}){
  if(!config)throw new Error('请先在「文风与更多」配置 AI 日记服务地址和访问码。');
  const {payload,resolveSelection}=buildCuratedAiRequest(facts,{style});
  const normalized=validateAiConfig(config);
  if(!confirm('是否将下列时间线发送给日记服务（Cloudflare）及阿里云百炼 Qwen 进行受限选稿？仅由模型选择主线与安全感想编号，正文事实句由本机按记录锁定组合；不发送完整备份、照片、生日、宝宝ID或姓名字段。请检查食物名称及已选入日记的随手记文字，不要包含姓名、住址、健康等私人信息。\n服务地址：'+normalized.endpoint+'\n\n'+payload.lines.join('\n')))return null;
  let response;
  try{response=await fetcher(normalized.endpoint,{method:'POST',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/json','Authorization':'Bearer '+normalized.token},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)})}
  catch{throw new Error('AI 服务暂时无法连接，草稿未变更。')}
  if(!response.ok){
    let error;
    if([400,403,422,429,502,503].includes(response.status)){
      try{error=(await response.json())?.error}catch{/* Non-JSON gateway errors remain generic. */}
    }
    if(response.status===429){
      if(error==='rate_limited')throw new Error('AI 请求过于频繁，请等约一分钟后手动重试；原稿保留。');
      if(error==='quota')throw new Error('AI 生成额度已用完。');
      if(error==='provider_limit')throw new Error('AI 模型服务暂时限流，请稍后再试；原稿保留。');
      throw new Error('AI 请求暂时受限，请稍后再试或使用本地模板；原稿保留。');
    }
    if(response.status===503&&error==='rate_limit_unavailable')throw new Error('AI 服务安全检查暂不可用，请稍后再试或使用本地模板；原稿保留。');
    if(response.status===403){
      if(error==='access')throw new Error('日记访问码不正确，请检查 AI 服务设置。');
      if(error==='origin')throw new Error('当前页面未获日记服务授权。');
      if(error==='free_tier_or_access')throw new Error('Qwen 免费额度或模型授权受限，请检查百炼控制台。');
      throw new Error('AI 服务访问未授权，原稿保留。');
    }
    if(response.status===422){
      if(error==='selection_check')throw new Error('AI 未通过选稿校验，原稿保留。');
      if(error==='incomplete')throw new Error('AI 模型输出未完成，原稿保留。');
      if(error==='format_check')throw new Error('AI 模型返回格式异常，原稿保留。');
      throw new Error('AI 草稿未通过检查，原稿保留。');
    }
    if(response.status===400&&error==='bad_payload')throw new Error('时间线格式或长度不符合 AI 服务要求，原稿保留。');
    if(response.status===503&&error==='quota_unavailable')throw new Error('AI 额度服务暂不可用，原稿保留。');
    if(response.status===502)throw new Error('Qwen 模型服务响应异常，原稿保留。');
    throw new Error('AI 生成失败，请稍后再试或使用本地模板。');
  }
  const selection=await response.json();
  return resolveSelection(selection);
}

function narrativeFailure(error,detail){
  if(error==='incomplete')return 'AI 输出未完成';
  if(error==='empty_output')return 'AI 没有返回有效文本';
  if(error==='long_output')return 'AI 返回内容超过 2000 字符';
  if(error==='format_check')return 'AI 返回的内容无法解析为 JSON';
  const fields={output:'整体格式',mainId:'主线',title:'标题',opening:'开头',morning:'上午连接句',
    midday:'午间连接句',evening:'晚间连接句',ending:'结尾'};
  const reasons={object:'应返回一个 JSON 对象',missing:'缺少这个字段',extra:'包含多余字段',
    type:'应为文本',candidate:'未选用当天的候选主线',length:'超过 220 字符',
    time:'含具体时间',amount:'含具体数量',number:'含数字',sensitive:'触发敏感信息检查',
    sleep:'触发睡眠关键词检查',meal:'触发饮食关键词检查',growth:'触发成长动作或里程碑关键词检查',
    boundary:'出现了“开始”或“结束”'};
  const {field,reason}=detail||{};
  if(error!=='narrative_check'||typeof field!=='string'||typeof reason!=='string'
    ||!Object.hasOwn(fields,field)||!Object.hasOwn(reasons,reason))return 'AI 叙事检查未通过，服务端未提供具体原因';
  return 'AI 叙事检查未通过\n'+fields[field]+'：'+reasons[reason];
}

export async function generateCuratedNarrativeDiary(facts,{style='parent',confirm=globalThis.confirm,config=readAiConfig(),fetcher=globalThis.fetch}={}){
  if(!config)throw new Error('请先在「文风与更多」配置 AI 日记服务地址和访问码。');
  const {payload,resolveNarrative}=buildCuratedNarrativeRequest(facts,{style});
  const normalized=validateAiConfig(config);
  if(!confirm('是否将脱敏事实发送给日记服务及阿里云百炼 Qwen 生成自然叙事？精确时间、数量和事实句仍由本机锁定，AI 只生成连接句、开头和家长感想。不发送完整备份、照片、生日、宝宝ID或姓名字段。\n服务地址：'+normalized.endpoint+'\n\n'+payload.facts.join('\n')))return null;
  let response;
  try{response=await fetcher(normalized.endpoint,{method:'POST',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/json','Authorization':'Bearer '+normalized.token},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)})}
  catch{throw new Error('AI 服务暂时无法连接，草稿未变更。')}
  if(!response.ok){
    const {error,checkDetail}=await response.json().catch(()=>null)||{};
    if(response.status===403&&error==='access')throw new Error('日记访问码不正确，请检查 AI 服务设置。');
    if(response.status===403&&error==='origin')throw new Error('当前页面未获日记服务授权。');
    if(response.status===403)throw new Error('AI 服务访问未授权，原稿保留。');
    if(response.status===429)throw new Error('AI 模型服务暂时限流，请稍后再试；原稿保留。');
    if(response.status===422)throw new Error(narrativeFailure(error,checkDetail)+'。原稿保留。');
    throw new Error('AI 服务暂时不可用，原稿保留。');
  }
  const envelope=await response.json().catch(()=>null);
  if(envelope?.protocol!==payload.protocol)throw new Error('AI 叙事协议不匹配，原稿保留。');
  const {protocol,...selection}=envelope;
  return resolveNarrative(selection);
}

// R81 family-v1 | scope: src/features/diary/ai-client.js (append)
import {APP_VERSION} from '../../version.js';
import {extractDiaryEvidence} from './writer.js';
import {validateFamilyPayload,safeMaterial,validateFamilyStory,sanitizeFamilyDiagnostic,FAMILY_DIAGNOSTIC_LABELS} from './family.js';
const FAMILY_REVIEW_STAGES=new Set(['original','recovery','final','client']);
const FAMILY_REVIEW_OUTCOMES=new Set(['accepted','repaired','rejected']);
function sanitizeFamilyReview(raw,payload,expectedStatus){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  if(Object.keys(raw).sort().join(',')!=='actual,code,expected,final,outcome,paragraph,sourceIds,stage')return null;
  if(!FAMILY_REVIEW_STAGES.has(raw.stage)||!FAMILY_REVIEW_OUTCOMES.has(raw.outcome))return null;
  if(expectedStatus==='failure'&&raw.outcome!=='rejected')return null;
  if(expectedStatus==='success'&&raw.outcome==='rejected')return null;
  if(typeof raw.code!=='string'||(raw.code!=='ok'&&!Object.hasOwn(FAMILY_DIAGNOSTIC_LABELS,raw.code)))return null;
  if(!Number.isSafeInteger(raw.paragraph)||raw.paragraph<0||raw.paragraph>50)return null;
  if(!Array.isArray(raw.sourceIds)||raw.sourceIds.length>10)return null;
  const validIds=new Set(Array.isArray(payload?.materials)?payload.materials.map(m=>m?.id).filter(Boolean):[]);
  const sourceIds=[];
  for(const id of raw.sourceIds){
    if(typeof id!=='string'||!validIds.has(id))return null;
    if(!sourceIds.includes(id))sourceIds.push(id);
  }
  for(const key of ['expected','actual','final']){
    if(!Number.isSafeInteger(raw[key])||raw[key]<0||raw[key]>2600)return null;
  }
  return {stage:raw.stage,outcome:raw.outcome,code:raw.code,paragraph:raw.paragraph,sourceIds,expected:raw.expected,actual:raw.actual,final:raw.final};
}
function parseFamilyReviewHeader(response,payload,expectedStatus){
  try{
    const rawHeader=response?.headers?.get?.('X-Diary-Review');
    if(typeof rawHeader!=='string'||!rawHeader||rawHeader.length>2048)return null;
    return sanitizeFamilyReview(JSON.parse(rawHeader),payload,expectedStatus);
  }catch{return null}
}
function emitFamilyReview(onReview,review){
  if(typeof onReview!=='function'||!review)return;
  try{onReview({...review,version:APP_VERSION})}catch{}
}
function buildClientFailureReview(err,payload,headerReview){
  const diag=sanitizeFamilyDiagnostic(err?.diagnostic);
  const code=diag?.code&&Object.hasOwn(FAMILY_DIAGNOSTIC_LABELS,diag.code)?diag.code:'invalid_structure';
  const paragraph=diag?.scope==='paragraph'&&Number.isSafeInteger(diag.paragraph)&&diag.paragraph>=0&&diag.paragraph<=50?diag.paragraph:0;
  let sourceIds=[];
  if(diag?.code==='missing_main_content'&&Number.isSafeInteger(diag.mainIndex)){
    const mainMaterials=Array.isArray(payload?.materials)?payload.materials.filter(m=>m&&m.background!==true):[];
    const target=mainMaterials[diag.mainIndex-1];
    if(typeof target?.id==='string')sourceIds=[target.id];
  }
  return sanitizeFamilyReview({
    stage:'client',
    outcome:'rejected',
    code,
    paragraph,
    sourceIds,
    expected:headerReview?.expected??0,
    actual:headerReview?.actual??0,
    final:0
  },payload,'failure');
}
function formatFamilyDiagnosticMessage(raw,payload,{includeExcerpt=true}={}){
  const diag=sanitizeFamilyDiagnostic(raw);
  if(!diag)return '';
  const label=FAMILY_DIAGNOSTIC_LABELS[diag.code];
  if(!label)return '';
  if(diag.scope==='paragraph')return `AI 草稿第 ${diag.paragraph} 段 · ${label}（${diag.code}）。原稿保留。`;
  if(diag.scope==='title')return `AI 草稿标题 · ${label}（${diag.code}）。原稿保留。`;
  if(diag.code==='missing_main_content'&&diag.scope==='whole'&&diag.mainIndex!==undefined){
    const mainMaterials=Array.isArray(payload?.materials)?payload.materials.filter(m=>m&&m.background!==true):[];
    if(!Number.isSafeInteger(diag.mainIndex)||diag.mainIndex<1||diag.mainIndex>mainMaterials.length)return '';
    const target=mainMaterials[diag.mainIndex-1];
    const period=typeof target?.period==='string'&&target.period.trim()?target.period.trim():'当日';
    const rawText=includeExcerpt&&typeof target?.text==='string'?target.text.replace(/\s+/g,' ').trim():'';
    const excerpt=rawText.length>24?rawText.slice(0,24)+'…':rawText;
    const detail=excerpt?`（${period}：${excerpt}）`:`（${period}）`;
    return `AI 草稿全文 · ${label}（${diag.code}），遗漏第 ${diag.mainIndex} 条主线${detail}。原稿保留。`;
  }
  return `AI 草稿全文 · ${label}（${diag.code}）。原稿保留。`;
}
const FAMILY_MEAL_SLOTS={breakfast:'早餐',lunch:'午餐',dinner:'晚餐',snack:'加餐'};
const FAMILY_SLEEP_TYPES={nap:'小睡',night:'夜觉'};
function familyPeriod(time){
  if(!time)return '当日';
  const d=time instanceof Date?time:new Date(time);
  if(Number.isNaN(d.getTime()))return '当日';
  const h=d.getHours();
  if(h<5)return '凌晨';
  if(h<8)return '早上';
  if(h<11)return '上午';
  if(h<13)return '中午';
  if(h<17)return '下午';
  if(h<19)return '傍晚';
  if(h<22)return '晚上';
  return '夜里';
}
function familyTimeKey(time){
  if(!time)return '';
  const d=time instanceof Date?time:new Date(time);
  return Number.isNaN(d.getTime())?'':String(d.getTime());
}
// R81-fix-v1
function formatFamilyFallback(event,{includeMilkAmount=false,includeSleepStart=false}={}){
  if(!event||typeof event!=='object')return '';
  if(event.kind==='tooth'){const info=String(event.detail||event.label||event.tooth||event.name||'').trim();return info?`出牙：${info}`:'记录了出牙';}
  if(event.kind==='new-food'){const info=String(event.detail||event.food||event.label||event.name||'').trim();return info?`新食材：${info}`:'记录了新食材';}
  if(event.kind==='meal'){
    const rawSlot=typeof event.slot==='string'?event.slot.trim():'';
    const slot=FAMILY_MEAL_SLOTS[rawSlot]||rawSlot;
    const rawFood=Array.isArray(event.food)?event.food.map(item=>typeof item==='string'?item.trim():'').filter(Boolean).join('、'):(typeof event.food==='string'?event.food.trim():'');
    if(rawFood)return slot?slot+'吃了'+rawFood:'吃了'+rawFood;
    return slot?'吃了'+slot:'';
  }
  if(event.kind==='milk'){
    const amount=Number(event.amount??event.ml??event.volume);
    if(!Number.isFinite(amount)||amount<=0)return '';
    if(includeMilkAmount&&!event.planned&&!event.checked)return `喝了${amount}ml奶`;
    return '喝了奶';
  }
  if(event.kind==='sleepEnd'){
    const rawType=typeof event.sleepType==='string'?event.sleepType.trim():'';
    const sleepType=FAMILY_SLEEP_TYPES[rawType]||rawType;
    return sleepType?sleepType+'醒了':'睡醒了';
  }
  if(includeSleepStart&&event.kind==='sleepStart'){
    const rawType=typeof event.sleepType==='string'?event.sleepType.trim():'';
    const sleepType=FAMILY_SLEEP_TYPES[rawType]||rawType;
    return sleepType?`开始${sleepType}`:'开始睡了';
  }
  return '';
}
function familyBackgroundCategory(kind){
  if(kind==='milk')return 'milk';
  if(kind==='meal')return 'meal';
  if(kind==='sleepStart'||kind==='sleepEnd')return 'sleep';
  return 'other';
}
export function buildFamilyPayload(facts,{style='parent'}={}){
  const {events=[]}=extractDiaryEvidence(facts)||{};
  const babyName=typeof facts?.babyName==='string'?facts.babyName:'';
  const rawMoments=[];
  const rawBackgrounds=[];
  const seenMoments=new Set();
  const seenBackgrounds=new Set();
  const sleepEndStartKeys=new Set();
  for(const event of events){
    if(event?.kind==='sleepEnd'&&event.start){
      const sk=familyTimeKey(event.start);
      if(sk)sleepEndStartKeys.add(sk);
    }
  }
  const makeKey=(event,text)=>{
    const tk=familyTimeKey(event.time);
    return tk?JSON.stringify([tk,text]):(event.id?JSON.stringify(['untimed-id',event.id,text]):JSON.stringify(['untimed',event.kind||'',event.source||'',Boolean(event.planned||event.checked),text,Math.random()]));
  };
  events.forEach((event,idx)=>{
    if(!event)return;
    if(event.kind==='moment'||event.kind==='mealMoment'){
      const note=typeof event.note==='string'?event.note.trim():'';
      if(!note)return;
      const text=safeMaterial(note,babyName);
      const key=makeKey(event,text);
      if(seenMoments.has(key))return;
      seenMoments.add(key);
      rawMoments.push({idx,period:familyPeriod(event.time),text});
      return;
    }
    if(event.kind==='sleepStart'){
      const sk=familyTimeKey(event.time);
      if(sk&&sleepEndStartKeys.has(sk))return;
    }
    const brief=formatFamilyFallback(event,{includeMilkAmount:true,includeSleepStart:true});
    if(!brief)return;
    const text=safeMaterial(brief,babyName);
    const key=makeKey(event,text);
    if(seenBackgrounds.has(key))return;
    seenBackgrounds.add(key);
    rawBackgrounds.push({idx,period:familyPeriod(event.time),text,background:true,category:familyBackgroundCategory(event.kind)});
  });
  let chosen=[];
  let totalChars=0;
  if(rawMoments.length){
    for(const item of rawMoments){
      if(chosen.length>=10||totalChars+item.text.length>4500)throw new Error('家庭日记主线素材超出上限，请精简后再生成');
      chosen.push(item);
      totalChars+=item.text.length;
    }
    const pickedBg=new Set();
    const pickedCategories=new Set();
    const tryPickBg=bgIdx=>{
      if(pickedBg.has(bgIdx)||chosen.length>=10)return false;
      const item=rawBackgrounds[bgIdx];
      if(!item||totalChars+item.text.length>4500)return false;
      pickedBg.add(bgIdx);
      pickedCategories.add(item.category);
      chosen.push(item);
      totalChars+=item.text.length;
      return true;
    };
    if(rawBackgrounds.length){
      tryPickBg(0);
      if(rawBackgrounds.length>1)tryPickBg(rawBackgrounds.length-1);
      for(const cat of ['milk','meal','sleep']){
        if(pickedCategories.has(cat))continue;
        for(let i=0;i<rawBackgrounds.length;i++){
          if(rawBackgrounds[i].category===cat&&tryPickBg(i))break;
        }
      }
      for(let i=0;i<rawBackgrounds.length;i++){
        if(chosen.length>=10)break;
        tryPickBg(i);
      }
    }
    chosen.sort((a,b)=>a.idx-b.idx);
  }else{
    const seenFallback=new Set();
    for(const event of events){
      if(!event)continue;
      const brief=formatFamilyFallback(event,{includeMilkAmount:false});
      if(!brief)continue;
      const text=safeMaterial(brief,babyName);
      const key=makeKey(event,text);
      if(seenFallback.has(key))continue;
      seenFallback.add(key);
      if(chosen.length>=10||totalChars+text.length>4500)throw new Error('家庭日记主线素材超出上限，请精简后再生成');
      chosen.push({period:familyPeriod(event.time),text});
      totalChars+=text.length;
    }
  }
  if(!chosen.length)throw new Error('今天还没有可用于生成家庭日记的记录。');
  const materials=chosen.map((item,index)=>({id:'e'+(index+1),period:item.period,text:item.text,...(item.background?{background:true}:{})}));
  return validateFamilyPayload({protocol:'family-v1',style,materials});
}
export async function generateFamilyDiary(facts,{style='parent',confirm=globalThis.confirm,config=readAiConfig(),fetcher=globalThis.fetch,onReview}={}){
  if(!config)throw new Error('请先在「文风与更多」配置 AI 日记服务地址和访问码。');
  const payload=buildFamilyPayload(facts,{style});
  const normalized=validateAiConfig(config);
  const requestBody=JSON.stringify(payload);
  let mainNo=0;
  const lines=payload.materials.map((m,i)=>{
    const tag=m.background?'背景':`第 ${++mainNo} 条主线`;
    return `${i+1}. [${tag}] ${m.period}：${m.text}`;
  }).join('\n');
  if(!confirm('请确认发送以下脱敏素材生成家庭日记（family-v1）。\n服务商/地址：Cloudflare Worker / 阿里云百炼（'+normalized.endpoint+'）\n用途：生成可编辑的家庭日记。\n隐私：请确认不含姓名、住址、联系方式或私密健康信息。取消不会发送。\n\n'+lines))return null;
  let response;
  try{response=await fetcher(normalized.endpoint,{method:'POST',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/json','Authorization':'Bearer '+normalized.token},body:requestBody,signal:AbortSignal.timeout(45000)})}
  catch{throw new Error('AI 服务暂时无法连接，原稿保留。')}
  if(!response.ok){
    const {error,diagnostic,review}=await response.json().catch(()=>null)||{};
    if(response.status===400)throw new Error('日记请求内容未通过校验，原稿保留。');
    if(response.status===403&&error==='access')throw new Error('日记访问码不正确，请检查 AI 服务设置。');
    if(response.status===403&&error==='origin')throw new Error('当前页面未获日记服务授权。');
    if(response.status===403&&error==='free_tier_or_access')throw new Error('AI 模型额度或权限受限，原稿保留。');
    if(response.status===403)throw new Error('AI 服务访问未授权，原稿保留。');
    if(response.status===429&&error==='quota')throw new Error('AI 日记配额已用完，原稿保留。');
    if(response.status===429&&error==='provider_limit')throw new Error('AI 模型服务暂时限流，请稍后再试；原稿保留。');
    if(response.status===429)throw new Error('AI 服务请求过于频繁或配额已达上限，请稍后再试；原稿保留。');
    if(response.status===422&&error==='incomplete')throw new Error('AI 生成内容不完整，原稿保留。');
    if(response.status===422&&error==='invalid_json')throw new Error('AI 返回格式未通过校验，原稿保留。');
    if(response.status===422&&error==='privacy_check')throw new Error('AI 生成内容未通过隐私校验，原稿保留。');
    if(response.status===422&&error==='story_check'){
      const failureReview=parseFamilyReviewHeader(response,payload,'failure')||sanitizeFamilyReview(review,payload,'failure');
      emitFamilyReview(onReview,failureReview);
      throw new Error(formatFamilyDiagnosticMessage(diagnostic,payload,{includeExcerpt:typeof onReview!=='function'})||'AI 生成内容未通过事实校验，原稿保留。');
    }
    if(response.status===422)throw new Error('AI 生成内容未通过安全与事实校验，原稿保留。');
    throw new Error('AI 服务暂时不可用，原稿保留。');
  }
  const envelope=await response.json().catch(()=>null);
  if(!envelope||typeof envelope!=='object'||Array.isArray(envelope))throw new Error('AI 家庭日记协议不匹配，原稿保留。');
  const envelopeKeys=Object.keys(envelope).sort();
  if(envelopeKeys.length!==3||envelopeKeys[0]!=='body'||envelopeKeys[1]!=='protocol'||envelopeKeys[2]!=='title'||envelope.protocol!==payload.protocol)throw new Error('AI 家庭日记协议不匹配，原稿保留。');
  const headerReview=parseFamilyReviewHeader(response,payload,'success');
  let story;
  try{story=validateFamilyStory(payload,{title:envelope.title,body:envelope.body})}
  catch(err){
    if(err?.code==='privacy_check'||/隐私|privacy/i.test(String(err?.message||'')))throw new Error('AI 生成内容未通过隐私校验，原稿保留。');
    emitFamilyReview(onReview,buildClientFailureReview(err,payload,headerReview));
    throw new Error(formatFamilyDiagnosticMessage(err?.diagnostic,payload,{includeExcerpt:typeof onReview!=='function'})||'AI 生成内容未通过安全与事实校验，原稿保留。');
  }
  emitFamilyReview(onReview,headerReview);
  return {title:story.title,body:story.body,style:payload.style,origin:'family-ai'};
}
