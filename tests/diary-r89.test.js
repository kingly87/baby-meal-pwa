import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import { buildFamilyPayload, generateFamilyDiary } from '../src/features/diary/ai-client.js';
import { resolveFamilyStory, validateFamilyStory } from '../src/features/diary/family.js';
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

function makeWorkerBridge(modelReply, onUpstream, onClientRequest) {
  return async (url, init = {}) => {
    const headers = new Headers(init.headers || {});
    if (!headers.has('Origin')) headers.set('Origin', origin);
    if (!headers.has('CF-Connecting-IP')) headers.set('CF-Connecting-IP', '192.0.2.1');
    const req = new Request(url, { method: init.method || 'POST', headers, body: init.body });
    if (typeof onClientRequest === 'function') onClientRequest(url, init, req);
    return handler(req, env, { fetcher: makeModelFetcher(modelReply, onUpstream) });
  };
}

function stopChoice(obj) {
  return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(obj) } }] };
}

function seedRichDayRepo() {
  const babyId = 'baby-synth-r89';
  const baby = { id: babyId, name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) };
  const moments = [{
    id: 'mom-clap-1',
    babyId,
    date: day,
    occurredAt: at(10, 0),
    text: '宝宝拍了拍小手。',
    category: 'memory',
    includeInDiary: true,
    private: false,
    createdAt: at(10, 0),
    updatedAt: at(10, 0)
  }];
  const dailyRecords = [{
    id: 'rec-milk-am',
    babyId,
    date: day,
    occurredAt: at(7, 30),
    type: 'milk',
    value: 180,
    unit: 'ml',
    createdAt: at(7, 30),
    updatedAt: at(7, 30)
  }];
  const weeklyMenus = [{
    id: 'menu-r89',
    babyId,
    days: [{
      date: day,
      meals: [
        { id: 'meal-lunch', mealType: 'lunch', actualMeal: { name: '番茄牛肉面', occurredAt: at(12, 10) } },
        { id: 'meal-dinner', mealType: 'dinner', actualMeal: { name: '南瓜软饭', occurredAt: at(18, 20) } }
      ]
    }]
  }];
  const sleepSessions = [{
    id: 'sleep-nap-1',
    babyId,
    type: 'nap',
    startAt: at(13, 30),
    endAt: at(15, 0),
    createdAt: at(13, 30),
    updatedAt: at(15, 0)
  }];
  const repo = new MemoryRepository({ babies: [baby], moments, dailyRecords, weeklyMenus, sleepSessions });
  return { repo, babyId };
}

function seedThinBgRepo({ milkOnlyTwo = false, momentText = '宝宝拍了拍小手。' } = {}) {
  const babyId = 'baby-synth-r89-thin';
  const baby = { id: babyId, name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) };
  const moments = [{
    id: 'mom-clap-thin',
    babyId,
    date: day,
    occurredAt: at(10, 0),
    text: momentText,
    category: 'memory',
    includeInDiary: true,
    private: false,
    createdAt: at(10, 0),
    updatedAt: at(10, 0)
  }];
  const dailyRecords = [
    {
      id: 'rec-milk-am',
      babyId,
      date: day,
      occurredAt: at(7, 30),
      type: 'milk',
      value: 180,
      unit: 'ml',
      createdAt: at(7, 30),
      updatedAt: at(7, 30)
    },
    ...(milkOnlyTwo ? [{
      id: 'rec-milk-pm',
      babyId,
      date: day,
      occurredAt: at(20, 0),
      type: 'milk',
      value: 150,
      unit: 'ml',
      createdAt: at(20, 0),
      updatedAt: at(20, 0)
    }] : [])
  ];
  const repo = new MemoryRepository({ babies: [baby], moments, dailyRecords });
  return { repo, babyId };
}

function countOccurrences(text, sub) {
  let count = 0;
  let pos = 0;
  while (true) {
    const idx = text.indexOf(sub, pos);
    if (idx === -1) break;
    count++;
    pos = idx + sub.length;
  }
  return count;
}

test('R89 多背景丰富日单句改写自动补齐奶餐睡与早晚、保留主线顺序且不重复请求', async () => {
  const { repo, babyId } = seedRichDayRepo();
  const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
  const payload = buildFamilyPayload(facts);

  assert.equal(payload.protocol, 'family-v1');
  const bgMaterials = payload.materials.filter((m) => m.background === true);
  assert.ok(bgMaterials.length >= 2, '多背景丰富日应包含至少2条 background:true 素材');

  let upstreamCalls = 0;
  let clientRequestBody = null;
  let upstreamPayload = null;
  const result = await generateFamilyDiary(facts, {
    config,
    confirm: () => true,
    fetcher: makeWorkerBridge(
      stopChoice({ title: '拍拍小手', body: '你拍了拍小手。' }),
      (_url, init) => {
        upstreamCalls++;
        const reqBody = JSON.parse(init.body);
        upstreamPayload = JSON.parse(reqBody.messages[1].content);
      },
      (_url, init) => {
        clientRequestBody = JSON.parse(init.body);
      }
    )
  });

  assert.equal(upstreamCalls, 1, '不应重复请求上游模型');
  assert.equal(clientRequestBody.protocol, 'family-v1', '客户端发往 Worker 的 Request 体应携带 family-v1 协议');
  assert.equal(clientRequestBody.style, 'parent', '客户端发往 Worker 的文风键应为 parent');
  assert.equal(upstreamPayload.style, '父母对宝宝说话，亲昵的第二人称', '模型上游 style 应为 Worker 映射后的准确中文文风');
  assert.deepEqual(upstreamPayload.materials, clientRequestBody.materials, '模型上游完整素材应与客户端一致');
  assert.ok(upstreamPayload.materials.some((m) => m.background === true), '上游应沿用 background:true 素材');

  const body = result.body;
  assert.equal(countOccurrences(body, '你拍了拍小手。'), 1, '主线应原样保留且仅出现一次');

  const hasMilk = /180\s*(?:ml|毫升)|喝了?奶/i.test(body);
  const hasMeal = body.includes('番茄牛肉面') && body.includes('南瓜软饭');
  const hasSleep = /小睡|睡醒|午睡/.test(body);
  assert.ok(hasMilk, '应补入已确认的奶量记录');
  assert.ok(hasMeal, '应补入已确认的餐食记录');
  assert.ok(hasSleep, '应补入已确认的睡眠记录');

  const morningIdx = body.search(/早上|早晨|清晨|180\s*(?:ml|毫升)/i);
  const mainIdx = body.indexOf('你拍了拍小手。');
  const eveningIdx = body.search(/晚上|傍晚|南瓜软饭/);
  assert.ok(morningIdx >= 0, '应覆盖早段背景');
  assert.ok(eveningIdx >= 0, '应覆盖晚段背景');
  assert.ok(morningIdx < mainIdx && mainIdx < eveningIdx, '早段背景、主线与晚段背景顺序应正确');

  const lunchIdx = body.indexOf('番茄牛肉面');
  const napIdx = body.search(/小睡|睡醒|午睡/);
  const dinnerIdx = body.indexOf('南瓜软饭');
  const orderedPositions = [morningIdx, mainIdx, lunchIdx, napIdx, dinnerIdx].filter((i) => i >= 0);
  for (let i = 1; i < orderedPositions.length; i++) {
    assert.ok(orderedPositions[i] > orderedPositions[i - 1], '正文各段应按时间先后顺序排列');
  }

  assert.throws(
    () => validateFamilyStory(payload, { title: '拍拍小手', body: '你拍了拍小手。' }),
    (err) => err?.diagnostic?.code === 'missing_background_coverage',
    '同样多背景丰富 payload 直接调用 validateFamilyStory 应因 missing_background_coverage 拒绝单句'
  );
});

test('R89 背景单薄（单条背景或仅奶量跨时段）允许短文通过，且家长拍手不可改写为宝宝', async () => {
  for (const milkOnlyTwo of [false, true]) {
    const { repo, babyId } = seedThinBgRepo({ milkOnlyTwo });
    const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
    const payload = buildFamilyPayload(facts);
    const verified = validateFamilyStory(payload, { title: '拍拍小手', body: '你拍了拍小手。' });
    assert.equal(verified.body, '你拍了拍小手。');
  }

  const { repo, babyId } = seedThinBgRepo({ momentText: '我拍了拍小手。' });
  const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
  const payload = buildFamilyPayload(facts);
  assert.throws(
    () => validateFamilyStory(payload, { title: '拍拍小手', body: '你拍了拍小手。' }),
    (err) => err?.diagnostic?.code === 'missing_main_content',
    '家长拍手不可误改写为宝宝拍手'
  );
});

test('R89 拒绝空泛重复、流水账分号堆砌、错误数字、无对白虚构与遗漏主线', async () => {
  const { repo, babyId } = seedRichDayRepo();
  const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
  const payload = buildFamilyPayload(facts);

  const validBody = '早上喝了180ml奶。\n上午你拍了拍小手。\n中午吃了番茄牛肉面，下午小睡醒来。\n傍晚吃了南瓜软饭。';
  const verified = validateFamilyStory(payload, { title: '拍拍小手', body: validBody });
  assert.equal(verified.body, validBody, '正例对照应通过校验');

  assert.throws(
    () => validateFamilyStory(payload, {
      title: '拍拍小手',
      body: '早上喝了180ml奶。\n上午你拍了拍小手。\n中午吃了番茄牛肉面，番茄牛肉面，番茄牛肉面。\n下午小睡醒来，傍晚吃了南瓜软饭。'
    }),
    (err) => err?.diagnostic?.code === 'narrative_repetitive',
    '空泛重复凑字应因 narrative_repetitive 被拒绝'
  );

  assert.throws(
    () => validateFamilyStory(payload, {
      title: '拍拍小手',
      body: '早上喝了180ml奶；上午你拍了拍小手；中午吃了番茄牛肉面；下午小睡醒来；傍晚吃了南瓜软饭。'
    }),
    (err) => err?.diagnostic?.code === 'narrative_semicolon_list',
    '流水账式分号堆砌应因 narrative_semicolon_list 被拒绝'
  );

  assert.throws(
    () => validateFamilyStory(payload, {
      title: '拍拍小手',
      body: '早上喝了220ml奶。\n上午你拍了拍小手。\n中午吃了番茄牛肉面，下午小睡醒来。\n傍晚吃了南瓜软饭。'
    }),
    '错误数字应不通过'
  );

  assert.throws(
    () => validateFamilyStory(payload, {
      title: '拍拍小手',
      body: '早上喝了180ml奶。\n上午你拍了拍小手，说：“真好玩。”\n中午吃了番茄牛肉面，下午小睡醒来。\n傍晚吃了南瓜软饭。'
    }),
    '原记录无对白时虚构引号对白应被拒绝'
  );

  assert.throws(
    () => validateFamilyStory(payload, {
      title: '日常记录',
      body: '早上喝了180ml奶。\n中午吃了番茄牛肉面，下午小睡醒来。\n傍晚吃了南瓜软饭。'
    }),
    '遗漏主线随记不应放行'
  );
});

test('R89 两段独立睡眠背景漏一拒绝且单句改写按时序补全', async () => {
  const babyId = 'baby-synth-r89-two-sleeps';
  const baby = { id: babyId, name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) };
  const moments = [{
    id: 'mom-clap-two-sleeps',
    babyId,
    date: day,
    occurredAt: at(10, 0),
    text: '宝宝拍了拍小手。',
    category: 'memory',
    includeInDiary: true,
    private: false,
    createdAt: at(10, 0),
    updatedAt: at(10, 0)
  }];
  const dailyRecords = [{
    id: 'rec-milk-am-two-sleeps',
    babyId,
    date: day,
    occurredAt: at(7, 30),
    type: 'milk',
    value: 180,
    unit: 'ml',
    createdAt: at(7, 30),
    updatedAt: at(7, 30)
  }];
  const weeklyMenus = [{
    id: 'menu-r89-two-sleeps',
    babyId,
    days: [{
      date: day,
      meals: [
        { id: 'meal-lunch-2s', mealType: 'lunch', actualMeal: { name: '番茄牛肉面', occurredAt: at(12, 10) } },
        { id: 'meal-dinner-2s', mealType: 'dinner', actualMeal: { name: '南瓜软饭', occurredAt: at(18, 20) } }
      ]
    }]
  }];
  const sleepSessions = [
    {
      id: 'sleep-nap-2s',
      babyId,
      type: 'nap',
      startAt: at(13, 30),
      endAt: at(15, 0),
      createdAt: at(13, 30),
      updatedAt: at(15, 0)
    },
    {
      id: 'sleep-night-2s',
      babyId,
      type: 'night',
      startAt: at(21, 0),
      endAt: null,
      createdAt: at(21, 0),
      updatedAt: at(21, 0)
    }
  ];
  const repo = new MemoryRepository({ babies: [baby], moments, dailyRecords, weeklyMenus, sleepSessions });
  const facts = await buildDiaryFacts(repo, { babyId, date: day, now });
  const payload = buildFamilyPayload(facts);

  const validBothSleeps = '早上喝了180ml奶。\n上午你拍了拍小手。\n中午吃了番茄牛肉面，下午小睡醒来。\n傍晚吃了南瓜软饭。\n晚上睡下了。';
  const verified = validateFamilyStory(payload, { title: '拍拍小手', body: validBothSleeps });
  assert.equal(verified.body, validBothSleeps, '两段独立睡眠均保留时应通过校验');

  assert.throws(
    () => validateFamilyStory(payload, {
      title: '拍拍小手',
      body: '早上喝了180ml奶。\n上午你拍了拍小手。\n中午吃了番茄牛肉面。\n傍晚吃了南瓜软饭。\n晚上睡下了。'
    }),
    (err) => err?.diagnostic?.code === 'missing_background_coverage',
    '漏掉午睡醒来时应因 missing_background_coverage 被拒绝'
  );

  assert.throws(
    () => validateFamilyStory(payload, {
      title: '拍拍小手',
      body: '早上喝了180ml奶。\n上午你拍了拍小手。\n中午吃了番茄牛肉面，下午小睡醒来。\n傍晚吃了南瓜软饭。'
    }),
    (err) => err?.diagnostic?.code === 'missing_background_coverage',
    '漏掉夜间入睡时应因 missing_background_coverage 被拒绝'
  );

  const result = await generateFamilyDiary(facts, {
    config,
    confirm: () => true,
    fetcher: makeWorkerBridge(stopChoice({ title: '拍拍小手', body: '你拍了拍小手。' }))
  });
  const body = result.body;
  const morningIdx = body.search(/早上|180\s*(?:ml|毫升)/i);
  const mainIdx = body.indexOf('你拍了拍小手。');
  const lunchIdx = body.indexOf('番茄牛肉面');
  const napIdx = body.search(/小睡|午睡/);
  const dinnerIdx = body.indexOf('南瓜软饭');
  const nightIdx = body.search(/睡下|夜间睡眠|入睡/);

  assert.ok(napIdx >= 0, '单句补全应包含午睡醒来');
  assert.ok(nightIdx >= 0, '单句补全应包含夜间入睡');
  const ordered = [morningIdx, mainIdx, lunchIdx, napIdx, dinnerIdx, nightIdx];
  for (let i = 0; i < ordered.length; i++) {
    assert.ok(ordered[i] >= 0, `补全正文应包含第 ${i + 1} 个关键节点`);
    if (i > 0) assert.ok(ordered[i] > ordered[i - 1], '两段独立睡眠及全天背景应严格按时间先后排列');
  }
});

test('R89 补写顺序修复：双主线合段、逗号分句与全背景子集组合回归', () => {
  const baseTwoMainPayload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '早上', text: '喝了180ml奶', background: true },
      { id: 'e2', period: '上午', text: '宝宝拍了拍小手。' },
      { id: 'e3', period: '中午', text: '午餐吃了番茄牛肉面', background: true },
      { id: 'e4', period: '下午', text: '小睡醒了', background: true },
      { id: 'e5', period: '傍晚', text: '晚餐吃了南瓜软饭', background: true },
      { id: 'e6', period: '晚上', text: '宝宝挥了挥手。' }
    ]
  };

  const singleMainPayload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '早上', text: '喝了180ml奶', background: true },
      { id: 'e2', period: '上午', text: '宝宝拍了拍小手。' },
      { id: 'e3', period: '中午', text: '午餐吃了番茄牛肉面', background: true },
      { id: 'e4', period: '下午', text: '小睡醒了', background: true },
      { id: 'e5', period: '傍晚', text: '晚餐吃了南瓜软饭', background: true }
    ]
  };

  const assertStrictOrder = (body, markers, label) => {
    let prev = -1;
    for (const marker of markers) {
      const idx = typeof marker === 'string' ? body.indexOf(marker) : body.search(marker);
      assert.ok(idx >= 0, `${label}: 应包含 ${marker}`);
      assert.ok(idx > prev, `${label}: ${marker} 顺序应严格递增 (${idx} > ${prev})\n正文:\n${body}`);
      prev = idx;
    }
  };

  // 1. 复现 1：双主线同一段
  const resTwoMainSamePara = resolveFamilyStory(baseTwoMainPayload, {
    title: '拍拍小手',
    body: '上午你拍了拍小手。晚上你挥了挥手。'
  });
  validateFamilyStory(baseTwoMainPayload, resTwoMainSamePara);
  assertStrictOrder(
    resTwoMainSamePara.body,
    [/180\s*ml/, '你拍了拍小手', '番茄牛肉面', /小睡醒了/, '南瓜软饭', '你挥了挥手'],
    '双主线同一段补写'
  );

  // 2. 复现 2：单主线逗号分句
  const resComma = resolveFamilyStory(singleMainPayload, {
    title: '拍拍小手',
    body: '早上喝了180ml奶，上午你拍了拍小手，傍晚吃了南瓜软饭。'
  });
  validateFamilyStory(singleMainPayload, resComma);
  assertStrictOrder(
    resComma.body,
    [/180\s*ml/, '你拍了拍小手', '番茄牛肉面', /小睡醒了/, '南瓜软饭'],
    '单主线逗号分句补写'
  );

  // 3. 自动组合回归：4 条背景的全部 16 种子集 × 3 种分隔方式（合段句号、换行分段、逗号分句）
  const bgClauses = [
    { key: 'milk', idx: 0, clause: '早上喝了180ml奶' },
    { key: 'lunch', idx: 2, clause: '中午吃了番茄牛肉面' },
    { key: 'nap', idx: 3, clause: '下午小睡醒了' },
    { key: 'dinner', idx: 4, clause: '傍晚吃了南瓜软饭' }
  ];
  const separators = [
    { name: '合段句号', join: parts => parts.map(p => `${p}。`).join('') },
    { name: '换行分段', join: parts => parts.map(p => `${p}。`).join('\n') },
    { name: '逗号分句', join: parts => `${parts.join('，')}。` }
  ];

  for (let mask = 0; mask < 16; mask++) {
    const picked = bgClauses.filter((_, bit) => (mask & (1 << bit)) !== 0);
    for (const sep of separators) {
      // 双主线组合
      const twoMainSeq = [
        ...picked.map(x => ({ idx: x.idx, text: x.clause })),
        { idx: 1, text: '上午你拍了拍小手' },
        { idx: 5, text: '晚上你挥了挥手' }
      ].sort((a, b) => a.idx - b.idx).map(x => x.text);
      const twoMainDraft = { title: '拍拍小手', body: sep.join(twoMainSeq) };
      const twoMainRes = resolveFamilyStory(baseTwoMainPayload, twoMainDraft);
      validateFamilyStory(baseTwoMainPayload, twoMainRes);
      assertStrictOrder(
        twoMainRes.body,
        [/180\s*ml/, '你拍了拍小手', '番茄牛肉面', /小睡醒了/, '南瓜软饭', '你挥了挥手'],
        `双主线 mask=${mask} ${sep.name}`
      );

      // 单主线组合
      const oneMainSeq = [
        ...picked.map(x => ({ idx: x.idx, text: x.clause })),
        { idx: 1, text: '上午你拍了拍小手' }
      ].sort((a, b) => a.idx - b.idx).map(x => x.text);
      const oneMainDraft = { title: '拍拍小手', body: sep.join(oneMainSeq) };
      const oneMainRes = resolveFamilyStory(singleMainPayload, oneMainDraft);
      validateFamilyStory(singleMainPayload, oneMainRes);
      assertStrictOrder(
        oneMainRes.body,
        [/180\s*ml/, '你拍了拍小手', '番茄牛肉面', /小睡醒了/, '南瓜软饭'],
        `单主线 mask=${mask} ${sep.name}`
      );
    }
  }
});

test('R89 补写顺序修复：单主线多段感想保留、真实倒序负例与对白保护', () => {
  const singleMainPayload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '早上', text: '喝了180ml奶', background: true },
      { id: 'e2', period: '上午', text: '宝宝拍了拍小手，我有点意外。' },
      { id: 'e3', period: '中午', text: '午餐吃了番茄牛肉面', background: true },
      { id: 'e4', period: '下午', text: '小睡醒了', background: true },
      { id: 'e5', period: '傍晚', text: '晚餐吃了南瓜软饭', background: true }
    ]
  };

  // 1. 单主线多段感想保留（两段不被拆开）
  const multiParaRes = resolveFamilyStory(singleMainPayload, {
    title: '拍拍小手',
    body: '上午你拍了拍小手。\n我有点意外。'
  });
  validateFamilyStory(singleMainPayload, multiParaRes);
  assert.ok(
    multiParaRes.body.includes('上午你拍了拍小手。\n我有点意外。'),
    `单主线多段感想应完整保留不被拆开\n正文:\n${multiParaRes.body}`
  );
  const idxMilk = multiParaRes.body.indexOf('180ml');
  const idxMain = multiParaRes.body.indexOf('上午你拍了拍小手。');
  const idxReflect = multiParaRes.body.indexOf('我有点意外。');
  const idxLunch = multiParaRes.body.indexOf('番茄牛肉面');
  assert.ok(idxMilk >= 0 && idxMilk < idxMain && idxMain < idxReflect && idxReflect < idxLunch);

  // 2. 真实倒序负例仍拒绝
  const twoMainPayload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '早上', text: '喝了180ml奶', background: true },
      { id: 'e2', period: '上午', text: '宝宝拍了拍小手。' },
      { id: 'e3', period: '中午', text: '午餐吃了番茄牛肉面', background: true },
      { id: 'e4', period: '下午', text: '小睡醒了', background: true },
      { id: 'e5', period: '傍晚', text: '晚餐吃了南瓜软饭', background: true },
      { id: 'e6', period: '晚上', text: '宝宝挥了挥手。' }
    ]
  };
  assert.throws(
    () => resolveFamilyStory(twoMainPayload, {
      title: '拍拍小手',
      body: '晚上你挥了挥手。上午你拍了拍小手。'
    }),
    err => err?.diagnostic?.code === 'period_order' || err?.diagnostic?.code === 'segment_order',
    '真实倒序双主线必须继续拒绝'
  );
  const reverseBgPayload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '早上', text: '喝了180ml奶', background: true },
      { id: 'e2', period: '上午', text: '宝宝拍了拍小手。' },
      { id: 'e3', period: '中午', text: '午餐吃了番茄牛肉面', background: true },
      { id: 'e4', period: '下午', text: '小睡醒了', background: true },
      { id: 'e5', period: '傍晚', text: '晚餐吃了南瓜软饭', background: true }
    ]
  };
  assert.throws(
    () => resolveFamilyStory(reverseBgPayload, {
      title: '拍拍小手',
      body: '傍晚吃了南瓜软饭，上午你拍了拍小手，早上喝了180ml奶。'
    }),
    err => err?.diagnostic?.code === 'period_order',
    '真实倒序背景必须继续拒绝'
  );

  // 3. 对白保护：引号内含逗号与句末标点时绝不在引号内插入背景
  const quotePayload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '早上', text: '喝了180ml奶', background: true },
      { id: 'e2', period: '上午', text: '宝宝拍了拍小手，妈妈说：“拍手，拍手。”' },
      { id: 'e3', period: '中午', text: '午餐吃了番茄牛肉面', background: true },
      { id: 'e4', period: '下午', text: '小睡醒了', background: true },
      { id: 'e5', period: '傍晚', text: '晚餐吃了南瓜软饭', background: true },
      { id: 'e6', period: '晚上', text: '宝宝挥了挥手。' }
    ]
  };
  const quoteRes = resolveFamilyStory(quotePayload, {
    title: '拍拍小手',
    body: '上午你拍了拍小手，妈妈说：“拍手，拍手。”晚上你挥了挥手。'
  });
  validateFamilyStory(quotePayload, quoteRes);
  assert.ok(quoteRes.body.includes('妈妈说：“拍手，拍手。”'), '引号对白必须逐字完整保留');
  const qMilk = quoteRes.body.indexOf('180ml');
  const qQuote = quoteRes.body.indexOf('妈妈说：“拍手，拍手。”');
  const qLunch = quoteRes.body.indexOf('番茄牛肉面');
  const qWave = quoteRes.body.indexOf('你挥了挥手');
  assert.ok(qMilk >= 0 && qMilk < qQuote && qQuote < qLunch && qLunch < qWave, '对白外安全边界补写顺序应正确');
});
