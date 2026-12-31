import test from 'node:test';
import assert from 'node:assert/strict';
import { handler } from '../server/diary/worker.js';
import { generateFamilyDiary } from '../src/features/diary/ai-client.js';
import { validateFamilyStory, resolveFamilyStory } from '../src/features/diary/family.js';
import { APP_VERSION } from '../src/version.js';

const ORIGIN = 'https://example.test';
const ENDPOINT = 'https://diary.example.test/api/diary';
const TOKEN = 'test-access-token-1234567890123456';

function makeEnv({ quotaCalls, rateCalls } = {}) {
  return {
    APP_ORIGINS: ORIGIN,
    DIARY_ACCESS_TOKEN: TOKEN,
    DASHSCOPE_API_KEY: 'test-dashscope-key',
    RATE_LIMIT_KEY_SECRET: '0123456789abcdef0123456789abcdef',
    DIARY_POST_LIMITER: {
      async limit() {
        if (rateCalls) rateCalls.count++;
        return { success: true };
      }
    },
    QUOTA: {
      idFromName(name) { return name; },
      get() {
        return {
          async fetch() {
            if (quotaCalls) quotaCalls.count++;
            return new Response(JSON.stringify({ allowed: true }), { status: 200 });
          }
        };
      }
    }
  };
}

function makeFacts(moments) {
  const facts = {
    babyId: 'b1',
    date: '2026-12-28',
    babyName: '小梨',
    entries: moments.map((m, i) => ({
      kind: 'moment',
      id: `moments:${i + 1}`,
      occurredAt: m.occurredAt,
      label: '生活随记',
      detail: m.text,
      private: false
    }))
  };
  facts.storyContext = { version: 1, events: facts.entries, comparisons: [] };
  return facts;
}

function mockModelResponse(storyObj) {
  return new Response(JSON.stringify({
    choices: [{
      finish_reason: 'stop',
      message: { content: JSON.stringify(storyObj) }
    }]
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

function makeClientFetcher(env, modelStory) {
  return async (url, init) => {
    const req = new Request(url, {
      ...init,
      headers: {
        ...(init?.headers || {}),
        Origin: ORIGIN,
        'CF-Connecting-IP': '127.0.0.1'
      }
    });
    return handler(req, env, {
      fetcher: async () => mockModelResponse(modelStory)
    });
  };
}

test('GET /api/diary?version=1 returns APP_VERSION with no-store and zero model/quota/rate calls', async () => {
  const quotaCalls = { count: 0 };
  const rateCalls = { count: 0 };
  let modelCalls = 0;
  const env = makeEnv({ quotaCalls, rateCalls });
  const req = new Request(`${ENDPOINT}?version=1`, {
    method: 'GET',
    headers: { Origin: ORIGIN }
  });
  const res = await handler(req, env, {
    fetcher: async () => {
      modelCalls++;
      return new Response('{}', { status: 200 });
    }
  });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await res.json(), { version: APP_VERSION });
  assert.equal(modelCalls, 0);
  assert.equal(quotaCalls.count, 0);
  assert.equal(rateCalls.count, 0);

  const badOrigin = await handler(new Request(`${ENDPOINT}?version=1`, {
    method: 'GET',
    headers: { Origin: 'https://evil.example' }
  }), env);
  assert.equal(badOrigin.status, 403);

  const noParam = await handler(new Request(ENDPOINT, {
    method: 'GET',
    headers: { Origin: ORIGIN }
  }), env);
  assert.equal(noParam.status, 404);
});

test('real handler + client reports accurate non-empty paragraph number for extra number in paragraph 2', async () => {
  const facts = makeFacts([
    { occurredAt: '2026-12-28T09:00:00+08:00', text: '上午宝宝把红积木摆在桌子上' },
    { occurredAt: '2026-12-28T15:00:00+08:00', text: '下午宝宝在客厅翻看绘本' }
  ]);
  const env = makeEnv();
  const modelStory = {
    title: '上午摆积木',
    body: '上午宝宝把红积木摆在桌子上，玩得很专心。\n\n下午宝宝在客厅翻看绘本，还喝了200ml奶。\n\n翻看绘本。'
  };
  await assert.rejects(
    () => generateFamilyDiary(facts, {
      style: 'parent',
      confirm: () => true,
      config: { endpoint: ENDPOINT, token: TOKEN },
      fetcher: makeClientFetcher(env, modelStory)
    }),
    err => {
      assert.equal(err.message, 'AI 草稿第 2 段 · 奶量或数量与记录不符（extra_number）。原稿保留。');
      assert.ok(!err.message.includes('200ml'));
      assert.ok(!err.message.includes('红积木'));
      return true;
    }
  );
});

test('resolveFamilyStory prefers body diagnostic when title fallback still fails', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午宝宝把红积木摆在桌子上' },
      { id: 'e2', period: '下午', text: '下午宝宝在客厅翻看绘本' }
    ]
  };
  assert.throws(
    () => resolveFamilyStory(payload, {
      title: '外婆喝了900ml奶',
      body: '上午宝宝把红积木摆在桌子上。\n\n下午宝宝在客厅翻看绘本，喝了180ml奶。\n\n翻看绘本。'
    }),
    err => {
      assert.deepEqual(err.diagnostic, { code: 'extra_number', scope: 'paragraph', paragraph: 2 });
      return true;
    }
  );
});

test('real handler + client reports whole-story diagnostic when missing main content (never material index as paragraph)', async () => {
  const facts = makeFacts([
    { occurredAt: '2026-12-28T09:00:00+08:00', text: '上午宝宝把红积木摆在桌子上' },
    { occurredAt: '2026-12-28T15:00:00+08:00', text: '下午宝宝在客厅翻看绘本' }
  ]);
  const env = makeEnv();
  const modelStory = {
    title: '上午摆积木',
    body: '上午宝宝把红积木摆在桌子上。'
  };
  await assert.rejects(
    () => generateFamilyDiary(facts, {
      style: 'parent',
      confirm: () => true,
      config: { endpoint: ENDPOINT, token: TOKEN },
      fetcher: makeClientFetcher(env, modelStory)
    }),
    err => {
      assert.equal(err.message, 'AI 草稿全文 · 遗漏了主线记录内容（missing_main_content）。原稿保留。');
      return true;
    }
  );
});

test('privacy failure only reports privacy_check without diagnostic', async () => {
  const facts = makeFacts([
    { occurredAt: '2026-12-28T09:00:00+08:00', text: '上午宝宝把红积木摆在桌子上' }
  ]);
  const env = makeEnv();
  const modelStory = {
    title: '上午摆积木',
    body: '上午宝宝把红积木摆在桌子上，联系电话13812345678。'
  };
  const rawRes = await makeClientFetcher(env, modelStory)(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
    body: JSON.stringify({
      protocol: 'family-v1',
      style: 'parent',
      materials: [{ id: 'e1', period: '上午', text: '上午宝宝把红积木摆在桌子上' }]
    })
  });
  assert.equal(rawRes.status, 422);
  const rawJson = await rawRes.json();
  assert.deepEqual(rawJson, { error: 'privacy_check' });

  await assert.rejects(
    () => generateFamilyDiary(facts, {
      style: 'parent',
      confirm: () => true,
      config: { endpoint: ENDPOINT, token: TOKEN },
      fetcher: makeClientFetcher(env, modelStory)
    }),
    err => {
      assert.equal(err.message, 'AI 生成内容未通过隐私校验，原稿保留。');
      return true;
    }
  );
});

test('client handles old server without diagnostic and rejects untrusted diagnostic payloads', async () => {
  const facts = makeFacts([
    { occurredAt: '2026-12-28T09:00:00+08:00', text: '上午宝宝把红积木摆在桌子上' }
  ]);
  const badResponses = [
    { error: 'story_check' },
    { error: 'story_check', diagnostic: { code: 'unknown_code', scope: 'whole' } },
    { error: 'story_check', diagnostic: { code: 'extra_number', scope: 'paragraph', paragraph: 0 } },
    { error: 'story_check', diagnostic: { code: 'extra_number', scope: 'paragraph', paragraph: 999 } },
    { error: 'story_check', diagnostic: { code: 'extra_number', scope: 'paragraph', paragraph: 2, extra: 'SECRET_LEAK' } },
    { error: 'story_check', diagnostic: { code: 'extra_number', scope: 'whole', paragraph: 1 } }
  ];
  for (const body of badResponses) {
    await assert.rejects(
      () => generateFamilyDiary(facts, {
        style: 'parent',
        confirm: () => true,
        config: { endpoint: ENDPOINT, token: TOKEN },
        fetcher: async () => new Response(JSON.stringify(body), {
          status: 422,
          headers: { 'Content-Type': 'application/json' }
        })
      }),
      err => {
        assert.equal(err.message, 'AI 生成内容未通过事实校验，原稿保留。');
        assert.ok(!err.message.includes('SECRET_LEAK'));
        return true;
      }
    );
  }
});

test('client-side re-validation uses the same whitelisted diagnostic format', async () => {
  const facts = makeFacts([
    { occurredAt: '2026-12-28T09:00:00+08:00', text: '上午宝宝把红积木摆在桌子上' },
    { occurredAt: '2026-12-28T15:00:00+08:00', text: '下午宝宝在客厅翻看绘本' }
  ]);
  await assert.rejects(
    () => generateFamilyDiary(facts, {
      style: 'parent',
      confirm: () => true,
      config: { endpoint: ENDPOINT, token: TOKEN },
      fetcher: async () => new Response(JSON.stringify({
        protocol: 'family-v1',
        title: '上午摆积木',
        body: '上午宝宝把红积木摆在桌子上。\n\n下午外婆陪宝宝在客厅翻看绘本。'
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      })
    }),
    err => {
      assert.equal(err.message, 'AI 草稿第 2 段 · 包含记录未出现的家庭角色（extra_role）。原稿保留。');
      return true;
    }
  );
});

test('validateFamilyStory attaches paragraph diagnostic for direct object mismatch without leaking text', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午宝宝拿起红积木' }
    ]
  };
  assert.throws(
    () => validateFamilyStory(payload, {
      title: '上午拿积木',
      body: '上午宝宝拿起红积木，又拿起小汽车。'
    }),
    err => {
      assert.ok(err.diagnostic);
      assert.equal(err.diagnostic.scope, 'paragraph');
      assert.equal(err.diagnostic.paragraph, 1);
      assert.ok(!JSON.stringify(err.diagnostic).includes('小汽车'));
      return true;
    }
  );
});

test('validateFamilyStory preserves cross-paragraph event context and reports repeated_event on paragraph 2', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '当日', text: '宝宝冲妈妈挥手。' }
    ]
  };
  assert.throws(
    () => validateFamilyStory(payload, {
      title: '挥手',
      body: '你朝我挥了挥手。\n你又挥手。'
    }),
    err => {
      assert.deepEqual(err.diagnostic, { code: 'repeated_event', scope: 'paragraph', paragraph: 2 });
      return true;
    }
  );
});
