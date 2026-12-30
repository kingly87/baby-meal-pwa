// 版本: R65 | 范围: tests/diary-story-quality.test.js（合成fixture、imports及五篇草稿校验测试）
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateCuratedDiaryDraft as gen,
  verifyCuratedDraft,
  buildDiaryRecordCard,
  buildCuratedNarrativeRequest,
} from '../src/features/diary/curated.js';

const times = ['07:20', '08:05', '12:15', '13:10', '14:25', '16:10', '18:40', '20:10', '21:15'];
const date = '2026-12-29';
const babyId = 'pear';
const at = (t) => new Date(`${date}T${t}:00`).toISOString();

const events = [
  ['sleepEnd', '夜间睡眠结束，共 600 分钟'],
  ['milk', '喝奶 160 ml'],
  ['meal', '实际餐食记录：番茄牛肉面', '关联餐次：午餐'],
  ['sleepStart', '开始小睡'],
  ['sleepEnd', '小睡结束，共 75 分钟', `实际开始时间：${at(times[3])}`],
  ['moment', '生活随记', '把红积木叠在黄积木上'],
  ['meal', '实际餐食记录：南瓜软饭', '关联餐次：晚餐'],
  ['milk', '喝奶 200 ml'],
  ['sleepStart', '开始夜间睡眠'],
].map(([kind, label, detail = ''], i) => ({
  id: kind === 'moment' ? 'moments:blocks' : `e${i === 4 ? 3 : i}`,
  kind,
  label,
  detail,
  occurredAt: at(times[i]),
  private: false,
}));

const facts = {
  babyId,
  date,
  babyName: '小梨',
  entries: events.filter((e) => !e.kind.startsWith('sleep')),
  storyContext: {
    version: 1,
    events,
    comparisons: [
      { kind: 'nightSleep', current: 600, reference: 560, referenceDate: '2026-12-28', unit: 'min' },
      { kind: 'firstMilkRecent', current: 160, reference: 180, sampleCount: 5, unit: 'ml' },
    ],
  },
};

const combos = [
  ['parent', 'sleep_more_zhougong'],
  ['baby', 'milk_less_guess'],
  ['storybook', 'sleep_more_dream'],
  ['parent', 'daily_quiet'],
  ['storybook', 'daily_warm'],
];

const drafts = combos.map(([style, reflectionId]) => gen(facts, { style, reflectionId }));

test('五篇草稿通过校验且符合先多睡后少喝与午餐午觉积木晚饭夜睡顺序', () => {
  assert.ok(buildDiaryRecordCard(facts));
  assert.ok(buildCuratedNarrativeRequest(facts));
  assert.equal(drafts.length, 5);
  const steps = [
    /多睡|更久|更长/,
    /少喝|少些|少一点/,
    /番茄牛肉面|午餐|午饭/,
    /小睡|午觉|午休/,
    /积木/,
    /南瓜软饭|晚餐|晚饭/,
    /夜睡|夜间|入睡|晚安/,
  ];
  for (const d of drafts) {
    const check = verifyCuratedDraft(facts, d);
    assert.equal(check?.ok ?? check, true);
    let pos = -1;
    for (const re of steps) {
      const idx = d.body.slice(pos + 1).search(re);
      assert.notEqual(idx, -1, `missing ${re}`);
      pos += 1 + idx;
    }
  }
});

// 版本：R65 | 范围：tests/diary-story-quality.test.js 五条故事质量断言

test('去人称及宝宝名小梨后五种文风lockedBody各异', () => {
  const normalized = drafts.map((d) =>
    d.curated.lockedBody.replace(/小梨|宝宝|我|你|他|她/g, '').replace(/\s+/g, '')
  );
  assert.equal(new Set(normalized).size, drafts.length);
});

test('正文与锁定句不含分号及“记下了一段小事”', () => {
  for (const d of drafts) {
    const text = `${d.title}\n${d.body}\n${d.curated.lockedBody}\n${d.curated.reflection}`;
    assert.doesNotMatch(text, /[;；]|记下了一段小事/);
  }
});

test('五种文风标题均包含红黄积木细节', () => {
  for (const d of drafts) {
    assert.match(d.title, /红.*黄.*积木|红黄积木/);
  }
});

test('“把红积木叠在黄积木上”独立成段且在午觉后晚餐前', () => {
  for (const d of drafts) {
    const paras = d.curated.lockedBody.split(/\n+/).map((p) => p.trim()).filter(Boolean);
    const napIdx = paras.findIndex((p) => /午觉|午睡/.test(p));
    const blockIdx = paras.findIndex((p) => p.includes('把红积木叠在黄积木上'));
    const dinnerIdx = paras.findIndex((p) => /晚餐|晚饭/.test(p));
    assert.ok(napIdx >= 0 && blockIdx > napIdx && dinnerIdx > blockIdx);
    assert.doesNotMatch(paras[blockIdx], /午觉|午睡|晚餐|晚饭/);
  }
});

test('不含奶量音乐或音符比喻', () => {
  for (const d of drafts) {
    const text = `${d.title}\n${d.body}\n${d.curated.lockedBody}\n${d.curated.reflection}`;
    assert.doesNotMatch(text, /音乐|音符|旋律|乐章|节拍/);
  }
});

test('同一篇 curated.lockedBody 不重复使用同一连接词', () => {
  const connectors = ['随后', '接着', '之后', '然后'];
  for (const draft of drafts) {
    const body = draft.curated.lockedBody;
    for (const word of connectors) {
      const count = body.split(word).length - 1;
      assert.ok(count < 2, `单篇重复使用连接词“${word}” ${count} 次`);
    }
  }
});

test('五篇草稿去掉人称连接词标点后开头段和末段各至少3种实质写法', () => {
  const normalize = (text) => text
    .replace(/我们|爸爸|妈妈|家长|宝宝|小家伙|小梨|自己|[我你他她它]/g, '')
    .replace(/随后|接着|之后|然后|于是|后来|最后/g, '')
    .replace(/[\s\p{P}\p{S}]/gu, '');
  const openings = new Set();
  const closings = new Set();
  for (const draft of drafts) {
    const paras = draft.curated.lockedBody.split(/\r?\n+/).map((p) => p.trim()).filter(Boolean);
    assert.ok(paras.length >= 2, '每篇应至少包含开头段与末段');
    openings.add(normalize(paras[0]));
    closings.add(normalize(paras[paras.length - 1]));
  }
  assert.ok(openings.size >= 3, `开头段实质写法不足3种，当前为 ${openings.size} 种`);
  assert.ok(closings.size >= 3, `末段实质写法不足3种，当前为 ${closings.size} 种`);
});

test('保证晚奶未丢、积木动作一次且不新增情绪和动机', () => {
  const forbidden = /开心|高兴|兴奋|愉快|难过|委屈|生气|烦躁|害怕|为了|想要|打算|故意|特意/;
  for (const draft of drafts) {
    const body = draft.curated.lockedBody;
    assert.match(body, /晚奶|睡前奶|晚上[^。\n]*奶|晚间[^。\n]*奶/, '缺少晚奶记录');
    const blockCount = (body.match(/把红积木叠在黄积木上/g) || []).length;
    assert.strictEqual(blockCount, 1, `积木动作应只出现1次，当前为 ${blockCount} 次`);
    assert.doesNotMatch(body, forbidden, '不得新增未记录的情绪或动机');
  }
});

// R67 | 范围：追加到 tests/diary-story-quality.test.js 的 node:test 用例（五类违规过滤、五种早感位置与事实多样性、篡改拦截）

// R68 TDD | scope: tests/diary-story-quality.test.js (replace first two R67 tests; keep 3rd tamper test)
test('R68: 仅突出积木，清空晨晚常规感想，留空不硬塞且逐一拦截五类违规', () => {
  const resolve = (midday) =>
    buildCuratedNarrativeRequest(facts, { style: 'parent' }).resolveNarrative({
      mainId: 'none',
      title: '',
      opening: '',
      morning: '我真开心。',
      midday,
      evening: '晚安，小家伙。',
      ending: '',
    });

  const emptyDraft = resolve('');
  assert.equal(verifyCuratedDraft(facts, emptyDraft), true);
  assert.ok(!emptyDraft.body.includes('我真开心。'));
  assert.ok(!emptyDraft.body.includes('晚安，小家伙。'));

  const violations = [
    '看着那抹红稳稳压在黄上。',
    '看着小梨专注的样子。',
    '她或许会问为什么？',
    '像积木一样稳稳当当。',
    '看着你叠积木的样子。',
  ];

  for (const bad of violations) {
    const draft = resolve(bad);
    assert.equal(verifyCuratedDraft(facts, draft), true);
    assert.ok(!draft.body.includes(bad));
    assert.ok(!draft.body.includes('我真开心。'));
    assert.ok(!draft.body.includes('晚安，小家伙。'));
  }
});

test('R68: 五条合法积木感想仅在积木后晚饭前出现一次，去感想后至少3种正文', () => {
  const asides = [
    '我偏爱这两种颜色，连顺序都舍不得忘。',
    '是不是我有点小题大做？',
    '真想把这一页留给长大后的你。',
    '像给这一天夹了一枚书签。',
    '我想记住这一刻。',
  ];
  const strippedBodies = new Set();

  for (const aside of asides) {
    const draft = buildCuratedNarrativeRequest(facts, { style: 'parent' }).resolveNarrative({
      mainId: 'none',
      title: '',
      opening: '',
      morning: '我真开心。',
      midday: aside,
      evening: '晚安，小家伙。',
      ending: '',
    });
    assert.equal(verifyCuratedDraft(facts, draft), true);
    assert.ok(!draft.body.includes('我真开心。'));
    assert.ok(!draft.body.includes('晚安，小家伙。'));
    assert.equal(draft.body.split(aside).length - 1, 1);

    const blockIdx = draft.body.indexOf('积木');
    const asideIdx = draft.body.indexOf(aside);
    const dinnerIdx = draft.body.indexOf('晚饭');
    assert.ok(blockIdx >= 0 && dinnerIdx > blockIdx);
    assert.ok(asideIdx > blockIdx && asideIdx < dinnerIdx);

    strippedBodies.add(draft.body.replace(aside, '').replace(/\s+/g, ' ').trim());
  }

  assert.ok(strippedBodies.size >= 3);
});

test('R68: moment改到上午10点时感想跟随事件不固定下午', () => {
  const updatedEvents = facts.entries
    .map((e) =>
      e.kind === 'moment'
        ? {
            ...e,
            occurredAt: at('10:00'),
            ...('time' in e ? { time: '10:00' } : {}),
          }
        : e,
    )
    .sort((a, b) => String(a.occurredAt).localeCompare(String(b.occurredAt)));
  const morningFacts = {
    ...facts,
    entries: updatedEvents,
    storyContext: { ...facts.storyContext, events: updatedEvents },
  };

  const aside = '我想记住这一刻。';
  const draft = buildCuratedNarrativeRequest(morningFacts, { style: 'parent' }).resolveNarrative({
    mainId: 'none',
    title: '',
    opening: '',
    morning: aside,
    midday: '像给这一天夹了一枚书签。',
    evening: '晚安，小家伙。',
    ending: '',
  });
  assert.equal(verifyCuratedDraft(morningFacts, draft), true);
  assert.equal(draft.body.split(aside).length - 1, 1);
  assert.ok(!draft.body.includes('像给这一天夹了一枚书签。'));
  assert.ok(!draft.body.includes('晚安，小家伙。'));

  const blockIdx = draft.body.indexOf('积木');
  const asideIdx = draft.body.indexOf(aside);
  const lunchIdx = Math.min(
    ...[draft.body.indexOf('午饭'), draft.body.indexOf('午餐'), draft.body.indexOf('午睡')].filter((i) => i >= 0),
  );
  assert.ok(blockIdx >= 0 && asideIdx > blockIdx && asideIdx < lunchIdx);
});

test('R68: 纯餐奶无主线日无强制感想', () => {
  const routineEvents = facts.entries.filter((e) => e.kind !== 'moment');
  const routineFacts = {
    ...facts,
    entries: routineEvents,
    storyContext: { ...facts.storyContext, events: routineEvents },
  };

  const draft = buildCuratedNarrativeRequest(routineFacts, { style: 'parent' }).resolveNarrative({
    mainId: 'none',
    title: '',
    opening: '',
    morning: '我真开心。',
    midday: '我想记住这一刻。',
    evening: '晚安，小家伙。',
    ending: '',
  });
  assert.equal(verifyCuratedDraft(routineFacts, draft), true);
  assert.ok(!draft.body.includes('我真开心。'));
  assert.ok(!draft.body.includes('我想记住这一刻。'));
  assert.ok(!draft.body.includes('晚安，小家伙。'));
});

test('R67: 篡改 midday 或同步篡改 body 与 lockedBody 为违规句时必须验不过', () => {
  const midday = '我偏爱这两种颜色，连顺序都舍不得忘。';
  const base = buildCuratedNarrativeRequest(facts, { style: 'parent' }).resolveNarrative({
    mainId: 'none',
    title: '',
    opening: '',
    morning: '我真开心。',
    midday,
    evening: '晚安，小家伙。',
    ending: '',
  });
  assert.ok(verifyCuratedDraft(facts, base));

  const tamperedMidday = {
    ...base,
    body: base.body.replace(midday, '她很专注。'),
    curated: {
      ...base.curated,
      narrative: {
        ...base.curated.narrative,
        midday: '她很专注。',
      },
    },
  };
  assert.equal(Boolean(verifyCuratedDraft(facts, tamperedMidday)), false);

  const tamperedSynced = {
    ...base,
    body: base.body.replace(midday, '她很专注。'),
    curated: {
      ...base.curated,
      lockedBody: base.curated.lockedBody.replace(midday, '她很专注。'),
      narrative: {
        ...base.curated.narrative,
        midday: '她很专注。',
      },
    },
  };
  assert.equal(Boolean(verifyCuratedDraft(facts, tamperedSynced)), false);
});

// R68 返修：追加至 tests/diary-story-quality.test.js，覆盖家长感想去重、主体/新增动作拦截、跨时段过滤与午后随手记落位
test('R68: parent midday reflection deduplicates action, rejects subject/action drift and wrong period', () => {
  const req = buildCuratedNarrativeRequest(facts, { style: 'parent' });
  const resolve = (midday, evening = '') =>
    req.resolveNarrative({ mainId: 'none', title: '', opening: '', morning: '', midday, evening, ending: '' });

  const dedupDraft = resolve('把红积木叠在黄积木上，我真喜欢这一红一黄。');
  assert.equal(dedupDraft.body.split('把红积木叠在黄积木上').length - 1, 1);
  assert.match(dedupDraft.body, /我真喜欢这一红一黄。/);
  assert.equal(verifyCuratedDraft(facts, dedupDraft), true);

  const subjectDrift = resolve('我把红积木叠在黄积木上，连顺序都舍不得忘。');
  assert.doesNotMatch(subjectDrift.body, /连顺序都舍不得忘/);
  assert.equal(verifyCuratedDraft(facts, subjectDrift), true);

  const extraAction = resolve('把红积木叠在黄积木上，又笑着拍了拍手，真让人开心。');
  assert.doesNotMatch(extraAction.body, /拍了拍手|真让人开心/);
  assert.equal(verifyCuratedDraft(facts, extraAction), true);

  const wrongPeriod = resolve('', '我还是想记住这点小事。');
  assert.doesNotMatch(wrongPeriod.body, /我还是想记住这点小事/);
  assert.equal(verifyCuratedDraft(facts, wrongPeriod), true);
});

test('R68: midday reflection for 12:35 moment sits between leaf moment and nap', () => {
  const nextFacts = structuredClone(facts);
  const patchMoment = (list) => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      if (item && (item.kind === 'moment' || item.type === 'moment')) {
        item.detail = '捡到一片叶子';
        item.occurredAt = at('12:35');
      }
    }
  };
  patchMoment(nextFacts.entries);
  patchMoment(nextFacts.storyContext?.events);

  const draft = buildCuratedNarrativeRequest(nextFacts, { style: 'parent' }).resolveNarrative({
    mainId: 'none',
    title: '',
    opening: '',
    morning: '',
    midday: '我想记住这一刻。',
    evening: '',
    ending: '',
  });
  const leafIdx = draft.body.indexOf('捡到一片叶子');
  const noteIdx = draft.body.indexOf('我想记住这一刻。');
  const napIdx = draft.body.indexOf('午觉') >= 0 ? draft.body.indexOf('午觉') : draft.body.indexOf('睡', leafIdx);
  assert.ok(leafIdx >= 0 && noteIdx > leafIdx && napIdx > noteIdx);
  assert.equal(verifyCuratedDraft(nextFacts, draft), true);
});
