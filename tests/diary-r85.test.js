import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import { generateCuratedDiaryDraft, verifyCuratedDraft } from '../src/features/diary/curated.js';
import { buildFamilyPayload, generateFamilyDiary } from '../src/features/diary/ai-client.js';
import { handler } from '../server/diary/worker.js';

const day = '2026-12-24';
const at = (hour, minute = 0, d = day) => new Date(`${d}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`).toISOString();
const now = new Date(at(22, 30));
const origin = 'https://kingly87.github.io';
const config = { endpoint: 'https://worker.example/api/diary', token: 'fake-family-authorization-token-1234567890' };
const env = {
  APP_ORIGINS: origin,
  DIARY_ACCESS_TOKEN: config.token,
  DASHSCOPE_API_KEY: 'synthetic-test-key',
  RATE_LIMIT_KEY_SECRET: 'fixture-only-rate-limit-hmac-secret-12345678',
  DIARY_POST_LIMITER: { limit: async () => ({ success: true }) },
  QUOTA: { idFromName: () => 1, get: () => ({ fetch: async () => new Response('{}', { status: 200 }) }) }
};

function seedRepo({ moments = [], milk = true } = {}) {
  const babyId = 'baby-synth-1';
  const baby = { id: babyId, name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) };
  const momentRows = moments.map((m, i) => ({
    id: m.id || `mom-${i + 1}`,
    babyId,
    date: day,
    occurredAt: m.occurredAt || at(9 + i, 15),
    text: m.text,
    category: 'memory',
    includeInDiary: true,
    private: false,
    createdAt: m.occurredAt || at(9 + i, 15),
    updatedAt: m.occurredAt || at(9 + i, 15)
  }));
  const dailyRecords = milk ? [{
      id: 'rec-milk-1',
      babyId,
      date: day,
      occurredAt: at(7, 30),
      type: 'milk',
      value: 180,
      unit: 'ml',
      createdAt: at(7, 30),
      updatedAt: at(7, 30)
    }] : [];
  const repo = new MemoryRepository({ babies: [baby], moments: momentRows, dailyRecords });
  return { repo, babyId };
}

function makeModelFetcher(reply, onUpstream) {
  return async (url, init = {}) => {
    if (typeof onUpstream === 'function') onUpstream(url, init);
    return {
      ok: true,
      status: 200,
      json: async () => (typeof reply === 'function' ? reply() : reply)
    };
  };
}

function makeWorkerBridge(modelReply, onUpstream) {
  return async (url, init = {}) => {
    const headers = new Headers(init.headers || {});
    if (!headers.has('Origin')) headers.set('Origin', origin);
    if (!headers.has('CF-Connecting-IP')) headers.set('CF-Connecting-IP', '192.0.2.1');
    const req = new Request(url, { method: init.method || 'POST', headers, body: init.body });
    return handler(req, env, { fetcher: makeModelFetcher(modelReply, onUpstream) });
  };
}

function stopChoice(obj) {
  return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(obj) } }] };
}

test('R85 主线人称与否定程度微调、背景早奶顺序及可省略', async () => {
  const { repo, babyId } = seedRepo({ moments: [{ text: '我今天学会了系鞋带，虽然还不熟练。', occurredAt: at(10, 0) }] });
  const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
  let confirmPreview = '';
  let upstreamPayload = null;
  const withBg = await generateFamilyDiary(facts, {
    config,
    confirm: (msg) => { confirmPreview = msg; return true; },
    fetcher: makeWorkerBridge(stopChoice({
      title: '学会系鞋带',
      body: '早上喝完180ml奶后，你今天学会了系鞋带，虽然还不太熟练。'
    }), (_url, init) => {
      const body = JSON.parse(init.body);
      upstreamPayload = JSON.parse(body.messages[1].content);
    })
  });
  assert.equal(withBg.body, '早上喝完180ml奶后，你今天学会了系鞋带，虽然还不太熟练。');
  const bgIdx = confirmPreview.indexOf('1. [背景] 早上：喝了180ml奶');
  const mainIdx = confirmPreview.indexOf('2. [第 1 条主线] 上午：我今天学会了系鞋带，虽然还不熟练。');
  assert.ok(bgIdx >= 0 && mainIdx > bgIdx, '确认预览应按顺序标注背景奶量与主线');
  assert.equal(upstreamPayload.materials.length, 2);
  assert.deepEqual(upstreamPayload.materials[0], { id: 'e1', period: '早上', text: '喝了180ml奶', background: true });
  assert.deepEqual(upstreamPayload.materials[1], { id: 'e2', period: '上午', text: '我今天学会了系鞋带，虽然还不熟练。' });

  const omitBg = await generateFamilyDiary(facts, {
    config,
    confirm: () => true,
    fetcher: makeWorkerBridge(stopChoice({
      title: '学会系鞋带',
      body: '你今天学会了系鞋带，虽然还不太熟练。'
    }))
  });
  assert.equal(omitBg.body, '你今天学会了系鞋带，虽然还不太熟练。');
});

test('R85 否定反转与隐私手机号拒绝返回422错误分类', async () => {
  const { repo, babyId } = seedRepo({ moments: [{ text: '我今天学会了系鞋带，虽然还不熟练。', occurredAt: at(10, 0) }] });
  const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
  const payload = buildFamilyPayload(facts);
  const post = async (modelReply) => {
    const req = new Request(config.endpoint, {
      method: 'POST',
      headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return handler(req, env, { fetcher: makeModelFetcher(modelReply) });
  };

  const negRes = await post(stopChoice({ title: '学会系鞋带', body: '你今天学会了系鞋带，已经非常熟练。' }));
  assert.equal(negRes.status, 422);
  assert.equal((await negRes.json()).error, 'story_check');

  const privRes = await post(stopChoice({ title: '学会系鞋带', body: '你今天学会了系鞋带，联系13800138000记录下来。' }));
  assert.equal(privRes.status, 422);
  assert.equal((await privRes.json()).error, 'privacy_check');
});

test('R85 错误标题、违规附加句与双主线单段恢复', async () => {
  const { repo, babyId } = seedRepo({
    moments: [
      { text: '我今天学会了系鞋带，虽然还不熟练。', occurredAt: at(10, 0) },
      { text: '下午自己收好了绘本。', occurredAt: at(15, 0) }
    ]
  });
  const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
  const recovered = await generateFamilyDiary(facts, {
    config,
    confirm: () => true,
    fetcher: makeWorkerBridge(stopChoice({
      title: '顺便去游乐园玩球',
      body: '你今天学会了系鞋带，虽然还不太熟练。\n下午自己收好了绘本。顺便去游乐园玩球。'
    }))
  });
  assert.doesNotMatch(recovered.title, /游乐园|玩球/);
  assert.equal(recovered.body, '你今天学会了系鞋带，虽然还不太熟练。\n下午自己收好了绘本。');
});

test('R85 错误格式、截断与事实四类校验', async () => {
  const { repo, babyId } = seedRepo({ moments: [{ text: '我今天学会了系鞋带，虽然还不熟练。', occurredAt: at(10, 0) }] });
  const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
  const payload = buildFamilyPayload(facts);
  const post = async (modelReply) => {
    const req = new Request(config.endpoint, {
      method: 'POST',
      headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return handler(req, env, { fetcher: makeModelFetcher(modelReply) });
  };

  const badJson = await post({ choices: [{ finish_reason: 'stop', message: { content: 'not-json' } }] });
  assert.equal(badJson.status, 422);
  assert.equal((await badJson.json()).error, 'invalid_json');

  const truncated = await post({ choices: [{ finish_reason: 'length', message: { content: JSON.stringify({ title: '系鞋带', body: '我今天学会了系鞋带' }) } }] });
  assert.equal(truncated.status, 422);
  assert.equal((await truncated.json()).error, 'incomplete');

  const factErr = await post(stopChoice({ title: '系鞋带', body: '我今天学会了系鞋带，下午还喝了500ml牛奶。' }));
  assert.equal(factErr.status, 422);
  assert.equal((await factErr.json()).error, 'story_check');
});

test('R85 里程碑开头去重与原稿保留', async () => {
  const { repo, babyId } = seedRepo({
    milk: false,
    moments: [{ text: '我今天学会了系鞋带，虽然还不熟练。', occurredAt: at(10, 0) }]
  });
  const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
  const draft = generateCuratedDiaryDraft(facts, { style: 'parent' });
  assert.doesNotMatch(draft.body, /今天，我今天|今天，，/);
  assert.match(draft.body, /我今天学会了系鞋带，虽然还不熟练。/);
  assert.equal(verifyCuratedDraft(facts, draft), true);
});

test('R85 奶量背景仅随记日传入且禁止跨时段互换', async () => {
  const babyId = 'baby-synth-1';
  const baby = { id: babyId, name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) };
  const dailyRecords = [
    { id: 'rec-milk-am', babyId, date: day, occurredAt: at(7, 30), type: 'milk', value: 180, unit: 'ml', createdAt: at(7, 30), updatedAt: at(7, 30) },
    { id: 'rec-milk-pm', babyId, date: day, occurredAt: at(20, 0), type: 'milk', value: 150, unit: 'ml', createdAt: at(20, 0), updatedAt: at(20, 0) }
  ];
  const moments = [{
    id: 'mom-1', babyId, date: day, occurredAt: at(10, 0),
    text: '我今天学会了系鞋带，虽然还不熟练。',
    category: 'memory', includeInDiary: true, private: false, createdAt: at(10, 0), updatedAt: at(10, 0)
  }];
  const repoWithMoment = new MemoryRepository({ babies: [baby], moments, dailyRecords });
  const factsWithMoment = await buildDiaryFacts(repoWithMoment, { babyId, date: day, now });
  const payload = buildFamilyPayload(factsWithMoment);
  assert.deepEqual(payload.materials.filter(m => m.background).map(m => `${m.period}:${m.text}`), ['早上:喝了180ml奶', '晚上:喝了150ml奶']);

  const req = new Request(config.endpoint, {
    method: 'POST',
    headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const swappedRes = await handler(req, env, {
    fetcher: makeModelFetcher(stopChoice({
      title: '学会系鞋带',
      body: '早上喝完150ml奶后，你今天学会了系鞋带，虽然还不太熟练。'
    }))
  });
  assert.equal(swappedRes.status, 422);
  assert.equal((await swappedRes.json()).error, 'story_check');

  const repoNoMoment = new MemoryRepository({ babies: [baby], moments: [], dailyRecords });
  const factsNoMoment = await buildDiaryFacts(repoNoMoment, { babyId, date: day, now });
  const fallbackPayload = buildFamilyPayload(factsNoMoment);
  assert.deepEqual(fallbackPayload.materials.map(m => m.text), ['喝了奶', '喝了奶']);
});

test('R85 同句多时段按前面最近明确时段校验数值（正反例）', async () => {
  const babyId = 'baby-synth-1';
  const baby = { id: babyId, name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) };
  const dailyRecords = [
    { id: 'rec-milk-am', babyId, date: day, occurredAt: at(7, 30), type: 'milk', value: 180, unit: 'ml', createdAt: at(7, 30), updatedAt: at(7, 30) },
    { id: 'rec-milk-pm', babyId, date: day, occurredAt: at(20, 0), type: 'milk', value: 150, unit: 'ml', createdAt: at(20, 0), updatedAt: at(20, 0) }
  ];
  const postWith = async (payload, modelReply) => {
    const req = new Request(config.endpoint, {
      method: 'POST',
      headers: { Origin: origin, 'CF-Connecting-IP': '192.0.2.1', Authorization: `Bearer ${config.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return handler(req, env, { fetcher: makeModelFetcher(modelReply) });
  };

  const repoMorning = new MemoryRepository({
    babies: [baby],
    moments: [{
      id: 'mom-wave-am', babyId, date: day, occurredAt: at(10, 0),
      text: '你挥手。', category: 'memory', includeInDiary: true, private: false, createdAt: at(10, 0), updatedAt: at(10, 0)
    }],
    dailyRecords
  });
  const payloadMorning = buildFamilyPayload(await buildDiaryFacts(repoMorning, { babyId, date: day, now }));

  const okWave = await postWith(payloadMorning, stopChoice({ title: '挥手', body: '上午你挥手晚上喝了150ml奶。' }));
  assert.equal(okWave.status, 200);

  const badWave = await postWith(payloadMorning, stopChoice({ title: '挥手', body: '上午你挥手晚上喝了180ml奶。' }));
  assert.equal(badWave.status, 422);
  assert.equal((await badWave.json()).error, 'story_check');

  const repoNight = new MemoryRepository({
    babies: [baby],
    moments: [{
      id: 'mom-wave-pm', babyId, date: day, occurredAt: at(21, 0),
      text: '你挥手。', category: 'memory', includeInDiary: true, private: false, createdAt: at(21, 0), updatedAt: at(21, 0)
    }],
    dailyRecords
  });
  const payloadNight = buildFamilyPayload(await buildDiaryFacts(repoNight, { babyId, date: day, now }));

  const okBoth = await postWith(payloadNight, stopChoice({ title: '挥手', body: '早上180ml晚上150ml，你挥手。' }));
  assert.equal(okBoth.status, 200);

  const badBoth = await postWith(payloadNight, stopChoice({ title: '挥手', body: '早上180ml晚上180ml，你挥手。' }));
  assert.equal(badBoth.status, 422);
  assert.equal((await badBoth.json()).error, 'story_check');
});
