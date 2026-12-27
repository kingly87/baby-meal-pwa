import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline } from '../src/features/growth/timeline.js';
import { chartModel } from '../src/features/growth/chart.js';

test('timeline aggregates, sorts and filters baby events', () => {
  const data={growthMeasurements:[{id:'g1',babyId:'b1',date:'2026-07-20',weight:8}],toothRecords:[{id:'t1',babyId:'b1',date:'2026-07-19',number:4}],dailyRecords:[{id:'d1',babyId:'b2',date:'2026-07-21',type:'milk',value:100}]};
  const line=buildTimeline(data,{babyId:'b1'});
  assert.deepEqual(line.map(x=>x.sourceId),['g1','t1']);
  assert.equal(buildTimeline(data,{babyId:'b1',type:'tooth'}).length,1);
});

test('timeline includes completed schedule tasks and sleep sessions', () => {
  const data={taskInstances:[{id:'t1',babyId:'b1',title:'上午辅食',status:'completed',actualAt:'2026-07-20T10:00:00Z'}],sleepSessions:[{id:'s1',babyId:'b1',startAt:'2026-07-20T05:00:00Z',endAt:'2026-07-20T06:00:00Z',durationMinutes:60}]};
  const line=buildTimeline(data,{babyId:'b1'});
  assert.deepEqual(line.map(item=>item.type),['task','sleep']);
  assert.match(line[1].title,/60/);
});

test('chart model requires two valid points', () => {
  assert.deepEqual(chartModel([{date:'2026-07-20',weight:8}], 'weight'), { points:[], ready:false });
  const chart=chartModel([{date:'2026-07-20',weight:8},{date:'2026-07-21',weight:8.2}], 'weight');
  assert.equal(chart.ready,true); assert.equal(chart.points.length,2);
});

test('confirmed moments appear chronologically only for the active baby; private notes stay hidden in the timeline title', () => {
 const data={moments:[{id:'x',babyId:'b1',occurredAt:'2026-07-20T12:00:00.000Z',text:'合成积木故事',category:'memory'},{id:'p',babyId:'b1',occurredAt:'2026-07-20T13:00:00.000Z',text:'私密原文',category:'private',private:true},{id:'m',babyId:'b1',occurredAt:'2026-07-20T11:00:00.000Z',text:'合成午饭',category:'meal'},{id:'other',babyId:'b2',occurredAt:'2026-07-20T14:00:00.000Z',text:'别的宝宝',category:'memory'}]};
 const timeline=buildTimeline(data,{babyId:'b1',type:'moment'});
 assert.deepEqual(timeline.map(row=>row.sourceId),['p','x','m']);
 assert.equal(timeline[0].title,'私密随手记');
 assert.match(timeline[1].title,/合成积木故事/);
 assert.match(timeline[2].title,/实际进食/);
});
