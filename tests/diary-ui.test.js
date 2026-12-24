import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryRepository} from '../src/db.js';
import {createDiarySession,diaryView,diarySummary,diaryAge} from '../src/ui/diary.js';
import {getDiary,listDiaries} from '../src/features/diary/repository.js';
import {growthView} from '../src/ui/growth.js';

const day='2026-12-24', prior='2026-12-23';
const now=()=>new Date(2026,11,24,12);
const repo=()=>new MemoryRepository({babies:[{id:'a',name:'果果'},{id:'b',name:'乐乐'}]});
const facts=({babyId,date})=>({babyId,date,babyName:babyId==='a'?'果果':'乐乐',entries:[]});
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve}};
const options=repository=>({repository,now,confirm:()=>true,build:async(_repository,context)=>facts(context)});

test('Growth page contains an isolated diary mount without changing navigation',()=>{
  assert.match(growthView(),/id="diary-host"/);
});
test('draft generation is local, editable and explicit save is required',async()=>{
  const repository=repo(),session=createDiarySession(options(repository));
  await session.setBaby('a','果果');
  session.chooseStyle('baby');
  await session.generateDraft();
  assert.equal(session.state().style,'baby');
  assert.equal(session.state().dirty,true);
  assert.equal(await getDiary(repository,{babyId:'a',date:day}),undefined);
  session.edit('title','手工标题');
  session.edit('body','保留这份回忆。');
  await session.save();
  assert.equal((await getDiary(repository,{babyId:'a',date:day})).body,'保留这份回忆。');
  assert.equal(session.state().dirty,false);
  assert.deepEqual(session.state().savedDates,[day]);
  await session.setDate(prior);
  assert.equal(session.state().body,'');
  await session.setDate(day);
  assert.equal(session.state().title,'手工标题');
  assert.equal(session.state().body,'保留这份回忆。');
});
test('manual-first diaries save with actual baby name, empty evidence and separate baby histories',async()=>{
  const repository=repo(),session=createDiarySession(options(repository));
  await session.setBaby('a','果果');
  session.edit('title','今天');
  session.edit('body','手写日记');
  assert.equal(await session.save(),true);
  const entry=(await listDiaries(repository,{babyId:'a'}))[0];
  assert.equal(entry.facts.babyName,'果果');
  assert.deepEqual(entry.facts.entries,[]);
  await session.setBaby('b','乐乐');
  assert.deepEqual(session.state().savedDates,[]);
  assert.equal(session.state().title,'');
  assert.equal(session.state().body,'');
  assert.equal(await getDiary(repository,{babyId:'b',date:day}),undefined);
  await session.setBaby('a','果果');
  assert.equal(session.state().body,'手写日记');
});
test('cancelling draft replacement and history change protects unsaved edits',async()=>{
  const repository=repo(),session=createDiarySession({...options(repository),confirm:()=>false});
  await session.setBaby('a','果果');
  session.edit('title','原稿');
  session.edit('body','原文');
  assert.equal(await session.generateDraft(),false);
  assert.equal(await session.setDate(prior),false);
  assert.equal(session.state().date,day);
  assert.equal(session.state().body,'原文');
  assert.equal(session.canLeave(),false);
  assert.equal(await session.setDate('2026-12-25'),false);
  assert.equal(await session.setDate('2026-02-30'),false);
});
test('regenerating a saved diary does not replace storage until save',async()=>{
  const repository=repo(),session=createDiarySession(options(repository));
  await session.setBaby('a','果果');
  session.edit('title','手工标题');
  session.edit('body','手工记录');
  await session.save();
  session.chooseStyle('storybook');
  await session.generateDraft();
  assert.equal(session.state().style,'storybook');
  assert.equal((await getDiary(repository,{babyId:'a',date:day})).body,'手工记录');
  assert.equal(session.state().dirty,true);
});
test('a stale generation result cannot overwrite another baby draft',async()=>{
  const repository=repo(),gate=deferred(),session=createDiarySession({...options(repository),build:async()=>gate.promise});
  await session.setBaby('a','果果');
  const old=session.generateDraft();
  assert.equal(session.canLeave(),false);
  await session.setBaby('b','乐乐');
  session.edit('title','乐乐标题');session.edit('body','乐乐正文');
  gate.resolve(facts({babyId:'a',date:day}));
  await old;
  assert.equal(session.state().babyId,'b');
  assert.equal(session.state().body,'乐乐正文');
});
test('data replacement invalidates a stale load and prevents new operations until resumed',async()=>{
  const repository=repo(),gate=deferred(),session=createDiarySession({...options(repository),read:()=>gate.promise});
  const pending=session.setBaby('a','果果');
  session.pause();
  assert.equal(await session.setBaby('b','乐乐'),false);
  gate.resolve({babyId:'a',date:day,title:'不应出现',body:'旧数据'});
  await pending;
  assert.equal(session.state().babyId,null);
  assert.equal(session.state().title,'');
});
test('read and save failures are visible; saving failure preserves editing state',async()=>{
  const repository=repo(),broken=createDiarySession({...options(repository),list:async()=>{throw new Error('read failed')}});
  assert.equal(await broken.setBaby('a','果果'),false);
  assert.match(broken.state().error,/read failed/);
  assert.equal(broken.state().loaded,false);
  assert.equal(await broken.generateDraft(),false);
  const session=createDiarySession({...options(repository),write:async()=>{throw new Error('write failed')}});
  await session.setBaby('a','果果');
  session.edit('title','保留标题');session.edit('body','保留原文');
  assert.equal(await session.save(),false);
  assert.match(session.state().error,/write failed/);
  assert.equal(session.state().body,'保留原文');
  assert.equal(session.state().dirty,true);
});
test('diary view labels controls, explains local generation and escapes all user text',async()=>{
  const repository=repo(),session=createDiarySession(options(repository));
  await session.setBaby('a','果果');
  session.edit('title','" onclick="alert(1)');
  session.edit('body','</textarea><img src=x onerror=alert(1)>');
  const reading=diaryView(session.state(),{today:day});
  assert.doesNotMatch(reading,/<img src=x/);
  assert.doesNotMatch(reading,/id="diary-entry-title"|id="diary-body"/);
  session.beginEdit();
  const html=diaryView(session.state(),{today:day});
  for(const id of ['diary-date','diary-history','diary-style','diary-entry-title','diary-body'])assert.match(html,new RegExp('for="'+id+'"'));
  assert.match(html,/本地模板/);
  assert.match(html,/不联网/);
  assert.doesNotMatch(html,/<img src=x/);
  assert.match(html,/&lt;\/textarea&gt;/);
  assert.match(html,/&quot; onclick=&quot;/);
  assert.match(html,/未保存的草稿/);
});

test('reading is default, editing is explicit and preview preserves unsaved text',async()=>{
  const repository=repo(),session=createDiarySession(options(repository));
  await session.setBaby('a','果果','2025-10-20');
  let html=diaryView(session.state(),{today:day});
  assert.match(html,/id="diary-generate"/);
  assert.match(html,/id="diary-edit"/);
  assert.doesNotMatch(html,/id="diary-entry-title"|id="diary-body"/);
  assert.match(html,/14 个月/);
  session.beginEdit();
  assert.equal(session.state().editing,true);
  session.edit('title','一页小事');session.edit('body','第一段\n\n第二段');
  html=diaryView(session.state(),{today:day});
  assert.match(html,/id="diary-entry-title"/);
  assert.match(html,/id="diary-body"/);
  assert.match(html,/id="diary-preview"/);
  session.preview();
  assert.equal(session.state().editing,false);
  assert.equal(session.state().dirty,true);
  html=diaryView(session.state(),{today:day});
  assert.match(html,/id="diary-story-title"[^>]*>一页小事/);
  assert.match(html,/id="diary-story-body"[^>]*>第一段\n\n第二段/);
  assert.doesNotMatch(html,/id="diary-entry-title"|id="diary-body"/);
  assert.equal(await session.save(),true);
  assert.equal(session.state().editing,false);
  assert.equal(session.state().dirty,false);
  await session.setDate(prior);await session.setDate(day);
  assert.equal(session.state().body,'第一段\n\n第二段');
  assert.equal(session.state().editing,false);
});
test('reading existing saved text never regenerates it and regeneration remains a draft',async()=>{
  const repository=repo(),session=createDiarySession(options(repository));
  await session.setBaby('a','果果');
  session.beginEdit();
  session.edit('title','旧日记');
  session.edit('body','原来的文字\n\n不要被新模板更改。');
  await session.save();
  await session.setDate(prior);await session.setDate(day);
  assert.equal(session.state().body,'原来的文字\n\n不要被新模板更改。');
  session.chooseStyle('storybook');await session.generateDraft();
  assert.equal(session.state().editing,false);
  assert.equal((await getDiary(repository,{babyId:'a',date:day})).body,'原来的文字\n\n不要被新模板更改。');
});
test('summary totals only unique non-private confirmed facts, distinguishes actual and marked menu, ignores plan/tasks',()=>{
 const entry=(kind,id,label,extra={})=>({kind,id,label,detail:'',...extra});
 const facts={entries:[
  entry('milk','dailyRecords:m1','喝奶 137 ml'),
  entry('milk','dailyRecords:m2','喝奶 63 ml'),
  entry('milk','dailyRecords:m1','喝奶 137 ml'),
  entry('milk','dailyRecords:private','喝奶 888 ml',{private:true}),
  entry('milk','dailyRecords:note','喝奶 999 ml',{detail:'备注：隐私'}),
  entry('milk','dailyRecords:invalid','喝奶 4 次'),
  entry('sleep','sleepSessions:s1','夜间睡眠 60 分钟',{occurredAt:'2026-12-24T00:00:00Z'}),
  entry('sleep','sleepSessions:s2','小睡 42 分钟',{occurredAt:'2026-12-24T03:00:00Z'}),
  entry('sleep','sleepSessions:private','小睡 800 分钟',{private:true}),
  entry('meal','weeklyMenus:w:m3','实际餐食记录：米粥'),
  entry('meal','weeklyMenus:w:m4','菜单已标记吃过：豆腐'),
  entry('meal','weeklyMenus:w:m5','计划辅食：南瓜'),
  entry('meal','weeklyMenus:w:note','实际餐食记录：私密菜名',{private:true}),
  entry('task','taskInstances:t','已完成事项：喝奶'),
  entry('stool','dailyRecords:stool','便便 1 次',{private:true})
 ]};
 const summary=diarySummary(facts);
 assert.deepEqual(summary,[
  {kind:'milk',label:'已记录奶量',value:'200 ml',detail:'2 次记录'},
  {kind:'sleep',label:'记录睡眠',value:'1 小时 42 分',detail:'2 段已结束记录'},
  {kind:'meal',label:'实际辅食 / 餐食',value:'米粥',detail:'实际餐食记录'},
  {kind:'menu',label:'菜单勾选',value:'豆腐',detail:'标记吃过，未记录实际用餐'}
 ]);
 const model={date:day,birthday:'2025-10-20',savedDates:[],title:'回忆',body:'普通故事',saved:true,style:'parent',selectedStyle:'parent',loaded:true,busy:false,facts};
 const html=diaryView(model,{today:day});
 assert.match(html,/普通故事/);
 assert.doesNotMatch(html,/id="diary-summary"|data-diary-summary|这一天的小记录|200 ml|1 小时 42 分|米粥|豆腐|私密菜名|888 ml|999 ml|800 分钟|南瓜|便便/);
 assert.deepEqual(diarySummary({entries:[]}),[]);
 assert.deepEqual(diarySummary({entries:[entry('milk','dailyRecords:z','喝奶 0 ml')]}),[{kind:'milk',label:'已记录奶量',value:'0 ml',detail:'1 次记录'}]);
 assert.equal(diarySummary({entries:[entry('sleep','sleepSessions:z','小睡 不足 1 分钟')]} )[0].value,'不足 1 分钟');
});
test('age is derived only from valid birthday and actual diary day',()=>{
 assert.equal(diaryAge('2025-05-20','2026-07-20'),'14 个月');
 assert.equal(diaryAge('2025-05-21','2026-07-20'),'13 个月');
 assert.equal(diaryAge('2026-07-20','2026-07-20'),'出生第 1 天');
 assert.equal(diaryAge('2026-07-18','2026-07-20'),'出生第 3 天');
 assert.equal(diaryAge('2026-07-21','2026-07-20'),'');
 assert.equal(diaryAge('2026-02-30','2026-07-20'),'');
 assert.equal(diaryAge('','2026-07-20'),'');
 assert.equal(diaryAge('2026-01-31','2026-02-28'),'1 个月');
 assert.equal(diaryAge('2024-01-31','2024-02-29'),'1 个月');
});

test('sleep summaries do not add possibly overlapping intervals and never claim multiple short naps total less than a minute',()=>{
 const sleep=(id,occurredAt,label)=>({id:'sleepSessions:'+id,kind:'sleep',occurredAt,label});
 const cards=diarySummary({entries:[sleep('s1','2026-12-24T00:00:00Z','夜间睡眠 60 分钟'),sleep('s2','2026-12-24T00:30:00Z','小睡 42 分钟')]});
 assert.equal(cards[0].value,'2 段记录');
 assert.match(cards[0].detail,/合计待核对/);
 const missing=diarySummary({entries:[sleep('s1','2026-12-24T00:00:00Z','夜间睡眠 60 分钟'),sleep('s2','2026-12-24','小睡 42 分钟')]});
 assert.match(missing[0].detail,/合计待核对/);
 const short=diarySummary({entries:[sleep('a','2026-12-24T00:00:00Z','小睡 不足 1 分钟'),sleep('b','2026-12-24T01:00:00Z','小睡 不足 1 分钟')]});
 assert.equal(short[0].value,'2 段短睡眠记录');
 assert.match(short[0].detail,/未合计/);
});
test('same-name actual and marked meal are not displayed twice as eating events',()=>{
 const meal=(id,label)=>({id:'weeklyMenus:w:'+id,kind:'meal',label});
 const cards=diarySummary({entries:[meal('a','实际餐食记录：米粥'),meal('b','菜单已标记吃过：米粥'),meal('c','菜单已标记吃过：豆腐')]});
 assert.deepEqual(cards.map(({kind,value})=>[kind,value]),[['meal','米粥'],['menu','豆腐']]);
});

test('facts and story context reach writer and persistence while only the story is rendered',async()=>{
 const repository=repo(),todayEntry={kind:'milk',id:'dailyRecords:today-milk',label:'喝奶 120 ml',detail:'',occurredAt:'2026-12-24T08:00:00Z',private:false};
 const storyContext={version:1,events:[todayEntry],comparisons:[{kind:'firstMilk',current:120,reference:999,unit:'ml',referenceDate:prior}]};
 let received;
 const session=createDiarySession({...options(repository),
   build:async(_repository,context)=>({...facts(context),entries:[todayEntry],storyContext}),
   generate:(input,{style})=>{received=input.storyContext;return{title:'今日时光',body:'今天这笔奶记录了 120 ml。',style}}
 });
 await session.setBaby('a','果果','2025-10-20');
 assert.equal(await session.generateDraft(),true);
 assert.deepEqual(received,storyContext);
 assert.deepEqual(session.state().facts.entries,[todayEntry]);
 assert.deepEqual(session.state().facts.storyContext,storyContext);
 const html=diaryView(session.state(),{today:day});
 assert.match(html,/今天这笔奶记录了 120 ml/);assert.doesNotMatch(html,/999 ml|id="diary-summary"|data-diary-summary|这一天的小记录/);
 assert.match(html,/时间线/);assert.match(html,/本地模板/);
 assert.equal(await session.save(),true);
 const record=await getDiary(repository,{babyId:'a',date:day});
 assert.deepEqual(record.facts.storyContext,storyContext);
 assert.deepEqual(record.facts.entries,[todayEntry]);
 assert.deepEqual(Object.keys(record.facts.storyContext).sort(),['comparisons','events','version']);
 assert.equal(record.body,'今天这笔奶记录了 120 ml。');
 assert.equal(session.state().editing,false);
});

test('generation status follows public timeline context before falling back to daily summary facts',async()=>{
 const repository=repo();
 const sleepEnd={kind:'sleepEnd',id:'sleepSessions:midnight',occurredAt:'2026-12-24T00:00:00+08:00',label:'夜间睡眠结束',detail:'',private:false};
 const rawEntry={kind:'milk',id:'dailyRecords:raw',occurredAt:'2026-12-24T08:00:00Z',label:'喝奶 100 ml',detail:'',private:false};
 const generate=(input,{style})=>({title:'当天日记',body:'按证据生成。',style});
 const run=async(entries,storyContext)=>{
   const session=createDiarySession({...options(repository),generate,build:async(_repo,ctx)=>({...facts(ctx),entries,...(storyContext===undefined?{}:{storyContext})})});
   await session.setBaby('a','果果');
   assert.equal(await session.generateDraft(),true);
   return session.state();
 };
 const midnight=await run([],{version:1,events:[sleepEnd],comparisons:[]});
 assert.equal(midnight.status,'');
 assert.match(diaryView(midnight,{today:day}),/按证据生成/);
 assert.doesNotMatch(diaryView(midnight,{today:day}),/暂无可用于日记的记录/);
 assert.match((await run([rawEntry],{version:1,events:[],comparisons:[]})).status,/暂无可用于日记的记录/);
 assert.match((await run([rawEntry],{version:1,events:[{...sleepEnd,private:true}],comparisons:[]})).status,/暂无可用于日记的记录/);
 assert.equal((await run([rawEntry],undefined)).status,'');
 assert.match((await run([],undefined)).status,/暂无可用于日记的记录/);
});
