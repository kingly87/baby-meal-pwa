import {esc,formatTimelineDate} from './render.js';
import {guardedDialogClose,runDialogSubmit} from './dialogs.js';
import {localDateKey} from '../core/dates.js';
import {parseDailyRecordTime} from '../features/records/records.js';
import {saveMoment,getMomentMedia,deleteMoment} from '../features/moments/repository.js';

export const MOMENT_ORIGINAL_LIMIT=20*1024*1024;
export const MOMENT_DERIVATIVE_LIMIT=512*1024;
export const MOMENT_LONG_EDGE=1280;
export const MOMENT_TEXT_LIMIT=1000;
const categoryNames={memory:'生活片段',meal:'实际餐食',private:'私密观察'};
const imageTypes=new Set(['image/jpeg','image/png','image/webp','image/heic','image/heif','image/heic-sequence','image/heif-sequence']);
const imageExtensions={jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',heif:'image/heif'};
const photoAccept='image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';
function photoInputMarkup(kind){return '<input data-moment-file="'+kind+'" type="file" accept="'+photoAccept+'"'+(kind==='camera'?' capture="environment"':'')+' hidden>'}
function sortedMoments(rows,babyId){return (Array.isArray(rows)?rows:[]).filter(row=>row?.babyId===babyId&&typeof row.id==='string'&&Object.hasOwn(categoryNames,row.category)).sort((a,b)=>String(b.occurredAt).localeCompare(String(a.occurredAt))||a.id.localeCompare(b.id))}
function momentRow(row){
  const privateMark=row.private===true||row.category==='private';
  const label=privateMark?'私密观察':categoryNames[row.category];
  return '<article class="moment-row"><div class="moment-row-copy"><p class="moment-row-meta"><time>'+esc(formatTimelineDate(row.occurredAt))+'</time> · '+esc(label)+(!privateMark&&row.mediaId?' · 有照片':'')+(!privateMark&&row.includeInDiary&&row.text?' · 可用于日记':'')+'</p><p class="moment-row-text">'+esc(privateMark?'私密小记 · 点击编辑查看':row.text||'仅保存照片')+'</p></div><button type="button" class="text-button moment-edit" data-moment-edit="'+esc(row.id)+'" aria-label="编辑这条随手记录">编辑</button></article>';
}
export function momentsView({moments=[],babyId,today=localDateKey(),section='full'}={}){
  const rows=sortedMoments(moments,babyId),todayRows=rows.filter(row=>row.date===today),history=rows.filter(row=>row.date!==today);
  const link=section==='entry'&&rows.length?'<a class="text-button" href="#moment-records">查看小记 '+rows.length+'条 →</a>':'';
  const entry='<section id="moments-panel" class="panel moments-panel"><div class="section-heading"><h2>随手拍 · 随手记</h2>'+link+'</div><p class="store-card-description">把日常的小事记下来，照片默认只保存在本机。</p><div class="moment-entry-grid"><button type="button" data-moment-open="camera" class="moment-entry"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l1.3-2h5.4L16 5h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="4"/></svg>拍照</button><button type="button" data-moment-open="album" class="moment-entry"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8" cy="8" r="1.5"/><path d="m3 17 5-5 3 3 3-5 7 7"/></svg>相册</button><button type="button" data-moment-open="note" class="moment-entry"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6 4 16l-1 5 5-1L18 10l-4-4Zm2-2 2-2 4 4-2 2"/><path d="M13 21h9"/></svg>随手记</button></div>'+photoInputMarkup('camera')+photoInputMarkup('album');
  const records=(todayRows.length?'<div class="moment-list"><h3>今天的小记</h3>'+todayRows.map(momentRow).join('')+'</div>':'')+(history.length?'<details class="moment-history"><summary>往日小记（'+history.length+'条）</summary><div class="moment-list">'+history.map(momentRow).join('')+'</div></details>':'');
  if(section==='entry')return entry+'</section>';
  if(section==='records')return records?'<section id="moment-records" class="panel moments-panel"><div class="section-heading"><h2>生活小记</h2></div>'+records+'</section>':'';
  return entry+records+'</section>';
}
function localInputTime(value){
  const date=new Date(value),pad=value=>String(value).padStart(2,'0');
  if(!Number.isFinite(date.getTime()))return '';
  return String(date.getFullYear()).padStart(4,'0')+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())+'T'+pad(date.getHours())+':'+pad(date.getMinutes());
}
export function momentInputValues({id,babyId,occurredAt,originalOccurredAt,text,category,includeInDiary,photo,existingMedia=false,now=new Date()}){
  if(!Object.hasOwn(categoryNames,category))throw new Error('请选择记录类型');
  const normalized=typeof text==='string'?text.trim():'';
  if(normalized.length>MOMENT_TEXT_LIMIT)throw new Error('文字最多1000字');
  const date=parseDailyRecordTime(occurredAt);
  if(date.getTime()>now.getTime())throw new Error('发生时间不能晚于现在');
  const retainedTime=originalOccurredAt&&occurredAt===localInputTime(originalOccurredAt)?originalOccurredAt:date.toISOString();
  if(!normalized&&!photo&&!(photo===undefined&&existingMedia))throw new Error('请先写几句话或选择一张照片');
  return {...(id?{id}:{}),babyId,expectedActiveBabyId:babyId,occurredAt:retainedTime,text:normalized,category,includeInDiary:category!=='private'&&Boolean(normalized)&&includeInDiary===true,...(photo===undefined?{}:{photo})};
}
function originalPhoto(file){
  if(!(file instanceof Blob)||!file.size)throw new Error('请选择非空照片文件');
  if(file.size>MOMENT_ORIGINAL_LIMIT)throw new Error('原图不能大于20MB，请选择较小的照片');
  const type=file.type.toLowerCase()||imageExtensions[String(file.name||'').split('.').at(-1).toLowerCase()];
  if(!imageTypes.has(type))throw new Error('暂支持 JPEG、PNG、WebP 或浏览器可读取的 HEIC/HEIF 图片');
  // Slice retains original bytes while assigning a supported MIME type when the browser omits it.
  return type===file.type?file:file.slice(0,file.size,type);
}
async function decodePhoto(blob,{ImageClass=globalThis.Image,urlApi=globalThis.URL}={}){
  const url=urlApi.createObjectURL(blob),img=new ImageClass();
  try{
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('照片无法读取，请尝试 JPEG 格式或直接随手记'));img.src=url});
    return img;
  }finally{urlApi.revokeObjectURL(url)}
}
function encodeJpeg(canvas,quality){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?.size&&blob.type==='image/jpeg'?resolve(blob):reject(new Error('照片压缩失败，请换一张照片')),'image/jpeg',quality))}
export async function prepareMomentPhoto(file,{decode=decodePhoto,createCanvas=()=>globalThis.document.createElement('canvas'),encode=encodeJpeg}={}){
  const original=originalPhoto(file),image=await decode(original);
  const w=image.naturalWidth||image.width,h=image.naturalHeight||image.height;
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1||w*h>64e6||Math.max(w,h)>16000)throw new Error('照片尺寸过大或无效，请先缩小照片');
  const canvas=createCanvas(),ctx=canvas.getContext('2d',{alpha:false});
  if(!ctx)throw new Error('当前浏览器无法压缩照片，请直接记文字');
  try{
    for(const longEdge of [MOMENT_LONG_EDGE,960,720,480]){
      const scale=Math.min(1,longEdge/Math.max(w,h));
      canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
      ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
      for(const quality of [.85,.7,.5]){
        const derivative=await encode(canvas,quality);
        if(derivative.size<=MOMENT_DERIVATIVE_LIMIT)return {original,derivative};
      }
    }
    throw new Error('压缩图片仍超过限制，请选择较小照片');
  }finally{canvas.width=1;canvas.height=1}
}
function editorMarkup(row={}){
  const option=key=>'<option value="'+key+'"'+(row.category===key?' selected':'')+'>'+categoryNames[key]+'</option>';
  return '<section class="modal moment-modal" role="dialog" aria-modal="true" aria-labelledby="moment-dialog-title"><h2 id="moment-dialog-title">'+(row.id?'编辑小记':'记录此刻')+'</h2><form class="form-stack moment-form"><label for="moment-category">记录类型</label><select id="moment-category" name="category">'+Object.keys(categoryNames).map(option).join('')+'</select><label for="moment-occurred-at">发生时间</label><input id="moment-occurred-at" type="datetime-local" name="occurredAt" required><div class="moment-photo-preview" hidden><img alt="本地照片预览"><div class="moment-photo-meta"><span>原图留在本机</span><a class="text-button" data-moment-download download>保存原图</a></div></div><div class="moment-photo-controls"><button type="button" class="button secondary" data-moment-attach>添加照片</button><button type="button" class="button secondary" data-moment-remove hidden>移除照片</button><input type="file" accept="'+photoAccept+'" data-moment-editor-file hidden></div><p class="moment-photo-state muted" role="status" hidden></p><button type="button" class="button secondary moment-ai" data-moment-ai hidden>AI 识图成文字</button><p class="moment-ai-note muted" hidden>仅生成待确认文字。选择识图时才会询问是否上传压缩图，私密观察不支持识图。</p><label for="moment-text">写下这一刻</label><textarea id="moment-text" name="text" rows="4" maxlength="1000" placeholder="今天有什么值得记下来的小事？"></textarea><label class="moment-diary-choice"><input type="checkbox" name="diary">允许将确认后的文字用于成长日记</label><p class="muted moment-privacy-help">不勾选时，只保存在本机的小记中。便便、身体状况等请选择私密观察；照片本身不会用于生成日记。不要填写真实姓名等识别信息。</p><p class="dialog-error" role="status" hidden></p><div class="button-row"><button type="button" class="button secondary" data-moment-cancel>取消</button><button type="submit" class="button primary">确认保存</button></div>'+(row.id?'<button type="button" class="text-button moment-delete" data-moment-delete>删除这条小记</button>':'')+'</form></section>';
}

/** Parent confirms every text/photo record. AI suggestions never save automatically. */
function openMomentEditor(doc,{repository,babyId,row={},file,isCurrent,refresh,notify,recognizePhoto}){
  return new Promise(resolve=>{
    const opener=doc.activeElement,wrap=doc.createElement('div');wrap.className='modal-backdrop moment-backdrop';wrap.innerHTML=editorMarkup(row);doc.body.append(wrap);
    const form=wrap.querySelector('form'),select=form.elements.category,date=form.elements.occurredAt,textarea=form.elements.text,diary=form.elements.diary,submit=form.querySelector('[type=submit]'),cancel=form.querySelector('[data-moment-cancel]'),remove=form.querySelector('[data-moment-remove]'),attach=form.querySelector('[data-moment-attach]'),fileInput=form.querySelector('[data-moment-editor-file]'),ai=form.querySelector('[data-moment-ai]'),aiNote=form.querySelector('.moment-ai-note'),preview=form.querySelector('.moment-photo-preview'),img=preview.querySelector('img'),download=preview.querySelector('[data-moment-download]'),photoState=form.querySelector('.moment-photo-state'),error=form.querySelector('.dialog-error'),del=form.querySelector('[data-moment-delete]');
    date.value=localInputTime(row.occurredAt||new Date());textarea.value=row.text||'';diary.checked=row.includeInDiary===true&&row.category!=='private';
    let media=null,changePhoto=undefined,linked=Boolean(row.mediaId),busy=false,closed=false,previewUrls=[],recognitionGeneration=0;
    const ownerValid=()=>!closed&&isCurrent();
    const requireOwner=()=>{if(!ownerValid())throw new Error('当前宝宝或页面已切换，请重新打开小记')};
    const releaseUrls=()=>{previewUrls.forEach(url=>globalThis.URL.revokeObjectURL(url));previewUrls=[]};
    const showError=reason=>{error.textContent=String(reason?.message||reason);error.hidden=false};
    const showState=message=>{photoState.textContent=message||'';photoState.hidden=!message};
    const effectivePhoto=()=>changePhoto===undefined?media:changePhoto;
    function setControls(){
      const privateRecord=select.value==='private',photo=effectivePhoto();
      diary.disabled=privateRecord||!textarea.value.trim()||busy;
      if(privateRecord||!textarea.value.trim())diary.checked=false;
      ai.hidden=privateRecord||!(photo?.derivative)||typeof recognizePhoto!=='function';
      aiNote.hidden=ai.hidden;ai.disabled=busy;
      attach.disabled=busy;remove.disabled=busy;remove.hidden=!(photo||changePhoto===undefined&&linked);
      attach.textContent=photo||linked&&changePhoto===undefined?'更换照片':'添加照片';
      submit.disabled=busy;cancel.disabled=busy;
      if(del)del.disabled=busy;
      select.disabled=busy;date.disabled=busy;
    }
    function drawPhoto(){
      releaseUrls();const photo=effectivePhoto();preview.hidden=!photo;
      img.removeAttribute('src');download.removeAttribute('href');
      if(photo){
        const derivativeUrl=globalThis.URL.createObjectURL(photo.derivative),originalUrl=globalThis.URL.createObjectURL(photo.original);previewUrls.push(derivativeUrl,originalUrl);img.src=derivativeUrl;download.href=originalUrl;
        download.download='小小日子原图.'+(({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/heif':'heif','image/heic-sequence':'heic','image/heif-sequence':'heif'})[photo.original.type]||'img');
      }
      setControls();
    }
    const close=guardedDialogClose(wrap,value=>{closed=true;recognitionGeneration++;releaseUrls();doc.removeEventListener('keydown',onKey);wrap.remove();if(opener?.isConnected)opener.focus();resolve(value)});
    const onKey=event=>{
      if(event.key==='Escape'&&!busy){event.preventDefault();close(null)}
      if(event.key!=='Tab')return;
      const controls=[...wrap.querySelectorAll('button,input,select,textarea,a[href]')].filter(el=>!el.disabled&&!el.closest('[hidden]'));
      if(event.shiftKey&&doc.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus()}else if(!event.shiftKey&&doc.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus()}
    };
    async function loadPhoto(nextFile){
      if(!nextFile||busy)return;
      busy=true;recognitionGeneration++;error.hidden=true;setControls();showState('正在处理本地照片…');
      try{requireOwner();const result=await prepareMomentPhoto(nextFile);requireOwner();changePhoto=result;showState('已保留原图及压缩预览。确认保存后才会加入时间线。');drawPhoto()}
      catch(reason){showError(reason);showState('可以更换照片，或直接保存文字。')}
      finally{busy=false;setControls()}
    }
    select.onchange=()=>{recognitionGeneration++;setControls()};textarea.oninput=setControls;
    attach.onclick=()=>{if(!busy&&ownerValid())fileInput.click()};
    fileInput.onchange=()=>{const selected=fileInput.files?.[0];fileInput.value='';void loadPhoto(selected)};
    remove.onclick=()=>{if(busy||!ownerValid())return;recognitionGeneration++;changePhoto=null;showState('照片将在确认保存后移除。');drawPhoto()};
    ai.onclick=async()=>{
      const photo=effectivePhoto();
      if(busy||!ownerValid()||select.value==='private'||!photo?.derivative)return;
      busy=true;error.hidden=true;const generation=++recognitionGeneration;
      setControls();showState('识图仅生成待确认文字…');
      try{
        const recognized=await recognizePhoto(photo.derivative,{category:select.value});
        requireOwner();
        if(generation!==recognitionGeneration)return;
        const text=typeof recognized==='string'?recognized:recognized?.text;
        if(text?.trim()){
          // Never overwrite the caregiver's own text or an edit made while recognition was running.
          const before=textarea.value.trim();
          if(!before)textarea.value=text.trim().slice(0,MOMENT_TEXT_LIMIT);
          else if(before.length+text.trim().length+1<=MOMENT_TEXT_LIMIT)textarea.value=before+'\n'+text.trim();
          else throw new Error('识图文字超过剩余字数，原文字已保留，请先精简文字后再试');
          showState('AI 草稿已加入文字框，请检查、修改后确认保存。');
        }else showState('未使用 AI 识图，可以直接写文字。');
      }catch(reason){showError(reason);showState('识图未完成，仍可手动填写和保存。')}
      finally{busy=false;setControls()}
    };
    cancel.onclick=()=>{if(!busy)close(null)};
    wrap.addEventListener('click',event=>{if(event.target===wrap&&!busy)close(null)});
    doc.addEventListener('keydown',onKey);
    form.onsubmit=async event=>{
      event.preventDefault();if(busy)return;
      await runDialogSubmit({wrap,submit,cancel,error,values:null,close,onSubmit:async()=>{
        requireOwner();
        const values=momentInputValues({id:row.id,babyId,occurredAt:date.value,originalOccurredAt:row.occurredAt,text:textarea.value,category:select.value,includeInDiary:diary.checked,photo:changePhoto,existingMedia:linked});
        busy=true;setControls();
        try{await saveMoment(repository,values);return 'saved'}finally{busy=false;setControls()}
      }});
    };
    if(del)del.onclick=async()=>{
      if(busy||!ownerValid()||!globalThis.confirm('删除这条小记及关联的本地照片？已保存的日记不会被自动改写。'))return;
      busy=true;setControls();
      try{requireOwner();await deleteMoment(repository,{babyId,id:row.id,expectedActiveBabyId:babyId});close('deleted',{force:true})}
      catch(reason){showError(reason)}
      finally{busy=false;setControls()}
    };
    setControls();
    if(file){void loadPhoto(file)}
    else if(row.id&&linked){
      busy=true;setControls();showState('正在读取本地照片…');
      void (async()=>{try{const stored=await getMomentMedia(repository,{babyId,id:row.id});requireOwner();media=stored;if(!stored)showState('这条记录的照片未在本机恢复。可以保留文字或重新选择照片。');else showState('')}catch(reason){showError(reason);showState('未能读取本地照片；仍可修改文字。')}finally{busy=false;drawPhoto()}})();
    }else textarea.focus();
  }).then(async result=>{
    if(!result)return null;
    if(isCurrent())try{await refresh();notify(result==='deleted'?'小记已删除':'已保存这条小记')}catch(reason){notify('小记已保存，页面未能刷新：'+String(reason?.message||reason))}
    return result;
  });
}
const documentBindings=new WeakMap();
// Keep the native picker outside the periodically remounted Today panel.
// Capture the exact baby/route/boundary at picker launch and refuse stale results.
export function bindMoments(doc,{repository,babyId,isCurrent=()=>true,refresh=async()=>{},notify=()=>{},recognizePhoto}={}){
  if(!babyId)return;
  let binding=documentBindings.get(doc);
  if(!binding){
    const portal=doc.createElement('div');portal.hidden=true;portal.setAttribute('aria-hidden','true');doc.body.append(portal);
    binding={portal,pickers:new Map(),pendingPick:null,inFlight:false};documentBindings.set(doc,binding);
  }
  const panel=doc.getElementById('moments-panel');
  const open=async options=>{
    if(binding.inFlight||!isCurrent())return;
    binding.inFlight=true;
    try{await openMomentEditor(doc,{repository,babyId,isCurrent,refresh,notify,recognizePhoto,...options})}
    catch(reason){notify(String(reason?.message||reason))}
    finally{binding.inFlight=false}
  };
  panel?.querySelectorAll('[data-moment-file]').forEach(input=>{
    const key=input.dataset.momentFile;
    if(binding.pickers.has(key)){input.remove();return}
    binding.portal.append(input);binding.pickers.set(key,input);
    input.onchange=()=>{
      const pending=binding.pendingPick;
      if(pending?.key!==key)return;
      const file=input.files?.[0];input.value='';binding.pendingPick=null;
      if(file)void pending.open({file});
    };
    input.addEventListener('cancel',()=>{if(binding.pendingPick?.key===key)binding.pendingPick=null;input.value=''});
  });
  panel?.querySelectorAll('[data-moment-open]').forEach(button=>button.onclick=()=>{
    if(binding.inFlight||!isCurrent())return;
    const mode=button.dataset.momentOpen;
    if(mode==='note'){binding.pendingPick=null;void open({});return}
    const input=binding.pickers.get(mode);
    if(input){binding.pendingPick={key:mode,open};input.value='';input.click()}
  });
  // The growth page can use the same edit affordance, including historical records.
  doc.querySelectorAll('[data-moment-edit]').forEach(button=>button.onclick=async()=>{
    if(binding.inFlight||!isCurrent())return;
    binding.pendingPick=null;binding.inFlight=true;button.disabled=true;
    try{const row=await repository.get('moments',button.dataset.momentEdit);if(!isCurrent())return;if(row?.babyId!==babyId)throw new Error('找不到当前宝宝的记录');await openMomentEditor(doc,{repository,babyId,row,isCurrent,refresh,notify,recognizePhoto})}
    catch(reason){notify(String(reason?.message||reason))}
    finally{button.disabled=false;binding.inFlight=false}
  });
}
