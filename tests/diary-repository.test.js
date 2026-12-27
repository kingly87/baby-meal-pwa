import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository, IndexedDbRepository } from '../src/db.js';
import { STORE_NAMES } from '../src/core/schema.js';
import { createBackup, importBackup, previewBackup, restoreBackupIntoEmpty, resetApplication } from '../src/features/backup/backup.js';
import { auditAndMarkV2 } from '../src/features/migration/v2.js';
import { diaryId, isDiaryDate, getDiary, listDiaries, saveDiary, deleteDiary } from '../src/features/diary/repository.js';

const date = '2026-12-24';
const t1 = '2026-12-24T12:00:00.000Z';
const t2 = '2026-12-24T12:10:00.000Z';
const earlier = '2026-12-23T12:00:00.000Z';
function input(babyId='b1', day=date) {
  return { babyId, date:day, title:'Daily memories', body:'Edited diary', style:'baby', facts:{
    babyId, date:day, babyName:`Baby ${babyId}`, entries:[
      {kind:'meal',id:'meal-1',occurredAt:`${day}T12:00:00+08:00`,label:'Lunch',detail:'Pumpkin porridge',private:false},
      {kind:'growth',id:'growth-1',occurredAt:day,label:'Growth',detail:'',private:true}
    ]
  } };
}
const makeRepo = () => new MemoryRepository({babies:[{id:'b1',name:'Baby 1'},{id:'b2',name:'Baby 2'}]});

test('diary saves a stable per-baby per-date record, updates style/body and preserves original save time', async () => {
  const repo=makeRepo();
  const first=await saveDiary(repo,input(),{now:()=>t1});
  assert.equal(first.createdAt,t1);
  assert.equal(first.updatedAt,t1);
  assert.equal(first.id,diaryId('b1',date));
  const saved=await saveDiary(repo,{...input(),title:'Updated title',body:'New edit',style:'parent'},{now:()=>t2});
  assert.equal(saved.id,first.id);
  assert.equal(saved.createdAt,t1);
  assert.equal(saved.updatedAt,t2);
  assert.equal(saved.body,'New edit');
  assert.deepEqual(await getDiary(repo,{babyId:'b1',date}),saved);
  assert.equal((await listDiaries(repo,{babyId:'b1'})).length,1);
  const skewed=await saveDiary(repo,input(),{now:()=>earlier});
  assert.equal(skewed.updatedAt,t2);
});

test('diaries isolate babies, sort by date, and delete only selected day', async () => {
  const repo=makeRepo();
  await saveDiary(repo,input('b2'));
  await saveDiary(repo,input('b1','2026-12-23'));
  await saveDiary(repo,input('b1'));
  assert.deepEqual((await listDiaries(repo,{babyId:'b1'})).map(r=>r.date),[date,'2026-12-23']);
  assert.equal((await listDiaries(repo,{babyId:'b2'})).length,1);
  assert.equal(await getDiary(repo,{babyId:'b2',date:'2026-12-23'}),undefined);
  await deleteDiary(repo,{babyId:'b1',date});
  assert.equal(await getDiary(repo,{babyId:'b1',date}),undefined);
  assert.ok(await getDiary(repo,{babyId:'b2',date}));
  assert.equal(await deleteDiary(repo,{babyId:'b1',date}),false);
  assert.notEqual(diaryId('b1',date),diaryId('b2',date));
});

test('diary rejects invalid dates, input, cross-baby facts, missing baby and corrupt records without writing', async () => {
  const repo=makeRepo();
  assert.equal(isDiaryDate('2026-02-29'),false);
  assert.equal(isDiaryDate('2024-02-29'),true);
  for(const candidate of [{...input(),date:'2026-02-31'}, {...input(),style:'invalid'}, {...input(),body:'  '}, {...input(),facts:input('b2').facts}, input('missing'), {...input(), facts:{...input().facts,entries:[{...input().facts.entries[0],occurredAt:'2026-02-30T10:00:00Z'}]}}]) {
    await assert.rejects(saveDiary(repo,candidate));
  }
  assert.deepEqual(await repo.list('growthDiaries'),[]);
  await repo.put('growthDiaries',{id:diaryId('b1',date),babyId:'b2',date});
  await assert.rejects(saveDiary(repo,input()));
  await assert.rejects(getDiary(repo,{babyId:'b1',date}));
  assert.equal((await repo.list('growthDiaries')).length,1);
});

test('manual diary with no observations can be saved and snapshots are independent from caller objects', async () => {
  const repo=makeRepo();
  const original=input();
  original.facts.entries=[];
  const saved=await saveDiary(repo,original);
  original.facts.entries.push(input().facts.entries[0]);
  saved.facts.babyName='Changed';
  assert.deepEqual((await getDiary(repo,{babyId:'b1',date})).facts.entries,[]);
  assert.equal((await getDiary(repo,{babyId:'b1',date})).facts.babyName,'Baby b1');
});

test('old backups restore with empty diary store and preserve original records; current round trip preserves diaries', async () => {
  const old={app:'baby-growth-assistant',schemaVersion:1,exportedAt:t1,data:{babies:[{id:'b1',name:'Baby 1'}],dailyRecords:[{id:'r1',babyId:'b1',type:'milk',value:100,occurredAt:t1}]}};
  const repo=new MemoryRepository();
  assert.equal(previewBackup(old).schemaVersion,1);
  await restoreBackupIntoEmpty(repo,old);
  assert.equal((await repo.list('dailyRecords')).length,1);
  assert.deepEqual(await listDiaries(repo,{babyId:'b1'}),[]);
  await saveDiary(repo,input(),{now:()=>t2});
  const backup=await createBackup(repo,()=>t2);
  assert.equal(backup.schemaVersion,3);
  assert.equal(backup.counts.growthDiaries,1);
  assert.equal(previewBackup(backup).schemaVersion,3);
  const restored=new MemoryRepository();
  await restoreBackupIntoEmpty(restored,JSON.stringify(backup));
  assert.deepEqual(await restored.exportAll(),await repo.exportAll());
  await auditAndMarkV2(restored,()=>t2);
  await resetApplication(restored);
  assert.deepEqual(await restored.list('growthDiaries'),[]);
  // Legacy overwrite is intentional and clears newly added stores only after validation.
  await importBackup(repo,JSON.stringify(old));
  assert.deepEqual(await repo.list('growthDiaries'),[]);
});

test('new or malformed backup cannot silently drop diary records',async()=>{
  const repo=makeRepo();
  await saveDiary(repo,input(),{now:()=>t1});
  const source=await createBackup(repo);
  const malformeds=[b=>delete b.data.growthDiaries,b=>b.data.growthDiaries=null,
    b=>b.data.growthDiaries[0].babyId='b2',b=>b.data.growthDiaries[0].facts.babyId='b2',
    b=>b.data.growthDiaries[0].id='forged-id',b=>b.data.growthDiaries[0].updatedAt='2026-01-01T12:00:00Z',
    b=>b.data.growthDiaries.push({...b.data.growthDiaries[0]}),b=>b.schemaVersion=1];
  for(const corrupt of malformeds){const candidate=structuredClone(source);corrupt(candidate);await assert.rejects(importBackup(repo,candidate));}
  assert.deepEqual(await repo.exportAll(),source.data);
});

test('existing baby deletion flow covers the diary store', async () => {
  const repo=makeRepo();
  await saveDiary(repo,input()); await saveDiary(repo,input('b2'));
  for(const name of STORE_NAMES)for(const item of await repo.list(name,{babyId:'b1'}))await repo.delete(name,item.id);
  await repo.delete('babies','b1');
  assert.deepEqual(await repo.list('growthDiaries',{babyId:'b1'}),[]);
  assert.ok(await getDiary(repo,{babyId:'b2',date}));
});

test('IndexedDB schema upgrade adds only missing diary and moment stores, preserving old stores',async()=>{
  const stores=new Map(STORE_NAMES.filter(s=>!['growthDiaries','moments'].includes(s)).map(name=>[name,[]]));
  stores.get('babies').push({id:'b1',name:'Baby 1'});
  const created=[];
  const db={objectStoreNames:{contains:name=>stores.has(name)},createObjectStore(name,{keyPath}){assert.equal(keyPath,'id');created.push(name);stores.set(name,[])}};
  const indexedDB={open(name,version){assert.equal(name,'babyGrowthAssistantV1');assert.equal(version,3);const request={result:db};queueMicrotask(()=>{request.onupgradeneeded();request.onsuccess();});return request;}};
  const repo=new IndexedDbRepository({indexedDB});
  await repo.open();
  assert.deepEqual(created,['growthDiaries','moments','momentMedia']);
  assert.deepEqual(stores.get('babies'),[{id:'b1',name:'Baby 1'}]);
});

function storyContext(day = date) {
  return { version: 1, events: [
    {kind:'sleepStart',id:'sleepSessions:s1',occurredAt:'2026-12-23T16:15:00Z',label:'Sleep starts',detail:'',private:false},
    {kind:'sleepEnd',id:'sleepSessions:s1',occurredAt:'2026-12-24T01:00:00Z',label:'Sleep ends',detail:'525 min'},
    {kind:'milk',id:'dailyRecords:m1',occurredAt:'2026-12-24T03:00:00Z',label:'Milk 150 ml',detail:'',private:false},
    {kind:'growth',id:'growthMeasurements:g1',occurredAt:day,label:'Growth',detail:''}
  ], comparisons: [
    {kind:'nightSleep',current:525,reference:500,unit:'min',referenceDate:'2026-12-23'},
    {kind:'firstMilk',current:150,reference:130,unit:'ml',referenceDate:'2026-12-23'},
    {kind:'firstMilkRecent',current:150,reference:142.5,unit:'ml',sampleCount:5}
  ] };
}

test('story context is an optional independently saved minimal snapshot, with no schema upgrade', async()=>{
  const repo=makeRepo();
  const original=input();
  original.facts.storyContext=storyContext();
  original.facts.unneededPrivateHistory=[{secret:'not saved'}];
  const expected=structuredClone(original.facts.storyContext);
  const saved=await saveDiary(repo,original,{now:()=>t1});
  assert.equal(saved.facts.unneededPrivateHistory,undefined);
  assert.deepEqual(saved.facts.storyContext,expected);
  original.facts.storyContext.events[0].label='Mutated';
  saved.facts.storyContext.comparisons[0].current=0;
  assert.deepEqual((await getDiary(repo,{babyId:'b1',date})).facts.storyContext,expected);
  assert.equal((await createBackup(repo)).schemaVersion,3);
  const updated=await saveDiary(repo,{...input(),facts:{...input().facts,storyContext:expected}},{now:()=>t2});
  assert.equal(updated.createdAt,t1);
  assert.deepEqual(updated.facts.storyContext,expected);
});

test('current JSON export and restore preserve context as well as an existing no-context diary without rewriting',async()=>{
  const repo=makeRepo();
  const old=await saveDiary(repo,input('b2'),{now:()=>t1});
  const fresh=input();fresh.facts.storyContext=storyContext();
  const newlySaved=await saveDiary(repo,fresh,{now:()=>t2});
  const backup=await createBackup(repo,()=>t2);
  const restored=new MemoryRepository();
  await restoreBackupIntoEmpty(restored,JSON.stringify(backup));
  assert.deepEqual(await getDiary(restored,{babyId:'b1',date}),newlySaved);
  assert.deepEqual(await getDiary(restored,{babyId:'b2',date}),old);
  assert.equal(Object.hasOwn((await getDiary(restored,{babyId:'b2',date})).facts,'storyContext'),false);
  assert.equal(previewBackup(backup).schemaVersion,3);
  await auditAndMarkV2(restored,()=>t2);
  assert.deepEqual(await getDiary(restored,{babyId:'b2',date}),old);
});

test('empty story context remains valid with a handwritten no-observation diary',async()=>{
  const repo=makeRepo();const draft=input();draft.facts.entries=[];draft.facts.storyContext={version:1,events:[],comparisons:[]};
  assert.deepEqual((await saveDiary(repo,draft)).facts.storyContext,draft.facts.storyContext);
});

const corruptStory=[
  c=>c.version=2,c=>c.history=[{private:'raw history'}],
  c=>c.events[0].private=true,c=>c.events[0].private='false',c=>c.events[0].kind='stool',
  c=>c.events[0].occurredAt='2026-12-22T23:00:00Z',c=>c.events[0].occurredAt='2026-02-30T23:00:00Z',
  c=>c.events[3].occurredAt='2026-12-23',c=>c.events[1].kind='sleepStart',
  c=>c.events[0].rawHistory={secret:'hidden'},c=>c.events[0].label='  ',c=>c.events[0].id='',
  c=>c.comparisons[0].unit='ml',c=>c.comparisons[1].unit='min',c=>c.comparisons[2].unit='min',
  c=>c.comparisons[0].current=-1,c=>c.comparisons[0].reference=Infinity,c=>c.comparisons[2].reference=NaN,
  c=>c.comparisons[0].referenceDate='2026-12-22',c=>delete c.comparisons[1].referenceDate,
  c=>c.comparisons[0].sampleCount=3,c=>c.comparisons[2].sampleCount=2,c=>c.comparisons[2].sampleCount=8,
  c=>c.comparisons[2].sampleCount=3.5,c=>delete c.comparisons[2].sampleCount,c=>c.comparisons[2].referenceDate='2026-12-23',
  c=>c.comparisons[2].rawDailyRecords=[{milk:1}],c=>c.comparisons.push({...c.comparisons[0]}),
  c=>c.comparisons[0].kind='other',c=>delete c.events[0],c=>delete c.comparisons[0]
];

test('story context rejects malformed or private evidence and malformed aggregate records before writing',async()=>{
  const repo=makeRepo();
  const previous=await saveDiary(repo,input(),{now:()=>t1});
  for(const corrupt of corruptStory){
    const draft=input();draft.facts.storyContext=storyContext();corrupt(draft.facts.storyContext);
    await assert.rejects(saveDiary(repo,draft,{now:()=>t2}));
    assert.deepEqual(await getDiary(repo,{babyId:'b1',date}),previous);
  }
});

test('backup validation rejects invalid story context before replacement, keeping original data',async()=>{
  const repo=makeRepo();const draft=input();draft.facts.storyContext=storyContext();
  await saveDiary(repo,draft,{now:()=>t1});
  const source=await createBackup(repo,()=>t2);
  for(const corrupt of corruptStory){
    const candidate=structuredClone(source);corrupt(candidate.data.growthDiaries[0].facts.storyContext);
    await assert.rejects(importBackup(repo,candidate));
    assert.deepEqual(await repo.exportAll(),source.data);
  }
});

test('story evidence dates survive plausible timezone differences but reject out-of-range events',async()=>{
  const repo=makeRepo();const draft=input();draft.facts.storyContext=storyContext();
  draft.facts.storyContext.events[0].occurredAt='2026-12-23T10:00:00Z'; // UTC+14 local midnight
  draft.facts.storyContext.events[1].occurredAt='2026-12-25T11:59:59Z'; // UTC-12 local end of day
  const saved=await saveDiary(repo,draft);
  assert.deepEqual(saved.facts.storyContext,draft.facts.storyContext);
  const backup=await createBackup(repo);assert.equal(previewBackup(backup).schemaVersion,3);
  draft.facts.storyContext.events[1].occurredAt='2026-12-25T12:00:00Z';
  await assert.rejects(saveDiary(repo,draft));
});

test('a story context cannot re-label a private day event as public or smuggle history in backup sibling fields',async()=>{
  const repo=makeRepo();const draft=input();draft.facts.storyContext=storyContext();
  const relabeled=structuredClone(draft);
  relabeled.facts.storyContext.events[3].id='growth-1'; // existing raw private record
  await assert.rejects(saveDiary(repo,relabeled));
  await saveDiary(repo,draft);
  const source=await createBackup(repo);
  for(const inject of [r=>r.facts.privateHistory=[{secret:'hidden'}],r=>r.fullHistory=[],r=>r.facts.entries[0].rawHistory=[]]) {
    const candidate=structuredClone(source);inject(candidate.data.growthDiaries[0]);
    await assert.rejects(importBackup(repo,candidate));
    assert.deepEqual(await repo.exportAll(),source.data);
  }
});
