import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import { buildFamilyPayload, generateFamilyDiary } from '../src/features/diary/ai-client.js';
import { FAMILY_DIAGNOSTIC_LABELS, resolveFamilyWithReview } from '../src/features/diary/family.js';
import { createDiarySession } from '../src/ui/diary.js';
import { APP_VERSION } from '../src/version.js';
import { handler } from '../server/diary/worker.js';

const DAY = '2026-12-28';
const ORIGIN = 'https://example.test';
const ENDPOINT = 'https://diary.example.test/api/diary';
const TOKEN = 'synthetic-family-access-token-1234567890';

const REVIEW_KEYS = Object.freeze([
  'actual',
  'code',
  'expected',
  'final',
  'outcome',
  'paragraph',
  'sourceIds',
  'stage'
]);
const REVIEW_STAGES = new Set(['original', 'recovery', 'final', 'client']);
const REVIEW_OUTCOMES = new Set(['accepted', 'repaired', 'rejected']);
const VALID_CODES = new Set(['ok', ...Object.keys(FAMILY_DIAGNOSTIC_LABELS)]);

function at(hour, minute = 0, date = DAY) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

function makeWorkerEnv() {
  return {
    APP_ORIGINS: ORIGIN,
    DIARY_ACCESS_TOKEN: TOKEN,
    DASHSCOPE_API_KEY: 'synthetic-dashscope-key',
    RATE_LIMIT_KEY_SECRET: '0123456789abcdef0123456789abcdef',
    DIARY_POST_LIMITER: { limit: async () => ({ success: true }) },
    QUOTA: {
      idFromName: (name) => name,
      get: () => ({
        fetch: async () => new Response(JSON.stringify({ allowed: true }), { status: 200 })
      })
    }
  };
}

function mockUpstreamResponse(storyObj) {
  return new Response(
    JSON.stringify({
      choices: [
        {
          finish_reason: 'stop',
          message: { content: JSON.stringify(storyObj) }
        }
      ]
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );
}

function assertStrictReview(review, {
  expectedOutcome,
  expectedCode,
  expectedQuotes,
  finalQuotes,
  forbiddenSnippets = [],
  withVersion = false
} = {}) {
  assert.ok(review && typeof review === 'object' && !Array.isArray(review), 'review must be a plain object');
  const keys = Object.keys(review).sort();
  const expectedKeys = withVersion ? [...REVIEW_KEYS, 'version'].sort() : [...REVIEW_KEYS];
  assert.deepEqual(keys, expectedKeys, `review keys mismatch: got ${keys.join(',')}`);
  if (withVersion) {
    assert.equal(review.version, APP_VERSION, 'onReview must attach APP_VERSION');
  }
  assert.ok(REVIEW_STAGES.has(review.stage), `invalid review.stage: ${review.stage}`);
  assert.ok(REVIEW_OUTCOMES.has(review.outcome), `invalid review.outcome: ${review.outcome}`);
  assert.ok(VALID_CODES.has(review.code), `invalid review.code: ${review.code}`);
  assert.ok(Number.isSafeInteger(review.paragraph) && review.paragraph >= 0 && review.paragraph <= 50, `invalid paragraph: ${review.paragraph}`);
  assert.ok(Array.isArray(review.sourceIds) && review.sourceIds.length <= 10, 'sourceIds must be array with <= 10 items');
  for (const id of review.sourceIds) {
    assert.match(String(id), /^e(?:[1-9]|10)$/, `invalid sourceId: ${id}`);
  }
  for (const field of ['expected', 'actual', 'final']) {
    const value = review[field];
    assert.ok(Number.isSafeInteger(value) && value >= 0 && value <= 2600, `invalid ${field}: ${value}`);
  }
  if (expectedOutcome !== undefined) {
    assert.equal(review.outcome, expectedOutcome, `expected outcome=${expectedOutcome}, got ${review.outcome} (code=${review.code})`);
  }
  if (expectedCode !== undefined) {
    assert.equal(review.code, expectedCode, `expected code=${expectedCode}, got ${review.code}`);
  }
  if (expectedQuotes !== undefined) {
    assert.equal(review.expected, expectedQuotes, `expected review.expected=${expectedQuotes}, got ${review.expected}`);
  }
  if (finalQuotes !== undefined) {
    assert.equal(review.final, finalQuotes, `expected review.final=${finalQuotes}, got ${review.final}`);
  }
  const serialized = JSON.stringify(review);
  for (const snippet of forbiddenSnippets) {
    if (!snippet) continue;
    assert.ok(!serialized.includes(snippet), `review must not leak raw text snippet: ${snippet}`);
  }
}

async function buildFactsForStructure(structure) {
  const babyId = `baby-r91-${structure.id}`;
  const repo = new MemoryRepository({
    babies: [{ id: babyId, name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) }],
    moments: structure.moments.map((m, idx) => ({
      id: `mom-${structure.id}-${idx + 1}`,
      babyId,
      date: DAY,
      occurredAt: m.occurredAt,
      text: m.text,
      category: m.category || 'memory',
      includeInDiary: true,
      private: false,
      createdAt: m.occurredAt,
      updatedAt: m.occurredAt
    })),
    dailyRecords: (structure.dailyRecords || []).map((rec, idx) => ({
      id: `rec-${structure.id}-${idx + 1}`,
      babyId,
      date: DAY,
      ...rec
    })),
    weeklyMenus: (structure.weeklyMenus || []).map((menu, idx) => ({
      id: `menu-${structure.id}-${idx + 1}`,
      babyId,
      ...menu
    })),
    sleepSessions: (structure.sleepSessions || []).map((sleep, idx) => ({
      id: `sleep-${structure.id}-${idx + 1}`,
      babyId,
      ...sleep
    }))
  });
  return buildDiaryFacts(repo, { babyId, date: DAY, now: new Date(at(21, 30)) });
}

async function runFullChain(facts, upstreamStory, ipSuffix = 1) {
  const env = makeWorkerEnv();
  const config = { endpoint: ENDPOINT, token: TOKEN };
  let upstreamCalls = 0;
  let confirmCalls = 0;
  let rawStatus = 0;
  let rawHeaderReview = null;
  let rawEnvelope = null;
  const reviews = [];

  const fetcher = async (url, init = {}) => {
    const req = new Request(url, {
      ...init,
      headers: {
        ...(init.headers || {}),
        Origin: ORIGIN,
        'CF-Connecting-IP': `192.0.2.${ipSuffix}`
      }
    });
    const res = await handler(req, env, {
      fetcher: async () => {
        upstreamCalls++;
        return mockUpstreamResponse(upstreamStory);
      }
    });
    rawStatus = res.status;
    rawHeaderReview = res.headers.get('X-Diary-Review');
    rawEnvelope = await res.clone().json().catch(() => null);
    return res;
  };

  let draft = null;
  let error = null;
  try {
    draft = await generateFamilyDiary(facts, {
      config,
      confirm: () => {
        confirmCalls++;
        return true;
      },
      fetcher,
      onReview: (item) => {
        reviews.push(item);
      }
    });
  } catch (err) {
    error = err;
  }

  return { draft, error, upstreamCalls, confirmCalls, rawStatus, rawHeaderReview, rawEnvelope, reviews };
}

const STRUCTURES = [
  {
    id: 's1',
    name: '无对白单随记',
    expectedQuotes: 0,
    moments: [
      {
        occurredAt: at(10, 0),
        text: '上午，宝宝把红积木摆在木桌上，还朝妈妈拍了拍手。'
      }
    ],
    dailyRecords: [],
    forbiddenSnippets: ['红积木', '木桌', '拍了拍手']
  },
  {
    id: 's2',
    name: '一条对白随记',
    expectedQuotes: 1,
    moments: [
      {
        occurredAt: at(10, 0),
        text: '上午，妈妈和宝宝一起翻绘本，妈妈问：“月亮在哪儿呀？”宝宝指了指绘本。'
      }
    ],
    dailyRecords: [],
    forbiddenSnippets: ['月亮在哪儿呀', '翻绘本', '指了指绘本']
  },
  {
    id: 's3',
    name: '多条随记多说话人',
    expectedQuotes: 2,
    moments: [
      {
        occurredAt: at(9, 30),
        text: '上午，妈妈递给宝宝绘本，妈妈问：“月亮在哪儿呀？”宝宝指了指书页。'
      },
      {
        occurredAt: at(15, 0),
        text: '下午，爸爸陪宝宝拼积木，爸爸说：“放得真稳呀。”宝宝把蓝积木摆在木桌上。'
      }
    ],
    dailyRecords: [],
    forbiddenSnippets: ['月亮在哪儿呀', '放得真稳呀', '蓝积木']
  },
  {
    id: 's4',
    name: '主线加奶餐睡背景',
    expectedQuotes: 1,
    moments: [
      {
        occurredAt: at(16, 0),
        text: '下午，妈妈和宝宝看绘本，妈妈问：“小鸭子去哪儿啦？”宝宝指了指窗边。'
      }
    ],
    dailyRecords: [
      {
        type: 'milk',
        value: 180,
        unit: 'ml',
        occurredAt: at(7, 30),
        createdAt: at(7, 30),
        updatedAt: at(7, 30)
      }
    ],
    weeklyMenus: [
      {
        id: 'menu-r91-s4',
        days: [
          {
            date: DAY,
            meals: [
              { id: 'meal-lunch-s4', mealType: 'lunch', actualMeal: { name: '南瓜粥', occurredAt: at(12, 0) } }
            ]
          }
        ]
      }
    ],
    sleepSessions: [
      {
        id: 'sleep-nap-s4',
        type: 'nap',
        startAt: at(13, 0),
        endAt: at(14, 30),
        createdAt: at(13, 0),
        updatedAt: at(14, 30)
      }
    ],
    forbiddenSnippets: ['小鸭子去哪儿啦', '南瓜粥', '窗边']
  }
];

const MATRIX_CASES = [
  // ==================== S1: 无对白单随记 (8 variants) ====================
  {
    structureId: 's1',
    variant: '1-正确稿原样接受',
    upstream: {
      title: '桌上的红积木',
      body: '上午，你把红积木摆在木桌上，还朝妈妈拍了拍手。'
    },
    expect: 'accept',
    expectedOutcome: 'accepted',
    expectedCode: 'ok',
    expectedBody: '上午，你把红积木摆在木桌上，还朝妈妈拍了拍手。',
    finalQuotes: 0
  },
  {
    structureId: 's1',
    variant: '2-强调引号恢复（普通名词加引号）',
    upstream: {
      title: '桌上的红积木',
      body: '上午，你把“红积木”摆在木桌上，还朝妈妈拍了拍手。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '上午，你把红积木摆在木桌上，还朝妈妈拍了拍手。',
    finalQuotes: 0
  },
  {
    structureId: 's1',
    variant: '3-等价真实事件重复拒绝',
    upstream: {
      title: '桌上的红积木',
      body: '上午，你把红积木摆在木桌上，接着你又把红积木摆在木桌上，还朝妈妈拍了拍手。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    expectedCode: 'repeated_event',
    finalQuotes: 0
  },
  {
    structureId: 's1',
    variant: '4-等价主线动作缺失拒绝',
    upstream: {
      title: '上午时光',
      body: '上午，你在木桌旁待了一会儿。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  },
  {
    structureId: 's1',
    variant: '5-等价普通名词分拆加引号恢复',
    upstream: {
      title: '桌上的红积木',
      body: '上午，你把“红”“积木”摆在木桌上，还朝妈妈拍了拍手。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '上午，你把红积木摆在木桌上，还朝妈妈拍了拍手。',
    finalQuotes: 0
  },
  {
    structureId: 's1',
    variant: '6-等价错角色拒绝',
    upstream: {
      title: '桌上的红积木',
      body: '上午，你把红积木摆在木桌上，还朝爸爸拍了拍手。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    expectedCode: 'extra_role',
    finalQuotes: 0
  },
  {
    structureId: 's1',
    variant: '7-等价空间关系颠倒拒绝',
    upstream: {
      title: '桌上的红积木',
      body: '上午，你把木桌摆在红积木上，还朝妈妈拍了拍手。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    expectedCode: 'spatial_reversed',
    finalQuotes: 0
  },
  {
    structureId: 's1',
    variant: '8-虚构事件拒绝',
    upstream: {
      title: '桌上的红积木',
      body: '上午，你把红积木摆在木桌上，还朝妈妈拍了拍手。下午还去公园荡了秋千。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  },

  // ==================== S2: 一条对白随记 (8 variants) ====================
  {
    structureId: 's2',
    variant: '1-正确稿原样接受',
    upstream: {
      title: '翻绘本找月亮',
      body: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在哪儿呀？”你指了指绘本。'
    },
    expect: 'accept',
    expectedOutcome: 'accepted',
    expectedCode: 'ok',
    expectedBody: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在哪儿呀？”你指了指绘本。',
    finalQuotes: 1
  },
  {
    structureId: 's2',
    variant: '2-强调引号恢复（普通名词加引号）',
    upstream: {
      title: '翻绘本找月亮',
      body: '上午，妈妈和你一起翻“绘本”，妈妈问：“月亮在哪儿呀？”你指了指绘本。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在哪儿呀？”你指了指绘本。',
    finalQuotes: 1
  },
  {
    structureId: 's2',
    variant: '3-重复相邻独立引语句去重恢复',
    upstream: {
      title: '翻绘本找月亮',
      body: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在哪儿呀？”妈妈问：“月亮在哪儿呀？”你指了指绘本。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在哪儿呀？”你指了指绘本。',
    finalQuotes: 1
  },
  {
    structureId: 's2',
    variant: '4-漏引有唯一锚点恢复',
    upstream: {
      title: '翻绘本找月亮',
      body: '上午，妈妈和你一起翻绘本，妈妈问。你指了指绘本。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    mustContain: ['“月亮在哪儿呀？”', '你指了指绘本。'],
    finalQuotes: 1
  },
  {
    structureId: 's2',
    variant: '5-逐字相邻拆引语合并恢复',
    upstream: {
      title: '翻绘本找月亮',
      body: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在”“哪儿呀？”你指了指绘本。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在哪儿呀？”你指了指绘本。',
    finalQuotes: 1
  },
  {
    structureId: 's2',
    variant: '6-换说话人拒绝',
    upstream: {
      title: '翻绘本找月亮',
      body: '上午，妈妈和你一起翻绘本，爸爸问：“月亮在哪儿呀？”你指了指绘本。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  },
  {
    structureId: 's2',
    variant: '7-跨段重排真正倒序拒绝',
    upstream: {
      title: '翻绘本找月亮',
      body: '下午，你指了指绘本。\n\n上午，妈妈问：“月亮在哪儿呀？”'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  },
  {
    structureId: 's2',
    variant: '8-虚构对白与事件拒绝',
    upstream: {
      title: '翻绘本找月亮',
      body: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在哪儿呀？”你指了指绘本，接着大声说：“天上还有星星！”'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  },

  // ==================== S3: 多条随记多说话人 (8 variants) ====================
  {
    structureId: 's3',
    variant: '1-正确稿原样接受',
    upstream: {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。'
    },
    expect: 'accept',
    expectedOutcome: 'accepted',
    expectedCode: 'ok',
    expectedBody: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。',
    finalQuotes: 2
  },
  {
    structureId: 's3',
    variant: '2-强调引号恢复（普通名词加引号）',
    upstream: {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把“蓝积木”摆在木桌上。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。',
    finalQuotes: 2
  },
  {
    structureId: 's3',
    variant: '3-重复相邻独立引语句去重恢复',
    upstream: {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。',
    finalQuotes: 2
  },
  {
    structureId: 's3',
    variant: '4-漏引有唯一锚点恢复',
    upstream: {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说。你把蓝积木摆在木桌上。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    mustContainInOrder: ['“月亮在哪儿呀？”', '“放得真稳呀。”', '蓝积木摆在木桌上'],
    finalQuotes: 2
  },
  {
    structureId: 's3',
    variant: '5-逐字相邻拆引语合并恢复',
    upstream: {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在”“哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。',
    finalQuotes: 2
  },
  {
    structureId: 's3',
    variant: '6-换说话人拒绝',
    upstream: {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，爸爸问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    expectedCode: 'quote_speaker',
    finalQuotes: 0
  },
  {
    structureId: 's3',
    variant: '7-跨段重排真正倒序拒绝',
    upstream: {
      title: '绘本与积木的一天',
      body: '下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。\n\n上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  },
  {
    structureId: 's3',
    variant: '8-虚构人物与事件拒绝',
    upstream: {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，爸爸说：“放得真稳呀。”你把蓝积木摆在木桌上。\n\n晚上，爷爷带你去阳台看星星。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  },

  // ==================== S4: 主线加奶餐睡背景 (8 variants) ====================
  {
    structureId: 's4',
    variant: '1-正确稿原样接受',
    upstream: {
      title: '窗边的小鸭子绘本',
      body: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”你指了指窗边。'
    },
    expect: 'accept',
    expectedOutcome: 'accepted',
    expectedCode: 'ok',
    expectedBody: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”你指了指窗边。',
    finalQuotes: 1
  },
  {
    structureId: 's4',
    variant: '2-强调引号恢复（普通名词加引号）',
    upstream: {
      title: '窗边的小鸭子绘本',
      body: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”你指了指“窗边”。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”你指了指窗边。',
    finalQuotes: 1
  },
  {
    structureId: 's4',
    variant: '3-重复相邻独立引语句去重恢复',
    upstream: {
      title: '窗边的小鸭子绘本',
      body: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”妈妈问：“小鸭子去哪儿啦？”你指了指窗边。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”你指了指窗边。',
    finalQuotes: 1
  },
  {
    structureId: 's4',
    variant: '4-漏引有唯一锚点恢复',
    upstream: {
      title: '窗边的小鸭子绘本',
      body: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问。你指了指窗边。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    mustContainInOrder: ['180ml', '“小鸭子去哪儿啦？”', '指了指窗边'],
    finalQuotes: 1
  },
  {
    structureId: 's4',
    variant: '5-逐字相邻拆引语合并恢复',
    upstream: {
      title: '窗边的小鸭子绘本',
      body: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子”“去哪儿啦？”你指了指窗边。'
    },
    expect: 'accept',
    expectedOutcome: 'repaired',
    expectedBody: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”你指了指窗边。',
    finalQuotes: 1
  },
  {
    structureId: 's4',
    variant: '6-换说话人拒绝',
    upstream: {
      title: '窗边的小鸭子绘本',
      body: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，爸爸问：“小鸭子去哪儿啦？”你指了指窗边。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  },
  {
    structureId: 's4',
    variant: '7-跨段重排真正倒序拒绝',
    upstream: {
      title: '窗边的小鸭子绘本',
      body: '下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”你指了指窗边。\n\n早上喝了180ml奶，中午吃了南瓜粥。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  },
  {
    structureId: 's4',
    variant: '8-虚构事件拒绝',
    upstream: {
      title: '窗边的小鸭子绘本',
      body: '早上喝了180ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”你指了指窗边。晚上还去游泳馆玩了水。'
    },
    expect: 'reject',
    expectedOutcome: 'rejected',
    finalQuotes: 0
  }
];

assert.equal(MATRIX_CASES.length, 32, 'R91 matrix must contain exactly 32 independent cases');

const STRUCTURE_MAP = new Map(STRUCTURES.map((s) => [s.id, s]));

MATRIX_CASES.forEach((tc, index) => {
  const structure = STRUCTURE_MAP.get(tc.structureId);
  test(`R91 矩阵 [${String(index + 1).padStart(2, '0')}/32] ${structure.name} × ${tc.variant}`, async () => {
    const facts = await buildFactsForStructure(structure);
    if (structure.id === 's4') {
      const payload = buildFamilyPayload(facts, { style: 'parent' });
      const bgTexts = payload.materials.filter((m) => m.background).map((m) => m.text);
      assert.ok(bgTexts.some((t) => /180\s*ml|喝奶/.test(t)), 's4 真实 payload 必须包含奶量背景');
      assert.ok(bgTexts.some((t) => t.includes('南瓜粥')), 's4 真实 payload 必须包含实际餐食背景');
      assert.ok(bgTexts.some((t) => /小睡|午觉|睡/.test(t)), 's4 真实 payload 必须包含小睡背景');
    }
    const existingDraft = Object.freeze({ title: '已有原稿标题', body: '已有原稿正文，失败时不可被覆盖。' });
    let currentDraft = existingDraft;

    const result = await runFullChain(facts, tc.upstream, 20 + index);

    assert.equal(result.confirmCalls, 1, '应仅确认一次');
    assert.equal(result.upstreamCalls, 1, '应仅调用上游一次，不得重试');
    assert.equal(result.reviews.length, 1, 'onReview 应恰好被回调一次');

    if (tc.expect === 'accept') {
      assert.equal(result.error, null, `预期通过，实际失败: ${result.error?.message}`);
      assert.equal(result.rawStatus, 200);
      assert.deepEqual(Object.keys(result.rawEnvelope).sort(), ['body', 'protocol', 'title'], 'Worker 成功响应体必须保持严格三字段');
      assert.ok(typeof result.rawHeaderReview === 'string' && result.rawHeaderReview.length > 0, 'Worker 成功响应必须携带 X-Diary-Review 响应头');
      const headerReview = JSON.parse(result.rawHeaderReview);
      assertStrictReview(headerReview, {
        expectedOutcome: tc.expectedOutcome,
        expectedCode: tc.expectedCode,
        expectedQuotes: structure.expectedQuotes,
        finalQuotes: tc.finalQuotes,
        forbiddenSnippets: structure.forbiddenSnippets
      });
      assertStrictReview(result.reviews[0], {
        expectedOutcome: tc.expectedOutcome,
        expectedCode: tc.expectedCode,
        expectedQuotes: structure.expectedQuotes,
        finalQuotes: tc.finalQuotes,
        forbiddenSnippets: structure.forbiddenSnippets,
        withVersion: true
      });
      if (tc.expectedBody !== undefined) {
        assert.equal(result.draft.body, tc.expectedBody, '最终正文须逐字匹配预期');
      }
      if (tc.mustContain) {
        for (const piece of tc.mustContain) {
          assert.ok(result.draft.body.includes(piece), `恢复后正文应包含: ${piece}`);
        }
      }
      if (tc.mustContainInOrder) {
        let cursor = -1;
        for (const piece of tc.mustContainInOrder) {
          const pos = result.draft.body.indexOf(piece, cursor + 1);
          assert.ok(pos > cursor, `恢复后正文应按序包含: ${piece}`);
          cursor = pos;
        }
      }
    } else {
      assert.ok(result.error instanceof Error, '预期拒绝但实际通过');
      assert.equal(result.draft, null);
      assert.equal(currentDraft, existingDraft, '失败不得覆盖现有稿');
      assert.equal(result.rawStatus, 422);
      assert.equal(result.rawEnvelope?.error, 'story_check');
      assert.equal(Object.prototype.hasOwnProperty.call(result.rawEnvelope || {}, 'review'), false, '422 story_check 响应体不得携带 review 字段以保持 R86 协议一致');
      assert.ok(
        Object.keys(result.rawEnvelope || {}).every((k) => k === 'error' || k === 'diagnostic'),
        `422 story_check 响应体仅允许 error 与可选 diagnostic，实际键: ${Object.keys(result.rawEnvelope || {}).join(',')}`
      );
      assert.ok(typeof result.rawHeaderReview === 'string' && result.rawHeaderReview.length > 0, 'Worker 422 story_check 响应必须携带 X-Diary-Review 响应头');
      const headerReview = JSON.parse(result.rawHeaderReview);
      assertStrictReview(headerReview, {
        expectedOutcome: 'rejected',
        expectedCode: tc.expectedCode,
        expectedQuotes: structure.expectedQuotes,
        finalQuotes: 0,
        forbiddenSnippets: structure.forbiddenSnippets
      });
      assertStrictReview(result.reviews[0], {
        expectedOutcome: 'rejected',
        expectedCode: tc.expectedCode,
        expectedQuotes: structure.expectedQuotes,
        finalQuotes: 0,
        forbiddenSnippets: structure.forbiddenSnippets,
        withVersion: true
      });
      for (const snippet of structure.forbiddenSnippets) {
        assert.ok(!String(result.error.message).includes(snippet), `错误提示不得泄漏原文: ${snippet}`);
      }
    }
  });
});

test('R91 专项：无法定位的缺失对白必须拒绝且不覆盖现有稿', async () => {
  const structure = STRUCTURE_MAP.get('s2');
  const facts = await buildFactsForStructure(structure);
  const existingDraft = Object.freeze({ title: '原稿', body: '原稿内容' });
  const result = await runFullChain(
    facts,
    {
      title: '翻绘本',
      body: '上午，妈妈和你一起翻绘本，你指了指绘本。'
    },
    80
  );
  assert.equal(result.upstreamCalls, 1);
  assert.ok(result.error instanceof Error, '无唯一锚点的缺失对白必须拒绝');
  assert.equal(result.draft, null);
  assert.equal(existingDraft.body, '原稿内容');
  assert.equal(result.reviews.length, 1);
  assertStrictReview(result.reviews[0], {
    expectedOutcome: 'rejected',
    expectedQuotes: 1,
    finalQuotes: 0,
    forbiddenSnippets: structure.forbiddenSnippets,
    withVersion: true
  });
});

test('R91 专项：错误数字（奶量篡改）必须拒绝并返回 extra_number review', async () => {
  const structure = STRUCTURE_MAP.get('s4');
  const facts = await buildFactsForStructure(structure);
  const result = await runFullChain(
    facts,
    {
      title: '窗边的小鸭子绘本',
      body: '早上喝了240ml奶，中午吃了南瓜粥，下午睡了午觉。\n\n下午，妈妈和你看绘本，妈妈问：“小鸭子去哪儿啦？”你指了指窗边。'
    },
    81
  );
  assert.equal(result.upstreamCalls, 1);
  assert.ok(result.error instanceof Error, '篡改奶量数字必须拒绝');
  assert.equal(result.rawStatus, 422);
  assert.equal(result.reviews.length, 1);
  assertStrictReview(result.reviews[0], {
    expectedOutcome: 'rejected',
    expectedCode: 'extra_number',
    expectedQuotes: 1,
    finalQuotes: 0,
    forbiddenSnippets: [...structure.forbiddenSnippets, '240ml'],
    withVersion: true
  });
});

test('R91 专项：resolveFamilyWithReview 直接导出契约（成功返回 {story, review}，失败抛原错附 err.review）', async () => {
  const structure = STRUCTURE_MAP.get('s2');
  const facts = await buildFactsForStructure(structure);
  const payload = buildFamilyPayload(facts, { style: 'parent' });

  const ok = resolveFamilyWithReview(payload, {
    title: '翻绘本找月亮',
    body: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在哪儿呀？”你指了指绘本。'
  });
  assert.deepEqual(Object.keys(ok).sort(), ['review', 'story']);
  assert.deepEqual(Object.keys(ok.story).sort(), ['body', 'title']);
  assertStrictReview(ok.review, {
    expectedOutcome: 'accepted',
    expectedCode: 'ok',
    expectedQuotes: 1,
    finalQuotes: 1,
    forbiddenSnippets: structure.forbiddenSnippets
  });

  assert.throws(
    () =>
      resolveFamilyWithReview(payload, {
        title: '翻绘本找月亮',
        body: '上午，妈妈和你一起翻绘本，爸爸问：“月亮在哪儿呀？”你指了指绘本。'
      }),
    (err) => {
      assert.ok(err instanceof Error);
      assertStrictReview(err.review, {
        expectedOutcome: 'rejected',
        expectedQuotes: 1,
        finalQuotes: 0,
        forbiddenSnippets: structure.forbiddenSnippets
      });
      return true;
    }
  );
});

test('R91 专项：失败先回调 onReview 再 throw，且过滤服务端注入的非法诊断/review 字段', async () => {
  const structure = STRUCTURE_MAP.get('s2');
  const facts = await buildFactsForStructure(structure);
  const config = { endpoint: ENDPOINT, token: TOKEN };
  const events = [];
  const injectedSecret = 'INJECTED_RAW_STORY_SHOULD_NEVER_PASS';

  await assert.rejects(
    () =>
      generateFamilyDiary(facts, {
        config,
        confirm: () => true,
        onReview: (rev) => {
          events.push({ type: 'review', rev });
        },
        fetcher: async () =>
          new Response(
            JSON.stringify({
              error: 'story_check',
              diagnostic: {
                code: 'quote_speaker',
                scope: 'paragraph',
                paragraph: 1,
                leaked: injectedSecret
              }
            }),
            {
              status: 422,
              headers: {
                'Content-Type': 'application/json',
                'X-Diary-Review': JSON.stringify({
                  stage: 'final',
                  outcome: 'rejected',
                  code: 'quote_speaker',
                  paragraph: 999,
                  sourceIds: ['e1', injectedSecret],
                  expected: 99999,
                  actual: -5,
                  final: 1,
                  rawText: injectedSecret
                })
              }
            }
          )
      }),
    (err) => {
      events.push({ type: 'throw', message: err.message });
      assert.ok(!String(err.message).includes(injectedSecret), '错误信息不得包含注入原文');
      return true;
    }
  );

  // 若服务端返回非法 review，客户端应丢弃或清洗，绝不把注入原文传给 onReview
  for (const ev of events) {
    assert.ok(!JSON.stringify(ev).includes(injectedSecret), '事件流不得包含注入原文');
  }
  const throwIndex = events.findIndex((e) => e.type === 'throw');
  const reviewIndex = events.findIndex((e) => e.type === 'review');
  if (reviewIndex !== -1) {
    assert.ok(reviewIndex < throwIndex, '失败时必须先回调 onReview 再 throw');
    assertStrictReview(events[reviewIndex].rev, {
      expectedOutcome: 'rejected',
      forbiddenSnippets: [injectedSecret],
      withVersion: true
    });
  }
});

test('R91 专项：隐私失败 422 privacy_check 不携带 review 字段和 X-Diary-Review 响应头', async () => {
  const structure = STRUCTURE_MAP.get('s1');
  const facts = await buildFactsForStructure(structure);
  const phone = '13812345678';
  const result = await runFullChain(
    facts,
    {
      title: '桌上的红积木',
      body: `上午，你把红积木摆在木桌上，还朝妈妈拍了拍手，联系电话${phone}。`
    },
    82
  );
  assert.equal(result.upstreamCalls, 1);
  assert.equal(result.rawStatus, 422);
  assert.equal(result.rawEnvelope?.error, 'privacy_check');
  assert.equal(Object.prototype.hasOwnProperty.call(result.rawEnvelope || {}, 'review'), false, '隐私失败响应体不得携带 review');
  assert.equal(result.rawHeaderReview, null, '隐私失败不得携带 X-Diary-Review 响应头');
  assert.ok(result.error instanceof Error);
  assert.ok(!String(result.error.message).includes(phone), '隐私失败提示不得泄漏手机号');
  for (const rev of result.reviews) {
    assert.ok(!JSON.stringify(rev).includes(phone), 'onReview 不得泄漏隐私内容');
  }
});

test('R91 专项：旧协议兼容（无 X-Diary-Review 响应头且不传 onReview 时正常工作）', async () => {
  const structure = STRUCTURE_MAP.get('s1');
  const facts = await buildFactsForStructure(structure);
  const config = { endpoint: ENDPOINT, token: TOKEN };

  const draft = await generateFamilyDiary(facts, {
    config,
    confirm: () => true,
    fetcher: async () =>
      new Response(
        JSON.stringify({
          protocol: 'family-v1',
          title: '桌上的红积木',
          body: '上午，你把红积木摆在木桌上，还朝妈妈拍了拍手。'
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
  });
  assert.equal(draft.body, '上午，你把红积木摆在木桌上，还朝妈妈拍了拍手。');
  assert.equal(draft.origin, 'family-ai');
});

test('R91 专项：无冒号新增说话+引用来源普通词（你说「绘本」）必须拒绝', async () => {
  const structure = STRUCTURE_MAP.get('s2');
  const facts = await buildFactsForStructure(structure);
  const result = await runFullChain(
    facts,
    {
      title: '翻绘本找月亮',
      body: '上午，妈妈和你一起翻绘本，妈妈问：“月亮在哪儿呀？”你指了指绘本，你说「绘本」。'
    },
    83
  );
  assert.equal(result.upstreamCalls, 1);
  assert.ok(result.error instanceof Error, '无冒号新增说话并引用来源普通词必须拒绝');
  assert.equal(result.draft, null);
  assert.equal(result.rawStatus, 422);
  assert.equal(result.rawEnvelope?.error, 'story_check');
  assert.equal(Object.prototype.hasOwnProperty.call(result.rawEnvelope || {}, 'review'), false);
  assert.ok(typeof result.rawHeaderReview === 'string' && result.rawHeaderReview.length > 0);
  assertStrictReview(JSON.parse(result.rawHeaderReview), {
    expectedOutcome: 'rejected',
    expectedQuotes: structure.expectedQuotes,
    finalQuotes: 0,
    forbiddenSnippets: structure.forbiddenSnippets
  });
  assert.equal(result.reviews.length, 1);
  assertStrictReview(result.reviews[0], {
    expectedOutcome: 'rejected',
    expectedQuotes: structure.expectedQuotes,
    finalQuotes: 0,
    forbiddenSnippets: structure.forbiddenSnippets,
    withVersion: true
  });
});

test('R91 专项：第2段 quote_count 失败必须返回 paragraph=2', async () => {
  const structure = STRUCTURE_MAP.get('s3');
  const facts = await buildFactsForStructure(structure);
  const result = await runFullChain(
    facts,
    {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，你把蓝积木摆在木桌上。'
    },
    84
  );
  assert.equal(result.upstreamCalls, 1);
  assert.ok(result.error instanceof Error, '第2段缺失无锚点对白必须拒绝');
  assert.equal(result.rawStatus, 422);
  assert.equal(result.rawEnvelope?.error, 'story_check');
  assert.ok(typeof result.rawHeaderReview === 'string' && result.rawHeaderReview.length > 0);
  const headerReview = JSON.parse(result.rawHeaderReview);
  assertStrictReview(headerReview, {
    expectedOutcome: 'rejected',
    expectedCode: 'quote_count',
    expectedQuotes: structure.expectedQuotes,
    finalQuotes: 0,
    forbiddenSnippets: structure.forbiddenSnippets
  });
  assert.equal(headerReview.paragraph, 2, '第2段 quote_count 失败必须定位到 paragraph=2');
  assert.equal(result.reviews.length, 1);
  assertStrictReview(result.reviews[0], {
    expectedOutcome: 'rejected',
    expectedCode: 'quote_count',
    expectedQuotes: structure.expectedQuotes,
    finalQuotes: 0,
    forbiddenSnippets: structure.forbiddenSnippets,
    withVersion: true
  });
  assert.equal(result.reviews[0].paragraph, 2, 'onReview 也必须保留 paragraph=2');
});

test('R91 专项：真实 createDiarySession 失败后保留旧草稿、记录安全 aiReview 并在换日后清空', async () => {
  const structure = STRUCTURE_MAP.get('s2');
  const babyId = 'baby-r91-session';
  const prevDay = '2026-12-27';
  const repo = new MemoryRepository({
    babies: [{ id: babyId, name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) }],
    moments: [
      {
        id: 'mom-session-1',
        babyId,
        date: DAY,
        occurredAt: at(10, 0),
        text: structure.moments[0].text,
        category: 'memory',
        includeInDiary: true,
        private: false,
        createdAt: at(10, 0),
        updatedAt: at(10, 0)
      }
    ]
  });
  const env = makeWorkerEnv();
  const session = createDiarySession({
    repository: repo,
    now: () => new Date(at(21, 30)),
    confirm: () => true,
    generateAI: (facts, opts) =>
      generateFamilyDiary(facts, {
        ...opts,
        config: { endpoint: ENDPOINT, token: TOKEN },
        fetcher: async (url, init = {}) => {
          const req = new Request(url, {
            ...init,
            headers: {
              ...(init.headers || {}),
              Origin: ORIGIN,
              'CF-Connecting-IP': '192.0.2.85'
            }
          });
          return handler(req, env, {
            fetcher: async () =>
              mockUpstreamResponse({
                title: '翻绘本找月亮',
                body: '上午，妈妈和你一起翻绘本，爸爸问：“月亮在哪儿呀？”你指了指绘本。'
              })
          });
        }
      })
  });

  const loaded = await session.setBaby(babyId, '小豆子', '2025-06-01');
  assert.equal(loaded, true);
  session.edit('title', '家长手写旧草稿标题');
  session.edit('body', '家长手写旧草稿正文，AI 失败后必须原样保留。');
  assert.equal(session.state().title, '家长手写旧草稿标题');
  assert.equal(session.state().body, '家长手写旧草稿正文，AI 失败后必须原样保留。');

  const ok = await session.generateDraft('ai');
  assert.equal(ok, false, 'AI 校验失败时 generateDraft 应返回 false');
  const afterFail = session.state();
  assert.equal(afterFail.title, '家长手写旧草稿标题', '失败后旧草稿标题必须保留');
  assert.equal(afterFail.body, '家长手写旧草稿正文，AI 失败后必须原样保留。', '失败后旧草稿正文必须保留');
  assert.ok(afterFail.error.length > 0, '失败后应设置错误提示');
  assertStrictReview(afterFail.aiReview, {
    expectedOutcome: 'rejected',
    expectedQuotes: structure.expectedQuotes,
    finalQuotes: 0,
    forbiddenSnippets: structure.forbiddenSnippets,
    withVersion: true
  });

  const switched = await session.setDate(prevDay);
  assert.equal(switched, true, '切换到前一天应成功');
  assert.equal(session.state().date, prevDay);
  assert.equal(session.state().aiReview, null, '换日后 aiReview 必须清空');
});

test('R91 漏引段号定位：前置背景致段号偏移时指向实际第3段', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '早上', text: '早上喝了180毫升奶。', background: true },
      { id: 'e2', period: '上午', text: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。' },
      { id: 'e3', period: '下午', text: '下午，爸爸陪你拼积木，爸爸说：“搭高一点。”你把蓝积木摆在木桌上。' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '绘本与积木的一天',
      body: '早上喝了180毫升奶。\n\n上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木，你把蓝积木摆在木桌上。'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '漏引必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'paragraph', paragraph: 3 });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 3);
  assert.deepEqual(caught.review.sourceIds, ['e3']);
});

test('R91 漏引段号定位：合段时指向实际第1段而非来源序号', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。' },
      { id: 'e2', period: '下午', text: '下午，爸爸陪你拼积木，爸爸说：“搭高一点。”你把蓝积木摆在木桌上。' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页；下午，爸爸陪你拼积木，你把蓝积木摆在木桌上。'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '合段漏引必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'paragraph', paragraph: 1 });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 1);
  assert.deepEqual(caught.review.sourceIds, ['e2']);
});

test('R91 漏引段号定位：拆段时多段命中保持 whole 与 0', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。' },
      { id: 'e2', period: '下午', text: '下午，爸爸陪你拼积木，爸爸说：“搭高一点。”你把蓝积木摆在木桌上。' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。\n\n下午，爸爸陪你拼积木。\n\n你把蓝积木摆在木桌上。'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '拆段漏引必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'whole' });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 0);
  assert.deepEqual(caught.review.sourceIds, ['e2']);
});

test('R91 漏引归属：同文不同说话人删第一段保留第二段指向 e1 与第1段', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午妈妈递给宝宝绘本，妈妈问：「还玩吗？」宝宝指了指书页。' },
      { id: 'e2', period: '下午', text: '下午爸爸陪宝宝拼积木，爸爸问：「还玩吗？」宝宝把蓝积木摆在木桌上。' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '绘本与积木',
      body: '上午妈妈递给你绘本，你指了指书页。\n\n下午爸爸陪你拼积木，爸爸问：「还玩吗？」你把蓝积木摆在木桌上。'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '同文不同说话人漏第一段必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'paragraph', paragraph: 1 });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 1);
  assert.deepEqual(caught.review.sourceIds, ['e1']);
});

test('R91 漏引归属：同文不同说话人保留第一段删第二段指向 e2 与第2段', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午妈妈递给宝宝绘本，妈妈问：「还玩吗？」宝宝指了指书页。' },
      { id: 'e2', period: '下午', text: '下午爸爸陪宝宝拼积木，爸爸问：「还玩吗？」宝宝把蓝积木摆在木桌上。' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '绘本与积木',
      body: '上午妈妈递给你绘本，妈妈问：「还玩吗？」你指了指书页。\n\n下午爸爸陪你拼积木，你把蓝积木摆在木桌上。'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '同文不同说话人漏第二段必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'paragraph', paragraph: 2 });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 2);
  assert.deepEqual(caught.review.sourceIds, ['e2']);
});

test('R91 漏引归属：同文同说话人歧义无法证明唯一归属时返回空来源与 whole/0', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午妈妈递给宝宝绘本，妈妈问：「还玩吗？」宝宝指了指书页。' },
      { id: 'e2', period: '下午', text: '下午妈妈陪宝宝拼积木，妈妈问：「还玩吗？」宝宝把蓝积木摆在木桌上。' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '绘本与积木',
      body: '上午妈妈递给你绘本，你指了指书页。\n\n下午妈妈陪你拼积木，妈妈问：「还玩吗？」你把蓝积木摆在木桌上。'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '同文同说话人漏引必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'whole' });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 0);
  assert.deepEqual(caught.review.sourceIds, []);
});

test('R91 漏引归属：同文未知说话人歧义无法证明唯一归属时返回空来源与 whole/0', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午妈妈递给宝宝绘本，妈妈问：「还玩吗？」宝宝指了指书页。' },
      { id: 'e2', period: '下午', text: '下午爸爸陪宝宝拼积木，爸爸问：「还玩吗？」宝宝把蓝积木摆在木桌上。' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '绘本与积木',
      body: '上午妈妈递给你绘本，你指了指书页。\n\n下午爸爸陪你拼积木，「还玩吗？」你把蓝积木摆在木桌上。'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '同文未知说话人漏引必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'whole' });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 0);
  assert.deepEqual(caught.review.sourceIds, []);
});

test('R91 漏引段号定位：无对应段落证据时保持 whole 与 0', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。' },
      { id: 'e2', period: '下午', text: '下午，爸爸陪你拼积木，爸爸说：“搭高一点。”你把蓝积木摆在木桌上。' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '翻绘本找月亮',
      body: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '无证据漏引必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'whole' });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 0);
  assert.deepEqual(caught.review.sourceIds, ['e2']);
});

test('R91 漏引段号定位：多来源漏引或歧义时保持 whole 与 0', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午，妈妈递给你绘本，妈妈问：“月亮在哪儿呀？”你指了指书页。' },
      { id: 'e2', period: '下午', text: '下午，爸爸陪你拼积木，爸爸说：“搭高一点。”你把蓝积木摆在木桌上。' }
    ]
  };
  let caughtMulti = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '绘本与积木的一天',
      body: '上午，妈妈递给你绘本，你指了指书页。\n\n下午，爸爸陪你拼积木，你把蓝积木摆在木桌上。'
    });
  } catch (err) {
    caughtMulti = err;
  }
  assert.ok(caughtMulti instanceof Error, '多来源漏引必须拒绝');
  assert.deepEqual(caughtMulti.diagnostic, { code: 'quote_count', scope: 'whole' });
  assert.equal(caughtMulti.review.code, 'quote_count');
  assert.equal(caughtMulti.review.paragraph, 0);
  assert.deepEqual(caughtMulti.review.sourceIds, ['e1', 'e2']);
});

test('R91 漏引归属：正文仅动作提及人物看笑陪伴无发言动词时保持 whole/0 与空来源', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午奶奶逗宝宝玩积木，奶奶说：「真稳呀。」' },
      { id: 'e2', period: '下午', text: '下午爷爷看着宝宝笑，爷爷说：「真稳呀。」' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '玩积木',
      body: '上午奶奶逗你玩积木。\n\n下午爷爷看着你笑，「真稳呀。」'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '动作提及人物但无明确说话人必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'whole' });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 0);
  assert.deepEqual(caught.review.sourceIds, []);
});

test('R91 漏引归属：来源侧引语缺少明确说话人时即使正文有明确说话人也保持 whole/0 与空来源', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午妈妈给宝宝拿小碗，「慢点吃。」宝宝扶着桌子。' },
      { id: 'e2', period: '下午', text: '下午爸爸喂宝宝喝水，爸爸说：「慢点吃。」宝宝点点头。' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '喝水与小碗',
      body: '上午妈妈给你拿小碗，你扶着桌子。\n\n下午爸爸喂你喝水，爸爸说：「慢点吃。」你点点头。'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '来源侧归属不明必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'whole' });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 0);
  assert.deepEqual(caught.review.sourceIds, []);
});

test('R91 漏引归属对照：清楚的角色冒号可证明唯一说话人并定位缺失段与来源', () => {
  const payload = {
    protocol: 'family-v1',
    style: 'parent',
    materials: [
      { id: 'e1', period: '上午', text: '上午奶奶逗宝宝玩积木，奶奶说：「真稳呀。」' },
      { id: 'e2', period: '下午', text: '下午爷爷陪宝宝搭积木，爷爷：「真稳呀。」' }
    ]
  };
  let caught = null;
  try {
    resolveFamilyWithReview(payload, {
      title: '搭积木',
      body: '上午奶奶逗你玩积木。\n\n下午爷爷陪你搭积木，爷爷：「真稳呀。」'
    });
  } catch (err) {
    caught = err;
  }
  assert.ok(caught instanceof Error, '明确说话人漏引必须拒绝');
  assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'paragraph', paragraph: 1 });
  assert.equal(caught.review.code, 'quote_count');
  assert.equal(caught.review.paragraph, 1);
  assert.deepEqual(caught.review.sourceIds, ['e1']);
});

test('R91 漏引归属：否定、多人、转述与推测说话人取未知并保持 whole/0 与空来源', () => {
  const ambiguousLeads = [
    '爸爸没有说：',
    '爸爸和妈妈问：',
    '爸爸听妈妈说：',
    '爸爸好像问：'
  ];
  for (const lead of ambiguousLeads) {
    const payload = {
      protocol: 'family-v1',
      style: 'parent',
      materials: [
        { id: 'e1', period: '上午', text: '上午妈妈递给宝宝绘本，妈妈问：「还玩吗？」宝宝指了指书页。' },
        { id: 'e2', period: '下午', text: '下午爸爸陪宝宝拼积木，爸爸问：「还玩吗？」宝宝把蓝积木摆在木桌上。' }
      ]
    };
    let caught = null;
    try {
      resolveFamilyWithReview(payload, {
        title: '绘本与积木',
        body: `上午妈妈递给你绘本，你指了指书页。\n\n下午爸爸陪你拼积木，${lead}「还玩吗？」你把蓝积木摆在木桌上。`
      });
    } catch (err) {
      caught = err;
    }
    assert.ok(caught instanceof Error, `歧义引导「${lead}」漏引必须拒绝`);
    assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'whole' }, `歧义引导「${lead}」不得误判段号`);
    assert.equal(caught.review.code, 'quote_count');
    assert.equal(caught.review.paragraph, 0);
    assert.deepEqual(caught.review.sourceIds, [], `歧义引导「${lead}」不得误归属缺失来源`);
  }
});

test('R91 漏引归属：明确单一角色配中性语气副词与前置时段可定位缺失段与来源', () => {
  const clearLeads = [
    '爸爸轻声问：',
    '下午爸爸笑着说：'
  ];
  for (const lead of clearLeads) {
    const payload = {
      protocol: 'family-v1',
      style: 'parent',
      materials: [
        { id: 'e1', period: '上午', text: '上午妈妈递给宝宝绘本，妈妈轻声问：「还玩吗？」宝宝指了指书页。' },
        { id: 'e2', period: '下午', text: `下午爸爸陪宝宝拼积木，${lead}「还玩吗？」宝宝把蓝积木摆在木桌上。` }
      ]
    };
    let caught = null;
    try {
      resolveFamilyWithReview(payload, {
        title: '绘本与积木',
        body: `上午妈妈递给你绘本，你指了指书页。\n\n下午爸爸陪你拼积木，${lead}「还玩吗？」你把蓝积木摆在木桌上。`
      });
    } catch (err) {
      caught = err;
    }
    assert.ok(caught instanceof Error, `明确引导「${lead}」漏引必须拒绝`);
    assert.deepEqual(caught.diagnostic, { code: 'quote_count', scope: 'paragraph', paragraph: 1 }, `明确引导「${lead}」应定位第1段`);
    assert.equal(caught.review.code, 'quote_count');
    assert.equal(caught.review.paragraph, 1);
    assert.deepEqual(caught.review.sourceIds, ['e1'], `明确引导「${lead}」应归属 e1`);
  }
});
