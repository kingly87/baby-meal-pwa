import test from 'node:test';
import assert from 'node:assert/strict';
import {buildAiDiaryPayload} from '../src/features/diary/writer.js';
import {generateAiDiary,validateAiConfig,readAiConfig,saveAiConfig,AI_CONFIG_KEY} from '../src/features/diary/ai-client.js';
import {createDiarySession} from '../src/ui/diary.js';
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
  const cases=[['08:00喝奶200ml。12:00小米粥，80g。','amount_check'],['08:01喝奶180ml。12:00小米粥，80g。','time_check'],['12:00小米粥，80g。08:00喝奶180ml。','order_check'],['08:00喝奶180ml。12:00小米粥，80g。是吗？好吗？对吗？','question_check'],['08:00喝奶180ml。12:00小米粥，80g。坐上餐椅。','scene_check']];
  for(const [body,error] of cases){
    assert.equal(draftCheckError({title:'一天',body},buildAiDiaryPayload(facts).lines),error);
    const response=await handler(request(),env,{fetcher:async()=>reply(body)});
    assert.equal(response.status,422);assert.deepEqual(await response.json(),{error,review:{title:'小小日子',body}});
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
