import test from 'node:test';
import assert from 'node:assert/strict';
import { generateDiaryDraft } from '../src/features/diary/writer.js';

const date='2026-12-24';
const yesterday='2026-12-23';
const time=at=>new Date(date+'T'+at+':00').toISOString();
const styles=['parent','baby','storybook'];
const sampleEvents=[
  {kind:'meal',id:'lunch',occurredAt:time('12:30'),label:'实际餐食记录：南瓜粥',detail:'关联餐次：午餐；记录份量：半碗'},
  {kind:'sleepEnd',id:'sleepSessions:night',occurredAt:time('08:37'),label:'夜间睡眠结束，共 600 分钟',detail:'已结束的睡眠记录（完整时长）；实际开始时间：'+new Date(yesterday+'T22:37:00').toISOString()},
  {kind:'milk',id:'m1',occurredAt:time('09:12'),label:'喝奶 180 ml',detail:''},
  {kind:'sleepStart',id:'sleepSessions:nap',occurredAt:time('14:51'),label:'开始小睡',detail:''},
  {kind:'sleepEnd',id:'sleepSessions:nap',occurredAt:time('15:30'),label:'小睡结束，共 39 分钟',detail:'已结束的睡眠记录（完整时长）'},
  {kind:'milk',id:'m2',occurredAt:time('16:20'),label:'喝奶 135 ml',detail:''},
  {kind:'meal',id:'menu',occurredAt:date,label:'菜单已标记吃过：小米粥',detail:'未记录实际用餐时间或份量'},
  {kind:'new-food',id:'new',occurredAt:date,label:'首次尝试：西兰花',detail:''},
  {kind:'task',id:'task',occurredAt:time('08:00'),label:'已完成事项：起床',detail:'家长标记或作息联动完成，未推断其他生活细节'},
  {kind:'stool',id:'private',occurredAt:time('16:00'),label:'便便',detail:'私密备注',private:true}
];
const facts={babyId:'b1',date,babyName:'小星星',
  entries:[{kind:'sleep',id:'legacy',occurredAt:time('00:00'),label:'夜间睡眠 517 分钟',detail:'跨日睡眠，仅计算本日记录时长'}],
  storyContext:{version:1,events:sampleEvents,comparisons:[
    {kind:'nightSleep',unit:'min',current:600,reference:580,referenceDate:yesterday},
    {kind:'firstMilk',unit:'ml',current:180,reference:150,referenceDate:yesterday},
    {kind:'firstMilkRecent',unit:'ml',current:180,reference:160,sampleCount:3}
  ]}
};

test('complete synthetic day follows observed times, whole sleep, true amounts and food in three voices',()=>{
  const drafts=styles.map(style=>generateDiaryDraft(facts,{style}));
  assert.equal(new Set(drafts.map(draft=>draft.title)).size,3);
  assert.equal(new Set(drafts.map(draft=>draft.body)).size,3);
  for(const {body} of drafts){
    assert.match(body,/早上8点37分/u);
    assert.match(body,/10个小时/u);
    assert.match(body,/昨晚10点37分/u);
    assert.doesNotMatch(body,/昨天的首笔奶量是150毫升/u);
    assert.match(body,/昨天.*20分钟/u);
    assert.match(body,/9点12分/u);
    assert.match(body,/180毫升/u);
    assert.match(body,/过去7天中有首笔奶量记录的3天，中间水平是160毫升/u);
    assert.match(body,/多了20毫升/u);
    assert.match(body,/中午12点半/u);
    assert.match(body,/南瓜粥/u);
    assert.match(body,/下午2点51分/u);
    assert.match(body,/3点半/u);
    assert.match(body,/39分钟/u);
    assert.match(body,/135毫升/u);
    assert.match(body,/没写下具体时刻|没留下具体时刻|没有记下具体时刻/u);
    assert.match(body,/餐单.*勾.*小米粥/u);
    assert.match(body,/第一次.*西兰花/u);
    assert.match(body,/合不合|是不是合/u);
    assert.match(body,/有没有在床上玩/u);
    assert.equal((body.match(/？/gu)||[]).length,2);
    assert.doesNotMatch(body,/08:37|09:12|517|已完成事项|私密备注|便便|今天平均|平均|很开心|吃光|身体健康/u);
    const order=['8点37分','9点12分','南瓜粥','2点51分','3点半','135毫升','小米粥'];
    for(let i=1;i<order.length;i++) assert.ok(body.indexOf(order[i-1])<body.indexOf(order[i]));
  }
});

test('comparisons with wrong current, wrong date, invalid unit or insufficient samples never reach stories',()=>{
  const comparisons=[
    {kind:'nightSleep',unit:'min',current:599,reference:580,referenceDate:yesterday},
    {kind:'nightSleep',unit:'min',current:600,reference:580,referenceDate:'2026-12-22'},
    {kind:'firstMilkRecent',unit:'ml',current:180,reference:160,sampleCount:2},
    {kind:'firstMilkRecent',unit:'min',current:180,reference:160,sampleCount:3},
    {kind:'firstMilk',unit:'ml',current:181,reference:120,referenceDate:yesterday}
  ];
  for(const style of styles) {
    const {body}=generateDiaryDraft({...facts,storyContext:{...facts.storyContext,comparisons}},{style});
    assert.doesNotMatch(body,/昨天|中间水平|过去7天|多了|少了/u);
    assert.match(body,/180毫升/u);
  }
});

test('yesterday milk comparison is a fallback, not a habitual claim',()=>{
  const {body}=generateDiaryDraft({...facts,storyContext:{...facts.storyContext,comparisons:[
    {kind:'firstMilk',unit:'ml',current:180,reference:150,referenceDate:yesterday}
  ]}});
  assert.match(body,/昨天的首笔奶量是150毫升/u);
  assert.match(body,/多了30毫升/u);
  assert.doesNotMatch(body,/平常|中间水平|过去7天/u);
});

test('source facts and context are read-only and generation is deterministic',()=>{
  const source=structuredClone(facts), before=structuredClone(source);
  for(const entry of [...source.entries,...source.storyContext.events,...source.storyContext.comparisons]) Object.freeze(entry);
  Object.freeze(source.entries);Object.freeze(source.storyContext.events);Object.freeze(source.storyContext.comparisons);
  Object.freeze(source.storyContext);Object.freeze(source);
  const draft=generateDiaryDraft(source);
  assert.equal(draft.style,'parent');
  assert.deepEqual(draft,generateDiaryDraft(source,{style:'parent'}));
  assert.deepEqual(source,before);
});

test('old facts preserve factual meals and partial sleep without manufacturing a wake or history',()=>{
  const source={babyId:'b1',date,babyName:'小星星',entries:[
    {kind:'sleep',id:'oldSleep',occurredAt:time('00:00'),label:'夜间睡眠 517 分钟',detail:'跨日睡眠，仅计算本日记录时长'},
    {kind:'milk',id:'milk',occurredAt:time('09:12'),label:'喝奶 120 ml'},
    {kind:'meal',id:'meal',occurredAt:time('12:30'),label:'实际餐食记录：米饭',detail:'记录份量：半碗'}
  ]};
  for(const style of styles) {
    const {body}=generateDiaryDraft(source,{style});
    assert.match(body,/120毫升/u);
    assert.match(body,/米饭/u);
    assert.match(body,/半碗/u);
    assert.match(body,/8小时37分钟的夜间睡眠/u);
    assert.doesNotMatch(body,/醒来|昨天|中间水平|凌晨0点/u);
  }
});

test('empty and private or unknown events do not invent a story',()=>{
  const events=[
    {kind:'meal',label:'实际餐食记录：私密餐食',private:true},
    {kind:'reaction',label:'食材观察：西兰花',detail:'私密观察',private:true},
    {kind:'remark',label:'无关秘密'},
    null
  ];
  for(const style of styles){
    const {body}=generateDiaryDraft({...facts,storyContext:{version:1,events,comparisons:[]}},{style});
    assert.match(body,/暂时没有可写入日记的记录/u);
    assert.doesNotMatch(body,/西兰花|私密|午觉|秘密|0毫升/u);
  }
});

test('overlapping sleep ends are not invented as independent wakes or summed durations',()=>{
  const events=[
    {kind:'sleepStart',id:'a',occurredAt:time('14:00'),label:'开始小睡'},
    {kind:'sleepEnd',id:'a',occurredAt:time('15:00'),label:'小睡结束，共 60 分钟'},
    {kind:'sleepStart',id:'b',occurredAt:time('14:20'),label:'开始小睡'},
    {kind:'sleepEnd',id:'b',occurredAt:time('15:20'),label:'小睡结束，共 60 分钟'}
  ];
  const {body}=generateDiaryDraft({...facts,storyContext:{version:1,events,comparisons:[]}});
  assert.match(body,/时间重合/u);
  assert.doesNotMatch(body,/醒来|开始小睡|结束了|两个小时|2个小时|60分钟/u);
});

test('conflicting or untimed first milk records prevent fabricated comparison and date-only events stay undated',()=>{
  const milk=sampleEvents.find(event=>event.id==='m1');
  const source={...facts,storyContext:{...facts.storyContext,events:[milk,{...milk,id:'sameTime'},{
    kind:'milk',id:'no-time',occurredAt:date,label:'喝奶 110 ml'
  },{kind:'new-food',id:'new',occurredAt:date,label:'首次尝试：米饭'}]}};
  const {body}=generateDiaryDraft(source);
  assert.match(body,/110毫升/u);
  assert.match(body,/米饭/u);
  assert.doesNotMatch(body,/昨天|中间水平|第一笔|首笔|过去7天|凌晨0点/u);
});
test('unsupported styles and impossible dates fail explicitly',()=>{
  assert.throws(()=>generateDiaryDraft(facts,{style:'invented'}),/未知日记风格/u);
  assert.throws(()=>generateDiaryDraft({...facts,date:'2026-02-30'}),/日期无效/u);
  assert.throws(()=>generateDiaryDraft({...facts,entries:null}),/事实无效/u);
});

test('zero amount records and unmatched task marks remain just records, never consumption or actual wake',()=>{
  const source={...facts,entries:[],storyContext:{version:1,events:[
    {kind:'task',id:'wake',occurredAt:time('08:10'),label:'已完成事项：起床'},
    {kind:'milk',id:'zero',occurredAt:time('09:00'),label:'喝奶 0 ml'},
    {kind:'milk',id:'later',occurredAt:time('10:00'),label:'喝奶 160 ml'}
  ],comparisons:[
    {kind:'firstMilkRecent',unit:'ml',current:160,reference:150,sampleCount:3}
  ]}};
  for(const style of styles) {
    const {body}=generateDiaryDraft(source,{style});
    assert.match(body,/起床[^。]*(?:勾[^。]*完成|完成[^。]*勾)/u);
    assert.match(body,/0毫升/u);
    assert.match(body,/160毫升/u);
    assert.doesNotMatch(body,/醒来|喝了0|首笔|中间水平/u);
  }
});

test('private earliest milk excludes any supposed first-milk comparison, even if context looks valid',()=>{
  const source={...facts,entries:[
    {kind:'milk',id:'private-earlier',label:'喝奶 80 ml',occurredAt:time('06:00'),private:true}
  ]};
  const {body}=generateDiaryDraft(source);
  assert.doesNotMatch(body,/(?<!\d)80毫升|首笔奶量|过去7天/u);
  assert.match(body,/180毫升/u);
});

test('missing sleep start detail never back-calculates yesterday start or claims actual rise',()=>{
  const {body}=generateDiaryDraft({...facts,storyContext:{version:1,comparisons:[],events:[
    {kind:'sleepEnd',id:'night',occurredAt:time('08:37'),label:'夜间睡眠结束，共 600 分钟'}
  ]}});
  assert.match(body,/8点37分/u);
  assert.match(body,/10个小时/u);
  assert.doesNotMatch(body,/昨晚|10点37分|起床|醒来/u);
});

test('title starts with earliest actual event when a night sleep ends later',()=>{
  const events=[
    {kind:'milk',id:'early',occurredAt:time('02:12'),label:'喝奶 100 ml'},
    {kind:'sleepEnd',id:'night',occurredAt:time('08:37'),label:'夜间睡眠结束，共 600 分钟'}
  ];
  for(const style of styles) {
    const draft=generateDiaryDraft({...facts,storyContext:{version:1,events,comparisons:[]}},{style});
    assert.match(draft.title,/凌晨2点12分/u);
    assert.ok(draft.body.indexOf('2点12分')<draft.body.indexOf('8点37分'));
    assert.doesNotMatch(draft.body,/昨晚|醒来|起床/u);
  }
});
