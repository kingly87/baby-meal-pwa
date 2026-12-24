import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import { generateDiaryDraft } from '../src/features/diary/writer.js';
import { getDiary, listDiaries, saveDiary } from '../src/features/diary/repository.js';
import { createBackup, importBackup, previewBackup, restoreBackupIntoEmpty } from '../src/features/backup/backup.js';

const date = '2026-07-20';
const prior = '2026-07-19';
const next = '2026-07-21';
const stamp = (day, hour) => new Date(day + 'T' + hour + ':00').toISOString();
function fixture() {
  const at = stamp(date, '12:05');
  return {
    babies: [{id:'qa-1',name:'QA-Baby-One',stage:'stage4'}, {id:'qa-2',name:'QA-Baby-Two',stage:'stage4'}],
    dailyRecords: [
      {id:'milk',babyId:'qa-1',type:'milk',value:137,unit:'ml',occurredAt:stamp(date,'08:00'),note:''},
      {id:'yesterday',babyId:'qa-1',type:'milk',value:991,unit:'ml',occurredAt:stamp(prior,'23:59'),note:''},
      {id:'tomorrow',babyId:'qa-1',type:'milk',value:992,unit:'ml',occurredAt:stamp(next,'00:01'),note:''},
      {id:'sensitive',babyId:'qa-1',type:'stool',value:1,unit:'\u6b21',occurredAt:stamp(date,'09:00'),note:'QA_SECRET_STOOL'},
      {id:'other',babyId:'qa-2',type:'milk',value:993,unit:'ml',occurredAt:stamp(date,'08:00'),note:''},
    ],
    sleepSessions: [
      {id:'night',babyId:'qa-1',type:'night',startAt:stamp(prior,'23:00'),endAt:stamp(date,'01:00'),durationMinutes:120,note:''},
    ],
    weeklyMenus: [
      {id:'menu',babyId:'qa-1',startDate:prior,days:[
        {date:prior,meals:[
          {id:'actual',name:'QA_PLAN_NOT_EATEN',status:'planned',mealType:'lunch',actualMeal:{name:'QA_REAL_MEAL',amount:'85g',note:'',occurredAt:at,createdAt:at,updatedAt:at}},
        ]},
        {date,meals:[
          {id:'planned',name:'QA_PLANNED_ONLY',status:'planned',mealType:'breakfast'},
          {id:'skipped',name:'QA_SKIPPED_ONLY',status:'skipped',mealType:'dinner'},
        ]}
      ]},
      {id:'menu-two',babyId:'qa-2',startDate:date,days:[{date,meals:[{id:'otherMeal',name:'QA_OTHER_BABY',status:'eaten',mealType:'lunch'}]}]},
    ],
    taskInstances: [
      {id:'auto-wake',babyId:'qa-1',date,plannedAt:stamp(date,'07:00'),title:'QA_AUTO_WAKE',type:'wake',status:'completed',actualAt:stamp(date,'07:00'),createdAt:stamp(date,'07:00'),updatedAt:stamp(date,'07:00'),ruleIndex:0},
      {id:'future-task',babyId:'qa-1',date,plannedAt:stamp(date,'19:00'),title:'QA_FUTURE_TASK',type:'custom',status:'upcoming'},
    ]
  };
}

test('diary facts and drafts are scoped to baby and actual local date, only confirmed records, private content excluded from default narratives',async()=>{
  const repo=new MemoryRepository(fixture());
  const facts=await buildDiaryFacts(repo,{babyId:'qa-1',date});
  assert.equal(facts.babyId,'qa-1');assert.equal(facts.date,date);
  const serialized=JSON.stringify(facts.entries);
  assert.match(serialized,/137/);
  assert.match(serialized,/QA_REAL_MEAL/);
  assert.doesNotMatch(serialized,/991|992|993|QA_PLAN_NOT_EATEN|QA_PLANNED_ONLY|QA_SKIPPED_ONLY|QA_OTHER_BABY|QA_FUTURE_TASK|QA_AUTO_WAKE/);
  assert.ok(facts.entries.some(item=>item.kind==='sleep'),'cross-midnight completed sleep must appear in today facts');
  assert.ok(facts.entries.some(item=>item.private===true),'sensitive stool record must be marked private');
  const previous=await buildDiaryFacts(repo,{babyId:'qa-1',date:prior});
  assert.ok(previous.entries.some(item=>item.kind==='sleep'),'cross-midnight completed sleep must appear in previous day facts too');
  assert.doesNotMatch(JSON.stringify(previous),/QA_REAL_MEAL/);
  const drafts=['parent','baby','storybook'].map(style=>generateDiaryDraft(facts,{style}));
  assert.equal(new Set(drafts.map(draft=>draft.body)).size,3,'all three style options should create distinct prose');
  for(const draft of drafts){
    assert.equal(typeof draft.title,'string'); assert.equal(typeof draft.body,'string');
    assert.match(draft.body,/QA_REAL_MEAL/);
    assert.doesNotMatch(draft.body,/QA_SECRET_STOOL|QA_PLANNED_ONLY|QA_OTHER_BABY|QA_FUTURE_TASK|QA_AUTO_WAKE/);
  }
});

test('edits survive new loads, other baby/date isolation, and full backup restore; old backup stays valid',async()=>{
  const repo=new MemoryRepository(fixture());
  const facts=await buildDiaryFacts(repo,{babyId:'qa-1',date});
  const draft=generateDiaryDraft(facts,{style:'parent'});
  await saveDiary(repo,{babyId:'qa-1',date,...draft,facts});
  await saveDiary(repo,{babyId:'qa-1',date,...draft,title:'QA manual title',body:'QA manual edit persists',facts});
  const otherFacts=await buildDiaryFacts(repo,{babyId:'qa-2',date});
  await saveDiary(repo,{babyId:'qa-2',date,...generateDiaryDraft(otherFacts,{style:'baby'}),facts:otherFacts});
  assert.equal((await getDiary(repo,{babyId:'qa-1',date})).body,'QA manual edit persists');
  assert.equal((await listDiaries(repo,{babyId:'qa-1'})).length,1);
  assert.equal((await listDiaries(repo,{babyId:'qa-2'})).length,1);
  assert.notEqual((await getDiary(repo,{babyId:'qa-2',date})).body,'QA manual edit persists');
  assert.ok(!(await getDiary(repo,{babyId:'qa-1',date:prior})));
  const payload=await createBackup(repo);
  const restored=new MemoryRepository();
  assert.equal(previewBackup(JSON.stringify(payload)).babyCount,2);
  await restoreBackupIntoEmpty(restored,JSON.stringify(payload));
  assert.equal((await getDiary(restored,{babyId:'qa-1',date})).body,'QA manual edit persists');
  assert.equal((await listDiaries(restored,{babyId:'qa-2'})).length,1);
  assert.deepEqual(await restored.list('dailyRecords',{babyId:'qa-1'}),await repo.list('dailyRecords',{babyId:'qa-1'}));
  const oldBackup={app:'baby-growth-assistant',schemaVersion:1,data:{babies:[{id:'legacy',name:'QA legacy'}]}};
  await importBackup(restored,JSON.stringify(oldBackup));
  assert.equal((await restored.list('babies'))[0].id,'legacy');
  assert.equal((await listDiaries(restored,{babyId:'legacy'})).length,0);
});

test('reading prose retains food evidence, excludes private facts and does not rewrite saved historical prose',async()=>{
  const input=fixture();
  input.dailyRecords.push(
    {id:'milk2',babyId:'qa-1',type:'milk',value:63,unit:'ml',occurredAt:stamp(date,'16:00'),note:''},
    {id:'milk-secret',babyId:'qa-1',type:'milk',value:888,unit:'ml',occurredAt:stamp(date,'17:00'),note:'QA_PRIVATE_MILK'}
  );
  input.weeklyMenus[0].days[1].meals.push({id:'marked',name:'QA_MARKED_MENU',status:'eaten',mealType:'lunch'});
  const repo=new MemoryRepository(input),facts=await buildDiaryFacts(repo,{babyId:'qa-1',date});
  const exact=JSON.stringify(facts);
  assert.match(exact,/137/);assert.match(exact,/63/);assert.match(exact,/888/);
  const styles=['parent','baby','storybook'];
  const drafts=styles.map(style=>generateDiaryDraft(facts,{style}));
  assert.equal(new Set(drafts.map(draft=>draft.body)).size,3);
  for(const draft of drafts){
    assert.match(draft.body,/QA_REAL_MEAL/);
    assert.match(draft.body,/QA_MARKED_MENU/);
    assert.doesNotMatch(draft.body,/QA_PRIVATE_MILK|QA_SECRET_STOOL|QA_PLAN_NOT_EATEN|QA_PLANNED_ONLY|QA_SKIPPED_ONLY|888/);
    assert.doesNotMatch(draft.body,/\u5173\u8054\u9910\u6b21|\u8bb0\u5f55\u4efd\u91cf|\u8de8\u65e5\u7761\u7720|\u5df2\u7ed3\u675f\u7684\u7761\u7720\u8bb0\u5f55/);
  }
  assert.equal(JSON.stringify(facts),exact,'generation must not mutate source facts');
  const archived='08:00 QA legacy style with 137 ml\n\nManual historical text.';
  const record=await saveDiary(repo,{babyId:'qa-1',date,style:'parent',title:'Old diary',body:archived,facts});
  generateDiaryDraft(await buildDiaryFacts(repo,{babyId:'qa-1',date}),{style:'storybook'});
  const loaded=await getDiary(repo,{babyId:'qa-1',date});
  assert.equal(loaded.body,archived);assert.equal(loaded.updatedAt,record.updatedAt);
});

function chronologicalFixture() {
  const day18='2026-07-18',day16='2026-07-16';
  const at=stamp(date,'12:30'),nightStart=stamp(prior,'22:37'),nightEnd=stamp(date,'08:37');
  const record=(id,babyId,value,day,hour,note='')=>({id,babyId,type:'milk',value,unit:'ml',occurredAt:stamp(day,hour),note});
  const actual={name:'QA_PUMPKIN_PORRIDGE',occurredAt:at,amount:'85g',note:'',createdAt:at,updatedAt:at};
  return {
     babies:[{id:'qa-1',name:'QA Baby One',birthday:'2025-05-20',stage:'stage4'},{id:'qa-2',name:'QA Baby Two',stage:'stage4'}],
     dailyRecords:[
        record('milk-now','qa-1',180,date,'09:12'),record('milk-afternoon','qa-1',95,date,'16:05'),
        record('milk-prev','qa-1',150,prior,'09:00'),record('milk-prev-later','qa-1',990,prior,'14:00'),
        record('milk-18','qa-1',160,day18,'10:00'),record('milk-16','qa-1',250,day16,'08:30'),
        record('milk-secret','qa-1',888,date,'10:00','QA_PRIVATE_MILK'),
        record('milk-other','qa-2',993,date,'08:00'),record('milk-other historical','qa-2',999,prior,'08:00'),
        {id:'secret-stool',babyId:'qa-1',type:'stool',value:1,unit:'\u6b21',occurredAt:stamp(date,'11:30'),note:'QA_PRIVATE_STOOL'}
     ],
     sleepSessions:[
        {id:'night-current',babyId:'qa-1',type:'night',startAt:nightStart,endAt:nightEnd,durationMinutes:600,note:''},
        {id:'night-yesterday',babyId:'qa-1',type:'night',startAt:stamp(day18,'22:57'),endAt:stamp(prior,'08:37'),durationMinutes:580,note:''},
        {id:'nap-current',babyId:'qa-1',type:'nap',startAt:stamp(date,'14:51'),endAt:stamp(date,'15:30'),durationMinutes:39,note:''},
        {id:'night-other',babyId:'qa-2',type:'night',startAt:stamp(prior,'21:00'),endAt:stamp(date,'09:00'),durationMinutes:720,note:''}
     ],
     weeklyMenus:[{id:'menu-chronological',babyId:'qa-1',startDate:prior,days:[
       {date:prior,meals:[{id:'meal-actual',name:'QA_PLANNED_DISAGREEMENT',status:'planned',mealType:'lunch',actualMeal:actual}]},
       {date,meals:[
         {id:'meal-marked',name:'QA_MARKED_ONLY',status:'eaten',mealType:'breakfast'},
         {id:'meal-planned',name:'QA_PLANNED_FUTURE',status:'planned',mealType:'dinner'}
       ]}
     ]}],
     taskInstances:[
       {id:'conflicting-nap-task',babyId:'qa-1',date,type:'sleep',title:'\u5348\u7761',status:'completed',plannedAt:stamp(date,'14:10'),actualAt:stamp(date,'14:10')},
       {id:'private-task',babyId:'qa-1',date,type:'custom',title:'QA_PRIVATE_TASK',status:'completed',plannedAt:stamp(date,'10:40'),actualAt:stamp(date,'10:40')},
       {id:'not-yet-task',babyId:'qa-1',date,type:'meal',title:'QA_UNCONFIRMED_TASK',status:'upcoming',plannedAt:stamp(date,'20:00')}
     ]
  };
}

test('chronological companion diary separates full night sleep from calendar-day summary, and uses only same-baby historical evidence',async()=>{
  const repo=new MemoryRepository(chronologicalFixture()),facts=await buildDiaryFacts(repo,{babyId:'qa-1',date});
  const context=facts.storyContext;
  assert.equal(context.version,1);
  assert.ok(Array.isArray(context.events));
  assert.ok(Array.isArray(context.comparisons));
  const end=context.events.find(event=>event.kind==='sleepEnd'&&event.id==='sleepSessions:night-current');
  assert.equal(end.occurredAt,stamp(date,'08:37'));
  assert.match(end.label,/600/);
  assert.ok(facts.entries.some(entry=>entry.id==='sleepSessions:night-current'&&/517/.test(entry.label)),'calendar summary remains day-clipped instead of showing full night');
  const napStart=context.events.find(event=>event.kind==='sleepStart'&&event.id==='sleepSessions:nap-current');
  const napEnd=context.events.find(event=>event.kind==='sleepEnd'&&event.id==='sleepSessions:nap-current');
  assert.equal(napStart.occurredAt,stamp(date,'14:51'));
  assert.equal(napEnd.occurredAt,stamp(date,'15:30'));
  assert.match(napEnd.label,/39/);
  const realMeal=context.events.find(event=>event.kind==='meal'&&event.label.includes('QA_PUMPKIN_PORRIDGE'));
  assert.equal(realMeal.occurredAt,stamp(date,'12:30'));
  const checked=context.events.find(event=>event.kind==='meal'&&event.label.includes('QA_MARKED_ONLY'));
  assert.equal(checked.occurredAt,date,'menu check alone has no invented time');
  assert.doesNotMatch(JSON.stringify(context),/QA_PRIVATE|QA_PLANNED_DISAGREEMENT|QA_PLANNED_FUTURE|QA_UNCONFIRMED_TASK|993|999|888|990/);
  const ordered=context.events.filter(event=>event.occurredAt.includes('T')).map(event=>Date.parse(event.occurredAt));
  assert.deepEqual(ordered,[...ordered].sort((a,b)=>a-b));
  assert.equal(context.events.some(event=>event.kind==='sleepStart'&&event.occurredAt===stamp(date,'14:10')),false,'schedule task completion may not become actual sleep');
  assert.deepEqual(context.comparisons.find(item=>item.kind==='nightSleep'),
    {kind:'nightSleep',current:600,reference:580,unit:'min',referenceDate:prior});
  assert.deepEqual(context.comparisons.find(item=>item.kind==='firstMilk'),
    {kind:'firstMilk',current:180,reference:150,unit:'ml',referenceDate:prior});
  assert.deepEqual(context.comparisons.find(item=>item.kind==='firstMilkRecent'),
    {kind:'firstMilkRecent',current:180,reference:160,unit:'ml',sampleCount:3});
  const other=await buildDiaryFacts(repo,{babyId:'qa-2',date});
  assert.doesNotMatch(JSON.stringify(other.storyContext),/QA_PUMPKIN_PORRIDGE|QA_MARKED_ONLY|milk-prev|night-current/);

  const {body,...rest}=generateDiaryDraft(facts,{style:'parent'});
  assert.match(body,/QA_PUMPKIN_PORRIDGE/);
  assert.match(body,/180\s*(?:ml|\u6beb\u5347)/i);
  assert.match(body,/(?:10|\u5341)\s*\u4e2a?\u5c0f\u65f6/);
  assert.match(body,/(?:8\s*\u70b937\s*\u5206|08:37)/);
  assert.match(body,/(?:9\s*\u70b912\s*\u5206|09:12)/);
  assert.match(body,/(?:12\s*\u70b9(?:\u534a|30\s*\u5206)|12:30)/);
  assert.match(body,/(?:2\s*\u70b951\s*\u5206|14:51)/);
  assert.match(body,/(?:3\s*\u70b9(?:\u534a|30\s*\u5206)|15:30)/);
  assert.match(body,/\u6628\u5929/);
  assert.match(body,/160\s*(?:ml|\u6beb\u5347)/i);
  assert.match(body,/20\s*(?:ml|\u6beb\u5347)/i);
  assert.match(body,/20\s*\u5206\u949f/);
  assert.ok((body.match(/[?\uff1f]/g)||[]).length>=1 && (body.match(/[?\uff1f]/g)||[]).length<=2,
    'companion diary asks one or two grounded questions, not an invented event');
  assert.match(body,/QA_MARKED_ONLY/);
  assert.doesNotMatch(body,/QA_PRIVATE|QA_PLANNED|QA_UNCONFIRMED_TASK|888|993|999|990/);
  assert.ok(body.indexOf('180')<body.indexOf('QA_PUMPKIN_PORRIDGE'),'morning milk precedes actual lunch');
  // Persisted evidence may retain minimal derived comparisons, not whole historical records.
  await saveDiary(repo,{babyId:'qa-1',date,body,...rest,facts});
  const backup=await createBackup(repo),stored=backup.data.growthDiaries[0];
  assert.equal(stored.body,body);
  assert.deepEqual(stored.facts.storyContext.comparisons,context.comparisons);
  assert.doesNotMatch(JSON.stringify(stored.facts.storyContext),/QA_PRIVATE|milk-prev|milk-18|milk-16|night-yesterday|baby-2|993|999|888|990/);
  const restored=new MemoryRepository();
  await restoreBackupIntoEmpty(restored,JSON.stringify(backup));
  assert.equal((await getDiary(restored,{babyId:'qa-1',date})).body,body);
  assert.deepEqual((await getDiary(restored,{babyId:'qa-1',date})).facts.storyContext.comparisons,context.comparisons);
});

test('chronological diary omits unsupported comparisons rather than inventing habitual behavior',async()=>{
  const input=chronologicalFixture();
  input.dailyRecords=input.dailyRecords.filter(row=>row.babyId!=='qa-1'||!['milk-prev','milk-prev-later','milk-18','milk-16'].includes(row.id));
  input.sleepSessions=input.sleepSessions.filter(row=>row.id!=='night-yesterday');
  const facts=await buildDiaryFacts(new MemoryRepository(input),{babyId:'qa-1',date});
  assert.ok(!facts.storyContext.comparisons.some(item=>['nightSleep','firstMilk','firstMilkRecent'].includes(item.kind)));
  const draft=generateDiaryDraft(facts,{style:'parent'});
  assert.doesNotMatch(draft.body,/\u6bd4\u6628\u5929|\u6bd4\u5e73\u65f6|\u4e2d\u4f4d\u6570|\u5e73\u5747|\u66f4\u591a\u4e86|\u66f4\u5c11\u4e86/);
});



test('private first milk and ambiguous overlap suppress comparisons, even if later valid records exist',async()=>{
  const input=chronologicalFixture();
  input.dailyRecords.push({id:'secret-first-prev',babyId:'qa-1',type:'milk',value:444,unit:'ml',occurredAt:stamp(prior,'08:00'),note:'QA_PREV_PRIVATE'});
  input.sleepSessions.push({id:'night-duplicate',babyId:'qa-1',type:'night',startAt:stamp(prior,'23:00'),endAt:stamp(date,'08:00'),durationMinutes:540,note:''});
  const facts=await buildDiaryFacts(new MemoryRepository(input),{babyId:'qa-1',date});
  assert.ok(!facts.storyContext.comparisons.some(item=>item.kind==='nightSleep'),'overlapping overnight records must not manufacture a comparison');
  assert.ok(!facts.storyContext.comparisons.some(item=>item.kind==='firstMilk'),'private earliest milk must not be skipped in order to compare a later record');
  assert.ok(!facts.storyContext.comparisons.some(item=>item.kind==='firstMilkRecent'),'only two effective historical days do not establish a routine');
  const body=generateDiaryDraft(facts,{style:'parent'}).body;
  assert.doesNotMatch(body,/QA_PREV_PRIVATE|444|\u6bd4\u6628\u5929|\u6bd4\u5e73\u65f6|\u4e2d\u4f4d\u6570/);
});

test('yesterday first-milk comparison survives when recent history has fewer than three valid days',async()=>{
  const input=chronologicalFixture();
  input.dailyRecords=input.dailyRecords.filter(row=>row.id!=='milk-16');
  const facts=await buildDiaryFacts(new MemoryRepository(input),{babyId:'qa-1',date});
  assert.deepEqual(facts.storyContext.comparisons.find(item=>item.kind==='firstMilk'),
    {kind:'firstMilk',current:180,reference:150,unit:'ml',referenceDate:prior});
  assert.ok(!facts.storyContext.comparisons.some(item=>item.kind==='firstMilkRecent'));
  const body=generateDiaryDraft(facts,{style:'parent'}).body;
  assert.match(body,/180\s*(?:ml|\u6beb\u5347)/i);
  assert.match(body,/30\s*(?:ml|\u6beb\u5347)/i);
  assert.doesNotMatch(body,/\u4e2d\u4f4d\u6570|\u4e2d\u95f4\u6c34\u5e73|\u5e73\u5747/);
});
test('midnight-ending night sleep and running session are valid narrative-only facts without fabricated duration',async()=>{
  const repo=new MemoryRepository({
    babies:[{id:'midnight-baby',name:'QA Midnight'},{id:'running-baby',name:'QA Running'}],
    sleepSessions:[
      {id:'midnight',babyId:'midnight-baby',type:'night',startAt:stamp(prior,'22:00'),endAt:stamp(date,'00:00'),durationMinutes:120,note:''},
      {id:'active',babyId:'running-baby',type:'nap',startAt:stamp(date,'00:00'),endAt:null,durationMinutes:null,note:''}
    ]
  });
  const now=new Date(stamp(date,'01:00'));
  const midnight=await buildDiaryFacts(repo,{babyId:'midnight-baby',date,now});
  assert.equal(midnight.entries.length,0,'midnight-ending session has zero overlap with current date');
  assert.equal(midnight.storyContext.events.length,1);
  assert.equal(midnight.storyContext.events[0].kind,'sleepEnd');
  const completed=generateDiaryDraft(midnight,{style:'parent'}).body;
  assert.match(completed,/\u51cc\u66680\u70b9/);
  assert.match(completed,/2\s*\u4e2a?\u5c0f\u65f6/);
  assert.doesNotMatch(completed,/\u6682\u65e0\u53ef\u7528|\u4e2d\u534812\u70b9/);
  const active=await buildDiaryFacts(repo,{babyId:'running-baby',date,now});
  assert.equal(active.entries.length,0,'running session is not a finished sleep record');
  assert.equal(active.storyContext.events.length,1);
  assert.equal(active.storyContext.events[0].kind,'sleepStart');
  const body=generateDiaryDraft(active,{style:'parent'}).body;
  assert.match(body,/\u51cc\u66680\u70b9/);
  assert.match(body,/\u5c0f\u7761/);
  assert.doesNotMatch(body,/\u7761\u4e86|\u7ed3\u675f\u4e86|\u6682\u65e0\u53ef\u7528|\u5c0f\u65f6|\u5206\u949f/);
});
