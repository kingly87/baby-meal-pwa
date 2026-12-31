// R81 首轮返修｜已读三文件头部：AGENTS.md(2026-12-28)、PROJECT_STATE.md(2026-12-30/4fdc881/main d60609a)、_handoff/START_HERE.md(2026-12-27)
// cwd: F:\xiaoxiaorizi-codex｜改动范围：仅 tests/diary-family.test.js（纯合成数据，禁止真实网络）
import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { getDiary } from '../src/features/diary/repository.js';
import { buildFamilyPayload } from '../src/features/diary/ai-client.js';
import { createDiarySession } from '../src/ui/diary.js';
import { handler } from '../server/diary/worker.js';
import { validateFamilyTitle } from '../src/features/diary/family.js';

const day = '2026-12-24';
const yesterday = '2026-12-23';
const at = (d, hour, minute = 0) => new Date(`${d}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`).toISOString();
const now = new Date(at(day, 22, 30));
const styles = ['parent', 'baby', 'storybook'];
const origin = 'https://kingly87.github.io';
const config = { endpoint: 'https://worker.example/api/diary', token: 'fake-family-authorization-token' };
const env = {
  APP_ORIGINS: origin,
  DIARY_ACCESS_TOKEN: config.token,
  DASHSCOPE_API_KEY: 'synthetic-test-key',
  RATE_LIMIT_KEY_SECRET: 'fixture-only-rate-limit-hmac-secret-12345678',
  DIARY_POST_LIMITER: { limit: async () => ({ success: true }) },
  QUOTA: { idFromName: () => 1, get: () => ({ fetch: async () => new Response('{}', { status: 200 }) }) }
};

const moonBody = '上午，我和你一起翻绘本。你指了指绘本里的月亮，我问：“月亮在哪儿呀？”你把我的手指也拉到月亮上。\n\n有点意外，也觉得好玩。我问的是在哪儿，结果连我的手指也有了位置。';

test('家庭角色称谓可作为有来源依据的标题词，未出现角色仍被拦截', () => {
  assert.equal(validateFamilyTitle('爸爸也谢', '下午，爸爸和宝宝一起玩。'), '爸爸也谢');
  assert.throws(() => validateFamilyTitle('妈妈的饼干', '下午，爸爸和宝宝一起玩。'), /标题包含来源未出现的家庭角色/);
});

const entry = {
  kind: 'moment',
  id: 'moments:1',
  occurredAt: at(day, 9, 0),
  label: '生活随记',
  detail: '我和小梨一起翻绘本。你指了指绘本里的月亮，我问：“月亮在哪儿呀？”你把我的手指也拉到月亮上。有点意外，也觉得好玩。我问的是在哪儿，结果连我的手指也有了位置。',
  private: false
};

const privateEntry = {
  kind: 'milk',
  id: 'milk:private-1',
  occurredAt: at(day, 7, 30),
  label: '私密喝奶',
  detail: '私密喝奶120ml',
  private: true
};

const makeFacts = (customEntry = entry) => ({
  babyId: 'a',
  babyName: '小梨',
  date: day,
  entries: [customEntry, privateEntry],
  storyContext: { version: 1, events: [customEntry], comparisons: [] }
});

const okDashResponse = () => new Response(JSON.stringify({
  choices: [{
    finish_reason: 'stop',
    message: { content: JSON.stringify({ title: '月亮在哪儿', body: moonBody }) }
  }]
}), { status: 200, headers: { 'Content-Type': 'application/json' } });

async function withMockedRuntime({ mockDash, onWorkerFetch }, fn) {
  const lsDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const origFetch = globalThis.fetch;
  const store = new Map();
  const mockStorage = {
    getItem(key) {
      if (store.has(key)) return store.get(key);
      const lower = String(key).toLowerCase();
      if (lower.includes('token')) return config.token;
      if (lower.includes('endpoint') || lower.includes('url')) return config.endpoint;
      return JSON.stringify(config);
    },
    setItem(key, val) { store.set(key, String(val)); },
    removeItem(key) { store.delete(key); },
    clear() { store.clear(); }
  };

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: mockStorage
  });

  globalThis.fetch = async (url, init = {}) => {
    if (onWorkerFetch) onWorkerFetch(url, init);
    const baseHeaders = init.headers instanceof Headers
      ? Object.fromEntries(init.headers.entries())
      : (init.headers || {});
    const req = new Request(url, {
      ...init,
      headers: { ...baseHeaders, Origin: origin, 'CF-Connecting-IP': '192.0.2.1' }
    });
    return handler(req, env, { fetcher: mockDash });
  };

  try {
    return await fn();
  } finally {
    globalThis.fetch = origFetch;
    if (lsDesc) {
      Object.defineProperty(globalThis, 'localStorage', lsDesc);
    } else {
      delete globalThis.localStorage;
    }
  }
}

test('family-v1 AI生成、脱敏确认、保存读回、手改保存与错误不覆盖无重试', async () => {
  const facts = makeFacts();
  const repo = new MemoryRepository({ babies: [{ id: 'a', name: '小梨' }] });
  let confirmPreview = '';
  let sentBody = '';
  let dashCalls = 0;
  let dashMode = 'ok';

  const mockDash = async (_url, init) => {
    dashCalls += 1;
    const reqText = typeof init?.body === 'string' ? init.body : '';
    assert.equal(reqText.includes(privateEntry.detail), false);
    assert.equal(reqText.includes(privateEntry.id), false);
    if (dashMode === 'fail') {
      return new Response(JSON.stringify({ error: { message: 'upstream failed' } }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' }
      });
    }
    return okDashResponse();
  };

  await withMockedRuntime({
    mockDash,
    onWorkerFetch: (_url, init) => {
      sentBody = typeof init?.body === 'string' ? init.body : '';
    }
  }, async () => {
    const session = createDiarySession({
      repository: repo,
      build: async () => facts,
      now: () => now,
      confirm: (preview) => {
        confirmPreview = typeof preview === 'string' ? preview : JSON.stringify(preview);
        return true;
      }
    });

    await session.setBaby('a', '小梨');
    const generated = await session.generateDraft('ai');
    assert.equal(generated, true);
    assert.equal(dashCalls, 1);

    // 默认AI路径 family-v1 请求脱敏，且确认预览包含完整 JSON
    assert.ok(sentBody.includes('family-v1'));
    assert.equal(sentBody.includes(privateEntry.detail), false);
    assert.equal(sentBody.includes(privateEntry.id), false);
    assert.equal(sentBody.includes('小梨'), false);
    const parsedSent = JSON.parse(sentBody);
    assert.ok(confirmPreview.includes('family-v1'));
    for (const material of parsedSent.materials) {
      assert.ok(confirmPreview.includes(material.text));
      assert.match(confirmPreview, material.background ? /背景/ : /主线/);
    }
    assert.equal(confirmPreview.includes(privateEntry.detail), false);

    // family-ai 生成、保存与读回
    assert.equal(session.state().origin, 'family-ai');
    assert.equal(session.state().title, '月亮在哪儿');
    assert.equal(session.state().body, moonBody);
    assert.ok(!session.state().error);
    await session.save();

    const saved = await getDiary(repo, { babyId: 'a', date: day });
    assert.equal(saved.title, '月亮在哪儿');
    assert.equal(saved.body, moonBody);
    assert.equal(saved.origin, 'family-ai');
    assert.equal(JSON.stringify(saved).includes(privateEntry.detail), false);
    assert.equal(JSON.stringify(saved).includes(privateEntry.id), false);

    // family-edited 手改保存与快照无私密
    const editedBody = `${moonBody}\n\n睡前又翻了一遍月亮。`;
    session.edit('body', editedBody);
    await session.save();
    const edited = await getDiary(repo, { babyId: 'a', date: day });
    assert.equal(edited.body, editedBody);
    assert.equal(edited.origin, 'family-edited');
    assert.equal(JSON.stringify(edited).includes(privateEntry.detail), false);
    assert.equal(JSON.stringify(edited).includes(privateEntry.id), false);

    // 错误时不覆盖正文、无重试、记录错误状态
    dashCalls = 0;
    dashMode = 'fail';
    const failed = await session.generateDraft('ai');
    assert.equal(failed, false);
    assert.equal(dashCalls, 1);
    assert.equal(session.state().body, editedBody);
    assert.equal(session.state().title, '月亮在哪儿');
    assert.ok(session.state().error);
  });
});

test('用户取消确认时不发请求', async () => {
  const facts = makeFacts();
  const repo = new MemoryRepository({ babies: [{ id: 'a', name: '小梨' }] });
  let workerCalls = 0;
  let dashCalls = 0;

  await withMockedRuntime({
    mockDash: async () => {
      dashCalls += 1;
      return okDashResponse();
    },
    onWorkerFetch: () => { workerCalls += 1; }
  }, async () => {
    const session = createDiarySession({
      repository: repo,
      build: async () => facts,
      now: () => now,
      confirm: () => false
    });
    await session.setBaby('a', '小梨');
    const ok = await session.generateDraft('ai');
    assert.equal(ok, false);
    assert.equal(workerCalls, 0);
    assert.equal(dashCalls, 0);
  });
});

test('buildFamilyPayload 检测到手机号时抛错', () => {
  assert.ok(styles.includes('parent') && yesterday < day);
  const phoneFacts = makeFacts({
    ...entry,
    detail: '今天联系阿姨电话13800138000一起翻绘本。'
  });
  assert.throws(() => buildFamilyPayload(phoneFacts, { style: 'parent' }));
});
