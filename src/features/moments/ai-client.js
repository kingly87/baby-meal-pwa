import {readAiConfig,validateAiConfig} from '../diary/ai-client.js';
import {canRecognizeMomentCategory,encodeMomentJpeg,MOMENT_IMAGE_MAX_BYTES,validateMomentDescription} from './image-policy.js';

export async function recognizePhoto(blob,{
  category='memory',config=readAiConfig(),confirm=globalThis.confirm,fetcher=globalThis.fetch
}={}){
  if(!canRecognizeMomentCategory(category))throw new Error('私密及健康观察不发送 AI，请手工记录。');
  if(!config)throw new Error('请先在「文风与更多」配置 AI 日记服务。也可以直接手工记录。');
  const normalized=validateAiConfig(config);
  const endpoint=new URL('/api/moment-description',normalized.endpoint).href;
  if(!(blob instanceof Blob)||blob.type!=='image/jpeg'||!blob.size||blob.size>MOMENT_IMAGE_MAX_BYTES)
    throw new Error('请使用已压缩的 JPEG 识图副本（不超过512KB），也可以直接手工记录。');
  let image;
  try{image=encodeMomentJpeg(new Uint8Array(await blob.arrayBuffer()),{stripColorProfile:true})}
  catch{throw new Error('图片格式、尺寸或元数据不符合要求，请使用应用生成的压缩副本。')}
  if(typeof confirm!=='function'||await confirm('是否将当前压缩照片发送至 Cloudflare 中转服务和阿里云百炼 Qwen 识图？不发送原图、文件名或 EXIF 定位信息，但照片可见内容仍可能包含可识别信息，请确认其中没有不适合上传的儿童隐私、健康观察或其他敏感内容。识图会消耗 Qwen 服务额度，返回文字仅是待核对建议，不会自动入库。\n服务地址：'+endpoint)!==true)return null;
  let response;
  try{
    response=await fetcher(endpoint,{method:'POST',redirect:'error',credentials:'omit',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+normalized.token},
      body:JSON.stringify({category,image}),signal:AbortSignal.timeout(45000)});
  }catch{throw new Error('AI 识图暂时无法连接，可直接手工记录。')}
  if(!response.ok){
    let error;
    if(response.status===429||response.status===503){try{error=(await response.json())?.error}catch{}}
    if(error==='quota')throw new Error('AI 日记与识图共用额度已用完，可直接手工记录。');
    if(error==='rate_limited')throw new Error('AI 请求过于频繁，请稍后手动重试或直接记录。');
    if(error==='provider_limit')throw new Error('AI 模型服务暂时限流，可直接手工记录。');
    if(error==='rate_limit_unavailable')throw new Error('AI 服务安全检查暂不可用，可直接手工记录。');
    if(response.status===404)throw new Error('当前 AI 服务尚未启用识图功能，可直接手工记录。');
    if(response.status===403)throw new Error('AI 免费额度已用完或访问未授权，可直接手工记录。');
    throw new Error('AI 识图失败，请核对图片或直接手工记录。');
  }
  let description;
  try{description=validateMomentDescription(await response.json())}catch{}
  if(!description)throw new Error('AI 返回格式异常，请直接手工记录。');
  return description;
}
