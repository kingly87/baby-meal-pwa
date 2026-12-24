import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';

const date = '2026-07-20';
const at = (day, hour, minute = 0) => new Date(2026, 6, day, hour, minute).toISOString();
const now = at(23, 12);
const row = (id, data = {}) => ({ id, babyId: 'b1', ...data });
const repo = data => new MemoryRepository({
  babies: [{ id: 'b1', name: '小星' }, { id: 'b2', name: '另一个宝宝' }],
  ...data
});
const facts = repository => buildDiaryFacts(repository, { babyId: 'b1', date, now });

test('extracts dated, confirmed evidence and never mixes babies or dates', async () => {
  const repository = repo({
    dailyRecords: [
      row('milk', { type: 'milk', value: 120, unit: 'ml', occurredAt: at(20, 8) }),
      row('water', { type: 'water', value: 15, occurredAt: at(20, 9) }),
      row('stool', { type: 'stool', value: 1, unit: '次', occurredAt: at(20, 10), note: '观察备注' }),
      row('legacy', { type: 'toilet', value: 2, occurredAt: at(20, 11) }),
      row('urine', { type: 'urine', value: 2, unit: '次', occurredAt: at(20, 9, 30) }),
      row('other-date', { type: 'milk', value: 90, occurredAt: at(21, 8) }),
      row('other-baby', { babyId: 'b2', type: 'milk', value: 999, occurredAt: at(20, 8) }),
      row('malformed', { type: 'milk', value: 1, occurredAt: '2026-07-20T99:00:00Z' }),
      row('negative', { type: 'milk', value: -1, occurredAt: at(20, 8) })
    ],
    growthMeasurements: [
      row('g1', { date, weight: 8.4, height: 69 }),
      row('g2', { date: '2026-07-21', weight: 9 })
    ],
    toothRecords: [row('tooth', { date, number: 2 })],
    newFoodObservations: [
      row('food1', { date, name: '南瓜', reactions: [{ date, text: '观察结果' }] }),
      row('food2', { date: '2026-07-19', name: '胡萝卜', reactions: [{ date, text: '第二天观察' }] })
    ],
    reminders: [
      row('done', { dueDate: '2026-07-19', completedAt: at(20, 16), title: '体检提醒' }),
      row('pending', { dueDate: date, completedAt: null, title: '尚未完成' })
    ]
  });
  const snapshot = await facts(repository);
  assert.equal(snapshot.babyId, 'b1');
  assert.equal(snapshot.babyName, '小星');
  assert.equal(snapshot.date, date);
  assert.equal(snapshot.entries.length, 11);
  const entries = Object.fromEntries(snapshot.entries.map(entry => [entry.id, entry]));
  assert.match(entries['dailyRecords:milk'].label, /120 ml/);
  assert.equal(entries['dailyRecords:milk'].private, false);
  assert.equal(entries['dailyRecords:stool'].private, true);
  assert.equal(entries['dailyRecords:legacy'].kind, 'stool');
  assert.equal(entries['dailyRecords:urine'].private, true);
  assert.equal(entries['growthMeasurements:g1'].occurredAt, date);
  assert.match(entries['growthMeasurements:g1'].label, /8.4 kg.*69 cm/);
  assert.equal(entries['newFoodObservations:food2:reaction:0'].private, true);
  assert.equal(entries['reminders:done'].private, true);
  assert.ok(!entries['newFoodObservations:food2']);
  assert.ok(!entries['reminders:pending']);
  assert.ok(!entries['dailyRecords:other-baby']);
  assert.ok(!entries['dailyRecords:other-date']);
  assert.equal(snapshot.entries[0].id, 'dailyRecords:milk');
});

test('meals use actual date and name; only a manually checked menu can stand for a missing actual entry', async () => {
  const repository = repo({
    weeklyMenus: [row('menu1', {
      startDate: date, days: [
        { date, meals: [
          { id: 'm1', status: 'planned', name: '计划粥' },
          { id: 'm2', status: 'skipped', name: '没吃的饭' },
          { id: 'm3', status: 'eaten', name: '标记吃过的饭' },
          { id: 'm4', status: 'eaten', name: '计划鱼', actualMeal: { name: '米粥', occurredAt: at(21, 12) } },
          { id: 'm5', status: 'eaten', name: '不可信计划', actualMeal: { name: '坏时间', occurredAt: 'bad' } },
          { id: 'm6', status: 'eaten', name: '计划菜', mealType: 'lunch',
            actualMeal: { name: '南瓜蒸蛋', occurredAt: at(20, 12), amount: '半碗', note: '' } }
        ] },
        { date: '2026-07-21', meals: [
          { id: 'm7', status: 'planned', name: '未来计划', mealType: 'dinner',
            actualMeal: { name: '豆腐', occurredAt: at(20, 18), amount: '1块', note: '备注' } }
        ] }
      ]
    })]
  });
  const snapshot = await facts(repository);
  assert.deepEqual(snapshot.entries.map(entry => entry.id), [
    'weeklyMenus:menu1:m6', 'weeklyMenus:menu1:m7', 'weeklyMenus:menu1:m3'
  ]);
  assert.match(snapshot.entries[0].label, /南瓜蒸蛋/);
  assert.match(snapshot.entries[0].detail, /半碗/);
  assert.match(snapshot.entries[1].label, /豆腐/);
  assert.equal(snapshot.entries[1].private, true);
  assert.match(snapshot.entries[2].label, /菜单已标记吃过/);
  assert.equal(snapshot.entries[2].occurredAt, date);
  assert.ok(!snapshot.entries.some(entry => entry.label.includes('计划菜')));
});

test('sleep on adjacent days is clipped to the target local day, and active timers are excluded', async () => {
  const repository = repo({
    sleepSessions: [
      row('overnight', { type: 'night', startAt: at(19, 23), endAt: at(20, 7), durationMinutes: 480 }),
      row('nap', { type: 'nap', startAt: at(20, 12), endAt: at(20, 13, 30) }),
      row('night2', { type: 'night', startAt: at(20, 22), endAt: at(21, 6) }),
      row('running', { type: 'nap', startAt: at(20, 15), endAt: null }),
      row('bad', { type: 'nap', startAt: at(20, 10), endAt: at(20, 9) }),
      row('no-overlap', { type: 'night', startAt: at(19, 20), endAt: at(20, 0) })
    ]
  });
  const snapshot = await facts(repository);
  assert.deepEqual(snapshot.entries.map(entry => entry.id), [
    'sleepSessions:overnight', 'sleepSessions:nap', 'sleepSessions:night2'
  ]);
  assert.equal(snapshot.entries[0].occurredAt, at(20, 0));
  assert.match(snapshot.entries[0].label, /420 分钟/);
  assert.match(snapshot.entries[0].detail, /仅计算本日/);
  assert.match(snapshot.entries[1].label, /90 分钟/);
  assert.match(snapshot.entries[2].label, /120 分钟/);
});

test('schedule completion excludes untouched generated wake, pending, overdue, skipped and malformed tasks', async () => {
  const wake = at(20, 8);
  const repository = repo({
    taskInstances: [
      row('auto', { ruleIndex: 0, type: 'wake', title: '起床', status: 'completed',
        actualAt: wake, plannedAt: wake, createdAt: wake, updatedAt: wake, date }),
      row('confirmed', { ruleIndex: 1, type: 'milk', title: '喝奶事项', status: 'completed', actualAt: at(20, 9), date }),
      row('anchored-wake', { ruleIndex: 0, type: 'wake', title: '确认起床', status: 'completed',
        actualAt: at(20, 7), plannedAt: wake, createdAt: wake, updatedAt: at(20, 7), date }),
      ...['upcoming', 'overdue', 'skipped', 'adjusted'].map(status => row(status, { status, date, title: status, actualAt: at(20, 9) })),
      row('bad', { status: 'completed', title: '时间不明', actualAt: date }),
      row('prior-task', { status: 'completed', title: '补做昨日任务', actualAt: at(20, 10), date: '2026-07-19' })
    ]
  });
  const snapshot = await facts(repository);
  assert.deepEqual(snapshot.entries.map(entry => entry.id), [
    'taskInstances:anchored-wake', 'taskInstances:confirmed', 'taskInstances:prior-task'
  ]);
  assert.ok(snapshot.entries.every(entry => entry.label.startsWith('已完成事项：')));
});

test('no invented records; validates date, baby and future timestamps', async () => {
  assert.deepEqual((await facts(repo())).entries, []);
  await assert.rejects(buildDiaryFacts(repo(), { babyId: 'missing', date, now }), /找不到宝宝/);
  await assert.rejects(buildDiaryFacts(repo(), { babyId: 'b1', date: '2026-02-30', now }), /日记日期/);
  await assert.rejects(buildDiaryFacts(repo(), { babyId: 'b1', date: '2026-07-24', now }), /未来日期/);
  const repository = repo({ dailyRecords: [
    row('before', { type: 'milk', value: 100, occurredAt: at(20, 8) }),
    row('after', { type: 'milk', value: 50, occurredAt: at(20, 19) })
  ] });
  const snapshot = await buildDiaryFacts(repository, { babyId: 'b1', date, now: at(20, 12) });
  assert.deepEqual(snapshot.entries.map(entry => entry.id), ['dailyRecords:before']);
});

test('repository failures propagate instead of becoming fake empty days', async () => {
  const repository = repo();
  const list = repository.list.bind(repository);
  repository.list = async (...args) => {
    if (args[0] === 'dailyRecords') throw new Error('读取失败');
    return list(...args);
  };
  await assert.rejects(facts(repository), /读取失败/);
});


test('only default routine task type and title pairs can be shared by default', async () => {
  const repository = repo({
    taskInstances: [
      row('routine', { type: 'milk', title: '早间喝奶', status: 'completed', actualAt: at(20, 8), date }),
      row('private', { type: 'milk', title: '吃药', status: 'completed', actualAt: at(20, 9), date }),
      row('private2', { type: 'custom', title: '便便观察', status: 'completed', actualAt: at(20, 10), date }),
      row('mismatch', { type: 'custom', title: '早间喝奶', status: 'completed', actualAt: at(20, 11), date })
    ]
  });
  const snapshot = await facts(repository);
  assert.deepEqual(snapshot.entries.map(entry => [entry.id, entry.private]), [
    ['taskInstances:routine', false], ['taskInstances:private', true],
    ['taskInstances:private2', true], ['taskInstances:mismatch', true]
  ]);
});

test('storyContext tells actual clock-time chronology and complete night sleep without changing summaries', async () => {
  const repository = repo({
    sleepSessions: [
      row('prior-night', { type: 'night', startAt: at(18, 22, 57), endAt: at(19, 8, 37), durationMinutes: 580 }),
      row('tonight', { type: 'night', startAt: at(19, 22, 37), endAt: at(20, 8, 37), durationMinutes: 600 }),
      row('nap', { type: 'nap', startAt: at(20, 14, 51), endAt: at(20, 15, 30), durationMinutes: 39 })
    ],
    dailyRecords: [
      row('milk1', { type: 'milk', value: 180, occurredAt: at(20, 9, 12) }),
      row('milk2', { type: 'milk', value: 40, occurredAt: at(20, 17, 12) }),
      row('before1', { type: 'milk', value: 150, occurredAt: at(19, 8) }),
      row('before2', { type: 'milk', value: 160, occurredAt: at(18, 8) }),
      row('before3', { type: 'milk', value: 250, occurredAt: at(17, 8) }),
      row('outside', { type: 'milk', value: 1, occurredAt: at(12, 8) }),
      row('otherbaby', { babyId: 'b2', type: 'milk', value: 9000, occurredAt: at(16, 8) }),
      row('secret', { type: 'stool', value: 1, occurredAt: at(20, 11) })
    ],
    weeklyMenus: [row('week', { days: [{ date, meals: [
      { id: 'meal1', status: 'planned', name: '计划名字', actualMeal: { name: '番茄粥', occurredAt: at(20, 12, 30) } },
      { id: 'meal2', status: 'eaten', name: '勾选的晚餐' },
      { id: 'meal3', status: 'planned', name: '未吃的计划' }
    ] }] })],
    growthMeasurements: [row('measure', { date, weight: 9 })],
    taskInstances: [
      row('wake-task', { type: 'wake', status: 'completed', title: '起床', actualAt: at(20, 8, 40) }),
      row('milk-task', { type: 'milk', status: 'completed', title: '早间喝奶', actualAt: at(20, 9, 10) }),
      row('meal-task', { type: 'meal', status: 'completed', title: '下午辅食', actualAt: at(20, 12, 28) }),
      row('nap-task', { type: 'sleep', status: 'completed', title: '午觉', actualAt: at(20, 15, 40) }),
      row('bath-task', { type: 'bath', status: 'completed', title: '洗澡', actualAt: at(20, 18) }),
      row('private-task', { type: 'custom', status: 'completed', title: '吃药', actualAt: at(20, 8) })
    ]
  });
  const snapshot = await facts(repository);
  const context = snapshot.storyContext;
  assert.equal(context.version, 1);
  assert.match(snapshot.entries.find(e => e.id === 'sleepSessions:tonight').label, /517 分钟/);
  assert.deepEqual(context.events.map(e => [e.kind, e.id]), [
    ['sleepEnd', 'sleepSessions:tonight'],
    ['milk', 'dailyRecords:milk1'],
    ['meal', 'weeklyMenus:week:meal1'],
    ['sleepStart', 'sleepSessions:nap'],
    ['sleepEnd', 'sleepSessions:nap'],
    ['milk', 'dailyRecords:milk2'],
    ['task', 'taskInstances:bath-task'],
    ['growth', 'growthMeasurements:measure'],
    ['meal', 'weeklyMenus:week:meal2']
  ]);
  assert.equal(context.events[0].occurredAt, at(20, 8, 37));
  assert.equal(context.events[0].label, '夜间睡眠结束，共 600 分钟');
  assert.equal(context.events[3].label, '开始小睡');
  assert.equal(context.events[4].label, '小睡结束，共 39 分钟');
  assert.equal(context.events[8].occurredAt, date);
  assert.ok(context.events.every(e => !e.private));
  assert.deepEqual(context.comparisons, [
    { kind: 'nightSleep', current: 600, reference: 580, unit: 'min', referenceDate: '2026-07-19' },
    { kind: 'firstMilk', current: 180, reference: 150, unit: 'ml', referenceDate: '2026-07-19' },
    { kind: 'firstMilkRecent', current: 180, reference: 160, unit: 'ml', sampleCount: 3 }
  ]);
});

test('comparison never substitutes a later milk for a private, duplicate or date-only first record', async () => {
  const prior = [
    row('yesterday', { type: 'milk', value: 100, occurredAt: at(19, 8) }),
    row('earlier', { type: 'milk', value: 120, occurredAt: at(18, 8) }),
    row('earliest', { type: 'milk', value: 130, occurredAt: at(17, 8) }),
    row('later', { type: 'milk', value: 180, occurredAt: at(20, 9) })
  ];
  for (const invalid of [
    [row('private', { type: 'milk', value: 80, occurredAt: at(20, 6), note: '私密' })],
    [row('dup1', { type: 'milk', value: 80, occurredAt: at(20, 6) }),
      row('dup2', { type: 'milk', value: 80, occurredAt: at(20, 6) })],
    [row('untimed', { type: 'milk', value: 80, occurredAt: date })],
    [row('malformed', { type: 'milk', value: 80, occurredAt: '2026-07-20T99:00:00Z' })]
  ]) {
    const snapshot = await facts(repo({ dailyRecords: prior.concat(invalid) }));
    assert.deepEqual(snapshot.storyContext.comparisons, []);
  }
  const valid = await facts(repo({ dailyRecords: prior.concat([
    row('no-replace', { type: 'milk', value: 60, occurredAt: at(19, 7), note: '私密' })
  ]) }));
  assert.deepEqual(valid.storyContext.comparisons, []); // yesterday invalid, only two recent samples remain.
});

test('ambiguous overlapping, segmented, private or duration-conflicting nights are not compared', async () => {
  const base = [
    row('yesterday', { type: 'night', startAt: at(18, 23), endAt: at(19, 7), durationMinutes: 480 })
  ];
  const completed = row('today', { type: 'night', startAt: at(19, 22), endAt: at(20, 8), durationMinutes: 600 });
  for (const extra of [
    [completed, row('dup', { type: 'night', startAt: at(19, 22), endAt: at(20, 8) })],
    [completed, row('overlap', { type: 'nap', startAt: at(20, 7), endAt: at(20, 9) })],
    [completed, row('segment', { type: 'night', startAt: at(20, 9), endAt: at(20, 10) })],
    [{ ...completed, note: '私密' }],
    [{ ...completed, durationMinutes: 1 }],
    [{ ...completed, endAt: null }]
  ]) {
    const snapshot = await facts(repo({ sleepSessions: base.concat(extra) }));
    assert.deepEqual(snapshot.storyContext.comparisons, []);
  }
  const overlap = await facts(repo({ sleepSessions: base.concat([
    completed, row('overlap', { type: 'nap', startAt: at(20, 7), endAt: at(20, 9) })
  ]) }));
  assert.ok(!overlap.storyContext.events.some(e => e.kind.startsWith('sleep')));
});

test('story preserves independent task marks without pretending they are sleep or meals', async () => {
  const repository = repo({
    taskInstances: [
      row('nap', { type: 'sleep', title: '午觉', status: 'completed', actualAt: at(20, 14) }),
      row('nap-duplicate', { type: 'sleep', title: '午觉', status: 'completed', actualAt: at(20, 14, 1) }),
      row('pending', { type: 'milk', title: '早间喝奶', status: 'upcoming', actualAt: at(20, 8) }),
      row('future', { type: 'bath', title: '洗澡', status: 'completed', actualAt: at(20, 20) })
    ]
  });
  const result = await buildDiaryFacts(repository, { babyId: 'b1', date, now: at(20, 17) });
  assert.deepEqual(result.storyContext.events.map(e => [e.kind, e.label]), [['task', '已完成事项：午觉']]);
  assert.deepEqual(result.storyContext.comparisons, []);
});


test('explicit source privacy flags remain private even without notes, and a running sleep only contributes its real start', async () => {
  const repository = repo({
    sleepSessions: [
      row('private-sleep', { type: 'nap', startAt: at(20, 11), endAt: at(20, 12), private: true }),
      row('active', { type: 'night', startAt: at(20, 17), endAt: null }),
      row('future-end', { type: 'nap', startAt: at(20, 19), endAt: at(21, 19) })
    ],
    dailyRecords: [
      row('private-milk', { type: 'milk', value: 100, occurredAt: at(20, 9), private: true })
    ],
    growthMeasurements: [row('private-growth', { weight: 8, date, private: true })],
    newFoodObservations: [row('private-food', { name: '尝试', date, private: true })],
    weeklyMenus: [row('week', { days: [{ date, meals: [
      { id: 'private-actual', status: 'eaten', name: '计划', actualMeal: { name: '保密', occurredAt: at(20, 10), private: true } },
      { id: 'private-mark', status: 'eaten', name: '私密菜单', private: true }
    ] }] })],
    taskInstances: [row('private-task', { type: 'bath', title: '洗澡', status: 'completed', actualAt: at(20, 16), private: true })]
  });
  const result = await buildDiaryFacts(repository, { babyId: 'b1', date, now: at(20, 18) });
  assert.equal(result.entries.length, 7);
  assert.ok(result.entries.every(item => item.private));
  assert.deepEqual(result.storyContext.events.map(e => [e.kind, e.id, e.occurredAt]), [
    ['sleepStart', 'sleepSessions:active', at(20, 17)]
  ]);
  assert.deepEqual(result.storyContext.comparisons, []);
});
