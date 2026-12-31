import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import { buildFamilyPayload, generateFamilyDiary } from '../src/features/diary/ai-client.js';
import { validateFamilyStory, resolveFamilyStory } from '../src/features/diary/family.js';
import { handler } from '../server/diary/worker.js';

const DAY = '2026-12-28';
const ORIGIN = 'https://example.test';
const ENDPOINT = 'https://diary.example.test/api/diary';
const TOKEN = 'synthetic-family-access-token-1234567890';

const QUOTE_PAIRS = [
  { name: 'curly', open: '“', close: '”' },
  { name: 'corner', open: '「', close: '」' },
  { name: 'ascii', open: '"', close: '"' },
  { name: 'double-corner', open: '『', close: '』' }
];

function at(hour, minute = 0, date = DAY) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(year, month - 1, day, hour, minute, 0, 0).toISOString();
}

function makePayload(materials, style = 'parent') {
  return {
    protocol: 'family-v1',
    style,
    materials: materials.map((item, index) => {
      const base = {
        id: `e${index + 1}`,
        period: item.period,
        text: item.text
      };
      if (item.background === true) base.background = true;
      return base;
    })
  };
}

function assertDiagReject(payload, story, expectedCode, label) {
  assert.throws(
    () => validateFamilyStory(payload, story),
    (err) => {
      assert.ok(err instanceof Error, `${label}: should throw Error`);
      assert.equal(
        err.diagnostic?.code,
        expectedCode,
        `${label}: expected diagnostic.code=${expectedCode}, got ${err.diagnostic?.code} (${err.message})`
      );
      return true;
    }
  );
  assert.throws(
    () => resolveFamilyStory(payload, story),
    `${label}: resolveFamilyStory must reject invalid story`
  );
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

test('R88 质量门禁：主线引语内文及标点逐字保留，外引号 “”/「」/""/『』 16 组交叉互换全部通过', () => {
  const inner = '月亮在哪儿呀？';
  for (const srcPair of QUOTE_PAIRS) {
    const payload = makePayload([
      {
        period: '上午',
        text: `上午，我和宝宝一起翻绘本。我问：${srcPair.open}${inner}${srcPair.close}宝宝指了指绘本。`
      }
    ]);
    for (const outPair of QUOTE_PAIRS) {
      const story = {
        title: '翻绘本找月亮',
        body: `上午，我和你一起翻绘本。我问：${outPair.open}${inner}${outPair.close}你指了指绘本。`
      };
      const label = `${srcPair.name}->${outPair.name}`;
      const validated = validateFamilyStory(payload, story);
      assert.equal(validated.body, story.body, `${label}: validateFamilyStory should accept swapped outer quotes`);
      const resolved = resolveFamilyStory(payload, story);
      assert.equal(resolved.body, story.body, `${label}: resolveFamilyStory should accept swapped outer quotes`);
    }
  }
});

test('R88 质量门禁：同文引语多次出现须保留次数，漏引或重复均以 quote_count 拒绝', () => {
  const payload = makePayload([
    {
      period: '上午',
      text: '上午，妈妈轻声哄着：“再睡一会儿。”过了一会儿妈妈又说：“再睡一会儿。”'
    }
  ]);

  const valid = {
    title: '再睡一会儿',
    body: '上午，妈妈轻声哄着：「再睡一会儿。」过了一会儿妈妈又说：『再睡一会儿。』'
  };
  assert.equal(validateFamilyStory(payload, valid).body, valid.body);
  assert.equal(resolveFamilyStory(payload, valid).body, valid.body);

  const missingOne = {
    title: '再睡一会儿',
    body: '上午，妈妈轻声哄着：“再睡一会儿。”过了一会儿妈妈又轻声哄着。'
  };
  assertDiagReject(payload, missingOne, 'quote_count', '同文引语漏掉一次');

  const extraOne = {
    title: '再睡一会儿',
    body: '上午，妈妈轻声哄着：“再睡一会儿。”过了一会儿妈妈又说：“再睡一会儿。”后来又说：“再睡一会儿。”'
  };
  assertDiagReject(payload, extraOne, 'quote_count', '同文引语多出一次');
});

test('R88 质量门禁：背景带引号可省略或如实保留，篡改背景引语严格拒绝', () => {
  const payload = makePayload([
    {
      period: '早上',
      text: '早上喝了180ml奶，妈妈笑着说：“吃饱啦。”',
      background: true
    },
    {
      period: '上午',
      text: '上午，宝宝把红积木摆在桌子上，还拍了拍手。'
    }
  ]);

  const omitBackground = {
    title: '桌上的红积木',
    body: '上午，你把红积木摆在桌子上，还拍了拍手。'
  };
  assert.equal(validateFamilyStory(payload, omitBackground).body, omitBackground.body);
  assert.equal(resolveFamilyStory(payload, omitBackground).body, omitBackground.body);

  const keepBackground = {
    title: '桌上的红积木',
    body: '早上喝了180ml奶，妈妈笑着说：「吃饱啦。」\n\n上午，你把红积木摆在桌子上，还拍了拍手。'
  };
  assert.equal(validateFamilyStory(payload, keepBackground).body, keepBackground.body);
  assert.equal(resolveFamilyStory(payload, keepBackground).body, keepBackground.body);

  const tamperedBackgroundQuote = {
    title: '桌上的红积木',
    body: '早上喝了180ml奶，妈妈笑着说：“喝饱啦！”\n\n上午，你把红积木摆在桌子上，还拍了拍手。'
  };
  assertDiagReject(payload, tamperedBackgroundQuote, 'quote_mismatch', '篡改背景引语');

  // 背景无说话人引语（晚餐吃了“南瓜粥”）可省略，但不能变为宝宝说：“南瓜粥”
  const bgMealQuotePayload = makePayload([
    {
      period: '上午',
      text: '上午，宝宝把红积木摆在桌子上。'
    },
    {
      period: '晚上',
      text: '晚餐吃了“南瓜粥”。',
      background: true
    }
  ]);
  const omitMealBg = {
    title: '桌上的红积木',
    body: '上午，你把红积木摆在桌子上。'
  };
  assert.equal(validateFamilyStory(bgMealQuotePayload, omitMealBg).body, omitMealBg.body);
  assert.equal(resolveFamilyStory(bgMealQuotePayload, omitMealBg).body, omitMealBg.body);

  assertDiagReject(
    bgMealQuotePayload,
    {
      title: '桌上的红积木',
      body: '上午，你把红积木摆在桌子上。\n\n晚上，宝宝说：“南瓜粥”。'
    },
    'quote_speaker',
    '背景无说话人引语不得变为宝宝说'
  );
});

test('R88 质量门禁：跨素材未闭合引号不可拼成合法引语', () => {
  const crossUnclosedPayload = makePayload([
    {
      period: '上午',
      text: '上午，妈妈说：“快来看小鸟。'
    },
    {
      period: '下午',
      text: '下午，宝宝把积木递给妈妈。”'
    }
  ]);

  assertDiagReject(
    crossUnclosedPayload,
    {
      title: '看小鸟',
      body: '上午，妈妈说：“快来看小鸟。下午，你把积木递给妈妈。”'
    },
    'quote_unclosed',
    '跨素材各自未闭合的“和”不能拼成合法引语'
  );
});

test('R88 质量门禁：删除/篡改/重复/调换/新增对白、更换说话人、未闭合引号均返回精确错误码且不可被 missing_main_content 吞掉', () => {
  const singleQuotePayload = makePayload([
    {
      period: '上午',
      text: '上午，妈妈和爸爸陪宝宝看绘本，妈妈问：“月亮在哪儿呀？”宝宝指了指绘本。'
    }
  ]);

  assertDiagReject(
    singleQuotePayload,
    {
      title: '看绘本',
      body: '上午，妈妈和爸爸陪你看绘本，你指了指绘本。'
    },
    'quote_count',
    '删除对白'
  );

  assertDiagReject(
    singleQuotePayload,
    {
      title: '看绘本',
      body: '上午，妈妈和爸爸陪你看绘本，妈妈问：“月亮在哪里呀？”你指了指绘本。'
    },
    'quote_mismatch',
    '篡改对白文字'
  );

  assertDiagReject(
    singleQuotePayload,
    {
      title: '看绘本',
      body: '上午，妈妈和爸爸陪你看绘本，妈妈问：“月亮在哪儿呀！”你指了指绘本。'
    },
    'quote_mismatch',
    '篡改对白标点'
  );

  assertDiagReject(
    singleQuotePayload,
    {
      title: '看绘本',
      body: '上午，妈妈和爸爸陪你看绘本，妈妈问：“月亮在哪儿呀？”又问：“月亮在哪儿呀？”你指了指绘本。'
    },
    'quote_count',
    '重复对白'
  );

  assertDiagReject(
    singleQuotePayload,
    {
      title: '看绘本',
      body: '上午，妈妈和爸爸陪你看绘本，妈妈问：“月亮在哪儿呀？”你指了指绘本，爸爸说：“在这里。”'
    },
    'quote_count',
    '新增对白'
  );

  assertDiagReject(
    singleQuotePayload,
    {
      title: '看绘本',
      body: '上午，妈妈和爸爸陪你看绘本，爸爸问：“月亮在哪儿呀？”你指了指绘本。'
    },
    'quote_speaker',
    '更换说话人'
  );

  const twoQuotePayload = makePayload([
    {
      period: '上午',
      text: '上午，妈妈问：“月亮在哪儿呀？”爸爸答：“在绘本里。”宝宝指了指绘本。'
    }
  ]);
  assertDiagReject(
    twoQuotePayload,
    {
      title: '看绘本',
      body: '上午，妈妈问：“在绘本里。”爸爸答：“月亮在哪儿呀？”你指了指绘本。'
    },
    'quote_mismatch',
    '调换对白顺序'
  );

  for (const pair of QUOTE_PAIRS) {
    assertDiagReject(
      singleQuotePayload,
      {
        title: '看绘本',
        body: `上午，妈妈和爸爸陪你看绘本，妈妈问：${pair.open}月亮在哪儿呀？你指了指绘本。`
      },
      'quote_unclosed',
      `未闭合引号(${pair.name})`
    );
  }
});

test('R88 质量门禁：resolveFamilyStory 允许按序恢复完整漏掉的主线并复验', () => {
  const payload = makePayload([
    {
      period: '上午',
      text: '上午，宝宝把红积木摆在桌子上。'
    },
    {
      period: '下午',
      text: '下午，宝宝在客厅翻看绘本，还冲着妈妈挥了挥手。'
    }
  ]);

  const missingSecond = {
    title: '桌上的红积木',
    body: '上午，你把红积木摆在桌子上。'
  };

  assert.throws(
    () => validateFamilyStory(payload, missingSecond),
    (err) => err?.diagnostic?.code === 'missing_main_content' && err?.diagnostic?.mainIndex === 2
  );

  const recovered = resolveFamilyStory(payload, missingSecond);
  assert.ok(recovered.body.includes('红积木'), 'recovered body should keep first main material');
  assert.ok(recovered.body.includes('翻看绘本'), 'recovered body should restore missing second main material');
  assert.ok(
    recovered.body.indexOf('红积木') < recovered.body.indexOf('翻看绘本'),
    'recovered main materials must preserve timeline order'
  );
  assert.deepEqual(validateFamilyStory(payload, recovered), recovered);
});

test('R88 质量门禁：漏掉含对白的第二条主线时，validate 报 quote_count，resolve 保留第一条改写并换行恢复第二条完整对白', () => {
  const payload = makePayload([
    {
      period: '上午',
      text: '上午，宝宝把红积木摆在桌子上。'
    },
    {
      period: '下午',
      text: '下午，妈妈问：“还玩吗？”宝宝指了指绘本。'
    }
  ]);

  const missingSecondWithQuote = {
    title: '桌上的红积木',
    body: '上午，你把红积木摆在桌子上。'
  };

  assert.throws(
    () => validateFamilyStory(payload, missingSecondWithQuote),
    (err) => err?.diagnostic?.code === 'quote_count'
  );

  const recovered = resolveFamilyStory(payload, missingSecondWithQuote);
  assert.equal(
    recovered.body,
    '上午，你把红积木摆在桌子上。\n下午，妈妈问：“还玩吗？”宝宝指了指绘本。'
  );
  assert.deepEqual(validateFamilyStory(payload, recovered), recovered);
});

test('R88 质量门禁：无对白感受、短随记、多片段、仅日常记录与合理人称动作改写', async () => {
  // 1. 无对白感受
  const feelingPayload = makePayload([
    {
      period: '下午',
      text: '下午，宝宝靠在我怀里慢慢安静下来，我觉得很安心。'
    }
  ]);
  const feelingStory = {
    title: '安静的下午',
    body: '下午，你靠在我怀里慢慢安静下来，我觉得很安心。'
  };
  assert.equal(validateFamilyStory(feelingPayload, feelingStory).body, feelingStory.body);

  // 2. 短随记
  const shortPayload = makePayload([
    {
      period: '上午',
      text: '上午，宝宝自己扶着沙发站了一会儿。'
    }
  ]);
  const shortStory = {
    title: '扶沙发站立',
    body: '上午，你自己扶着沙发站了一会儿。'
  };
  assert.equal(validateFamilyStory(shortPayload, shortStory).body, shortStory.body);

  // 3. 多个片段（按序通过，倒序拒绝）
  const multiPayload = makePayload([
    { period: '早上', text: '早上，宝宝在窗边看小鸟。' },
    { period: '上午', text: '上午，宝宝把积木摆在桌子上。' },
    { period: '下午', text: '下午，宝宝在客厅翻看绘本。' }
  ]);
  const multiValid = {
    title: '窗边的小鸟',
    body: '早上，你在窗边看小鸟。\n\n上午，你把积木摆在桌子上。\n\n下午，你在客厅翻看绘本。'
  };
  assert.equal(validateFamilyStory(multiPayload, multiValid).body, multiValid.body);

  const multiReversed = {
    title: '窗边的小鸟',
    body: '下午，你在客厅翻看绘本。\n\n上午，你把积木摆在桌子上。\n\n早上，你在窗边看小鸟。'
  };
  assert.throws(
    () => validateFamilyStory(multiPayload, multiReversed),
    (err) => err?.diagnostic?.code === 'segment_order' || err?.diagnostic?.code === 'period_order'
  );

  // 4. 仅日常记录（无生活随记，真实 payload 不外发具体奶量，8点属于上午）
  const repo = new MemoryRepository({
    babies: [{ id: 'baby-daily', name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) }],
    moments: [],
    dailyRecords: [
      {
        id: 'rec-milk-1',
        babyId: 'baby-daily',
        date: DAY,
        occurredAt: at(8, 0),
        type: 'milk',
        value: 160,
        unit: 'ml',
        createdAt: at(8, 0),
        updatedAt: at(8, 0)
      }
    ]
  });
  const dailyFacts = await buildDiaryFacts(repo, { babyId: 'baby-daily', date: DAY, now: new Date(at(21, 0)) });
  const dailyPayload = buildFamilyPayload(dailyFacts);
  assert.equal(dailyPayload.materials.length, 1);
  assert.notEqual(dailyPayload.materials[0].background, true);
  assert.equal(dailyPayload.materials[0].period, '上午');
  assert.ok(!dailyPayload.materials[0].text.includes('160'), '真实 payload 不应外发具体奶量');
  const dailyStory = {
    title: '上午喝奶',
    body: '上午，你喝了奶。'
  };
  assert.equal(validateFamilyStory(dailyPayload, dailyStory).body, dailyStory.body);
  assertDiagReject(
    dailyPayload,
    {
      title: '上午喝奶',
      body: '上午，你喝了160ml奶。'
    },
    'extra_number',
    '仅日常记录未外发具体奶量时新增160ml'
  );

  // 5. 合理人称与动作改写
  const rewritePayload = makePayload([
    {
      period: '上午',
      text: '宝宝今天学会了系鞋带，虽然还不熟练，最后冲着妈妈拍手。'
    }
  ]);
  const rewriteStory = {
    title: '学会系鞋带',
    body: '上午，你今天学会了系鞋带，虽然还不太熟练，最后冲着妈妈拍了拍手。'
  };
  assert.equal(validateFamilyStory(rewritePayload, rewriteStory).body, rewriteStory.body);
});

test('R88 质量门禁：奶量主线错序、背景奶量时段错位、否定反转、重复动作均严格拒绝', () => {
  // 两条纯奶主线互换触发 segment_order
  const milkOrderPayload = makePayload([
    { period: '早上', text: '早上喝了180ml奶。' },
    { period: '下午', text: '下午喝了120ml奶。' }
  ]);
  assertDiagReject(
    milkOrderPayload,
    {
      title: '今天的奶量',
      body: '早上喝了120ml奶。\n\n下午喝了180ml奶。'
    },
    'segment_order',
    '两条纯奶主线互换触发错序'
  );

  // 背景奶量真正时段错位触发 number_period_mismatch
  const milkPeriodPayload = makePayload([
    { period: '早上', text: '早上喝了180ml奶。', background: true },
    { period: '下午', text: '下午喝了120ml奶。', background: true },
    { period: '晚上', text: '晚上，你挥手。' }
  ]);
  assertDiagReject(
    milkPeriodPayload,
    {
      title: '晚上挥手',
      body: '早上喝了120ml奶。\n\n下午喝了180ml奶。\n\n晚上，你挥手。'
    },
    'number_period_mismatch',
    '背景奶量时段错位'
  );

  // 否定反转
  const negPayload = makePayload([
    { period: '上午', text: '上午，宝宝不肯吃青菜。' }
  ]);
  assertDiagReject(
    negPayload,
    {
      title: '吃青菜',
      body: '上午，你肯吃青菜。'
    },
    'missing_negation',
    '否定反转'
  );

  // 重复动作
  const repeatPayload = makePayload([
    { period: '上午', text: '上午，宝宝把积木递给妈妈。' }
  ]);
  assertDiagReject(
    repeatPayload,
    {
      title: '递积木',
      body: '上午，你把积木递给妈妈，接着你又把积木递给妈妈。'
    },
    'repeated_event',
    '重复动作'
  );
});

test('R88 质量门禁：正式 generateFamilyDiary -> handler 仅 mock 上游 -> 客户端验证，不重复请求、不泄漏原文', async () => {
  const repo = new MemoryRepository({
    babies: [{ id: 'baby-e2e', name: '小豆子', birthDate: '2025-06-01', createdAt: at(0), updatedAt: at(0) }],
    moments: [
      {
        id: 'mom-e2e-1',
        babyId: 'baby-e2e',
        date: DAY,
        occurredAt: at(10, 0),
        text: '上午，妈妈问：“月亮在哪儿呀？”宝宝指了指绘本。',
        category: 'memory',
        includeInDiary: true,
        private: false,
        createdAt: at(10, 0),
        updatedAt: at(10, 0)
      }
    ],
    dailyRecords: []
  });
  const facts = await buildDiaryFacts(repo, { babyId: 'baby-e2e', date: DAY, now: new Date(at(21, 0)) });
  const env = makeWorkerEnv();
  const config = { endpoint: ENDPOINT, token: TOKEN };

  // 1. 成功链路：外引号互换通过，且仅请求一次上游
  let okCalls = 0;
  let confirmCalls = 0;
  const okDraft = await generateFamilyDiary(facts, {
    config,
    confirm: () => {
      confirmCalls++;
      return true;
    },
    fetcher: async (url, init = {}) => {
      const req = new Request(url, {
        ...init,
        headers: {
          ...(init.headers || {}),
          Origin: ORIGIN,
          'CF-Connecting-IP': '192.0.2.10'
        }
      });
      return handler(req, env, {
        fetcher: async () => {
          okCalls++;
          return mockUpstreamResponse({
            title: '翻绘本找月亮',
            body: '上午，妈妈问：「月亮在哪儿呀？」你指了指绘本。'
          });
        }
      });
    }
  });
  assert.equal(confirmCalls, 1);
  assert.equal(okCalls, 1, '成功链路不得重复请求上游');
  assert.equal(okDraft.body, '上午，妈妈问：「月亮在哪儿呀？」你指了指绘本。');

  // 2. 拒绝链路：篡改对白被拒绝，不重复请求，错误信息不泄漏被拒正文原文
  let badCalls = 0;
  const leakedMarker = '被篡改的独特句子不应回传给客户端';
  await assert.rejects(
    () =>
      generateFamilyDiary(facts, {
        config,
        confirm: () => true,
        fetcher: async (url, init = {}) => {
          const req = new Request(url, {
            ...init,
            headers: {
              ...(init.headers || {}),
              Origin: ORIGIN,
              'CF-Connecting-IP': '192.0.2.11'
            }
          });
          return handler(req, env, {
            fetcher: async () => {
              badCalls++;
              return mockUpstreamResponse({
                title: '翻绘本找月亮',
                body: `上午，妈妈问：“${leakedMarker}”你指了指绘本。`
              });
            }
          });
        }
      }),
    (err) => {
      assert.ok(err instanceof Error);
      assert.ok(!String(err.message).includes(leakedMarker), '错误信息不得泄漏被拒正文原文');
      return true;
    }
  );
  assert.equal(badCalls, 1, '失败链路不得自动重试或重复请求上游');
});
