import test from 'node:test';
import assert from 'node:assert/strict';
import {MemoryRepository} from '../src/db.js';
import {growthEditModel,buildGrowthEdit,latestEditableGrowthRecord,persistGrowthEdit} from '../src/features/growth/edit.js';
import {latestGrowthSummary} from '../src/features/growth/latest-summary.js';
import {chartModel} from '../src/features/growth/chart.js';
import {buildTimeline} from '../src/features/growth/timeline.js';
import {growthView,growthEditDialog} from '../src/ui/growth.js';

const old='2026-12-20T01:00:00.000Z',changed='2026-12-25T03:00:00.000Z';
const combined={id:'both',babyId:'b1',date:'2026-12-20',weight:11.2,height:82.5,note:'旧备注',createdAt:old,updatedAt:old,legacy:'preserve'};
const second={id:'second',babyId:'b1',date:'2026-12-21',weight:11.4,createdAt:old,updatedAt:old};
const other={id:'other',babyId:'b2',date:'2026-12-20',weight:13,height:90,createdAt:old};
const tooth={id:'t1',babyId:'b1',date:'2026-12-20',number:7,note:'原备注',createdAt:old,updatedAt:old};
const repository=()=>new MemoryRepository({growthMeasurements:[combined,second,other],toothRecords:[tooth]});

test('edits weight on one combined legacy row without mutating original, other value, or metadata',()=>{
  const original=structuredClone(combined);
  const model=growthEditModel(combined,'growthMeasurements','weight');
  assert.deepEqual(model.fields.map(f=>f.name),['weight']);
  assert.equal(model.sharedDate,true);
  const edited=buildGrowthEdit(combined,{store:'growthMeasurements',field:'weight',values:{date:combined.date,weight:'11.25',height:'99',note:' 改正 '},updatedAt:changed});
  assert.deepEqual(edited,{...combined,weight:11.25,note:'改正',updatedAt:changed});
  assert.deepEqual(combined,original);
});

test('combined legacy row date change requires explicit confirmation for both measurements',()=>{
  const values={date:'2026-12-22',weight:'11.3'};
  assert.throws(()=>buildGrowthEdit(combined,{store:'growthMeasurements',field:'weight',values,updatedAt:changed}),/共用日期/);
  const edited=buildGrowthEdit(combined,{store:'growthMeasurements',field:'weight',values:{...values,confirmSharedDate:'on'},updatedAt:changed});
  assert.equal(edited.date,'2026-12-22');assert.equal(edited.height,82.5);assert.equal(edited.id,combined.id);assert.equal(edited.note,combined.note);
  const both=buildGrowthEdit(combined,{store:'growthMeasurements',field:'measurement',values:{...values,height:'82.7',confirmSharedDate:true},updatedAt:changed});
  assert.equal(both.weight,11.3);assert.equal(both.height,82.7);
});

test('single measurement date can change without shared-date consent and existing zero precision is accepted',()=>{
  assert.equal(growthEditModel(second,'growthMeasurements','weight').sharedDate,false);
  const edited=buildGrowthEdit(second,{store:'growthMeasurements',field:'weight',values:{date:'2026-12-22',weight:'0'},updatedAt:changed});
  assert.deepEqual(edited,{...second,date:'2026-12-22',weight:0,updatedAt:changed});
  assert.throws(()=>buildGrowthEdit(second,{store:'growthMeasurements',field:'height',values:{date:second.date,height:83}}),/类型不匹配/);
});

test('growth date, value, requested store and note validation are strict',()=>{
  for(const date of ['2026-02-30','2026-13-01','2026-12-2',''])assert.throws(()=>buildGrowthEdit(second,{store:'growthMeasurements',field:'weight',values:{date,weight:1}}),/日期/);
  for(const weight of ['',null,undefined,Infinity,NaN,-1,'不合法',true])assert.throws(()=>buildGrowthEdit(second,{store:'growthMeasurements',field:'weight',values:{date:second.date,weight}}));
  for(const number of ['0','-1','2.5','',Infinity])assert.throws(()=>buildGrowthEdit(tooth,{store:'toothRecords',field:'tooth',values:{date:tooth.date,number}}));
  assert.throws(()=>buildGrowthEdit(tooth,{store:'dailyRecords',field:'tooth',values:{date:tooth.date,number:8}}),/不支持/);
  assert.throws(()=>buildGrowthEdit(tooth,{store:'toothRecords',field:'tooth',values:{date:tooth.date,number:8,note:false}}),/备注/);
  assert.equal(buildGrowthEdit(tooth,{store:'toothRecords',field:'tooth',values:{date:'2026-12-24',number:'8',note:''}}).number,8);
});

test('transaction updates stable ID, permits another distinct same-date record, and refresh reads updated summary, chart, and timeline',async()=>{
  const repo=repository();
  const edited=await persistGrowthEdit(repo,{store:'growthMeasurements',id:'both',babyId:'b1',field:'weight',original:combined,values:{date:'2026-12-21',weight:'11.6',confirmSharedDate:'on',note:'实际纠正'},updatedAt:changed});
  const measurements=await repo.list('growthMeasurements',{babyId:'b1'});
  assert.equal(measurements.length,2);assert.equal(measurements.filter(r=>r.date==='2026-12-21').length,2);
  assert.equal(edited.id,'both');assert.equal(edited.createdAt,old);assert.equal(edited.babyId,'b1');assert.equal(edited.height,82.5);assert.equal(edited.legacy,'preserve');
  assert.deepEqual(await repo.get('growthMeasurements','other'),other);
  const summary=latestGrowthSummary({measurements});assert.deepEqual(summary.weight,{value:11.6,date:'2026-12-21'});assert.deepEqual(summary.height,{value:82.5,date:'2026-12-21'});
  const chart=chartModel(measurements,'weight');assert.equal(chart.points.length,2);assert.ok(chart.points.some(p=>p.value===11.6&&p.date==='2026-12-21'));
  const timeline=buildTimeline({growthMeasurements:measurements},{babyId:'b1'});assert.equal(timeline.length,2);assert.ok(timeline.some(item=>item.sourceId==='both'&&item.date==='2026-12-21'&&item.title.includes('11.6')));
});

test('persist rejects wrong baby, deleted record, unsupported field, stale snapshot and a switched active baby, preserving records',async()=>{
  const repo=repository(),before=await repo.exportAll();
  const values={date:combined.date,weight:'11.5'};
  for(const args of [
    {id:'other',babyId:'b1',field:'weight'},
    {id:'missing',babyId:'b1',field:'weight'},
    {id:'both',babyId:'b2',field:'weight'},
    {id:'both',babyId:'b1',field:'tooth'},
    {id:'both',babyId:'b1',field:'weight',original:{...combined,weight:99}},
    {id:'both',babyId:'b1',field:'weight',isCurrent:()=>false}
  ])await assert.rejects(persistGrowthEdit(repo,{store:'growthMeasurements',values,...args}));
  let checks=0;
  await assert.rejects(persistGrowthEdit(repo,{store:'growthMeasurements',id:'both',babyId:'b1',field:'weight',original:combined,values,isCurrent:()=>++checks<2}),/宝宝已切换/);
  assert.deepEqual(await repo.exportAll(),before);
});

test('tooth edit preserves its exact id and other baby records; stale second save rejected',async()=>{
  const repo=repository();
  await persistGrowthEdit(repo,{store:'toothRecords',id:'t1',babyId:'b1',field:'tooth',values:{date:'2026-12-24',number:'8',note:'乳牙'},original:tooth,updatedAt:changed});
  assert.deepEqual(await repo.list('toothRecords'),[{...tooth,date:'2026-12-24',number:8,note:'乳牙',updatedAt:changed}]);
  await assert.rejects(persistGrowthEdit(repo,{store:'toothRecords',id:'t1',babyId:'b1',field:'tooth',values:{date:'2026-12-25',number:'9'},original:tooth}),/已变化/);
});

test('latest editable IDs agree with summary including sub-millisecond same-date ties and invalid data',()=>{
  const measurements=[
    {id:'z',date:'2026-12-20',weight:10,updatedAt:'2026-12-20T01:00:00.0001Z'},
    {id:'a',date:'2026-12-20',weight:11,updatedAt:'2026-12-20T01:00:00.0002Z'},
    {id:'bad',date:'2026-02-30',weight:99,height:99},
    {id:'h',date:'2026-12-19',height:83}
  ];
  const data={measurements,teeth:[{id:'t',date:'2026-12-18',number:8},{id:'invalid',date:'2026-12-19',number:8.5}]};
  const summary=latestGrowthSummary(data);
  for(const key of ['weight','height','tooth']){
    const record=latestEditableGrowthRecord(data,key);
    assert.equal(record.date,summary[key].date);assert.equal(record[key==='tooth'?'number':key],summary[key].value);
  }
  assert.equal(latestEditableGrowthRecord(data,'weight').id,'a');
});

test('growth page uses explicit add/edit hooks with exact timeline IDs, escaping and existing sections',()=>{
  const measures=[combined,second],teeth=[tooth],line=buildTimeline({growthMeasurements:measures,toothRecords:teeth},{babyId:'b1'});
  const html=growthView({measurements:measures,teeth,timeline:line,clockComparisonHtml:'<section id="mock-clock"></section>',trend:{metric:'sleep',days:7,points:[]}});
  for(const key of ['weight','height','tooth'])assert.match(html,new RegExp('data-growth="'+key+'"'));
  assert.match(html,/data-growth-edit="weight" data-growth-store="growthMeasurements" data-id="second"/);
  assert.match(html,/data-growth-edit="height" data-growth-store="growthMeasurements" data-id="both"/);
  assert.match(html,/data-growth-edit="tooth" data-growth-store="toothRecords" data-id="t1"/);
  assert.match(html,/data-growth-edit="measurement" data-growth-store="growthMeasurements" data-id="both"/);
  for(const id of ['diary-host','daily-trends','mock-clock','growth-chart','timeline-filter'])assert.match(html,new RegExp('id="'+id+'"'));
  for(const value of ['ad','urine','stool'])assert.match(html,new RegExp('value="'+value+'"'));
  const empty=growthView({measurements:[],teeth:[]});assert.doesNotMatch(empty,/data-growth-edit=/);
  const dialog=growthEditDialog({...combined,note:'</textarea><img src=x>'},'growthMeasurements','weight');
  assert.match(dialog.body,/name="confirmSharedDate"/);assert.match(dialog.body,/name="weight"/);assert.doesNotMatch(dialog.body,/name="height"|<img/);
  assert.match(dialog.body,/&lt;\/textarea&gt;/);
});

test('growth chart selector respects retained field after edit refresh, defaulting to weight',()=>{
  assert.match(growthView(),/<option value="weight" selected>体重<\/option>/);
  assert.match(growthView({chartField:'height'}),/<option value="height" selected>身高<\/option>/);
});
