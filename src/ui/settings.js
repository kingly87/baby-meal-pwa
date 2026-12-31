import{esc}from'./render.js';
import{DEFAULT_THEME,normalizeTheme}from'../features/appearance/appearance.js';
import{APP_VERSION}from'../version.js';
import{readAiConfig}from'../features/diary/ai-client.js';

const VERSION_RE=/^R[0-9]+$/;

export function queryServiceWorkerVersion({serviceWorker=globalThis.navigator?.serviceWorker,timeoutMs=1500}={}){
  return new Promise(resolve=>{
    try{
      const controller=serviceWorker?.controller;
      if(!controller||typeof MessageChannel!=='function')return resolve('未知');
      const channel=new MessageChannel();
      let settled=false;
      const done=value=>{
        if(settled)return;
        settled=true;
        clearTimeout(timer);
        try{channel.port1.onmessage=null;channel.port1.close()}catch{}
        resolve(value);
      };
      const timer=setTimeout(()=>done('未知'),timeoutMs);
      channel.port1.onmessage=event=>{
        const version=event?.data?.version;
        done(typeof version==='string'&&VERSION_RE.test(version)?version:'未知');
      };
      controller.postMessage({type:'GET_VERSION'},[channel.port2]);
    }catch{
      resolve('未知');
    }
  });
}

export async function fetchDiaryServiceVersion({config=readAiConfig(),fetcher=globalThis.fetch,timeoutMs=8000}={}){
  if(!config||!config.endpoint)return{status:'unconfigured',version:null,label:'未配置'};
  if(typeof fetcher!=='function')return{status:'error',version:null,label:'当前环境不支持核对'};
  let url;
  try{
    url=new URL(config.endpoint);
    url.search='?version=1';
  }catch{
    return{status:'error',version:null,label:'服务地址异常'};
  }
  const controller=typeof AbortController==='function'?new AbortController():null;
  const timer=controller?setTimeout(()=>controller.abort(),timeoutMs):null;
  try{
    const response=await fetcher(url.href,{
      method:'GET',
      credentials:'omit',
      referrerPolicy:'no-referrer',
      cache:'no-store',
      redirect:'error',
      signal:controller?controller.signal:undefined
    });
    if(!response||!response.ok)return{status:'error',version:null,label:'服务核对失败'};
    const data=await response.json();
    const version=data?.version;
    if(typeof version!=='string'||!VERSION_RE.test(version))return{status:'error',version:null,label:'服务版本格式异常'};
    return{status:'ok',version,label:version};
  }catch{
    return{status:'error',version:null,label:'服务暂时无法连接'};
  }finally{
    if(timer!==null)clearTimeout(timer);
  }
}

function summarizeVersionMatch(appVersion,swVersion,serviceResult){
  if(!serviceResult)return'点击「核对版本」检查';
  if(serviceResult.status==='unconfigured')return`日记服务未配置（前端 ${appVersion}，缓存 ${swVersion}）`;
  if(serviceResult.status==='error')return`核对异常：${serviceResult.label}`;
  const swValid=VERSION_RE.test(swVersion);
  if(VERSION_RE.test(appVersion)&&swValid&&appVersion===swVersion&&appVersion===serviceResult.version){
    return`三者一致（${appVersion}）`;
  }
  return`版本不一致（前端 ${appVersion} / 缓存 ${swVersion} / 服务 ${serviceResult.version}）`;
}

export function bindSettingsVersion(root=globalThis.document,{querySw=queryServiceWorkerVersion,fetchService=fetchDiaryServiceVersion}={}){
  if(!root||typeof root.querySelector!=='function')return;
  const panel=root.querySelector('[data-version-panel]');
  if(!panel)return;
  const swEl=panel.querySelector('[data-sw-version]');
  const serviceEl=panel.querySelector('[data-service-version]');
  const matchEl=panel.querySelector('[data-version-match]');
  const button=panel.querySelector('[data-action="check-version"]');
  let swVersion='未知';
  let lastService=null;
  const renderState=()=>{
    if(!panel.isConnected)return;
    if(swEl)swEl.textContent=swVersion;
    if(serviceEl&&lastService)serviceEl.textContent=lastService.label;
    if(matchEl)matchEl.textContent=summarizeVersionMatch(APP_VERSION,swVersion,lastService);
  };
  Promise.resolve().then(()=>querySw()).then(version=>{
    swVersion=typeof version==='string'&&VERSION_RE.test(version)?version:'未知';
    renderState();
  }).catch(()=>{
    swVersion='未知';
    renderState();
  });
  if(button){
    button.onclick=async()=>{
      if(button.disabled)return;
      button.disabled=true;
      if(serviceEl)serviceEl.textContent='核对中…';
      if(matchEl)matchEl.textContent='正在核对版本…';
      try{
        const [nextSw,serviceResult]=await Promise.all([
          querySw().catch(()=>'未知'),
          fetchService().catch(()=>({status:'error',version:null,label:'服务暂时无法连接'}))
        ]);
        swVersion=typeof nextSw==='string'&&VERSION_RE.test(nextSw)?nextSw:'未知';
        lastService=serviceResult;
        renderState();
      }finally{
        if(button.isConnected)button.disabled=false;
      }
    };
  }
}

export function settingsView({baby,babies=[],theme=DEFAULT_THEME}){
  const activeTheme=normalizeTheme(theme);
  return`<div class="page-stack settings-page"><section class="page-title"><p class="eyebrow">本地与隐私 · 小小日子 ${esc(APP_VERSION)}</p><h2>我的设置</h2><p>宝宝原始记录默认保存在当前设备，备份仅本地导出。只有主动生成 AI 日记并确认事实预览，或主动选择 AI 识图并确认上传压缩图时，才会发送选定内容给已配置的 AI 服务；原始照片不上传。</p><div class="version-panel" data-version-panel><p class="muted">前端版本：<strong>${esc(APP_VERSION)}</strong> · 离线缓存：<strong data-sw-version>检测中…</strong> · 日记服务：<strong data-service-version>未核对</strong></p><p class="muted" data-version-match>点击「核对版本」检查</p><button type="button" class="button secondary" data-action="check-version">核对版本</button></div></section><section class="panel"><div class="section-heading"><h2>宝宝资料</h2><button class="text-button" data-action="add-baby">添加宝宝</button></div><select id="active-baby">${babies.map(item=>`<option value="${esc(item.id)}" ${item.id===baby?.id?'selected':''}>${esc(item.name)}</option>`).join('')}</select><div class="settings-list"><button data-action="edit-profile">编辑资料</button><button data-action="edit-schedule">可配置作息模板</button><button data-action="food-preferences">排除、不喜欢与收藏</button><button data-action="notification-settings">通知设置</button>${babies.length>1?'<button class="danger-text" data-action="delete-baby">删除当前宝宝及其数据</button>':''}</div></section><section class="panel appearance-panel"><h2>外观</h2><p class="muted" id="appearance-theme-help">选择喜欢的主题配色，明暗仍跟随系统。仅保存在当前设备，不影响宝宝资料或备份。</p><label class="appearance-theme-label" for="appearance-theme">主题配色</label><select id="appearance-theme" class="appearance-theme-select" aria-describedby="appearance-theme-help"><option value="graphite"${activeTheme==='graphite'?' selected':''}>石墨灰</option><option value="sage"${activeTheme==='sage'?' selected':''}>柔和青</option></select></section><section class="panel"><h2>数据管理</h2><p class="muted">建议定期导出备份。支持原宝宝成长助手 V1 和小小日子 V2 备份；旧版菜单和作息字段会兼容导入。新版记录备份内含随手记文字和照片引用，不含照片本体。请在修改记录前连续导出记录和照片备份，恢复时先导入记录，再导入对应照片文件。备份未加密，请妥善保管，避免公开分享。</p><div class="button-row wrap"><button class="button secondary" data-action="export-data">导出记录备份</button><label class="button secondary file-button">导入记录备份<input id="backup-file" type="file" accept="application/json"></label><button class="button secondary" data-action="export-moment-media">导出照片备份</button><label class="button secondary file-button">导入照片备份<input id="moment-media-file" type="file" accept=".bmbmedia,application/octet-stream"></label><button class="button danger" data-action="reset-data">清除全部数据</button></div></section><section class="panel"><h2>关于小小日子</h2><p>小小日子 · 宝宝助手是家庭自用记录工具，不提供医疗诊断。后台通知受手机系统限制，不能作为安全报警。</p></section></div>`;
}
