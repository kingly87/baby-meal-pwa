import test from 'node:test';
import assert from 'node:assert/strict';
import { clockComparisonModel } from '../src/features/growth/clock-comparison.js';
import { clockComparisonView } from '../src/ui/clock-comparison.js';

const babyId = 'clock-fixture-a';
const other = 'clock-fixture-b';
// Actual timestamps from local calendar boundaries, independent of host timezone.
const at = (day, h, m = 0) => new Date(2026, 7, day, h, m, 0).toISOString();
const now = at(5, 21);
const times = (row, field) => row[field].map(item => item.time);
const record = (id, type, occurredAt, who = babyId) => ({ id, babyId: who, type, occurredAt, value: 120 });
const sleep = (id, type, startAt, endAt, who = babyId) => ({ id, babyId: who, type, startAt, endAt });
const actual = (id, mealType, occurredAt, extra = {}) => ({
  id, mealType, status: 'planned', actualMeal: { name: '合成餐食', occurredAt }, ...extra
});
const menu = (id, days, who = babyId) => ({ id, babyId: who, days });

test('overnight sleep and crossing nap attribute each actual boundary to its local date', () => {
  const model = clockComparisonModel({ babyId, now, sleeps: [
    sleep('night', 'night', at(3, 22, 15), at(4, 8, 30)),
    sleep('nap-cross', 'nap', at(4, 23, 55), at(5, 0, 12)),
    sleep('nap', 'nap', at(5, 13, 5), at(5, 15, 7)),
    sleep('open', 'night', at(5, 20, 18), null)
  ] });
  const [day3, day4, day5] = model.rows.slice(-3);
  assert.deepEqual(times(day3, 'nightStart'), ['22:15']);
  assert.deepEqual(times(day3, 'wake'), []);
  assert.deepEqual(times(day4, 'wake'), ['08:30']);
  assert.deepEqual(times(day4, 'napStart'), ['23:55']);
  assert.deepEqual(times(day4, 'napEnd'), []);
  assert.deepEqual(times(day5, 'napStart'), ['13:05']);
  assert.deepEqual(times(day5, 'napEnd'), ['00:12', '15:07']);
  assert.deepEqual(times(day5, 'nightStart'), ['20:18']);
  assert.deepEqual(times(day5, 'wake'), []);
});

test('actual milk and meal times stay chronological, ignore dates of plans and never infer a missing meal', () => {
  const model = clockComparisonModel({
    babyId, now,
    records: [
      record('m2', 'milk', at(5, 19)), record('m1', 'milk', at(5, 9, 7)),
      record('m1', 'milk', at(5, 9, 7)), record('w', 'water', at(5, 8)),
      record('future', 'milk', at(5, 22))
    ],
    menus: [menu('week', [{
      date: '2026-08-02', meals: [
        actual('l', 'lunch', at(5, 12, 16)), actual('d', 'dinner', at(5, 18, 3)),
        actual('extra', 'snack', at(5, 16, 12)), actual('unlabeled', undefined, at(4, 11, 50)),
        { id: 'plan-only', mealType: 'breakfast', status: 'eaten', plannedAt: at(5, 7), completedAt: at(5, 7, 5) }
      ]
    }])]
  });
  const [previous, today] = model.rows.slice(-2);
  assert.deepEqual(times(today, 'milk'), ['09:07', '19:00']);
  assert.deepEqual(today.meals.map(({ time, kind }) => [time, kind]), [['12:16', 'lunch'], ['16:12', 'snack'], ['18:03', 'dinner']]);
  assert.deepEqual(previous.meals.map(({ time, kind }) => [time, kind]), [['11:50', 'other']]);
  assert.deepEqual(model.rows.find(row => row.date === '2026-08-02').meals, []);
});

test('only selected baby and valid recorded times contribute; damaged/future sessions supply no false events', () => {
  const model = clockComparisonModel({
    babyId, now,
    records: [
      record('same', 'milk', at(5, 7), other), record('same', 'milk', at(5, 9)),
      record('date-only', 'milk', '2026-08-05'), record('invalid-calendar', 'milk', '2026-02-30T08:00:00Z'),
      record('bad-clock', 'milk', '2026-08-05T24:00:00Z'), record('bad-type', 'milk', null)
    ],
    sleeps: [
      sleep('wrong', 'night', at(4, 22), at(5, 6), other),
      sleep('wrong-order', 'night', at(5, 8), at(5, 7)), sleep('future-end', 'nap', at(5, 19), at(5, 22)),
      sleep('damaged', 'nap', at(5, 16), 'bad-date'), sleep('not-labeled', 'unknown', at(5, 14), at(5, 15))
    ],
    menus: [
      menu('wrong', [{ meals: [actual('wrong', 'lunch', at(5, 11))] }], other),
      menu('mine', [{ meals: [
        actual('foreign', 'lunch', at(5, 11), { babyId: other }),
        actual('foreign-inner', 'lunch', at(5, 11), { actualMeal: { babyId: other, name: '虚构', occurredAt: at(5, 11) } }),
        actual('bad-actual', 'lunch', '2026-08-05'),
        actual('bad-name', 'lunch', at(5, 12), { actualMeal: { name: '', occurredAt: at(5, 12) } })
      ] }])
    ],
    tasks: [{ babyId, type: 'wake', status: 'completed', actualAt: at(5, 7) }]
  });
  const today = model.rows.at(-1);
  assert.deepEqual(times(today, 'milk'), ['09:00']);
  for (const field of ['wake', 'meals', 'napStart', 'napEnd', 'nightStart']) assert.deepEqual(today[field], []);
});

test('ranges remain calendar days, cap future end dates, and do not substitute zero for empties', () => {
  for (const days of [7, 14, 30]) {
    const model = clockComparisonModel({ babyId, now, days, endDate: '2026-08-09' });
    assert.equal(model.days, days);
    assert.equal(model.rows.length, days);
    assert.equal(model.endDate, '2026-08-05');
    assert.equal(model.today, '2026-08-05');
    assert.ok(model.rows.every(row => Object.entries(row).filter(([name]) => name !== 'date').every(([, entries]) => entries.length === 0)));
  }
  assert.throws(() => clockComparisonModel({ babyId, now, days: 8 }), /7、14 或 30/);
  assert.throws(() => clockComparisonModel({ babyId, now, endDate: '2026-08-32' }), /日期无效/);
  assert.throws(() => clockComparisonModel({ now }), /请选择宝宝/);
});

test('UI exposes range controls, actual dates/times, missing and error states', () => {
  const model = clockComparisonModel({ babyId, now, days: 14, records: [record('m', 'milk', at(5, 8, 37))] });
  const html = clockComparisonView(model);
  assert.match(html, /id="clock-comparison"/);
  assert.match(html, /data-clock-days="14" aria-pressed="true"/);
  assert.match(html, /data-clock-days="7" aria-pressed="false"/);
  assert.match(html, /data-clock-date="2026-08-05"/);
  assert.match(html, /08:37/);
  assert.match(html, /aria-label="无实际记录">—/);
  assert.match(html, /跨日睡眠的开始和结束各归实际日期/);
  assert.match(html, /不使用计划或完成事项的时间/);
  assert.ok(html.indexOf('data-clock-date="2026-08-05"') < html.indexOf('data-clock-date="2026-08-04"'));
  assert.doesNotMatch(html, /NaN|undefined|<time[^>]*>00:00<\/time>/);
  const error = clockComparisonView(null, { error: '<读取失败>', days: 30 });
  assert.match(error, /id="clock-comparison"/);
  assert.match(error, /role="status">&lt;读取失败&gt;/);
  assert.match(error, /data-clock-days="30" aria-pressed="true"/);
  assert.doesNotMatch(error, /<table/);
});

test('confirmed standalone meals enter actual eating times without a planned menu or a duplicated same-minute time',()=>{
 const model=clockComparisonModel({babyId,now,menus:[menu('week',[{meals:[actual('l','lunch',at(5,12,16))]}])],moments:[
 {id:'d',babyId,category:'meal',text:'合成午餐',occurredAt:at(5,12,16)},
 {id:'n',babyId,category:'meal',text:'合成晚餐',occurredAt:at(5,18,4)},
 {id:'x',babyId:other,category:'meal',text:'其他宝宝',occurredAt:at(5,11)},
 {id:'p',babyId,category:'private',text:'私密',occurredAt:at(5,15)}
 ]});
 assert.deepEqual(times(model.rows.at(-1),'meals'),['12:16','18:04']);
});
