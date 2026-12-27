import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import { buildAiDiaryPayload, generateDiaryDraft } from '../src/features/diary/writer.js';
import { getDiary, saveDiary } from '../src/features/diary/repository.js';
import { validatePayload } from '../server/diary/worker.js';
import { createBackup, importBackup } from '../src/features/backup/backup.js';
const day = '2026-07-20';
const at = (hour, minute = 0, d = day) => new Date(d + 'T' + String(hour).padStart(2,'0') + ':' + String(minute).padStart(2,'0') + ':00').toISOString();
const now = new Date(at(23, 30));
const row = (id, text, patch = {}) => ({
  id, babyId:'b1', date:day, occurredAt:at(10), text, category:'memory',
  includeInDiary:true, private:false, createdAt:at(22), updatedAt:at(22), ...patch
});
const seed = extra => new MemoryRepository({
  babies:[{id:'b1',name:'保密姓名'},{id:'b2',name:'另一个宝宝'}],
  dailyRecords:[{id:'milk',babyId:'b1',occurredAt:at(8),type:'milk',value:180,unit:'ml'}],
  ...extra
});
const facts = repository => buildDiaryFacts(repository,{babyId:'b1',date:day,now});

test('only valid confirmed explicitly opted-in moment text enters diary, no media or private notes', async () => {
  const repository = seed({moments:[
    row('included-id','在公园看鸽子。',{mediaId:'LOCAL_MEDIA_ID'}),
    row('opted-out','OPTED_OUT',{includeInDiary:false}),
    row('private','PRIVATE_HEALTH',{category:'private',private:true,includeInDiary:false}),
    row('bad-private','BROKEN_PRIVATE',{category:'private'}),
    row('suggestion','UNCONFIRMED_DRAFT',{pendingSuggestion:true}),
    row('unknown-consent','NO_CONSENT',{includeInDiary:undefined}),
    row('another-baby','OTHER_BABY',{babyId:'b2'}),
    row('another-day','OTHER_DAY',{date:'2026-07-19',occurredAt:at(10,0,'2026-07-19')}),
    row('future','FUTURE',{date:'2026-07-21',occurredAt:at(10,0,'2026-07-21'),createdAt:at(22,0,'2026-07-21'),updatedAt:at(22,0,'2026-07-21')}),
    row('wrong-local-day','WRONG_DAY',{occurredAt:at(12,0,'2026-07-17')}),
    row('only-photo','',{mediaId:'PHOTO_ONLY',includeInDiary:false})
  ]});
  const snapshot=await facts(repository);
  assert.deepEqual(snapshot.entries.map(e=>e.kind),['milk','moment']);
  const forbidden=/LOCAL_MEDIA_ID|OPTED_OUT|PRIVATE_HEALTH|BROKEN_PRIVATE|UNCONFIRMED_DRAFT|NO_CONSENT|OTHER_BABY|OTHER_DAY|FUTURE|WRONG_DAY|PHOTO_ONLY/;
  assert.doesNotMatch(JSON.stringify(snapshot),forbidden);
  for(const style of ['parent','baby','storybook']){
    const draft=generateDiaryDraft(snapshot,{style});
    assert.match(draft.body,/在公园看鸽子/);
    assert.doesNotMatch(draft.body,forbidden);
  }
  const payload=buildAiDiaryPayload(snapshot);
  assert.deepEqual(payload.lines,['08:00 喝奶 180ml','10:00 生活随记（家长确认）：在公园看鸽子。']);
  assert.doesNotMatch(JSON.stringify(payload),/LOCAL_MEDIA_ID|included-id|保密姓名|b1|2026-07-20/);
  assert.deepEqual(validatePayload(payload),payload);
});

test('moved-zone moment retains its business day and no invented wall-clock time',async()=>{
  const repository=seed({dailyRecords:[],moments:[row('moved','跨区后的原日手记',{occurredAt:at(23,59,'2026-07-19')})]});
  const snapshot=await facts(repository);
  assert.equal(snapshot.entries[0].occurredAt,day);
  assert.deepEqual(buildAiDiaryPayload(snapshot).lines,['生活随记（家长确认）：跨区后的原日手记']);
  const previous=await buildDiaryFacts(repository,{babyId:'b1',date:'2026-07-19',now});
  assert.equal(previous.entries.length,0);
  const draft=generateDiaryDraft(snapshot);
  assert.match(draft.body,/跨区后的原日手记/);
  assert.doesNotMatch(draft.body,/23:59|夜里11点/);
  await saveDiary(repository,{...draft,babyId:'b1',date:day,facts:snapshot});
});

test('moment-only day is narratable in three styles; no unconfirmed content and date remains grounded',async()=>{
  const repository=seed({dailyRecords:[],moments:[row('meal','餐桌上是一碗南瓜粥。',{category:'meal',occurredAt:at(12,25)})]});
  const snapshot=await facts(repository);
  assert.equal(snapshot.entries[0].kind,'mealMoment');
  for(const style of ['parent','baby','storybook']){
    const draft=generateDiaryDraft(snapshot,{style});
    assert.match(draft.body,/南瓜粥/);
    assert.doesNotMatch(draft.body,/吃了|吃完|胃口|食量/);
  }
  assert.deepEqual(buildAiDiaryPayload(snapshot).lines,['12:25 餐食随记（家长确认）：餐桌上是一碗南瓜粥。']);
});

test('exact matching nearby meal notes do not double-narrate; distinct and later notes remain',async()=>{
  const repository=seed({
    weeklyMenus:[{id:'plan',babyId:'b1',days:[{date:day,meals:[
      {id:'actual',status:'eaten',name:'计划食物',mealType:'lunch',actualMeal:{name:'南瓜粥',occurredAt:at(12),amount:'80g'}},
      {id:'not-eaten',status:'planned',name:'不能写的计划菜'},
      {id:'marked',status:'eaten',name:'豆腐'}
    ]}]}],
    moments:[
      row('duplicate','南瓜粥',{category:'meal',occurredAt:at(12,5)}),
      row('distinct','用小碗装了南瓜粥',{category:'meal',occurredAt:at(12,10)}),
      row('later','南瓜粥',{category:'meal',occurredAt:at(18)}),
      row('checked-title','豆腐',{category:'meal',occurredAt:at(17)})
    ]
  });
  const snapshot=await facts(repository);
  const payload=buildAiDiaryPayload(snapshot);
  assert.ok(payload.lines.some(line=>line.includes('12:00 实际餐食：午餐 南瓜粥，记录份量80g')));
  assert.ok(!payload.lines.some(line=>line.startsWith('12:05')));
  assert.ok(payload.lines.some(line=>line.includes('12:10 餐食随记（家长确认）：用小碗装了南瓜粥')));
  assert.ok(payload.lines.some(line=>line.includes('18:00 餐食随记（家长确认）：南瓜粥')));
  assert.ok(payload.lines.some(line=>line.includes('17:00 餐食随记（家长确认）：豆腐')));
  const draft=generateDiaryDraft(snapshot);
  assert.doesNotMatch(draft.body,/餐单上还勾选了豆腐|不能写的计划菜|计划食物/);
});

test('long opted-in descriptions retain content in bounded continuations without fabricated times',async()=>{
  const note='😀'.repeat(499)+'尾';
  const snapshot=await facts(seed({moments:[row('long',note)]}));
  const payload=buildAiDiaryPayload(snapshot),lines=payload.lines.filter(line=>line.includes('生活随记'));
  assert.equal(lines.length,3);
  assert.ok(lines[0].startsWith('10:00 '));
  assert.ok(lines.slice(1).every(line=>line.startsWith('生活随记（续）：')));
  assert.ok(lines.every(line=>line.length<=400));
  assert.equal(lines.map(line=>line.slice(line.indexOf('）：')+2)).join(''),note);
  assert.deepEqual(validatePayload(payload),payload);
});

test('forged or private story context cannot insert arbitrary moment not in vetted snapshot', async()=>{
  const snapshot=await facts(seed({moments:[row('one','确认内容')]}));
  const forged=structuredClone(snapshot);
  forged.storyContext.events.find(entry=>entry.kind==='moment').detail='FORGED_CONTENT';
  assert.doesNotMatch(generateDiaryDraft(forged).body,/FORGED_CONTENT/);
  assert.doesNotMatch(JSON.stringify(buildAiDiaryPayload(forged)),/FORGED_CONTENT/);
  const r=seed({});
  await assert.rejects(saveDiary(r,{babyId:'b1',date:day,title:'标题',body:'正文',style:'parent',facts:forged}),/日记内容无效/);
});

test('a confirmed moment diary snapshot saves, survives deletion of source and JSON backup round trip',async()=>{
  const repository=seed({moments:[row('one','用积木搭了一座塔')]});
  const snapshot=await facts(repository);
  const draft=generateDiaryDraft(snapshot);
  const save=await saveDiary(repository,{...draft,babyId:'b1',date:day,facts:snapshot});
  assert.match(save.body,/积木/);
  await repository.delete('moments','one');
  assert.doesNotMatch(generateDiaryDraft(await facts(repository)).body,/积木/);
  assert.equal((await getDiary(repository,{babyId:'b1',date:day})).body,save.body);
  const backup=await createBackup(repository);
  const restored=seed({});
  await importBackup(restored,JSON.stringify(backup));
  assert.deepEqual(await getDiary(restored,{babyId:'b1',date:day}),save);
});

test('legacy no-moment facts and drafts are identical when unselected/private moments exist',async()=>{
  const before=await facts(seed({}));
  const next=await facts(seed({moments:[row('one','仅归档',{includeInDiary:false}),row('two','私密观察',{category:'private',private:true,includeInDiary:false})]}));
  assert.deepEqual(next,before);
  assert.deepEqual(generateDiaryDraft(next),generateDiaryDraft(before));
  assert.deepEqual(buildAiDiaryPayload(next),buildAiDiaryPayload(before));
});

test('prompt history contains exact current system text and immutable baseline fingerprint',()=>{
  const history=readFileSync(new URL('../docs/ai-diary-prompt-history.md',import.meta.url),'utf8');
  const worker=readFileSync(new URL('../server/diary/worker.js',import.meta.url),'utf8');
  const current=worker.split(/\r?\n/).find(line=>line.startsWith('export const SYSTEM='));
  const original=history.split(/\r?\n/).find(line=>line.startsWith('export const SYSTEM='));
  assert.ok(history.includes(current));
  assert.equal(createHash('sha256').update(original).digest('hex'),'093449265f9a84f59b7f3c819e33575cef1141aa5b28d0ab4c9a6d645c7fbcdf');
});
