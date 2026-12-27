import test from 'node:test';
import assert from 'node:assert/strict';
import {momentsView,momentInputValues,prepareMomentPhoto,MOMENT_DERIVATIVE_LIMIT,MOMENT_ORIGINAL_LIMIT} from '../src/ui/moments.js';
import {todayView} from '../src/ui/today.js';
const rows=[
  {id:'old',babyId:'b1',date:'2026-12-24',occurredAt:'2026-12-24T10:00:00Z',text:'旧记录',category:'meal',includeInDiary:true},
  {id:'new',babyId:'b1',date:'2026-12-25',occurredAt:'2026-12-25T10:00:00Z',text:'<script>hello</script>',category:'memory',mediaId:'photo'},
  {id:'private',babyId:'b1',date:'2026-12-25',occurredAt:'2026-12-25T09:00:00Z',text:'健康观察',category:'private',includeInDiary:true},
  {id:'other',babyId:'b2',date:'2026-12-25',occurredAt:'2026-12-25T10:00:00Z',text:'另一个宝宝',category:'memory'}
];
test('Today has native camera/album/quick note buttons, escaped scoped summaries and historical editing',()=>{
  const html=todayView({baby:{id:'b1',name:'宝宝'},moments:rows,today:'2026-12-25'});
  assert.match(html,/data-moment-open="camera"/);
  assert.match(html,/data-moment-file="camera"[^>]+capture="environment"/);
  assert.doesNotMatch(html,/data-moment-file="album"[^>]+capture=/);
  assert.match(html,/data-moment-open="note"/);
  assert.match(html,/&lt;script&gt;hello&lt;\/script&gt;/);
  assert.doesNotMatch(html,/<script>/);
  assert.match(html,/data-moment-edit="old"/);
  assert.match(html,/往日小记（1条）/);
  assert.doesNotMatch(html,/另一个宝宝/);
  assert.doesNotMatch(html,/私密观察 · 可用于日记/);
  assert.doesNotMatch(html,/健康观察/);
  assert.match(html,/私密小记 · 点击编辑查看/);
  assert.match(html,/id="quick-actions"/);
  assert.match(html,/id="today-timeline"/);
  assert.doesNotMatch(html,/class="page-title store-page-header"|照顾宝宝的日常|照顾眼下，收藏每一刻。/);
  assert.match(html,/class="page-stack store-page today-page">\s*<section id="moments-panel"/);
  // Core entry stays above the current task and quick care actions even with years of notes.
  assert.ok(html.indexOf('id="moments-panel"')<html.indexOf('id="current-task-card"'));
  assert.ok(html.indexOf('id="moment-records"')>html.indexOf('id="quick-actions"'));
  assert.match(html,/href="#moment-records"/);
  assert.equal((html.match(/id="moments-panel"/g)||[]).length,1);
  assert.doesNotMatch(todayView({baby:{id:'b1',name:'宝宝'}}),/href="#moment-records"/);

});
test('Save requires text or photo, private/empty text never enters diary; preserves original exact timestamp',()=>{
  const base={babyId:'b1',occurredAt:'2026-12-25T10:30',now:new Date(2026,11,25,12),text:' 小猫来了 ',category:'memory',includeInDiary:true};
  const values=momentInputValues(base);
  assert.equal(values.text,'小猫来了');
  assert.equal(values.includeInDiary,true);
  assert.equal(values.expectedActiveBabyId,'b1');
  assert.equal(momentInputValues({...base,category:'private'}).includeInDiary,false);
  assert.throws(()=>momentInputValues({...base,text:''}),/先写/);
  assert.equal(momentInputValues({...base,text:'',photo:{original:{},derivative:{}}}).includeInDiary,false);
  assert.throws(()=>momentInputValues({...base,photo:null,text:'',existingMedia:true}),/先写/);
  assert.equal(momentInputValues({...base,id:'x',existingMedia:true,text:''}).id,'x');
  const original=new Date(2026,11,25,10,30,45).toISOString();
  const unchanged=momentInputValues({...base,originalOccurredAt:original});
  assert.equal(unchanged.occurredAt,original);
  assert.throws(()=>momentInputValues({...base,occurredAt:'2026-12-25T13:00'}),/晚于/);
  assert.throws(()=>momentInputValues({...base,occurredAt:'2026-02-30T10:00'}),/有效/);
  assert.throws(()=>momentInputValues({...base,text:'a'.repeat(1001)}),/最多/);
});
test('Photo preparation preserves original bytes, downscales to bounded JPEG and rejects unsupported types',async()=>{
  const input=new Blob([Uint8Array.of(1,2,3)],{type:'image/jpeg'});
  const draws=[];
  const canvas={width:0,height:0,getContext:()=>({fillRect(){},drawImage(...args){draws.push(args.slice(-2))}})};
  const derivative=new Blob([Uint8Array.of(4,5)],{type:'image/jpeg'});
  let attempts=0;
  const output=await prepareMomentPhoto(input,{decode:async()=>({naturalWidth:2500,naturalHeight:1250}),createCanvas:()=>canvas,encode:async()=>++attempts===1?new Blob([new Uint8Array(MOMENT_DERIVATIVE_LIMIT+1)],{type:'image/jpeg'}):derivative});
  assert.deepEqual(draws,[[1280,640]]);
  assert.equal(output.original,input);assert.equal(output.derivative,derivative);
  assert.equal(canvas.width,1);assert.equal(canvas.height,1);
  await assert.rejects(()=>prepareMomentPhoto(new Blob(['bad'],{type:'image/svg+xml'})),/JPEG/);
  await assert.rejects(()=>prepareMomentPhoto(new Blob([new Uint8Array(MOMENT_ORIGINAL_LIMIT+1)],{type:'image/png'})),/20MB/);
  await assert.rejects(()=>prepareMomentPhoto(input,{decode:async()=>({width:10000,height:10000})}),/尺寸/);
});
