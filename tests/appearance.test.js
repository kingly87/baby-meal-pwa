import test from 'node:test';
import assert from 'node:assert/strict';
import{APPEARANCE_STORAGE_KEY,APPEARANCE_THEMES,DEFAULT_THEME,createAppearance,normalizeTheme}from'../src/features/appearance/appearance.js';
import{settingsView}from'../src/ui/settings.js';

const memoryStorage=(entries=[])=>{
  const values=new Map(entries); let writes=0;
  return{getItem:key=>values.get(key)??null,setItem:(key,value)=>{writes++;values.set(key,value)},values,get writes(){return writes}};
};
const fakeRoot=()=>({dataset:{}});
const fakeSelect=()=>Object.assign(new EventTarget(),{value:''});

test('sage default; graphite preference survives a fresh appearance instance without touching other data',()=>{
  const storage=memoryStorage([['other-data','untouched']]),root=fakeRoot();
  const appearance=createAppearance({root,storage});
  assert.equal(DEFAULT_THEME,'sage');assert.deepEqual(APPEARANCE_THEMES,['graphite','sage']);
  assert.equal(root.dataset.theme,'sage');assert.equal(appearance.getTheme(),'sage');assert.equal(storage.writes,0);
  assert.equal(appearance.setTheme('graphite'),'graphite');assert.equal(root.dataset.theme,'graphite');
  assert.equal(storage.getItem(APPEARANCE_STORAGE_KEY),'graphite');assert.equal(storage.getItem('other-data'),'untouched');
  const reloaded=fakeRoot();createAppearance({root:reloaded,storage});assert.equal(reloaded.dataset.theme,'graphite');
});

test('unknown saved theme falls back to sage; invalid changes never write storage',()=>{
  const storage=memoryStorage([[APPEARANCE_STORAGE_KEY,'blue']]),root=fakeRoot();
  const appearance=createAppearance({root,storage});assert.equal(root.dataset.theme,'sage');
  assert.equal(normalizeTheme(null),'sage');assert.equal(appearance.setTheme('arbitrary'),'sage');assert.equal(storage.writes,0);
  appearance.setTheme('sage');assert.equal(appearance.setTheme('blue'),'sage');assert.equal(storage.getItem(APPEARANCE_STORAGE_KEY),'sage');assert.equal(storage.writes,1);
});

test('blocked storage methods and blocked localStorage getter preserve in-session switching',()=>{
  const denied=()=>{throw new Error('SecurityError')};
  const root=fakeRoot(),appearance=createAppearance({root,storage:{getItem:denied,setItem:denied}});
  assert.equal(root.dataset.theme,'sage');appearance.setTheme('sage');assert.equal(appearance.getTheme(),'sage');assert.equal(root.dataset.theme,'sage');
  const control=fakeSelect();appearance.bind(control);assert.equal(control.value,'sage');
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,get:denied});
    const blockedRoot=fakeRoot(),blocked=createAppearance({root:blockedRoot});
    blocked.setTheme('sage');assert.equal(blockedRoot.dataset.theme,'sage');
  }finally{
    if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else delete globalThis.localStorage;
  }
});

test('settings select syncs with appearance; remount replaces handler and repeat binding does not stack listeners',()=>{
  const storage=memoryStorage(),root=fakeRoot(),appearance=createAppearance({root,storage}),first=fakeSelect(),next=fakeSelect();
  appearance.bind(first);appearance.bind(first);assert.equal(first.value,'sage');
  first.value='sage';first.dispatchEvent(new Event('change'));assert.equal(root.dataset.theme,'sage');assert.equal(storage.writes,1);
  appearance.bind(next);assert.equal(next.value,'sage');first.value='graphite';first.dispatchEvent(new Event('change'));assert.equal(root.dataset.theme,'sage');assert.equal(storage.writes,1);
  next.value='graphite';next.dispatchEvent(new Event('change'));assert.equal(root.dataset.theme,'graphite');assert.equal(storage.writes,2);
  appearance.setTheme('sage');assert.equal(next.value,'sage');appearance.bind(null);
  next.value='graphite';next.dispatchEvent(new Event('change'));assert.equal(root.dataset.theme,'sage');
});

test('settings retains existing actions, babies and backup controls plus accessible theme options',()=>{
  const sample=[{id:'one',name:'<测试>'},{id:'two',name:'示例二'}];
  const html=settingsView({baby:sample[0],babies:sample,theme:'sage'});
  assert.match(html,/for="appearance-theme"/);assert.match(html,/id="appearance-theme"/);assert.match(html,/aria-describedby="appearance-theme-help"/);
  assert.match(html,/<option value="graphite">石墨灰<\/option>/);assert.match(html,/<option value="sage" selected>柔和青<\/option>/);
  assert.match(html,/<option value="one" selected>&lt;测试&gt;<\/option>/);
  for(const action of ['add-baby','edit-profile','edit-schedule','food-preferences','notification-settings','delete-baby','export-data','reset-data'])assert.ok(html.includes(`data-action="${action}"`),action);
  assert.match(html,/id="active-baby"/);assert.match(html,/id="backup-file"/);assert.match(html,/小小日子 V2 备份/);assert.match(html,/小小日子 · 宝宝助手/);
  assert.match(settingsView({baby:sample[0],babies:sample,theme:'unknown'}),/<option value="sage" selected>柔和青/);
});
