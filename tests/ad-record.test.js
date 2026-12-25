import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { createCountRecord, persistCountRecord, updateDailyRecord, createNumericRecord } from '../src/features/records/records.js';
import { createBackup, importBackup, restoreBackupIntoEmpty } from '../src/features/backup/backup.js';
import { parseAndValidateBackup } from '../src/features/backup/validate.js';
import { auditAndMarkV2 } from '../src/features/migration/v2.js';
import { dailyTrendModel } from '../src/features/growth/daily-trends.js';
import { buildTimeline } from '../src/features/growth/timeline.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import { generateDiaryDraft, buildAiDiaryPayload } from '../src/features/diary/writer.js';
import { saveDiary } from '../src/features/diary/repository.js';

const at=(day,hour,minute=0)=>new Date(2026,11,day,hour,minute).toISOString();
const now=()=>new Date(2026,11,25,18);
const babies=[{id:'b1',name:'甲'},{id:'b2',name:'乙'}];
const settings={id:'global',activeBabyId:'b1'};
const ad=(id,extra={})=>({id,babyId:'b1',type:'ad',value:1,unit:'次',occurredAt:at(24,8),note:'',...extra});
const urine={id:'old-urine',babyId:'b1',type:'urine',value:2,unit:'次',occurredAt:at(24,10),note:'旧记录不得转换'};
const invalidCounts=[0,-1,0.5,1.5,'1.5','',null,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,true,[2],{},'0x2'];

test('AD quick count is independent, private, and has no numeric dosage inference',async()=>{
  const repo=new MemoryRepository({babies,appSettings:[settings],dailyRecords:[urine]});
  const first=await persistCountRecord(repo,{babyId:'b1',type:'ad'},()=> 'ad-a',()=>new Date(at(24,8)));
  const second=await persistCountRecord(repo,{babyId:'b2',type:'ad',count:'2',occurredAt:at(24,9)},()=> 'ad-b',now);
  assert.deepEqual({type:first.type,value:first.value,unit:first.unit,private:first.private,occurredAt:first.occurredAt},{type:'ad',value:1,unit:'次',private:true,occurredAt:at(24,8)});
  assert.equal(second.value,2);assert.equal(second.babyId,'b2');
  assert.deepEqual(await repo.get('dailyRecords',urine.id),urine);
  assert.deepEqual((await repo.list('dailyRecords',{babyId:'b1'})).map(x=>x.type).sort(),['ad','urine']);
  assert.deepEqual((await repo.list('dailyRecords',{babyId:'b2'})).map(x=>x.type),['ad']);
  for(const count of invalidCounts)assert.throws(()=>createCountRecord({babyId:'b1',type:'ad',count,occurredAt:at(24,8)}),/次数/);
  for(const value of [undefined,...invalidCounts])assert.throws(()=>createNumericRecord({babyId:'b1',type:'ad',value,occurredAt:at(24,8)}),/次数/);
  assert.throws(()=>createCountRecord({babyId:'b1',type:'ad',count:1,occurredAt:'2026-02-30T08:00'}),/时间/);
  const numericRoute=createNumericRecord({babyId:'b1',type:'ad',value:2,unit:'ml',occurredAt:at(24,8)},()=> 'ad-c');
  assert.equal(numericRoute.unit,'次');assert.equal(numericRoute.private,true);
});

test('AD edit cannot change type or baby, validates actual date/count, deletion leaves old urine and other babies intact',async()=>{
  const original=ad('ad-a',{private:false,createdAt:at(24,8)});
  const other=ad('ad-b',{babyId:'b2'});
  const repo=new MemoryRepository({babies,appSettings:[settings],dailyRecords:[urine,original,other]});
  const patch={id:original.id,babyId:'b1',expectedActiveBabyId:'b1'};
  for(const value of [...invalidCounts,undefined]) {
    await assert.rejects(updateDailyRecord(repo,{...patch,value},now),/次数/);
    assert.deepEqual(await repo.get('dailyRecords',original.id),original);
  }
  await assert.rejects(updateDailyRecord(repo,{...patch,babyId:'b2',value:1},now),/宝宝/);
  await assert.rejects(updateDailyRecord(repo,{...patch,value:1,occurredAt:'2026-12-26T00:00'},now),/时间/);
  await repo.put('appSettings',{...settings,activeBabyId:'b2'});
  await assert.rejects(updateDailyRecord(repo,{...patch,value:1},now),/宝宝/);
  await repo.put('appSettings',settings);
  const edited=await updateDailyRecord(repo,{...patch,value:'3',occurredAt:'2026-12-25T09:15',note:'  补记  ',type:'urine'},now);
  assert.deepEqual({id:edited.id,type:edited.type,unit:edited.unit,value:edited.value,note:edited.note,private:edited.private,occurredAt:edited.occurredAt,createdAt:edited.createdAt},{id:original.id,type:'ad',unit:'次',value:3,note:'补记',private:true,occurredAt:at(25,9,15),createdAt:original.createdAt});
  await repo.delete('dailyRecords',original.id);
  assert.equal(await repo.get('dailyRecords',original.id),undefined);
  assert.deepEqual(await repo.get('dailyRecords',urine.id),urine);
  assert.deepEqual(await repo.get('dailyRecords',other.id),other);
});

test('AD backup round trip and V2 audit preserve AD and legacy urine without conversion or schema bump',async()=>{
  const original=ad('ad-a',{value:3,private:true,note:'私密补记'});
  const repo=new MemoryRepository({babies,appSettings:[settings],dailyRecords:[urine,original]});
  const backup=await createBackup(repo,()=>at(25,17));
  assert.equal(backup.schemaVersion,2);
  const serialized=JSON.stringify(backup);
  const restored=new MemoryRepository();
  await restoreBackupIntoEmpty(restored,serialized);
  assert.deepEqual(await restored.get('dailyRecords',original.id),original);
  assert.deepEqual(await restored.get('dailyRecords',urine.id),urine);
  assert.equal((await auditAndMarkV2(restored,()=>at(25,17))).dataVersion,2);
  assert.deepEqual(await restored.get('dailyRecords',original.id),original);
  assert.deepEqual(await restored.get('dailyRecords',urine.id),urine);
  const legacy={app:'baby-growth-assistant',schemaVersion:1,data:{babies,appSettings:[settings],dailyRecords:[urine]}};
  const oldRestore=new MemoryRepository();
  await importBackup(oldRestore,JSON.stringify(legacy));
  assert.deepEqual(await oldRestore.get('dailyRecords',urine.id),urine);
  assert.equal((await oldRestore.list('dailyRecords')).length,1);
  for(const invalid of [{value:0},{value:1.5},{value:'2'},{value:-1},{value:Number.MAX_SAFE_INTEGER+1},{unit:'ml'},{unit:undefined},{occurredAt:'2026-02-30T08:00:00Z'},{occurredAt:'2026-12-24'}]){
    const bad=structuredClone(backup);bad.data.dailyRecords[1]={...original,...invalid};
    assert.throws(()=>parseAndValidateBackup(bad),/dailyRecords/);
    await assert.rejects(importBackup(restored,bad),/dailyRecords/);
    assert.deepEqual(await restored.get('dailyRecords',original.id),original);
  }
});

test('AD trend only counts actual positive integer AD events, not urine, invalid, duplicate or future records',()=>{
  const row=ad('ad-a',{value:2,occurredAt:at(24,10)});
  const source=[row,{...row},ad('ad-b',{value:1,occurredAt:at(24,16)}),ad('ad-c',{value:4,occurredAt:at(17,9)}),ad('future',{value:20,occurredAt:at(25,20)}),ad('zero',{value:0}),ad('fraction',{value:0.5}),ad('bad-unit',{value:8,unit:'ml'}),ad('bad-time',{occurredAt:'2026-11-31T08:00:00Z'}),urine];
  const model=dailyTrendModel({records:source,metric:'ad',days:7,endDate:'2026-12-25',now:now()});
  assert.equal(model.metric,'ad');assert.equal(model.unit,'次');assert.equal(model.average,3);assert.equal(model.previousAverage,4);assert.equal(model.delta,-1);
  assert.deepEqual(model.points.slice(-2),[{date:'2026-12-24',value:3,hasData:true},{date:'2026-12-25',value:0,hasData:false}]);
  const legacy=dailyTrendModel({records:source,metric:'urine',days:7,endDate:'2026-12-25',now:now()});
  assert.equal(legacy.points.at(-2).value,2);
  const noRecords=dailyTrendModel({records:[urine],metric:'ad',days:7,endDate:'2026-12-25',now:now()});
  assert.equal(noRecords.average,null);assert.ok(noRecords.points.every(point=>!point.hasData));
  const timeline=buildTimeline({dailyRecords:[row,urine,ad('ad-other',{babyId:'b2'})]},{babyId:'b1'});
  assert.equal(timeline.find(x=>x.type==='ad').title,'维生素 AD 2 次');
  assert.equal(timeline.find(x=>x.type==='urine').title,'尿尿 2 次');
  assert.deepEqual(buildTimeline({dailyRecords:[row,urine]},{babyId:'b1',type:'ad'}).map(x=>x.sourceId),[row.id]);
});

test('AD evidence stays private even if an imported legacy privacy flag is false, never enters story or AI payload',async()=>{
  const source=ad('ad-a',{value:2,private:false,note:'绝密补充剂备注',occurredAt:at(24,8)});
  const milk={id:'milk-a',babyId:'b1',type:'milk',value:180,unit:'ml',occurredAt:at(24,9)};
  const other=ad('ad-other',{babyId:'b2'});
  const repo=new MemoryRepository({babies,appSettings:[settings],dailyRecords:[source,urine,other,milk]});
  const facts=await buildDiaryFacts(repo,{babyId:'b1',date:'2026-12-24',now:now()});
  const evidence=facts.entries.find(x=>x.kind==='ad');
  assert.equal(evidence.private,true);assert.equal(evidence.label,'维生素 AD 2 次');
  assert.ok(!facts.entries.some(x=>x.id.includes('ad-other')));
  assert.ok(!facts.storyContext.events.some(x=>x.kind==='ad'));
  const draft=generateDiaryDraft(facts,{style:'parent'});
  assert.doesNotMatch(draft.body,/维生素|绝密补充剂|尿尿/);
  const payload=buildAiDiaryPayload(facts,{style:'parent'});
  assert.deepEqual(payload.lines,['09:00 喝奶 180ml']);
  const saved=await saveDiary(repo,{babyId:'b1',date:facts.date,facts,...draft},{now:()=>at(25,17)});
  assert.equal(saved.facts.entries.find(x=>x.kind==='ad').private,true);
  const backup=await createBackup(repo);
  assert.doesNotThrow(()=>parseAndValidateBackup(backup));
  const onlyAd=await buildDiaryFacts(new MemoryRepository({babies,dailyRecords:[source]}),{babyId:'b1',date:'2026-12-24',now:now()});
  assert.throws(()=>buildAiDiaryPayload(onlyAd),/暂无适合发送/);
});
