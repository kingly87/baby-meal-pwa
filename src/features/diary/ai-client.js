import {buildAiDiaryPayload} from './writer.js';
export const AI_CONFIG_KEY='baby-diary-ai-device-v1';
const sessionKey='baby-diary-ai-session-v1';
const NAME_MARKER='【宝宝称呼】';
const AMOUNT_TOKEN_RE=/^(?:\d+(?:\.\d+)?(?:ml|g|分钟|份|碗|勺)|无效)$/;
const TIME_TOKEN_RE=/^\d{2}:\d{2}$/;
function formatAmountDiff(diff){
  if(!Array.isArray(diff)||!diff.length||diff.length>20)return '';
  const parts=[];
  for(const item of diff){
    if(!item||typeof item!=='object'||Array.isArray(item))return '';
    const time=item.time===null?null:(typeof item.time==='string'&&TIME_TOKEN_RE.test(item.time)?item.time:undefined);
    if(time===undefined||!Array.isArray(item.expected)||!Array.isArray(item.actual)||item.expected.length>10||item.actual.length>10)return '';
    if(!item.expected.every(x=>typeof x==='string'&&AMOUNT_TOKEN_RE.test(x))||!item.actual.every(x=>typeof x==='string'&&AMOUNT_TOKEN_RE.test(x)))return '';
    const label=time||'其他';
    const expected=item.expected.length?item.expected.join('、'):'无';
    const actual=item.actual.length?item.actual.join('、'):'无';
    parts.push(`${label} 应为 ${expected}（草稿为 ${actual}）`);
  }
  return parts.join('；');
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
    let error,review,amountDiff;
    if([400,403,422,429,502,503].includes(response.status)){
      try{const result=await response.json();error=result?.error;review=result?.review;amountDiff=result?.amountDiff}catch{/* Non-JSON gateway errors remain generic. */}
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
      const diffText=error==='amount_check'?formatAmountDiff(amountDiff):'';
      const failure=new Error(diffText?'AI '+reason+'：'+diffText+'；原稿保留。':'AI '+reason+'，原稿保留。');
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
