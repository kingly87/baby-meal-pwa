import test from 'node:test';
import assert from 'node:assert/strict';
import {localDateKey} from '../src/core/dates.js';
import {dailyRecordDigest,todayView} from '../src/ui/today.js';
import {recordsView} from '../src/ui/records.js';

const now=new Date(2026,11,25,12,0,0);
const today=localDateKey(now);
const at=(day,hour)=>new Date(2026,11,day,hour,0,0).toISOString();
const record=(type,value,occurredAt,unit)=>({type,value,occurredAt,unit});

test('daily digest counts valid actual local-day data only, with strict AD unit/count/timestamp and legacy counts preserved',()=>{
  const source=[
    record('milk',120,at(25,8),'ml'),record('milk',60,at(25,10),'ml'),record('water',25,at(25,9),'ml'),
    record('stool',1,at(25,9)),record('urine',2,at(25,9)),record('ad',1,at(25,8),'次'),record('ad',2,at(25,11),'次'),
    record('milk',99,at(24,23),'ml'),record('milk',500,at(25,20),'ml'),record('ad',4,at(25,13),'次'),
    record('ad',1,at(25,9),'ml'),record('ad',1,at(25,9)),record('ad',Number.MAX_SAFE_INTEGER+1,at(25,9),'次'),
    record('ad',1.5,at(25,9),'次'),record('ad',1,'2026-02-30T08:00:00Z','次'),record('ad',1,'2026-12-25T08:00:00','次'),
    record('water',-1,at(25,9),'ml')
  ];
  const before=structuredClone(source),digest=dailyRecordDigest(source,today,now);
  assert.deepEqual(digest.milk,{value:180,count:2,lastAt:at(25,10)});
  assert.equal(digest.water.value,25);assert.equal(digest.stool.value,1);assert.equal(digest.urine.value,2);
  assert.deepEqual(digest.ad,{value:3,count:2,lastAt:at(25,11)});
  assert.deepEqual(source,before);
});

test('records renders actual totals and unavailable state while today hides digest panels',()=>{
  const records=[record('milk',120,at(25,8),'ml'),record('ad',2,at(25,10),'次'),record('ad',5,at(25,14),'次')];
  const recHtml=recordsView({records,today,now});
  assert.match(recHtml,/今日奶量<\/span><strong class="store-stat-value">120/);
  assert.match(recHtml,/今日 AD 记录<\/span><strong class="store-stat-value">2<small class="store-stat-unit"> 次/);
  const recErr=recordsView({records,today,now,recordsUnavailable:true});
  assert.match(recErr,/今日奶量<\/span><strong class="store-stat-value">暂不可用/);
  assert.match(recErr,/今日 AD 记录<\/span><strong class="store-stat-value">暂不可用/);
  const todayHtml=todayView({records,today,now,sleepMinutes:41});
  assert.doesNotMatch(todayHtml,/今日奶量|今日 AD 记录|今日睡眠|store-digest|sleep-summary|含进行中的睡眠（截至当前）/);
  const todayErr=todayView({records,today,now,recordsUnavailable:true,sleepUnavailable:true});
  assert.doesNotMatch(todayErr,/今日奶量|今日 AD 记录|今日睡眠|暂不可用|store-digest|sleep-summary/);
});
