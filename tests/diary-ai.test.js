import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAiDiaryPayload} from '../src/features/diary/writer.js';
import {generateAiDiary,validateAiConfig} from '../src/features/diary/ai-client.js';
import {createDiarySession} from '../src/ui/diary.js';
import {handler,DiaryQuota,validateDraft,MODEL} from '../server/diary/worker.js';
import {MemoryRepository} from '../src/db.js';

const date='2026-12-24';
const entry=(kind,id,hour,label,extra={})=>({kind,id,occurredAt:new Date(2026,11,24,hour).toISOString(),label,detail:'',private:false,...extra});
const facts={date,babyId:'secret-id',babyName:'绝密姓名',birthday:'2025-01-01',entries:[
  entry('milk','dailyRecords:1',8,'喝奶 180 ml',{detail:'备注：家庭地址不应上传'}),
  entry('milk','dailyRecords:2',9,'喝奶 99 ml',{private:true}),
  entry('growth','growth:1',10,'体重 9 kg'),
  entry('meal','weeklyMenus:1',12,'实际餐食记录：小米粥',{detail:'记录份量：80g；备注：秘密细节'}),
  entry('stool','dailyRecords:3',13,'便便 2次',{detail:'秘密健康资料'})
]};
const origin='https://kingly87.github.io';
const config={endpoint:'https://worker.example/api/diary',token:'fake-family-authorization-token'};
test('AI payload strips identifiers, notes, private and health evidence',()=>{
  const x=buildAiDiaryPayload(facts,{style:'parent'});
  assert.deepEqual(x.lines,['08:00 喝奶 180ml','12:00 实际餐食：小米粥，记录份量80g']);
  assert.doesNotMatch(JSON.stringify(x),/绝密姓名|secret-id|秘密细节|家庭地址|99|体重|便便|2026-12-24|2025-01-01/);
});
test('AI confirmation cancelled means zero outbound traffic and no draft',async()=>{
  let calls=0;
  const x=await generateAiDiary(facts,{style:'parent',config,confirm:()=>false,fetcher:()=>{calls++}});
  assert.equal(x,null);assert.equal(calls,0);
});
test('AI request sends approved facts only, uses separate access token, has no retries',async()=>{
  let calls=0;
  const x=await generateAiDiary(facts,{style:'parent',config,confirm:s=>s.includes('180ml'),fetcher:async(url,opt)=>{
    calls++;assert.equal(url,config.endpoint);assert.equal(opt.headers.Authorization,'Bearer '+config.token);
    assert.equal(opt.redirect,'error');assert.deepEqual(JSON.parse(opt.body),buildAiDiaryPayload(facts,{style:'parent'}));
    return Response.json({title:'一天',body:'08:00喝奶180ml。12:00小米粥。'});
  }});
  assert.equal(calls,1);assert.equal(x.style,'parent');
  assert.throws(()=>validateAiConfig({endpoint:'http://example.org',token:config.token}));
});
test('AI failure or cancellation preserves edited and saved history',async()=>{
  const r=new MemoryRepository({babies:[{id:'secret-id',name:'宝宝'}]});
  const session=createDiarySession({repository:r,now:()=>new Date(2026,11,24,23),confirm:()=>true,build:async()=>facts,generateAI:async()=>{throw new Error('quota')}});
  await session.setBaby('secret-id','宝宝');session.edit('title','旧标题');session.edit('body','旧正文');await session.save();
  assert.equal(await session.generateDraft('ai'),false);assert.equal(session.state().body,'旧正文');assert.equal(session.state().dirty,false);
});
const env={APP_ORIGINS:origin,DIARY_ACCESS_TOKEN:config.token,DASHSCOPE_API_KEY:'synthetic-test-key',QUOTA:{idFromName:()=>1,get:()=>({fetch:async()=>new Response('{}',{status:200})})}};
const request=(token=config.token,from=origin,payload=buildAiDiaryPayload(facts))=>new Request(config.endpoint,{method:'POST',headers:{Origin:from,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(payload)});
const reply=(body='08:00喝奶180ml。12:00吃了小米粥，记录份量80g。')=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({title:'小小日子',body})}}]});
test('gateway blocks unauthorized origin/token and extra data before upstream',async()=>{
  let calls=0;
  const fetcher=async()=>{calls++;return reply()};
  assert.equal((await handler(request('bad'),env,{fetcher})).status,403);
  assert.equal((await handler(request(config.token,'https://evil.test'),env,{fetcher})).status,403);
  assert.equal((await handler(request(config.token,origin,{style:'parent',lines:['08:00 喝奶 180ml'],babyId:'secret'}),env,{fetcher})).status,400);
  assert.equal(calls,0);
});
test('gateway pins Qwen only, disables thinking, bounds output, checks facts & rejects >2 questions',async()=>{
  let calls=0;
  const response=await handler(request(),env,{fetcher:async(url,opt)=>{
    calls++;assert.equal(url,'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');const b=JSON.parse(opt.body);
    assert.equal(b.model,MODEL);assert.equal(b.enable_thinking,false);assert.equal(b.max_tokens,800);
    assert.equal(opt.headers.Authorization,'Bearer synthetic-test-key');return reply();
  }});
  assert.equal(response.status,200);assert.equal(calls,1);
  assert.equal(validateDraft({title:'a',body:'08:00喝奶200ml。12:00吃饭。'},buildAiDiaryPayload(facts).lines),false);
  assert.equal((await handler(request(),env,{fetcher:async()=>reply('12:00，08:00喝奶180ml。')})).status,422);
  assert.equal((await handler(request(),env,{fetcher:async()=>reply('08:00喝奶180ml。12:00吃饭？怎么了？然后呢？')})).status,422);
});
test('provider quota returns explicit denial, no fallback or retry',async()=>{
  let calls=0;const response=await handler(request(),env,{fetcher:async()=>{calls++;return new Response('{}',{status:403})}});
  assert.equal(response.status,403);assert.equal(calls,1);
  const denied={...env,QUOTA:{idFromName:()=>1,get:()=>({fetch:async()=>new Response('{}',{status:429})})}};
  assert.equal((await handler(request(),denied,{fetcher:async()=>{calls++;return reply()}})).status,429);assert.equal(calls,1);
});
test('persistent quota reserves failures too, denies after 3 daily calls',async()=>{
  const data=new Map(),state={storage:{transaction:async fn=>fn({get:async key=>data.get(key),put:async(key,value)=>data.set(key,value)})}};
  const q=new DiaryQuota(state);
  for(let i=0;i<3;i++)assert.equal((await q.fetch(new Request('https://quota.internal/reserve',{method:'POST'}))).status,200);
  assert.equal((await q.fetch(new Request('https://quota.internal/reserve',{method:'POST'}))).status,429);
  assert.equal(data.get('total'),3);
});

test('gateway rejects invented concrete scenes and validates whole-hour durations',()=>{
  const facts=['08:00 夜睡结束，时长10个小时','09:00 喝奶 180ml'];
  assert.equal(validateDraft({title:'一天',body:'08:00结束夜睡，睡了10小时。09:00喝奶180ml。'},facts),true);
  assert.equal(validateDraft({title:'一天',body:'08:00结束夜睡，睡了9小时。09:00喝奶180ml。'},facts),false);
  assert.equal(validateDraft({title:'一天',body:'08:00结束夜睡，睡了10个小时。09:00喝奶180ml。你坐在餐椅里。'},facts),false);
});