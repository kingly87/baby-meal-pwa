import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { DB_STORE_NAMES, STORE_NAMES, SCHEMA_VERSION, MOMENT_MEDIA_STORE } from '../src/core/schema.js';
import { saveMoment, getMomentMedia, deleteMoment, isMomentRecord, assertMediaCapacity } from '../src/features/moments/repository.js';
import { createBackup, previewBackup, importBackup, restoreBackupIntoEmpty, resetApplication, createMomentMediaBackup, restoreMomentMediaBackup } from '../src/features/backup/backup.js';
import { auditAndMarkV2 } from '../src/features/migration/v2.js';
import { localDateKey } from '../src/core/dates.js';

const babies=[{id:'b1',name:'合成宝宝一'},{id:'b2',name:'合成宝宝二'}];
const make=()=>new MemoryRepository({babies,appSettings:[{id:'global',activeBabyId:'b1'}]});
const at=(h)=>new Date(Date.UTC(2026,11,25,h,0,0));
const now=()=>at(10),occurredAt=at(3).toISOString();
const opts=()=>{let i=0;return {now,idFactory:()=>`synthetic-${++i}`}};
const png=new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/2ioAAAAASUVORK5CYII=','base64')],{type:'image/png'});
const photo={original:png,derivative:png};
const input={babyId:'b1',occurredAt,text:'在家翻小书',category:'memory',includeInDiary:true};
const bytes=async blob=>Array.from(new Uint8Array(await blob.arrayBuffer()));

test('V3 adds text and isolated binary stores and migrates genuine V2 text backups',async()=>{
  assert.equal(SCHEMA_VERSION,3);assert.ok(STORE_NAMES.includes('moments'));assert.ok(!STORE_NAMES.includes(MOMENT_MEDIA_STORE));assert.ok(DB_STORE_NAMES.includes(MOMENT_MEDIA_STORE));
  const old={app:'baby-growth-assistant',schemaVersion:2,data:{babies,growthDiaries:[],appSettings:[{id:'global',activeBabyId:'b1',dataVersion:2}]}};
  const repo=new MemoryRepository();await restoreBackupIntoEmpty(repo,old);
  assert.deepEqual(await repo.list('babies'),babies);
  assert.deepEqual(await repo.list('moments'),[]);
  assert.deepEqual(await repo.list(MOMENT_MEDIA_STORE),[]);
  await auditAndMarkV2(repo);
  assert.equal((await repo.get('appSettings','global')).dataVersion,2);
});

test('confirmed moments use stable metadata and independently stored original/derivative',async()=>{
  const repo=make(),options=opts();
  const saved=await saveMoment(repo,{...input,photo},options);
  assert.equal(saved.date,localDateKey(at(3)));
  assert.equal(saved.occurredAt,occurredAt);
  assert.ok(isMomentRecord(saved));assert.equal(saved.includeInDiary,true);
  const exported=await repo.exportAll();
  assert.deepEqual(exported.moments,[saved]);assert.ok(!(MOMENT_MEDIA_STORE in exported));
  assert.ok(!JSON.stringify(exported).includes('original'));
  const media=await getMomentMedia(repo,{babyId:'b1',id:saved.id});
  assert.deepEqual(await bytes(media.original),await bytes(png));assert.equal(media.derivative.type,'image/png');
  assert.equal((await repo.list(MOMENT_MEDIA_STORE)).length,1);
  const changed=await saveMoment(repo,{babyId:'b1',id:saved.id,occurredAt:at(2).toISOString(),text:'新手记'},options);
  assert.equal(changed.id,saved.id);assert.equal(changed.createdAt,saved.createdAt);assert.equal(changed.mediaId,saved.mediaId);
  assert.ok(await getMomentMedia(repo,{babyId:'b1',id:saved.id}));
  const cleared=await saveMoment(repo,{babyId:'b1',id:saved.id,photo:null},options);
  assert.equal(cleared.mediaId,undefined);assert.deepEqual(await repo.list(MOMENT_MEDIA_STORE),[]);
});

test('private and photo-only records are excluded from diary; actual meal is independent',async()=>{
  const repo=make(),options=opts();
  for(const extra of [{category:'private',photo},{text:'',photo}]){
    const item=await saveMoment(repo,{...input,...extra},options);
    assert.equal(item.includeInDiary,false);
  }
  const meal=await saveMoment(repo,{...input,category:'meal',text:'南瓜饭'},options);
  assert.equal(meal.category,'meal');assert.equal(meal.includeInDiary,true);assert.deepEqual(await repo.list('weeklyMenus'),[]);
});

test('strict input/owner checks leave old record and photo intact on failure',async()=>{
  const repo=make(),options=opts();const saved=await saveMoment(repo,{...input,photo},options);
  for(const patch of [{babyId:'b2'}, {occurredAt:'2026-02-30T08:00:00Z'}, {occurredAt:at(11).toISOString()}, {category:'unknown'},{text:'X'.repeat(1001)}, {text:'',photo:null},{includeInDiary:'true'},{photo:{original:new Blob(['not PNG'],{type:'image/png'}),derivative:png}}]){
    await assert.rejects(saveMoment(repo,{babyId:'b1',id:saved.id,...patch},options));
    assert.deepEqual(await repo.get('moments',saved.id),saved);
    assert.ok(await getMomentMedia(repo,{babyId:'b1',id:saved.id}));
  }
  await assert.rejects(getMomentMedia(repo,{babyId:'b2',id:saved.id}),/找不到/);
  await assert.rejects(deleteMoment(repo,{babyId:'b2',id:saved.id}),/当前宝宝/);
  await repo.put('appSettings',{id:'global',activeBabyId:'b2'});
  await assert.rejects(saveMoment(repo,{...input,id:saved.id},options),/已切换/);
  await assert.rejects(deleteMoment(repo,{babyId:'b1',id:saved.id}),/已切换/);
});

test('replace/delete preserve ownership and change date on media; failed transaction rolls back',async()=>{
  const repo=make(),options=opts();
  const saved=await saveMoment(repo,{...input,photo},options);
  const next=await saveMoment(repo,{babyId:'b1',id:saved.id,occurredAt:'2026-12-23T12:00:00.000Z',photo},options);
  assert.equal(next.id,saved.id);assert.notEqual(next.mediaId,saved.mediaId);
  assert.equal((await repo.get(MOMENT_MEDIA_STORE,next.mediaId)).date,next.date);
  assert.equal(await repo.get(MOMENT_MEDIA_STORE,saved.mediaId),undefined);
  await deleteMoment(repo,{babyId:'b1',id:saved.id});
  assert.deepEqual(await repo.list('moments'),[]);assert.deepEqual(await repo.list(MOMENT_MEDIA_STORE),[]);
  class Fail extends MemoryRepository { async put(store,value){if(store==='moments')throw new Error('simulated failure');return super.put(store,value)} }
  const failure=new Fail({babies});
  await assert.rejects(saveMoment(failure,{...input,photo},opts()),/simulated failure/);
  assert.deepEqual(await failure.list(MOMENT_MEDIA_STORE),[]);
});

test('standard backup roundtrip keeps photo reference, no bytes; separate binary restore recovers exact photos',async()=>{
  const repo=make(),options=opts();const saved=await saveMoment(repo,{...input,photo},options);
  const json=await createBackup(repo),archive=await createMomentMediaBackup(repo);
  assert.equal(json.photoReferenceCount,1);assert.equal(previewBackup(json).photoReferenceCount,1);
  assert.ok(!JSON.stringify(json).includes('image/png'));
  assert.ok(archive instanceof Blob);assert.ok(archive.size>2*png.size);
  const restored=new MemoryRepository();
  await restoreBackupIntoEmpty(restored,JSON.stringify(json));
  assert.deepEqual(await restored.get('moments',saved.id),saved);
  assert.equal(await getMomentMedia(restored,{babyId:'b1',id:saved.id}),null);
  assert.deepEqual(await restoreMomentMediaBackup(restored,archive),{mediaCount:1,skippedCount:0});
  const media=await getMomentMedia(restored,{babyId:'b1',id:saved.id});
  assert.deepEqual(await bytes(media.original),await bytes(png));
  assert.deepEqual(await restoreMomentMediaBackup(restored,archive),{mediaCount:0,skippedCount:1});
  await importBackup(restored,json); // same exact ownership retains local media
  assert.ok(await getMomentMedia(restored,{babyId:'b1',id:saved.id}));
});

test('binary restore rejects mismatched data, malformed archives, and changed image bytes without partial writes',async()=>{
  const repo=make(),options=opts();await saveMoment(repo,{...input,photo},options);await saveMoment(repo,{...input,text:'two',photo},options);
  const archive=await createMomentMediaBackup(repo),json=await createBackup(repo),target=new MemoryRepository();await restoreBackupIntoEmpty(target,json);
  const corrupted=new Uint8Array(await archive.arrayBuffer());corrupted[corrupted.length-1]^=1;
  for(const bad of [new Blob(['bad']),archive.slice(0,archive.size-1),new Blob([corrupted]),new Blob([archive,'extra'])]){
    await assert.rejects(restoreMomentMediaBackup(target,bad));
    assert.deepEqual(await target.list(MOMENT_MEDIA_STORE),[]);
  }
  const stale=structuredClone(json);stale.data.moments.pop();
  const unrelated=new MemoryRepository();await restoreBackupIntoEmpty(unrelated,stale);
  await assert.rejects(restoreMomentMediaBackup(unrelated,archive),/不匹配/);
  assert.deepEqual(await unrelated.list(MOMENT_MEDIA_STORE),[]);
});

test('ordinary import refuses losing local photos unless explicitly authorized; reset clears binary store',async()=>{
  const repo=make(),options=opts();const saved=await saveMoment(repo,{...input,photo},options);
  const old={app:'baby-growth-assistant',schemaVersion:2,data:{babies,growthDiaries:[]}};
  await assert.rejects(importBackup(repo,old),/不会自动删除照片/);
  assert.deepEqual(await repo.get('moments',saved.id),saved);assert.ok(await getMomentMedia(repo,{babyId:'b1',id:saved.id}));
  await importBackup(repo,old,{discardUnmatchedMedia:true});
  assert.deepEqual(await repo.list(MOMENT_MEDIA_STORE),[]);assert.deepEqual(await repo.list('moments'),[]);
  await saveMoment(repo,{...input,photo},options);
  await resetApplication(repo);assert.deepEqual(await repo.list(MOMENT_MEDIA_STORE),[]);
});

test('malformed moments or duplicate references in a JSON backup are rejected before replacement',async()=>{
  const repo=make(),options=opts();const saved=await saveMoment(repo,{...input,photo},options);const json=await createBackup(repo);
  for(const corrupt of [
    b=>delete b.data.moments,b=>b.schemaVersion=2,b=>b.data.moments[0].private=true,b=>b.data.moments[0].includeInDiary='true',
    b=>b.data.moments[0].date='2026-02-30',b=>b.data.moments[0].text='',
    b=>b.data.moments.push({...b.data.moments[0],id:'another'}),
    b=>b.data.moments[0].rawPhoto=photo,b=>b.data.momentMedia=[]
  ]){
    const bad=structuredClone(json);corrupt(bad);await assert.rejects(importBackup(repo,bad));
    assert.deepEqual(await repo.get('moments',saved.id),saved);assert.ok(await getMomentMedia(repo,{babyId:'b1',id:saved.id}));
  }
});
test('capacity limits are explicit and bounded',()=>{
  assert.throws(()=>assertMediaCapacity(Array.from({length:501},()=>photo)),/上限/);
  const fake={original:{size:256*1024*1024},derivative:{size:1}};
  assert.throws(()=>assertMediaCapacity([fake]),/上限/);
});
