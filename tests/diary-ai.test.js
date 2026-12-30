import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAiDiaryPayload} from '../src/features/diary/writer.js';
import {buildCuratedNarrativeRequest} from '../src/features/diary/curated.js';
import {generateAiDiary,generateCuratedNarrativeDiary,validateAiConfig,readAiConfig,saveAiConfig,AI_CONFIG_KEY} from '../src/features/diary/ai-client.js';
import {createDiarySession} from '../src/ui/diary.js';
import {getDiary} from '../src/features/diary/repository.js';
import {handler,DiaryQuota,validateDraft,draftCheckError,MODEL} from '../server/diary/worker.js';
import {MemoryRepository} from '../src/db.js';
import {createBackup,resetApplication} from '../src/features/backup/backup.js';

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

test('narrative-v1 worker returns only validated prose fragments', async () => {
  const narrative = buildCuratedNarrativeRequest(facts, { style: 'parent' });
  const response = await handler(request(config.token, origin, narrative.payload), env, {
    fetcher: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
      mainId: narrative.payload.mainCandidates[0].id, title: '',
      opening: '今天有一件小事，让人忍不住开心。',
      morning: '早上的日子慢慢展开。', midday: '中午和下午照常过着。',
      evening: '到了晚上，这份开心还在。', ending: '晚安，小家伙。'
    }) } }] })
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).protocol, 'narrative-v1');
  const bad = await handler(request(config.token, origin, narrative.payload), env, {
    fetcher: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
      mainId: narrative.payload.mainCandidates[0].id, title: '', opening: '08:00', morning: '', midday: '', evening: '', ending: ''
    }) } }] })
  });
  assert.equal(bad.status, 422);
});
test('narrative-v1 safely falls back when the model title is generic', async () => {
  const narrative = buildCuratedNarrativeRequest(facts, { style: 'parent' });
  const response = await handler(request(config.token, origin, narrative.payload), env, {
    fetcher: async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({
      mainId: narrative.payload.mainCandidates[0].id, title: '宝宝的一天',
      opening: '今天有一件小事，让人忍不住开心。', morning: '早上的日子慢慢展开。',
      midday: '中午和下午照常过着。', evening: '到了晚上，这份开心还在。', ending: '晚安，小家伙。'
    }) } }] })
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).title, '');
});
test('narrative-v1 client consumes the Worker envelope and rejects unexpected data',async()=>{
  const model={mainId:'none',title:'宝宝的一天',opening:'',morning:'',midday:'',evening:'',ending:'晚安，小家伙。'};
  const run=patch=>generateCuratedNarrativeDiary(facts,{config,confirm:()=>true,fetcher:async(url,init)=>{
    const res=await handler(request(config.token,origin,JSON.parse(init.body)),env,{
      fetcher:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify(model)}}]})
    });
    assert.equal(res.status,200);
    return patch ? Response.json({...await res.json(),...patch}) : res;
  }});
  const draft=await run();
  assert.ok(draft.title && draft.title!==model.title);
  assert.equal(draft.curated.narrative.title,'');
  assert.match(draft.body,/晚安，小家伙/);
  for(const patch of [{protocol:'select-v1'},{protocol:undefined},{extra:true},{mainId:'bogus'},{ending:'08:00'}]){
    await assert.rejects(run(patch),/原稿保留/);
  }
});
// Exercise the same error path as the phone without sending any data upstream.
test('narrative-v1 explains rejections without exposing generated text',async()=>{
  const base={mainId:'none',title:'',opening:'',morning:'',midday:'',evening:'',ending:''};
  for(const [patch,expected] of [
    [{morning:'秘密08:00'},/上午.*时间/],[{midday:'秘密180ml'},/午间.*数量/],
    [{evening:'秘密小睡'},/晚间.*睡眠/],[{opening:'秘密开始'},/开头.*开始/],
    [{ending:'秘密电话'},/结尾.*敏感/],[{title:null},/标题.*文本/],
    [{morning:undefined},/上午.*缺少/],[{mainId:'秘密'},/主线.*候选/],
    [{秘密:true},/多余字段/],[{ending:'甲'.repeat(221)},/结尾.*220/],
    [{opening:'喝奶'},/开头.*饮食/],[{ending:'走路'},/结尾.*成长/],
    [{opening:'１２'},/开头.*数字/],['[]',/整体格式.*对象/],
    ['秘密',/JSON/],['length',/未完成/],['',/有效文本/],['甲'.repeat(2001),/2000/]
  ]){
    await assert.rejects(generateCuratedNarrativeDiary(facts,{config,confirm:()=>true,fetcher:async(url,init)=>{
      const res=await handler(request(config.token,origin,JSON.parse(init.body)),env,{fetcher:async()=>Response.json({
        choices:[{finish_reason:patch==='length'?'length':'stop',message:{content:typeof patch==='string'?patch:JSON.stringify({...base,...patch})}}]
      })});
      assert.equal(res.status,422);
      assert.doesNotMatch(await res.clone().text(),/秘密|08:00|180ml|电话/);
      return res;
    }}),err=>{assert.match(err.message,expected);assert.match(err.message,/原稿保留/);return true});
  }
  for(const checkDetail of [undefined,{field:'__proto__',reason:'秘密'}, {field:'ending',reason:'constructor'}]){
    await assert.rejects(generateCuratedNarrativeDiary(facts,{config,confirm:()=>true,fetcher:async()=>
      Response.json({error:'narrative_check',checkDetail},{status:422})}),/未提供具体原因/);
  }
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
    assert.equal(opt.redirect,'error');assert.deepEqual(JSON.parse(opt.body),{...buildAiDiaryPayload(facts,{style:'parent'}),localNamePlaceholder:true});assert.doesNotMatch(opt.body,/绝密姓名|secret-id/);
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
const env={APP_ORIGINS:origin,DIARY_ACCESS_TOKEN:config.token,DASHSCOPE_API_KEY:'synthetic-test-key',RATE_LIMIT_KEY_SECRET:'fixture-only-rate-limit-hmac-secret-12345678',DIARY_POST_LIMITER:{limit:async()=>({success:true})},QUOTA:{idFromName:()=>1,get:()=>({fetch:async()=>new Response('{}',{status:200})})}};
const request=(token=config.token,from=origin,payload=buildAiDiaryPayload(facts))=>new Request(config.endpoint,{method:'POST',headers:{Origin:from,Authorization:'Bearer '+token,'Content-Type':'application/json','CF-Connecting-IP':'192.0.2.3'},body:JSON.stringify(payload)});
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
test('gateway rate limiter blocks repeated eligible POSTs before auth, body, quota or upstream; HMAC key ignores spoofable forwarding headers',async()=>{
  let quota=0,upstream=0;
  const keys=[];
  const guarded={...env,DIARY_POST_LIMITER:{limit:async({key})=>{keys.push(key);return {success:keys.length===1}}},QUOTA:{idFromName:()=>{quota++;return 1},get:()=>({fetch:async()=>new Response('{}',{status:200})})}};
  const fetcher=async()=>{upstream++;return reply()};
  const first=request('bad');
  first.headers.set('X-Forwarded-For','127.0.0.1');
  assert.equal((await handler(first,guarded,{fetcher})).status,403);
  const second=request();
  second.headers.set('X-Forwarded-For','198.51.100.8');
  const response=await handler(second,guarded,{fetcher});
  assert.equal(response.status,429);
  assert.deepEqual(await response.json(),{error:'rate_limited'});
  assert.equal(response.headers.get('Retry-After'),'60');
  assert.match(response.headers.get('Access-Control-Expose-Headers'),/Retry-After/i);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.equal(keys.length,2);assert.equal(keys[0],keys[1]);
  assert.match(keys[0],/^diary-post-v1:[a-f0-9]{64}$/);
  assert.ok(!keys[0].includes('192.0.2.3')&&!keys[0].includes(config.token));
  assert.equal(quota,0);assert.equal(upstream,0);
});

test('rate-limit keys are stable but separate distinct addresses and independent of the bearer token',async()=>{
  let keys=[];
  const guarded={...env,DIARY_POST_LIMITER:{limit:async({key})=>{keys.push(key);return {success:true}}}};
  const deny=async()=>{assert.fail('must not reach upstream with wrong token')};
  for(const [ip,token] of [['2001:db8::1','bad'],['2001:DB8::1','other-invalid-token'],['2001:db8::2','bad']]){
    const req=request(token);req.headers.set('CF-Connecting-IP',ip);
    assert.equal((await handler(req,guarded,{fetcher:deny})).status,403);
  }
  assert.equal(keys[0],keys[1]);assert.notEqual(keys[1],keys[2]);
});

test('missing limiter, invalid result, missing edge IP or invalid secret fail closed without consuming diary quota',async()=>{
  let quota=0,upstream=0;
  const guarded={...env,QUOTA:{idFromName:()=>{quota++;return 1},get:()=>({fetch:async()=>new Response('{}',{status:200})})}};
  const fetcher=async()=>{upstream++;return reply()};
  for(const DIARY_POST_LIMITER of [undefined,{limit:async()=>{throw new Error('secret failure')}} ,{limit:async()=>({success:'true'})}]){
    const response=await handler(request(),{...guarded,DIARY_POST_LIMITER},{fetcher});
    assert.equal(response.status,503);assert.deepEqual(await response.json(),{error:'rate_limit_unavailable'});
  }
  const noIp=request();noIp.headers.delete('CF-Connecting-IP');noIp.headers.set('X-Forwarded-For','192.0.2.3');
  assert.equal((await handler(noIp,guarded,{fetcher})).status,503);
  const malformedIp=request();malformedIp.headers.set('CF-Connecting-IP','192.0.2.3, 198.51.100.8');
  assert.equal((await handler(malformedIp,guarded,{fetcher})).status,503);
  assert.equal((await handler(request(),{...guarded,RATE_LIMIT_KEY_SECRET:''},{fetcher})).status,503);
  assert.equal(quota,0);assert.equal(upstream,0);
});

test('only correct-route POSTs can enter rate gate; valid CORS preflight and wrong path cannot consume quota',async()=>{
  let limiter=0,quota=0,upstream=0;
  const guarded={...env,DIARY_POST_LIMITER:{limit:async()=>{limiter++;return {success:true}}},QUOTA:{idFromName:()=>{quota++;return 1},get:()=>({fetch:async()=>new Response('{}',{status:200})})}};
  const fetcher=async()=>{upstream++;return reply()};
  const options=(url,method='POST')=>new Request(url,{method:'OPTIONS',headers:{Origin:origin,'Access-Control-Request-Method':method,'Access-Control-Request-Headers':'authorization,content-type'}});
  const preflight=await handler(options(config.endpoint),guarded,{fetcher});
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),origin);
  assert.equal((await handler(options('https://worker.example/unknown'),guarded,{fetcher})).status,404);
  assert.equal((await handler(options(config.endpoint,'DELETE'),guarded,{fetcher})).status,405);
  assert.equal((await handler(request(config.token,'https://evil.test'),guarded,{fetcher})).status,403);
  assert.equal((await handler(new Request(config.endpoint,{headers:{Origin:origin}}),guarded,{fetcher})).status,404);
  assert.equal(limiter,0);assert.equal(quota,0);assert.equal(upstream,0);
});

test('no raw token authentication, reject wrong media type or oversized body without consuming quota',async()=>{
  let quota=0,upstream=0;
  const guarded={...env,QUOTA:{idFromName:()=>{quota++;return 1},get:()=>({fetch:async()=>new Response('{}',{status:200})})}};
  const fetcher=async()=>{upstream++;return reply()};
  const raw=request();raw.headers.set('Authorization',config.token);
  assert.equal((await handler(raw,guarded,{fetcher})).status,403);
  const oversizedBearer=request('x'.repeat(201));
  assert.equal((await handler(oversizedBearer,guarded,{fetcher})).status,403);
  const media=request();media.headers.set('Content-Type','text/plain');
  assert.equal((await handler(media,guarded,{fetcher})).status,415);
  const huge=request(config.token,origin,{style:'parent',lines:['x'.repeat(31000)]});
  assert.equal((await handler(huge,guarded,{fetcher})).status,413);
  assert.equal(quota,0);assert.equal(upstream,0);
});

test('concurrent authorized calls still obey serialized durable quota; denied requests never consume a slot',async()=>{
  const data=new Map();
  let queue=Promise.resolve();
  // Simulates the real Durable Object storage.transaction serialization. No network.
  const q=new DiaryQuota({storage:{transaction:fn=>{
    const next=queue.then(()=>fn({get:async k=>data.get(k),put:async(k,v)=>data.set(k,v)}));
    queue=next.catch(()=>{});return next;
  }}});
  let upstream=0;
  const guarded={...env,QUOTA:{idFromName:()=>1,get:()=>({fetch:(url,init)=>q.fetch(new Request(url,init))})}};
  const fetcher=async()=>{upstream++;return reply()};
  const result=await Promise.all([handler(request('bad'),guarded,{fetcher}),...Array.from({length:6},()=>handler(request(),guarded,{fetcher}))]);
  assert.equal(result[0].status,403);
  assert.equal(result.filter(r=>r.status===200).length,3);
  assert.equal(result.filter(r=>r.status===429).length,3);
  assert.equal(upstream,3);assert.equal(data.get('total'),3);
});

test('durable quota preserves month and lifetime caps without reset bypass',async()=>{
  const period=new Date().toISOString().slice(0,7);
  const data=new Map([['month',{key:period,count:60}],['total',62]]);
  const q=new DiaryQuota({storage:{transaction:fn=>fn({get:async k=>data.get(k),put:async(k,v)=>data.set(k,v)})}});
  const reserve=()=>q.fetch(new Request('https://quota.internal/reserve',{method:'POST'}));
  assert.equal((await reserve()).status,429);
  assert.equal(data.get('total'),62);
  data.set('month',{key:'1900-01',count:60});data.set('total',180);
  assert.equal((await reserve()).status,429);
  assert.equal(data.get('total'),180);
});

test('AI client reports gateway rate limiting, quota exhaustion, provider throttling, and fails closed without automatic retry',async()=>{
  let calls=0;
  for(const [status,error,pattern] of [
    [429,'rate_limited',/请求过于频繁/],
    [429,'quota',/额度已用完/],
    [429,'provider_limit',/模型服务暂时限流/],
    [429,'untrusted text',/请求暂时受限/],
    [503,'rate_limit_unavailable',/安全检查暂不可用/]
  ]){
    await assert.rejects(()=>generateAiDiary(facts,{style:'parent',config,confirm:()=>true,fetcher:async()=>{calls++;return Response.json({error},{status})}}),pattern);
  }
  await assert.rejects(()=>generateAiDiary(facts,{style:'parent',config,confirm:()=>true,fetcher:async()=>{calls++;return new Response('not JSON',{status:429})}}),/请求暂时受限/);
  assert.equal(calls,6);
});

test('diary validator accepts exact Chinese clock and amount equivalents without accepting wrong facts',()=>{
  const lines=['08:15 喝奶 180ml','13:20 开始小睡','15:30 小睡结束，时长2小时10分钟'];
  const check=body=>validateDraft({title:'小睡虫',body},lines);
  assert.equal(check('早上8点15分喝了一百八十毫升奶，下午1点20分开始小睡，下午3点半醒来，睡了两个小时十分钟。'),true);
  assert.equal(check('08:15喝奶180ml；13:20开始小睡；15:30醒来，睡了2小时10分钟。今天有一点小小的期待。'),true);
  assert.equal(check('早上8点15分喝了一百九十毫升奶，下午1点20分开始小睡，下午3点半醒来，睡了两个小时十分钟。'),false);
  assert.equal(check('早上8点15分喝奶180ml；下午3点半醒来，睡了2小时10分钟；下午1点20分开始小睡。'),false);
  assert.equal(check('早上8点15分喝奶180ml；下午1点20分开始小睡；3点半醒来，睡了2小时10分钟。'),true);
  assert.equal(check('早上8点15分喝奶180ml；下午1点20分开始小睡；下午3点半醒来，睡了2小时10分钟。好吗？是吗？对吗？'),false);
  assert.equal(check('早上8点14分喝奶180ml；下午1点20分开始小睡；下午3点半醒来，睡了2小时10分钟。'),false);
  assert.equal(check('早上8点多喝奶180ml；下午1点20分开始小睡；下午3点半醒来，睡了2小时10分钟。'),false);
});

test('diary validator recognizes an explicit prior-evening clock and rejects ambiguous shorthand quantities',()=>{
 const lines=['09:27 夜间睡眠结束，时长11小时2分钟；昨天22:25开始','09:43 喝奶 220ml'];
 assert.equal(validateDraft({title:'小睡虫',body:'早上9点27分结束这一觉，从昨晚10点25分开始睡了十一小时两分钟。上午9点43分喝奶二百二十毫升。'},lines),true);
 assert.equal(validateDraft({title:'小睡虫',body:'早上9点27分结束这一觉，从昨晚10点25分开始睡了十一小时两分钟。上午9点43分喝奶二百二毫升。'},lines),false);
});


test('AI config persists across fresh browser sessions, remains removable, and never enters a diary payload',()=>{
  const store=()=>{const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}};
  const local=store(),legacy=store();
  legacy.setItem('baby-diary-ai-session-v1',JSON.stringify(config));
  assert.deepEqual(readAiConfig(local,legacy),config);
  assert.equal(local.getItem(AI_CONFIG_KEY),null);
  saveAiConfig(config,local,legacy);
  assert.deepEqual(readAiConfig(local,store()),config);
  assert.equal(legacy.getItem('baby-diary-ai-session-v1'),null);
  assert.doesNotMatch(JSON.stringify(buildAiDiaryPayload(facts)),/fake-family-authorization-token/);
  saveAiConfig(null,local,legacy);
  assert.equal(readAiConfig(local,store()),null);
});
test('AI error categories preserve safety checks without revealing draft or input',async()=>{
  const cases=[
    ['08:00喝奶200ml。12:00小米粥，80g。','amount_check',{amountDiff:[{time:'08:00',expected:['180ml'],actual:['200ml']}]}],
    ['08:01喝奶180ml。12:00小米粥，80g。','time_check',{checkDetail:{kind:'time',missing:['08:00'],extra:['08:01']}}],
    ['12:00小米粥，80g。08:00喝奶180ml。','order_check',{checkDetail:{kind:'order',reason:'swapped',expectedBefore:'08:00',expectedAfter:'12:00'}}],
    ['08:00喝奶180ml。12:00小米粥，80g。是吗？好吗？对吗？','question_check',{checkDetail:{kind:'question',count:3,max:2}}],
    ['08:00喝奶180ml。12:00小米粥，80g。坐上餐椅。','scene_check',{checkDetail:{kind:'scene',matched:['餐椅']}}]
  ];
  for(const [body,error,extra] of cases){
    assert.equal(draftCheckError({title:'一天',body},buildAiDiaryPayload(facts).lines),error);
    const response=await handler(request(),env,{fetcher:async()=>reply(body)});
    assert.equal(response.status,422);assert.deepEqual(await response.json(),{error,review:{title:'小小日子',body},...extra});
  }
  for(const [status,error,pattern] of [[422,'incomplete',/模型输出未完成/],[422,'amount_check',/数量与时间线不符/],[422,'time_check',/时间与时间线不符/],[403,'access',/访问码不正确/],[403,'free_tier_or_access',/Qwen 免费额度/],[422,'__proto__',/草稿未通过检查/]]){
    await assert.rejects(()=>generateAiDiary(facts,{style:'parent',config,confirm:()=>true,fetcher:async()=>Response.json({error},{status})}),pattern);
  }
});

test('saved AI credentials are excluded from backups and cleared by the full device reset',async()=>{
  const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  const repo=new MemoryRepository({babies:[{id:'synthetic-baby',name:'Fixture'}]});
  saveAiConfig(config,storage,storage);
  const backup=await createBackup(repo);
  assert.doesNotMatch(JSON.stringify(backup),/fake-family-authorization-token|baby-diary-ai-device-v1/);
  await resetApplication(repo,storage);
  assert.equal(storage.getItem(AI_CONFIG_KEY),null);
});

test('rejected but readable model text is shown separately and never overwrites or saves the original diary',async()=>{
  const r=new MemoryRepository({babies:[{id:'secret-id',name:'Fixture'}]});
  const review={title:'未核对',body:'08:00喝奶999ml。'};
  const session=createDiarySession({repository:r,now:()=>new Date(2026,11,24,23),confirm:()=>true,build:async()=>facts,generateAI:async()=>generateAiDiary(facts,{style:'parent',config,confirm:()=>true,fetcher:async()=>Response.json({error:'amount_check',review},{status:422})})});
  await session.setBaby('secret-id','Fixture');session.edit('title','旧标题');session.edit('body','旧正文');await session.save();
  assert.equal(await session.generateDraft('ai'),false);assert.equal(session.state().body,'旧正文');assert.deepEqual(session.state().review,{title:'绝密姓名 · 未核对',body:review.body});assert.equal(session.state().dirty,false);
  await session.setDate('2026-12-23');assert.equal(session.state().review,null);
});

test('natural clock shorthand inherits only current explicit daypart within paragraph',()=>{
  const lines=['08:12 夜间睡眠结束，昨晚21:42开始','08:50 喝奶 100ml','14:35 开始小睡','17:00 小睡结束','18:10 吃饭','20:16 喝奶 150ml','21:55 夜间睡眠开始'];
  const body='早上8点12分醒来，昨晚9点42分开始睡。\n\n起床后的8点50分，喝了100ml奶。\n\n下午2点35分开始小睡，直到5点才醒。晚上6点10分吃饭，到了8点16分又喝了150ml奶，最后在9点55分去睡觉。';
  const check=b=>draftCheckError({title:'测试',body:b},lines);
  assert.equal(check(body),null);
  assert.equal(check(body.replace('8点16分','8点17分')),'time_check');
  assert.equal(check(body.replace('8点16分又','上午8点16分又')),'time_check');
  assert.equal(check(body.replace('5点才醒','早上5点才醒')),'time_check');
  assert.equal(check(body.replace('8点16分又','08:16又')),'time_check');
  assert.equal(check(body.replace('150ml','155ml')),'amount_check');
  assert.equal(check(body+'真的？好的？是吗？'),'question_check');
  assert.equal(check(body+'坐上餐椅。'),'scene_check');
  assert.equal(check(body.replace('最后在9点55分去睡觉。','')),'time_check');
  assert.equal(check(body.replace('到了8点16分又喝了150ml奶，最后在9点55分去睡觉。','在9点55分去睡觉，之后8点16分又喝了150ml奶。')),'order_check');
  assert.equal(draftCheckError({title:'测试',body:'晚上6点10分吃饭。\n第二天早上8点50分喝奶100ml。'},['18:10 吃饭','08:50 喝奶100ml']),null);
  assert.equal(draftCheckError({title:'测试',body:'下午2点35分小睡，直到5点才醒。'},['14:35 开始小睡','05:00 小睡结束']),'time_check');
});

test('AI nickname is resolved only on the local client for normal and unverified drafts',async()=>{
 const mock=async(url,opt)=>{
   assert.equal(JSON.parse(opt.body).localNamePlaceholder,true);
   assert.doesNotMatch(opt.body,/绝密姓名|secret-id/);
   return Response.json({title:'【宝宝称呼】的小日子',body:'【宝宝称呼】，08:00喝奶180ml。'});
 };
 const draft=await generateAiDiary(facts,{style:'parent',config,confirm:()=>true,fetcher:mock});
 assert.equal(draft.title,'绝密姓名的小日子');assert.equal(draft.body,'绝密姓名，08:00喝奶180ml。');
 await assert.rejects(()=>generateAiDiary(facts,{style:'parent',config,confirm:()=>true,fetcher:async()=>Response.json({error:'time_check',review:{title:'【宝宝称呼】的今天',body:'【宝宝称呼】，时间待查。'}},{status:422})}),e=>e.review.title==='绝密姓名的今天'&&e.review.body==='绝密姓名，时间待查。');
 const unnamed=await generateAiDiary({...facts,babyName:''},{style:'parent',config,confirm:()=>true,fetcher:mock});
 assert.equal(unnamed.title,'宝宝的小日子');
});
test('legacy clients never request a local-name marker and protocol rejects actual names',async()=>{
 let calls=0;
 const fetcher=async(url,opt)=>{
   const b=JSON.parse(opt.body),u=JSON.parse(b.messages[1].content);
   calls++;
   assert.doesNotMatch(opt.body,/绝密姓名|secret-id/);
   assert.ok(b.messages[0].content.includes('中间水平'));
   assert.equal(b.messages[0].content.includes('【宝宝称呼】'),u.localNamePlaceholder===true);
   return reply();
 };
 assert.equal((await handler(request(),env,{fetcher})).status,200);
 assert.equal((await handler(request(config.token,origin,{...buildAiDiaryPayload(facts),localNamePlaceholder:true}),env,{fetcher})).status,200);
 assert.equal((await handler(request(config.token,origin,{...buildAiDiaryPayload(facts),localNamePlaceholder:'绝密姓名'}),env,{fetcher})).status,400);
 assert.equal((await handler(request(config.token,origin,{...buildAiDiaryPayload(facts),babyName:'绝密姓名'}),env,{fetcher})).status,400);
 assert.equal(calls,2);
});

test('draftCheckError validates per-event amounts, counts, units and durations without mis-splitting',()=>{
  const twoMilks=['08:00 喝奶 180ml','20:00 喝奶 220ml'];
  assert.equal(draftCheckError({title:'奶量',body:'早上8点喝奶180ml，晚上8点喝奶220ml。'},twoMilks),null);
  assert.equal(draftCheckError({title:'奶量',body:'早上8点喝奶220ml，晚上8点喝奶180ml。'},twoMilks),'amount_check');
  assert.equal(draftCheckError({title:'奶量',body:'早上8点喝奶180ml和220ml，晚上8点又喝了奶。'},twoMilks),'amount_check');
  assert.equal(draftCheckError({title:'奶量',body:'早上8点喝奶180g，晚上8点喝奶220ml。'},twoMilks),'amount_check');

  const sameMilks=['08:00 喝奶 180ml','20:00 喝奶 180ml'];
  assert.equal(draftCheckError({title:'奶量',body:'08:00喝奶180ml，20:00喝奶180ml。'},sameMilks),null);
  assert.equal(draftCheckError({title:'奶量',body:'08:00喝奶180ml，20:00又喝了奶。'},sameMilks),'amount_check');
  assert.equal(draftCheckError({title:'奶量',body:'08:00喝奶180ml和180ml，20:00喝奶180ml。'},sameMilks),'amount_check');

  const nap=['13:30 开始小睡','15:00 小睡结束，时长1小时30分钟'];
  for(const dur of ['1小时30分钟','一个半小时','1个半小时','一小时半','90分钟','1.5小时']){
    assert.equal(draftCheckError({title:'小睡',body:`下午1点30分开始小睡，下午3点醒来，睡了${dur}。`},nap),null,dur);
  }
  assert.equal(draftCheckError({title:'小睡',body:'下午1点30分开始小睡，下午3点醒来，睡了1小时20分钟。'},nap),'amount_check');
  assert.equal(draftCheckError({title:'小睡',body:'下午1点30分开始小睡，下午3点醒来，睡了半小时。'},['13:30 开始小睡','14:00 小睡结束，时长30分钟']),'time_check');
  assert.equal(draftCheckError({title:'小睡',body:'下午1点30分开始小睡，下午2点醒来，睡了半小时。'},['13:30 开始小睡','14:00 小睡结束，时长30分钟']),null);
  assert.equal(draftCheckError({title:'小睡',body:'下午1点30分开始小睡，下午2点醒来，睡了半个小时。'},['13:30 开始小睡','14:00 小睡结束，时长30分钟']),null);
  assert.equal(draftCheckError({title:'小睡',body:'下午1点30分睡了1小时，下午2点30分醒来。'},['13:30 开始小睡','14:30 小睡结束，时长60分钟']),'amount_check');
  assert.equal(draftCheckError({title:'小睡',body:'08:00喝奶180ml，09:00睡了1小时10点醒来。'},['08:00 喝奶 180ml','09:00 睡了1小时','10:00 醒来']),null);

  const sameTime=['08:00 喝奶 180ml','08:00 实际餐食：鸡蛋羹，记录份量50g','12:00 喝奶 200ml'];
  assert.equal(draftCheckError({title:'同刻',body:'早上8点喝奶180毫升，吃了五十克鸡蛋羹。中午12点喝奶200ml。'},sameTime),null);
  assert.equal(draftCheckError({title:'同刻',body:'早上8点喝奶180毫升。中午12点喝奶200ml，吃了50g鸡蛋羹。'},sameTime),'amount_check');

  const withCompare=['08:00 喝奶 180ml','最近一周首笔奶量中间水平 160ml，今天多了 20ml'];
  assert.equal(draftCheckError({title:'对比',body:'早上8点喝了180ml奶，平时第一顿奶通常是160ml，今天多了20ml。'},withCompare),null);
  assert.equal(draftCheckError({title:'对比',body:'早上8点喝了180ml奶，平时第一顿奶通常是160ml，今天多了30ml。'},withCompare),'amount_check');
});

test('amount_check flows from real handler through client to session with structured diff and original preservation',async()=>{
  const swapFacts={date,babyId:'secret-id',babyName:'小团子',birthday:'2025-01-01',entries:[
    entry('milk','dailyRecords:1',8,'喝奶 180 ml'),
    entry('milk','dailyRecords:2',20,'喝奶 220 ml')
  ]};
  const wrongBody='早上8点喝奶220ml，晚上8点喝奶180ml。';
  const r=new MemoryRepository({babies:[{id:'secret-id',name:'小团子'}]});
  const session=createDiarySession({
    repository:r,now:()=>new Date(2026,11,24,23),confirm:()=>true,build:async()=>swapFacts,
    generateAI:async(f,opts)=>generateAiDiary(f,{...opts,config,confirm:()=>true,fetcher:async(url,init)=>{
      const req=new Request(url,{method:init.method,headers:{...init.headers,Origin:origin,'CF-Connecting-IP':'192.0.2.3'},body:init.body});
      return handler(req,env,{fetcher:async()=>reply(wrongBody)});
    }})
  });
  await session.setBaby('secret-id','小团子');
  session.edit('title','已存标题');session.edit('body','已存正文');await session.save();
  assert.equal(await session.generateDraft('ai'),false);
  const st=session.state();
  assert.equal(st.title,'已存标题');assert.equal(st.body,'已存正文');assert.equal(st.dirty,false);
  assert.match(st.error,/数量与时间线不符/);
  assert.match(st.error,/08:00.*180ml.*220ml/);
  assert.match(st.error,/20:00.*220ml.*180ml/);
  assert.deepEqual(st.review,{title:'小团子 · 小小日子',body:wrongBody});

  // Strict client validation ignores untrusted amountDiff payloads and preserves legacy compatibility.
  await assert.rejects(()=>generateAiDiary(swapFacts,{style:'parent',config,confirm:()=>true,fetcher:async()=>Response.json({error:'amount_check',amountDiff:[{time:'<script>',expected:['180ml'],actual:['220ml']}],review:{title:'旧',body:wrongBody}},{status:422})}),e=>{
    assert.equal(e.message,'AI 数量与时间线不符，原稿保留。');
    assert.equal(e.review.body,wrongBody);
    return true;
  });
});

test('draftCheckError enforces ordered per-event amounts, blocks repeated-time stealing, and rejects invalid/rounded/portion mismatches',()=>{
  // 1. Same-timestamp ordered comparison (merged and split) and comparison-line order.
  const sameTimeDrink=['08:00 奶180ml','08:00 水20ml'];
  assert.equal(draftCheckError({title:'同刻',body:'08:00奶180ml、水20ml。'},sameTimeDrink),null);
  assert.equal(draftCheckError({title:'同刻',body:'08:00奶20ml、水180ml。'},sameTimeDrink),'amount_check');
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝奶180ml，08:00喝水20ml。'},sameTimeDrink),null);
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝奶20ml，08:00喝水180ml。'},sameTimeDrink),'amount_check');
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝奶180ml和水20ml，08:00又记了一次。'},sameTimeDrink),'amount_check');

  const inlineCompare=['08:00 喝奶180ml；昨天的首笔奶量是220毫升。今天这一笔少了40毫升。'];
  assert.equal(draftCheckError({title:'对比',body:'08:00喝奶180ml，昨天220ml，今天少了40ml。'},inlineCompare),null);
  assert.equal(draftCheckError({title:'对比',body:'08:00喝奶220ml，昨天180ml，今天少了40ml。'},inlineCompare),'amount_check');

  const untimedCompare=['08:00 喝奶 180ml','最近一周首笔奶量中间水平 160ml，今天多了 20ml'];
  assert.equal(draftCheckError({title:'对比',body:'早上8点喝了160ml奶，平时第一顿奶通常是180ml，今天多了20ml。'},untimedCompare),'amount_check');

  // 2. Repeated timestamp cannot steal amounts across events; prior-evening reference clock remains valid.
  const twoMilks=['08:00 奶180ml','20:00 奶220ml'];
  assert.equal(draftCheckError({title:'重刻',body:'08:00奶180ml，20:00又喝奶，08:00喝了220ml。'},twoMilks),'amount_check');
  assert.equal(draftCheckError({title:'跨夜',body:'早上9点27分结束这一觉，从昨晚10点25分开始睡了11小时2分钟。上午9点43分喝奶220ml。'},['09:27 夜间睡眠结束，时长11小时2分钟；昨天22:25开始','09:43 喝奶 220ml']),null);

  // 3. Reject negative numbers, forbid approximate rounding, validate 份/碗/勺/升 without matching everyday words.
  assert.equal(draftCheckError({title:'负数',body:'08:00喝奶-180ml。'},['08:00 喝奶 180ml']),'amount_check');
  assert.equal(draftCheckError({title:'精度',body:'13:30开始小睡，15:00小睡结束，睡了90.0001分钟。'},['13:30 开始小睡','15:00 小睡结束，时长1小时30分钟']),'amount_check');
  assert.equal(draftCheckError({title:'升',body:'08:00喝奶180ml，又喝了1升。'},['08:00 喝奶 180ml']),'amount_check');
  assert.equal(draftCheckError({title:'升',body:'08:00喝奶1升。'},['08:00 喝奶 1000ml']),null);

  assert.equal(draftCheckError({title:'碗',body:'08:00吃了两碗小米粥。'},['08:00 实际餐食：小米粥，记录份量2碗']),null);
  assert.equal(draftCheckError({title:'碗',body:'08:00吃了3碗小米粥。'},['08:00 实际餐食：小米粥，记录份量2碗']),'amount_check');
  assert.equal(draftCheckError({title:'半碗',body:'08:00吃了半碗小米粥。'},['08:00 实际餐食：小米粥，记录份量0.5碗']),null);
  assert.equal(draftCheckError({title:'半碗',body:'08:00吃了1碗小米粥。'},['08:00 实际餐食：小米粥，记录份量0.5碗']),'amount_check');
  assert.equal(draftCheckError({title:'勺',body:'08:00吃了两勺果泥。'},['08:00 实际餐食：果泥，记录份量2勺']),null);
  assert.equal(draftCheckError({title:'勺',body:'08:00吃了一勺半果泥。'},['08:00 实际餐食：果泥，记录份量1.5勺']),null);
  assert.equal(draftCheckError({title:'勺',body:'08:00吃了3勺果泥。'},['08:00 实际餐食：果泥，记录份量2勺']),'amount_check');
  assert.equal(draftCheckError({title:'份',body:'08:00吃了1份面条。'},['08:00 实际餐食：面条，记录份量1份']),null);
  assert.equal(draftCheckError({title:'份',body:'08:00吃了2份面条。'},['08:00 实际餐食：面条，记录份量1份']),'amount_check');
  assert.equal(draftCheckError({title:'日常词',body:'12月份气温上升，08:00喝奶180ml。'},['08:00 喝奶 180ml']),null);
});

test('portion amount_check displays units and preserves both unsaved manual edits and saved diary with review visible',async()=>{
  const bowlFacts={date,babyId:'secret-id',babyName:'小团子',birthday:'2025-01-01',entries:[
    entry('meal','weeklyMenus:2',8,'实际餐食记录：小米粥',{detail:'记录份量：2碗'})
  ]};
  const wrongBody='08:00吃了3碗小米粥。';
  const r=new MemoryRepository({babies:[{id:'secret-id',name:'小团子'}]});
  const session=createDiarySession({
    repository:r,now:()=>new Date(2026,11,24,23),confirm:()=>true,build:async()=>bowlFacts,
    generateAI:async(f,opts)=>generateAiDiary(f,{...opts,config,confirm:()=>true,fetcher:async(url,init)=>{
      const req=new Request(url,{method:init.method,headers:{...init.headers,Origin:origin,'CF-Connecting-IP':'192.0.2.3'},body:init.body});
      return handler(req,env,{fetcher:async()=>reply(wrongBody)});
    }})
  });
  await session.setBaby('secret-id','小团子');
  session.edit('title','已存标题');session.edit('body','已存正文');await session.save();
  session.edit('title','未保存手工标题');session.edit('body','未保存手工正文');
  assert.equal(await session.generateDraft('ai'),false);
  const st=session.state();
  assert.equal(st.title,'未保存手工标题');
  assert.equal(st.body,'未保存手工正文');
  assert.equal(st.dirty,true);
  assert.match(st.error,/08:00.*2碗.*3碗/);
  assert.deepEqual(st.review,{title:'小团子 · 小小日子',body:wrongBody});
  const saved=await getDiary(r,{babyId:'secret-id',date});
  assert.equal(saved.title,'已存标题');
  assert.equal(saved.body,'已存正文');
});

test('same-timestamp milk and water bind semantically with meaningful amountDiff and reject swaps, duplicates, omissions or ambiguity',async()=>{
  const sameTimeDrink=['08:00 喝奶 180ml','08:00 喝水 20ml'];
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝奶180ml，喝水20ml。'},sameTimeDrink),null);
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝了180毫升奶，喝了20毫升水。'},sameTimeDrink),null);
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝了180毫升奶和20毫升水。'},sameTimeDrink),null);
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝了180毫升奶，08:00喝了20毫升水。'},sameTimeDrink),null);
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝水180ml，喝奶20ml。'},sameTimeDrink),'amount_check');
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝水180ml，08:00喝奶20ml。'},sameTimeDrink),'amount_check');
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝奶180ml。'},sameTimeDrink),'amount_check');
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝奶180ml，喝奶20ml。'},sameTimeDrink),'amount_check');
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝了180ml和20ml。'},sameTimeDrink),'amount_check');
  assert.equal(draftCheckError({title:'同刻',body:'08:00喝奶又喝水180ml和20ml。'},sameTimeDrink),'amount_check');

  for(const wrongBody of ['08:00喝水180ml，喝奶20ml。','08:00喝水180ml，08:00喝奶20ml。','08:00喝奶180ml，喝奶20ml。']){
    const req=request(config.token,origin,{style:'parent',lines:sameTimeDrink});
    const res=await handler(req,env,{fetcher:async()=>reply(wrongBody)});
    assert.equal(res.status,422);
    const data=await res.json();
    assert.equal(data.error,'amount_check');
    assert.ok(Array.isArray(data.amountDiff)&&data.amountDiff.length>0);
    for(const diff of data.amountDiff){
      assert.notDeepEqual(diff.expected,diff.actual);
    }
  }
});

test('exact decimal normalization rejects high-precision drift and handles exact liter-to-ml conversion',()=>{
  const nap=['13:30 开始小睡','15:00 小睡结束，时长1小时30分钟'];
  assert.equal(draftCheckError({title:'小睡',body:'13:30开始小睡，15:00小睡结束，睡了1.5小时。'},nap),null);
  assert.equal(draftCheckError({title:'小睡',body:'13:30开始小睡，15:00小睡结束，睡了90分钟。'},nap),null);
  assert.equal(draftCheckError({title:'小睡',body:'13:30开始小睡，15:00小睡结束，睡了1.5000000000001小时。'},nap),'amount_check');
  assert.equal(draftCheckError({title:'小睡',body:'13:30开始小睡，15:00小睡结束，睡了1.50000000000000001小时。'},nap),'amount_check');
  assert.equal(draftCheckError({title:'小睡',body:'13:30开始小睡，15:00小睡结束，睡了-1.5小时。'},nap),'amount_check');

  const milk=['08:00 喝奶 290ml'];
  assert.equal(draftCheckError({title:'奶量',body:'08:00喝奶0.29升。'},milk),null);
  assert.equal(draftCheckError({title:'奶量',body:'08:00喝奶0.29000000000000001升。'},milk),'amount_check');
  assert.equal(draftCheckError({title:'奶量',body:'08:00喝奶-0.29升。'},milk),'amount_check');
});

test('worker 422 emits safe structured details for time, order, question, scene and large amount diffs without changing validation outcomes',async()=>{
  // time_check: unparseable draft clock and unparseable input clock
  const unparseableDraftRes=await handler(request(),env,{fetcher:async()=>reply('下午0点喝奶180ml。12:00小米粥，80g。')});
  assert.equal(unparseableDraftRes.status,422);
  assert.deepEqual((await unparseableDraftRes.json()).checkDetail,{kind:'time',unparseable:'draft'});

  const unparseableInputReq=request(config.token,origin,{style:'parent',lines:['25:00 喝奶 180ml']});
  const unparseableInputRes=await handler(unparseableInputReq,env,{fetcher:async()=>reply('08:00喝奶180ml。')});
  assert.equal(unparseableInputRes.status,422);
  assert.deepEqual((await unparseableInputRes.json()).checkDetail,{kind:'time',unparseable:'input'});

  // order_check: same timestamp not appearing in order after an intermediate event
  const repeatTimeLines=['08:00 喝奶 180ml','12:00 实际餐食：小米粥','08:00 补充记录'];
  const repeatOrderRes=await handler(request(config.token,origin,{style:'parent',lines:repeatTimeLines}),env,{fetcher:async()=>reply('08:00喝奶180ml，12:00吃小米粥。')});
  assert.equal(repeatOrderRes.status,422);
  assert.deepEqual((await repeatOrderRes.json()).checkDetail,{kind:'order',reason:'same_time',time:'08:00',after:'12:00'});

  // question_check: actual count
  const qRes=await handler(request(),env,{fetcher:async()=>reply('08:00喝奶180ml。12:00小米粥，80g。真的吗？好喝吗？喜欢吗？明天还吃吗？')});
  assert.equal(qRes.status,422);
  assert.deepEqual((await qRes.json()).checkDetail,{kind:'question',count:4,max:2});

  // scene_check: whitelist hits only
  const sRes=await handler(request(),env,{fetcher:async()=>reply('08:00喝奶180ml。12:00小米粥，80g。坐上餐椅，睡得香。')});
  assert.equal(sRes.status,422);
  assert.deepEqual((await sRes.json()).checkDetail,{kind:'scene',matched:['餐椅','睡得香']});
});

test('client strictly validates structured 422 details, caps large amountDiff batches without dropping them, and falls back safely on legacy or untrusted payloads',async()=>{
  // >20 amountDiff items: keep concrete details, cap display, report remaining count
  const manyDiff=Array.from({length:22},(_,i)=>({
    time:String(Math.floor(i/2)+8).padStart(2,'0')+':'+(i%2?'30':'00'),
    expected:[`${100+i}ml`],
    actual:[`${200+i}ml`]
  }));
  await assert.rejects(()=>generateAiDiary(facts,{style:'parent',config,confirm:()=>true,fetcher:async()=>Response.json({error:'amount_check',amountDiff:manyDiff,review:{title:'待查',body:'08:00喝奶200ml。'}},{status:422})}),e=>{
    assert.match(e.message,/数量与时间线不符/);
    assert.match(e.message,/原稿保留/);
    assert.match(e.message,/08:00 应为 100ml（草稿为 200ml）/);
    assert.match(e.message,/另有 16 处数量差异/);
    assert.equal(e.review.body,'08:00喝奶200ml。');
    return true;
  });

  // Legacy server (no checkDetail/amountDiff) falls back to understandable Chinese messages
  for(const [error,expected] of [
    ['time_check','AI 时间与时间线不符，原稿保留。'],
    ['order_check','AI 事件顺序与时间线不符，原稿保留。'],
    ['question_check','AI 问句过多，原稿保留。'],
    ['scene_check','AI 草稿含未记录的场景，原稿保留。'],
    ['amount_check','AI 数量与时间线不符，原稿保留。']
  ]){
    await assert.rejects(()=>generateAiDiary(facts,{style:'parent',config,confirm:()=>true,fetcher:async()=>Response.json({error,review:{title:'旧',body:'正文'}},{status:422})}),e=>{
      assert.equal(e.message,expected);
      assert.equal(e.review.body,'正文');
      return true;
    });
  }

  // Untrusted / injected server text must never pass through
  const untrustedCases=[
    ['time_check',{kind:'time',missing:['<script>alert(1)</script>'],extra:[]},'AI 时间与时间线不符，原稿保留。'],
    ['time_check',{kind:'time',missing:['25:99'],extra:[]},'AI 时间与时间线不符，原稿保留。'],
    ['time_check',{kind:'time',unparseable:'__proto__'},'AI 时间与时间线不符，原稿保留。'],
    ['order_check',{kind:'order',reason:'swapped',expectedBefore:'08:00',expectedAfter:'bad'},'AI 事件顺序与时间线不符，原稿保留。'],
    ['question_check',{kind:'question',count:'3<script>',max:2},'AI 问句过多，原稿保留。'],
    ['question_check',{kind:'question',count:1,max:2},'AI 问句过多，原稿保留。'],
    ['scene_check',{kind:'scene',matched:['任意服务端文本']},'AI 草稿含未记录的场景，原稿保留。'],
    ['scene_check',{kind:'scene',matched:['餐椅','任意服务端文本']},'AI 草稿含未记录的场景，原稿保留。']
  ];
  for(const [error,checkDetail,expected] of untrustedCases){
    await assert.rejects(()=>generateAiDiary(facts,{style:'parent',config,confirm:()=>true,fetcher:async()=>Response.json({error,checkDetail,review:{title:'旧',body:'正文'}},{status:422})}),e=>{
      assert.equal(e.message,expected);
      assert.doesNotMatch(e.message,/script|任意服务端文本|__proto__|25:99/);
      return true;
    });
  }
});

test('real worker through client to session surfaces concrete time, order, question and scene reasons while preserving original draft and review',async()=>{
  const runCase=async wrongBody=>{
    const r=new MemoryRepository({babies:[{id:'secret-id',name:'小团子'}]});
    const session=createDiarySession({
      repository:r,now:()=>new Date(2026,11,24,23),confirm:()=>true,build:async()=>facts,
      generateAI:async(f,opts)=>generateAiDiary(f,{...opts,config,confirm:()=>true,fetcher:async(url,init)=>{
        const req=new Request(url,{method:init.method,headers:{...init.headers,Origin:origin,'CF-Connecting-IP':'192.0.2.3'},body:init.body});
        return handler(req,env,{fetcher:async()=>reply(wrongBody)});
      }})
    });
    await session.setBaby('secret-id','小团子');
    session.edit('title','原稿标题');session.edit('body','原稿正文');await session.save();
    assert.equal(await session.generateDraft('ai'),false);
    const st=session.state();
    assert.equal(st.title,'原稿标题');assert.equal(st.body,'原稿正文');assert.equal(st.dirty,false);
    assert.equal(st.review?.body,wrongBody);
    return st;
  };

  const timeSt=await runCase('08:01喝奶180ml。12:00小米粥，80g。');
  assert.match(timeSt.error,/时间与时间线不符/);
  assert.match(timeSt.error,/原稿保留/);
  assert.match(timeSt.error,/08:00/);
  assert.match(timeSt.error,/08:01/);
  assert.ok(timeSt.error.includes('\n'));

  const orderSt=await runCase('12:00小米粥，80g。08:00喝奶180ml。');
  assert.match(orderSt.error,/事件顺序与时间线不符/);
  assert.match(orderSt.error,/08:00.*12:00/);

  const qSt=await runCase('08:00喝奶180ml。12:00小米粥，80g。是吗？好吗？对吗？');
  assert.match(qSt.error,/问句过多/);
  assert.match(qSt.error,/3/);

  const sceneSt=await runCase('08:00喝奶180ml。12:00小米粥，80g。坐上餐椅。');
  assert.match(sceneSt.error,/草稿含未记录的场景/);
  assert.match(sceneSt.error,/餐椅/);
});

test('worker fills missing ending for mainId none when all slots are non-empty strings', async () => {
  const {payload}=buildCuratedNarrativeRequest(facts,{style:'parent'});
  const obj={mainId:'none',title:'',opening:'',morning:'我真开心。',midday:'我想记住这一刻。',evening:'晚安。'};
  const send=patch=>handler(request(config.token,origin,payload),env,{fetcher:async()=>Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({...obj,...patch})}}]})});
  const res = await send({});
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ending, '');
  const missingSlotRes = await send({midday:undefined});
  assert.equal(missingSlotRes.status, 422);
  const nullEndingRes = await send({ending:null});
  assert.equal(nullEndingRes.status, 422);
});
