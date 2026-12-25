import {buildAiDiaryPayload} from './writer.js';
const storageKey='baby-diary-ai-session-v1';
export function validateAiConfig(value){
  const endpoint=new URL(value?.endpoint||'');
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash||endpoint.pathname!=='/api/diary')throw new Error('请输入以 /api/diary 结尾的 HTTPS 日记服务地址');
  const token=String(value?.token||'').trim();
  if(token.length<24||token.length>200)throw new Error('请输入日记服务访问码（不是百炼 API Key）');
  return {endpoint:endpoint.href,token};
}
export function readAiConfig(storage=globalThis.sessionStorage){
  try{return validateAiConfig(JSON.parse(storage.getItem(storageKey)))}catch{return null}
}
export function saveAiConfig(value,storage=globalThis.sessionStorage){
  if(!value){storage.removeItem(storageKey);return null}
  const config=validateAiConfig(value);storage.setItem(storageKey,JSON.stringify(config));return config;
}
export async function generateAiDiary(facts,{style,confirm=globalThis.confirm,config=readAiConfig(),fetcher=globalThis.fetch}={}){
  if(!config)throw new Error('请先在「文风与更多」配置 AI 日记服务地址和访问码。');
  const payload=buildAiDiaryPayload(facts,{style});
  const normalized=validateAiConfig(config);
  if(!confirm('是否将下列时间线发送给日记服务（Cloudflare）及阿里云百炼 Qwen 生成草稿？不发送完整备份、照片、生日、宝宝ID或姓名字段。请检查食物名称中没有私人信息。\n服务地址：'+normalized.endpoint+'\n\n'+payload.lines.join('\n')))return null;
  let response;
  try{response=await fetcher(normalized.endpoint,{method:'POST',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/json','Authorization':'Bearer '+normalized.token},body:JSON.stringify(payload),signal:AbortSignal.timeout(45000)})}
  catch{throw new Error('AI 服务暂时无法连接，草稿未变更。')}
  if(!response.ok){
    let error;
    if(response.status===429||response.status===503){
      try{error=(await response.json())?.error}catch{/* Non-JSON gateway errors remain generic. */}
    }
    if(response.status===429){
      if(error==='rate_limited')throw new Error('AI 请求过于频繁，请等约一分钟后手动重试；原稿保留。');
      if(error==='quota')throw new Error('AI 生成额度已用完。');
      if(error==='provider_limit')throw new Error('AI 模型服务暂时限流，请稍后再试；原稿保留。');
      throw new Error('AI 请求暂时受限，请稍后再试或使用本地模板；原稿保留。');
    }
    if(response.status===503&&error==='rate_limit_unavailable')throw new Error('AI 服务安全检查暂不可用，请稍后再试或使用本地模板；原稿保留。');
    throw new Error(response.status===403?'免费额度已用完或访问未授权。':response.status===422?'AI 草稿未通过时间、数量或问句检查，原稿保留。':'AI 生成失败，请稍后再试或使用本地模板。');
  }
  const draft=await response.json();
  if(!draft||typeof draft.title!=='string'||typeof draft.body!=='string'||!draft.title.trim()||!draft.body.trim()||draft.title.length>120||draft.body.length>3000)throw new Error('AI 返回格式异常，原稿保留。');
  return {title:draft.title,body:draft.body,style};
}
