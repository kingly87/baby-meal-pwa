import { localDateKey } from '../../core/dates.js';
import { createDefaultTemplate } from '../schedule/template.js';
import { isValidAdCount } from '../records/records.js';
import { isMomentRecord } from '../moments/repository.js';

const STORES = [
  'dailyRecords', 'sleepSessions', 'weeklyMenus', 'growthMeasurements',
  'toothRecords', 'newFoodObservations', 'taskInstances', 'reminders', 'moments'
];

const clean = value => typeof value === 'string' ? value.trim() : '';
const number = value => Number.isFinite(value) && value >= 0;

function localDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const start = new Date(0);
  start.setFullYear(year, month - 1, day);
  start.setHours(0, 0, 0, 0);
  if (start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== day) return null;
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function occurrence(value) {
  if (localDay(value)) return { date: value, occurredAt: value, time: null };
  if (typeof value !== 'string') return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss, , zone, oh, om] = match;
  if (!localDay(`${y}-${m}-${d}`) || +hh > 23 || +mm > 59 || +ss > 59 ||
      (zone !== 'Z' && (+oh > 23 || +om > 59))) return null;
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return null;
  return { date: localDateKey(parsed), occurredAt: parsed.toISOString(), time: parsed.getTime() };
}

function noted(detail, note) {
  return clean(note) ? [detail, `备注：${clean(note)}`].filter(Boolean).join('；') : detail;
}

function autoCompletedFirstTask(task) {
  // V1 marks the first generated rule completed automatically, including a default 08:00 wake.
  // Equal initial timestamps do not demonstrate that the parents confirmed it.
  if (task.ruleIndex !== 0 && task.type !== 'wake') return false;
  const actual = occurrence(task.actualAt)?.time;
  return actual != null && ['createdAt', 'updatedAt', 'plannedAt']
    .every(key => occurrence(task[key])?.time === actual);
}


function chronological(a, b) {
  const aTime = occurrence(a.occurredAt)?.time ?? Infinity;
  const bTime = occurrence(b.occurredAt)?.time ?? Infinity;
  return (aTime === bTime ? 0 : aTime < bTime ? -1 : 1) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id);
}

function offsetDate(date, delta) {
  const value = localDay(date).start;
  value.setDate(value.getDate() + delta);
  return localDateKey(value);
}

function sleepEvidence(items, now) {
  const intervals = [];
  for (const row of items) {
    const start = occurrence(row.startAt)?.time;
    const recordedEnd = occurrence(row.endAt)?.time;
    if (start == null || start > now) continue;
    if (recordedEnd != null && recordedEnd <= start) continue;
    const completed = recordedEnd != null && recordedEnd <= now;
    const active = row.endAt == null || row.endAt === '';
    const end = completed ? recordedEnd : now;
    // Open, malformed or future-ending sessions contribute uncertainty when overlapping
    // a completed interval; they do not supply a fictional ending or duration.
    if (end < start || (end === start && !active)) continue;
    intervals.push({
      row, start, end, completed, active, overlap: false,
      duration: completed ? Math.round((end - start) / 60000) : null,
      private: Boolean(clean(row.note)) || row.private === true
    });
  }
  intervals.sort((a, b) => a.start - b.start || a.end - b.end || a.row.id.localeCompare(b.row.id));
  let latest = null;
  for (const item of intervals) {
    if (latest && item.start < latest.end) {
      item.overlap = true;
      latest.overlap = true;
    }
    if (!latest || item.end > latest.end) latest = item;
  }
  return intervals;
}

function firstMilkOn(items, date, now) {
  const candidates = [];
  for (const row of items) {
    if (row.type !== 'milk') continue;
    const at = occurrence(row.occurredAt);
    // A dated but non-timed record cannot be sorted before/after the precise records.
    // A malformed, undatable record is also ambiguous; never assume a later record is first.
    if (!at) {
      const prefix = typeof row.occurredAt === 'string' ? row.occurredAt.slice(0, 10) : '';
      if (!localDay(prefix) || prefix === date) return null;
      continue;
    }
    if (at.date !== date) continue;
    if (at.time == null) return null;
    if (at.time > now) continue;
    if (!number(row.value) || (clean(row.unit) && row.unit !== 'ml')) return null;
    candidates.push({ row, time: at.time });
  }
  candidates.sort((a, b) => a.time - b.time);
  if (!candidates.length || clean(candidates[0].row.note) || candidates[0].row.private === true) return null;
  // Identical timestamps or the same amount recorded within one minute may be duplicate entries.
  for (let i = 1; i < candidates.length; i++) {
    const left = candidates[i - 1], right = candidates[i];
    const distance = right.time - left.time;
    if (distance === 0 || (distance <= 60000 && left.row.value === right.row.value)) return null;
  }
  return candidates[0].row.value;
}

function nightSleepOn(items, intervals, date) {
  const candidates = [];
  for (const row of items) {
    if (row.type !== 'night' || !row.endAt) continue;
    const at = occurrence(row.endAt);
    if (!at) {
      const prefix = typeof row.endAt === 'string' ? row.endAt.slice(0, 10) : '';
      if (!localDay(prefix) || prefix === date) return null;
      continue;
    }
    if (at.date === date) candidates.push(row);
  }
  // Do not pick one of several segmented or duplicated night sessions.
  if (candidates.length !== 1) return null;
  const session = intervals.find(item => item.row.id === candidates[0].id);
  if (!session?.completed || session.overlap || session.private || session.duration < 1) return null;
  if (session.row.durationMinutes != null && session.row.durationMinutes !== session.duration) return null;
  return session.duration;
}

function sameLocalDate(time, date) {
  return localDateKey(new Date(time)) === date;
}

function makeStoryContext(data, entries, date, now) {
  const intervals = sleepEvidence(data.sleepSessions, now);
  const events = entries.filter(item => !item.private && item.kind !== 'sleep' && item.kind !== 'task');
  const seen = new Set(events.map(item => `${item.kind}:${item.id}`));
  function add(kind, id, time, label, detail) {
    if (!sameLocalDate(time, date) || time > now) return;
    const key = `${kind}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    events.push({ kind, id, occurredAt: new Date(time).toISOString(), label, detail, private: false });
  }
  for (const item of intervals) {
    // Overlap uncertainty and private notes remain visible in raw facts only.
    if ((!item.completed && !item.active) || item.overlap || item.private) continue;
    const type = item.row.type === 'night' ? '夜间睡眠' : item.row.type === 'nap' ? '小睡' : '睡眠';
    const id = `sleepSessions:${item.row.id}`;
    add('sleepStart', id, item.start, `开始${type}`, '实际记录的睡眠开始时间');
    if (!item.completed) continue;
    const minutes = item.duration ? `${item.duration} 分钟` : '不足 1 分钟';
    add('sleepEnd', id, item.end, `${type}结束，共 ${minutes}`,
      `已结束的睡眠记录（完整时长）；实际开始时间：${new Date(item.start).toISOString()}`);
  }

  // A task completion is only a fallback mark, never an independently confirmed milk,
  // meal, wake or sleep event. If a direct record is close to the task's marker, avoid
  // repeating it even when that source record is private and omitted from the story.
  const taskById = new Map(data.taskInstances.map(row => [`taskInstances:${row.id}`, row]));
  const usedTaskMarks = new Set();
  for (const item of entries.filter(entry => entry.kind === 'task' && !entry.private)) {
    const task = taskById.get(item.id);
    if (!task) continue;
    const taskTime = occurrence(item.occurredAt)?.time;
    if (taskTime == null) continue;
    const nearTask = time => Math.abs(time - taskTime) <= 90 * 60000;
    let hasDirect = false;
    if (task.type === 'milk' || task.type === 'meal') {
      hasDirect = entries.some(entry => {
        const time = occurrence(entry.occurredAt)?.time;
        return (entry.kind === task.type || (task.type === 'meal' && entry.kind === 'mealMoment')) && time != null && nearTask(time);
      });
    } else if (task.type === 'wake') {
      hasDirect = intervals.some(s => s.row.type === 'night' && s.completed && sameLocalDate(s.end, date));
    } else if (task.type === 'sleep') {
      const type = task.title.trim() === '夜间睡眠' ? 'night' : 'nap';
      hasDirect = intervals.some(s => s.row.type === type &&
        (sameLocalDate(s.start, date) || (type === 'nap' && s.completed && sameLocalDate(s.end, date))));
    }
    if (hasDirect) continue;
    const key = `${task.type}:${task.title.trim()}`;
    if (usedTaskMarks.has(key)) continue;
    usedTaskMarks.add(key);
    events.push(item);
  }
  events.sort(chronological);

  const comparisons = [];
  const yesterday = offsetDate(date, -1);
  const night = nightSleepOn(data.sleepSessions, intervals, date);
  const previousNight = nightSleepOn(data.sleepSessions, intervals, yesterday);
  if (night != null && previousNight != null) {
    comparisons.push({ kind: 'nightSleep', current: night, reference: previousNight, unit: 'min', referenceDate: yesterday });
  }
  const milk = firstMilkOn(data.dailyRecords, date, now);
  if (milk != null) {
    const lastMilk = firstMilkOn(data.dailyRecords, yesterday, now);
    if (lastMilk != null) comparisons.push({ kind: 'firstMilk', current: milk, reference: lastMilk, unit: 'ml', referenceDate: yesterday });
    const samples = Array.from({ length: 7 }, (_, index) => firstMilkOn(data.dailyRecords, offsetDate(date, -index - 1), now))
      .filter(value => value != null).sort((a, b) => a - b);
    if (samples.length >= 3) {
      const middle = Math.floor(samples.length / 2);
      const median = samples.length % 2 ? samples[middle] : samples[middle - 1] / 2 + samples[middle] / 2;
      comparisons.push({ kind: 'firstMilkRecent', current: milk, reference: median, unit: 'ml', sampleCount: samples.length });
    }
  }
  return { version: 1, events: events.map(event => ({ ...event })), comparisons };
}

/**
 * Read-only dated evidence for a journal. Precise local-day boundaries (including a
 * daylight-saving transition) follow the device's time zone, as in V1.
 * Date-only evidence keeps YYYY-MM-DD; it must not invent a time of day.
 */
export async function buildDiaryFacts(repository, { babyId, date, now = new Date() } = {}) {
  const day = localDay(date);
  const current = now instanceof Date ? now : new Date(now);
  if (!clean(babyId) || !day || !Number.isFinite(current.getTime())) throw new Error('日记日期或宝宝无效');
  const baby = await repository.get('babies', babyId);
  if (!baby || baby.id !== babyId) throw new Error('找不到宝宝');
  if (date > localDateKey(current)) throw new Error('不能为未来日期生成日记');
  const rows = await Promise.all(STORES.map(store => repository.list(store, { babyId })));
  const data = Object.fromEntries(STORES.map((store, index) => [
    store, rows[index].filter(item => item && clean(item.id) && item.babyId === babyId)
  ]));
  const entries = [];
  const seen = new Set();
  const currentTime = current.getTime();
  function add(kind, id, at, label, detail = '', privacy = false) {
    const item = occurrence(at);
    if (!item || item.date !== date || (item.time != null && item.time > currentTime) || !clean(label) || !clean(id)) return;
    const key = `${kind}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    entries.push({
      kind, id, occurredAt: item.occurredAt, label: clean(label),
      detail: clean(detail), private: Boolean(privacy)
    });
  }

  for (const item of data.dailyRecords) {
    if (!number(item.value)) continue;
    const kind = item.type === 'toilet' ? 'stool' : item.type;
    const labels = { milk: '喝奶', water: '喝水', stool: '便便', urine: '尿尿', ad: '维生素 AD' };
    if (!Object.hasOwn(labels, kind)) continue;
    const elimination = kind === 'stool' || kind === 'urine';
    const count=elimination||kind==='ad';
    const unit = count ? '次' : 'ml';
    if ((elimination && !Number.isInteger(item.value)) || (kind==='ad'&&(!isValidAdCount(item.value)||occurrence(item.occurredAt)?.time==null)) || (clean(item.unit) && item.unit !== unit)) continue;
    // Supplements, like elimination observations, remain private source evidence only.
    // They are never automatically included in storyContext or the AI projection.
    add(kind, `dailyRecords:${item.id}`, item.occurredAt, `${labels[kind]} ${item.value} ${unit}`,
      noted('', item.note), count || item.private === true || Boolean(clean(item.note)));
  }

  for (const item of data.sleepSessions) {
    const start = occurrence(item.startAt)?.time;
    const end = occurrence(item.endAt)?.time;
    // A running timer is not a finished sleep record, and a future end is not evidence.
    if (start == null || end == null || end <= start || end > currentTime) continue;
    const from = Math.max(start, day.start.getTime());
    const until = Math.min(end, day.end.getTime());
    if (until <= from) continue;
    const duration = Math.round((until - from) / 60000);
    const type = item.type === 'nap' ? '小睡' : item.type === 'night' ? '夜间睡眠' : '睡眠';
    const overlap = from !== start || until !== end;
    add('sleep', `sleepSessions:${item.id}`, new Date(from).toISOString(),
      `${type} ${duration ? `${duration} 分钟` : '不足 1 分钟'}`,
      noted(overlap ? '跨日睡眠，仅计算本日记录时长' : '已结束的睡眠记录', item.note), item.private === true || Boolean(clean(item.note)));
  }

  const mealSlots = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐' };
  for (const menu of data.weeklyMenus) {
    if (!Array.isArray(menu.days)) continue;
    for (const row of menu.days) {
      if (!Array.isArray(row?.meals)) continue;
      for (const meal of row.meals) {
        if (!meal || !clean(meal.id) || (meal.babyId && meal.babyId !== babyId)) continue;
        const id = `weeklyMenus:${menu.id}:${meal.id}`;
        const actual = meal.actualMeal;
        if (Object.hasOwn(meal, 'actualMeal')) {
          // A manually entered actual meal may occur on a different day from its planned slot.
          // If present but invalid, do not fall back to a potentially conflicting scheduled dish.
          if (!clean(actual?.name) || occurrence(actual?.occurredAt)?.time == null) continue;
          const label = `实际餐食记录：${clean(actual.name)}`;
          const amount = clean(actual.amount);
          const slot = Object.hasOwn(mealSlots, meal.mealType) ? mealSlots[meal.mealType] : '';
          const detail = [slot && `关联餐次：${slot}`, amount && `记录份量：${amount}`].filter(Boolean).join('；');
          add('meal', id, actual.occurredAt, label, noted(detail, actual.note), menu.private === true || row.private === true || meal.private === true || actual.private === true || Boolean(clean(actual.note)));
        } else if (meal.status === 'eaten' && clean(meal.name) && localDay(row.date)) {
          // A checked menu is useful evidence of a user's mark, but is not an actual-meal entry.
          add('meal', id, row.date, `菜单已标记吃过：${clean(meal.name)}`,
            '未记录实际用餐时间或份量', menu.private === true || row.private === true || meal.private === true);
        }
      }
    }
  }

  // Quick captured moments are confirmed records, never raw model suggestions.
  // Only a specific opt-in copies the text to the diary snapshot. The original
  // photograph, media identifiers, filenames and other capture metadata stay
  // behind the separate local media boundary. A private or unknown category
  // fails closed even if an imported row incorrectly sets the opt-in flag.
  for (const item of data.moments) {
    const at = occurrence(item.occurredAt), note = clean(item.text);
    if (!isMomentRecord(item) || item.includeInDiary !== true || item.private !== false ||
        !['memory', 'meal'].includes(item.category) || item.date !== date ||
        at?.time == null || at.time > currentTime || !note || note.length > 1000) continue;
    const meal = item.category === 'meal';
    // A moved backup retains its explicit business day; if the current time
    // zone maps its UTC stamp to another day we cannot recover the original
    // wall clock. Preserve the note on the original day without a guessed time.
    const diaryOccurrence = at.date === date ? item.occurredAt : date;
    add(meal ? 'mealMoment' : 'moment', 'moments:' + item.id, diaryOccurrence,
      meal ? '餐食随记' : '生活随记', note);
  }

  for (const item of data.growthMeasurements) {
    const parts = [
      number(item.weight) && `体重 ${item.weight} kg`,
      number(item.height) && `身高 ${item.height} cm`
    ].filter(Boolean);
    if (parts.length && localDay(item.date)) add('growth', `growthMeasurements:${item.id}`, item.date, parts.join('，'),
      noted('已记录的成长测量', item.note), item.private === true || Boolean(clean(item.note)));
  }
  for (const item of data.toothRecords) {
    if (!Number.isInteger(item.number) || item.number < 1 || !localDay(item.date)) continue;
    add('tooth', `toothRecords:${item.id}`, item.date, `记录第 ${item.number} 颗牙`,
      noted('', item.note), item.private === true || Boolean(clean(item.note)));
  }
  for (const item of data.newFoodObservations) {
    if (!clean(item.name)) continue;
    if (localDay(item.date)) add('new-food', `newFoodObservations:${item.id}`, item.date, `首次尝试：${clean(item.name)}`,
      noted('', item.note), item.private === true || Boolean(clean(item.note)));
    if (!Array.isArray(item.reactions)) continue;
    item.reactions.forEach((reaction, index) => {
      if (clean(reaction?.text) && localDay(reaction.date)) add('reaction', `newFoodObservations:${item.id}:reaction:${index}`,
        reaction.date, `食材观察：${clean(item.name)}`, clean(reaction.text), true);
    });
  }
  const routineRules = createDefaultTemplate(babyId).rules;
  for (const item of data.taskInstances) {
    if (item.status !== 'completed' || !clean(item.title) || occurrence(item.actualAt)?.time == null ||
        autoCompletedFirstTask(item)) continue;
    add('task', `taskInstances:${item.id}`, item.actualAt, `已完成事项：${clean(item.title)}`,
      '家长标记或作息联动完成，未推断其他生活细节',
      item.private === true || !routineRules.some(rule => rule.type === item.type && rule.title === clean(item.title)));
  }
  for (const item of data.reminders) {
    if (!clean(item.title) || occurrence(item.completedAt)?.time == null) continue;
    add('reminder', `reminders:${item.id}`, item.completedAt, `已完成提醒：${clean(item.title)}`,
      '仅记录已标记完成的提醒', true);
  }

  entries.sort((a, b) => {
    // Exact timestamps in local-day order; date-only facts follow them with stable tie-breaking.
    const aTime = occurrence(a.occurredAt)?.time ?? Infinity;
    const bTime = occurrence(b.occurredAt)?.time ?? Infinity;
    return (aTime === bTime ? 0 : aTime < bTime ? -1 : 1) || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id);
  });
  return { babyId, date, babyName: clean(baby.name), entries, storyContext: makeStoryContext(data, entries, date, currentTime) };
}
