const STYLES = new Set(['parent', 'baby', 'storybook']);
const text = value => typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
const unique = values => [...new Set(values)].filter(Boolean);
const pad = n => String(n).padStart(2, '0');

function assertDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(date)) throw new TypeError('日记日期无效');
  const parsed = new Date(date + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) throw new TypeError('日记日期无效');
}
function yesterday(date) {
  const day = new Date(date + 'T00:00:00.000Z');
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}
const localDate = time => String(time.getFullYear()).padStart(4, '0') + '-' + pad(time.getMonth() + 1) + '-' + pad(time.getDate());

function timestamp(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-](\d{2}):(\d{2}))$/u.exec(value);
  if (!match || +match[2] > 23 || +match[3] > 59 || +match[4] > 59
      || (match[5] !== 'Z' && (+match[6] > 23 || +match[7] > 59))) return null;
  try { assertDate(match[1]); } catch { return null; }
  const time = new Date(value);
  return Number.isFinite(time.getTime()) ? time : null;
}
function timeOf(value, date) {
  if (!value || value === date) return null;
  const time = timestamp(value);
  return time && localDate(time) === date ? time : undefined;
}
function exactSleepStart(detail, end, minutes) {
  const value = /(?:^|；)实际开始时间：([^；]+)$/u.exec(detail)?.[1];
  const start = timestamp(value);
  return start && start < end && Math.round((end - start) / 60000) === minutes ? start : null;
}
function period(time) {
  const hour = time.getHours();
  if (hour < 5) return '凌晨';
  if (hour < 11) return '早上';
  if (hour < 13) return '中午';
  if (hour < 18) return '下午';
  if (hour < 22) return '晚上';
  return '夜里';
}
function clock(time, withPeriod = true) {
  const hour = time.getHours(), minute = time.getMinutes();
  const hourText = String(hour > 12 ? hour - 12 : hour);
  const minuteText = minute === 0 ? '' : minute === 30 ? '半' : minute + '分';
  return (withPeriod ? period(time) : '') + hourText + '点' + minuteText;
}
function duration(minutes) {
  if (minutes === 0) return '不到一分钟';
  if (minutes < 60) return minutes + '分钟';
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return rest ? hours + '小时' + rest + '分钟' : hours + '个小时';
}
function joinWords(values) {
  if (values.length < 2) return values[0] || '';
  return values.slice(0, -1).join('、') + '和' + values.at(-1);
}

function measuredAmount(label, detail, action) {
  const match = new RegExp('^' + action + ' (\\d+(?:\\.\\d+)?) ml$', 'u').exec(label)
    || (label === action ? /^(\d+(?:\.\d+)?) ml$/u.exec(detail) : null);
  const amount = match ? Number(match[1]) : NaN;
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}
function sleepMinutes(value) {
  if (value === '不足 1 分钟') return 0;
  const minutes = /^\d+ 分钟$/u.test(value) ? Number.parseInt(value, 10) : NaN;
  return Number.isSafeInteger(minutes) && minutes > 0 ? minutes : null;
}

/** Read only precise, known evidence shapes; no fall-through of arbitrary text. */
function storyEvents(facts, context) {
  const source = context ? context.events : facts.entries;
  const seen = new Set(), events = [];
  const privateKeys = new Set(facts.entries.filter(entry => entry?.private && text(entry.id)).map(entry => entry.kind + ':' + entry.id));
  for (const entry of source) {
    if (!entry || typeof entry !== 'object' || entry.private) continue;
    const kind = entry.kind, label = text(entry.label), detail = text(entry.detail);
    const id = text(entry.id);
    if (id && (privateKeys.has(kind + ':' + id)
        || ((kind === 'sleepStart' || kind === 'sleepEnd') && privateKeys.has('sleep:' + id)))) continue;
    if (id && seen.has(kind + ':' + id)) continue;
    const time = timeOf(entry.occurredAt, facts.date);
    if (time === undefined) continue;
    let event = null;
    if (kind === 'milk' || kind === 'water') {
      const amount = measuredAmount(label, detail, kind === 'milk' ? '喝奶' : '喝水');
      if (amount != null) event = { kind, amount, time };
    } else if (context && kind === 'sleepStart' && time) {
      const match = /^开始(夜间睡眠|小睡|睡眠)$/u.exec(label);
      if (match) event = { kind, sleepType: match[1], time };
    } else if (context && kind === 'sleepEnd' && time) {
      const match = /^(夜间睡眠|小睡|睡眠)结束，共 (\d+ 分钟|不足 1 分钟)$/u.exec(label);
      const minutes = match ? sleepMinutes(match[2]) : null;
      if (minutes != null) event = { kind, sleepType: match[1], minutes, time, start: exactSleepStart(detail, time, minutes) };
    } else if (!context && kind === 'sleep') {
      // V1 / earlier V2 entries are day slices, not a full session and not
      // an observed wake/start time. Never assign the sliced time as a wake.
      const match = /^(夜间睡眠|小睡|睡眠) (\d+ 分钟|不足 1 分钟)$/u.exec(label)
        || (/^(夜间睡眠|小睡|睡眠)$/u.test(label) && /^(\d+ 分钟|不足 1 分钟)$/u.test(detail)
          ? [null, label, detail] : null);
      const minutes = match ? sleepMinutes(match[2]) : null;
      if (minutes != null) event = { kind: 'legacySleep', sleepType: match[1], minutes, time: null };
    } else if (kind === 'meal') {
      const actual = /^(?:实际餐食记录|记录餐食)：(.+)$/u.exec(label);
      const checked = /^菜单已标记吃过：(.+)$/u.exec(label);
      if (actual) {
        const portion = /(?:^|；)记录份量：([^；]+)/u.exec(detail)?.[1] || '';
        const slot = /(?:^|；)关联餐次：(早餐|午餐|晚餐)(?:；|$)/u.exec(detail)?.[1] || '';
        // Amount is entered by the parent, not an independent ingestion claim.
        event = { kind, food: actual[1], portion, slot, time };
      } else if (checked) {
        event = { kind: 'checkedMeal', food: checked[1], time: null };
      }
    } else if ((kind === 'moment' || kind === 'mealMoment') && (time || entry.occurredAt === facts.date) && context &&
               entry.private === false && id.startsWith('moments:') && detail && detail.length <= 1000 &&
               label === (kind === 'mealMoment' ? '餐食随记' : '生活随记') &&
               facts.entries.some(row => row?.kind === kind && row.id === id && row.private === false &&
                 row.occurredAt === entry.occurredAt && row.label === entry.label && row.detail === entry.detail)) {
      // Keep a parent's description as confirmed text, not an inferred action,
      // amount, diagnosis or claim that food pictured was actually eaten.
      event = { kind, note: detail, time };
    } else if (kind === 'new-food') {
      const match = /^首次尝试：(.+)$/u.exec(label);
      if (match) event = { kind, food: match[1], time };
    } else if (kind === 'tooth') {
      const match = /^记录第 (\d+) 颗牙$/u.exec(label);
      if (match && Number.isSafeInteger(Number(match[1])) && Number(match[1]) > 0) event = { kind, number: Number(match[1]), time };
    } else if (context && kind === 'task' && time) {
      const taskName = /^已完成事项：(起床|早间喝奶|午后喝奶|上午辅食|下午辅食|午觉|夜间睡眠|洗澡)$/u.exec(label)?.[1];
      if (taskName) event = { kind, taskName, time };
    } else if (kind === 'growth') {
      const values = [];
      for (const part of label.split('，')) {
        const match = /^(体重|身高) (\d+(?:\.\d+)?) (kg|cm)$/u.exec(part);
        if (match && Number.isFinite(Number(match[2])) && ((match[1] === '体重' && match[3] === 'kg') || (match[1] === '身高' && match[3] === 'cm'))) {
          values.push(match[1] + match[2] + (match[3] === 'kg' ? '公斤' : '厘米'));
        }
      }
      if (values.length) event = { kind, values, time };
    }
    // Only contextualized fallback marks can be narrated; they always remain
    // task checkmarks, not biological or independently confirmed events.
    if (event) {
      if (id) seen.add(kind + ':' + id);
      events.push({ ...event, id, order: events.length });
    }
  }

  // Duplicate/overlapping sleep intervals are not independent evidence.
  // Do not narrate these as separate sleeps; retain a gentle note elsewhere.
  const ends = events.filter(event => event.kind === 'sleepEnd');
  const conflicting = new Set();
  for (let i = 0; i < ends.length; i++) {
    const a = ends[i];
    const aEnd = a.time.getTime(), aStart = a.start?.getTime() ?? (aEnd - Math.max(1, a.minutes) * 60000);
    for (let j = i + 1; j < ends.length; j++) {
      const b = ends[j];
      const bEnd = b.time.getTime(), bStart = b.start?.getTime() ?? (bEnd - Math.max(1, b.minutes) * 60000);
      if (Math.max(aStart, bStart) < Math.min(aEnd, bEnd)) {
        conflicting.add(a); conflicting.add(b);
      }
    }
  }
  const conflictIds = new Set([...conflicting].map(event => event.id).filter(Boolean));
  const actualMeals = events.filter(event => event.kind === 'meal');
  const mealNotes = events.filter(event => event.kind === 'mealMoment');
  const normalizeMeal = value => text(value).normalize('NFKC');
  // A matching standalone note and actual-meal row can document the same dish.
  // Only suppress the weaker duplicate if the complete text and nearby time
  // match; never guess that two different descriptions are the same event.
  const duplicateMealNote = event => event.kind === 'mealMoment' && actualMeals.some(meal =>
    meal.time && event.time && Math.abs(meal.time - event.time) <= 15 * 60000 &&
    normalizeMeal(meal.food) === normalizeMeal(event.note));
  const actualFoods = new Set(actualMeals.map(event => event.food));
  const momentFoods = new Set(mealNotes.map(event => normalizeMeal(event.note)));
  function duplicatesDirectEvent(task) {
    if (task.kind !== 'task') return false;
    const near = event => event.time && Math.abs(event.time - task.time) <= 90 * 60000;
    if (task.taskName === '起床') return ends.some(event => event.sleepType === '夜间睡眠');
    if (task.taskName === '午觉' || task.taskName === '夜间睡眠') {
      const type = task.taskName === '午觉' ? '小睡' : '夜间睡眠';
      return events.some(event => (event.kind === 'sleepStart' || event.kind === 'sleepEnd') && event.sleepType === type);
    }
    if (task.taskName.endsWith('喝奶')) return events.some(event => event.kind === 'milk' && near(event));
    if (task.taskName.endsWith('辅食')) return events.some(event => (event.kind === 'meal' || event.kind === 'mealMoment') && near(event));
    return false;
  }
  const chosen = events.filter(event => !conflicting.has(event)
    && !(event.kind === 'sleepStart' && conflictIds.has(event.id))
    && !(event.kind === 'checkedMeal' && (actualFoods.has(event.food) || momentFoods.has(normalizeMeal(event.food))))
    && !duplicateMealNote(event)
    && !duplicatesDirectEvent(event));
  chosen.sort((a, b) => {
    if (!a.time && !b.time) return a.order - b.order;
    if (!a.time) return 1;
    if (!b.time) return -1;
    return a.time - b.time || a.order - b.order;
  });
  return { events: chosen, hasConflictingSleep: conflicting.size > 0 };
}

function validComparison(item, kind, unit, current, date) {
  if (!item || item.kind !== kind || item.unit !== unit || item.current !== current
      || !Number.isFinite(item.reference) || item.reference < 0 || current < 0) return false;
  if (kind === 'nightSleep') return current > 0 && item.reference > 0 && Number.isSafeInteger(item.reference)
    && item.referenceDate === yesterday(date);
  if (kind === 'firstMilk') return item.referenceDate === yesterday(date);
  return Number.isSafeInteger(item.sampleCount) && item.sampleCount >= 3 && item.sampleCount <= 7;
}
function chooseComparison(items, kind, unit, current, date) {
  const matches = items.filter(item => validComparison(item, kind, unit, current, date));
  return matches.length === 1 ? matches[0] : null;
}

function nightComparison(item) {
  if (!item) return '';
  const diff = item.current - item.reference;
  if (!diff) return '和昨天结束的那一觉一样长。';
  const change = (diff > 0 ? '多了' : '少了') + duration(Math.abs(diff));
  return Math.abs(diff) <= 30 ? '和昨天结束的那一觉很接近，只' + change + '。' : '比昨天结束的那一觉' + change + '。';
}
function milkComparison(item) {
  if (!item) return '';
  const diff = item.delta;
  const recent = item.kind === 'firstMilkRecent';
  const rounded = value => {
    const n = Math.round(value * 10) / 10;
    return (Math.abs(value - n) > 1e-9 ? '约' : '') + String(n);
  };
  const near = recent ? '过去7天中有首笔奶量记录的' + item.sampleCount + '天，中间水平是' + rounded(item.reference) + '毫升。' :
    '昨天的首笔奶量是' + rounded(item.reference) + '毫升。';
  if (!diff) return near + '今天这一笔也是这个量。';
  const direction = diff > 0 ? '多了' : '少了';
  const amount = Math.abs(diff);
  return near + '今天这一笔' + direction + (amount < 0.1 ? '不到0.1' : rounded(amount)) + '毫升。';
}
function rawComparisonsFor(events, comparisons, date, hasConflictingSleep, facts) {
  const result = new Map();
  const night = events.filter(event => event.kind === 'sleepEnd' && event.sleepType === '夜间睡眠');
  if (!hasConflictingSleep && night.length === 1) {
    const compared = chooseComparison(comparisons, 'nightSleep', 'min', night[0].minutes, date);
    if (compared) result.set(night[0], compared);
  }
  const milk = events.filter(event => event.kind === 'milk');
  const first = milk[0];
  const privateEarlier = first && facts.entries.some(entry => {
    if (entry?.kind !== 'milk' || !entry.private) return false;
    const time = timeOf(entry.occurredAt, date);
    return !time || time <= first.time;
  });
  if (first?.time && !privateEarlier && milk.every(event => event.time)
      && milk.filter(event => event.time.getTime() === first.time.getTime()).length === 1
      && !milk.some((event, index) => index > 0 && event.time - milk[index - 1].time <= 60000
          && event.amount === milk[index - 1].amount)) {
    const previous = chooseComparison(comparisons, 'firstMilk', 'ml', first.amount, date);
    const recent = chooseComparison(comparisons, 'firstMilkRecent', 'ml', first.amount, date);
    // Missing history permits a fallback. Ambiguous history cannot justify a comparison.
    const selected = recent || previous;
    const ambiguous = ['firstMilk', 'firstMilkRecent'].some(kind =>
      comparisons.filter(item => item?.kind === kind).length > 1);
    if (selected && !ambiguous) {
      result.set(first, { ...selected, delta: selected.current - selected.reference });
    }
  }
  return result;
}
function comparisonFor(events, comparisons, date, hasConflictingSleep, facts) {
  const raw = rawComparisonsFor(events, comparisons, date, hasConflictingSleep, facts);
  const result = new Map();
  for (const [event, item] of raw.entries()) {
    result.set(event, item.kind === 'nightSleep' ? nightComparison(item) : milkComparison(item));
  }
  return result;
}

export function extractDiaryEvidence(facts) {
  if (!facts || typeof facts !== 'object' || !Array.isArray(facts.entries)) throw new TypeError('日记事实无效');
  assertDate(facts.date);
  const context = facts.storyContext?.version === 1 && Array.isArray(facts.storyContext.events) ? facts.storyContext : null;
  const comparisons = Array.isArray(context?.comparisons) ? context.comparisons : [];
  const { events, hasConflictingSleep } = storyEvents(facts, context);
  const verifiedComparisons = rawComparisonsFor(events, comparisons, facts.date, hasConflictingSleep, facts);
  return {
    date: facts.date,
    name: text(facts.babyName) || '宝宝',
    events,
    hasConflictingSleep,
    verifiedComparisons
  };
}

function questionTargets(events) {
  const meal = events.find(event => event.kind === 'meal');
  const wake = events.filter(event => event.kind === 'sleepEnd' && event.sleepType === '小睡').at(-1)
    || events.filter(event => event.kind === 'sleepEnd' && event.sleepType === '夜间睡眠').at(-1);
  return new Set([meal, wake].filter(Boolean));
}
function question(event, style, name) {
  if (event.kind === 'meal') return {
    parent: '这道' + event.food + '，合不合小家伙的胃口呢？',
    baby: '这道' + event.food + '是不是合我的口味呢？',
    storybook: '这一道菜，合不合小主人公的胃口呀？'
  }[style];
  return {
    parent: '这一觉过后，' + name + '有没有在床上玩一小会儿呢？',
    baby: '这一觉过后，我有没有在床上玩一会儿呀？',
    storybook: '这一觉过后，小主人公有没有在床上玩一会儿呢？'
  }[style];
}
function spokenPrefix(event, previous, firstInParagraph) {
  if (!event.time) return '';
  if (firstInParagraph || !previous?.time || period(event.time) !== period(previous.time)) return clock(event.time) + '，';
  const sameSleep = event.kind === 'sleepEnd' && previous.kind === 'sleepStart' && event.id && event.id === previous.id;
  if (event.time.getTime() === previous.time.getTime()) return '同一会儿，';
  return (sameSleep ? '等到' : '到了') + clock(event.time, false) + '，';
}
function sentence(event, when, style, name, firstMilk) {
  const { kind } = event;
  if (kind === 'sleepEnd') {
    const length = duration(event.minutes);
    if (event.sleepType === '夜间睡眠') {
      // A sleep timer ending is not an independent observation of rising.
      // If available, the true recorded start (never a reverse calculation)
      // can add context to the actual end.
      const priorDay = event.start && localDate(event.start) !== localDate(event.time);
      const wasYesterday = priorDay && localDate(event.start) === yesterday(localDate(event.time));
      const onset = wasYesterday ? (event.start.getHours() >= 18 ? '昨晚' + clock(event.start, false) : '昨天' + clock(event.start)) : '';
      const span = onset ? '从' + onset + '开始，到这会儿一共' : '这一觉前后有';
      return when + {
        parent: name + '夜里的这一觉记到这里。' + span + length + '的睡眠。',
        baby: '我的夜里这一觉记到这里。' + (onset ? '从' + onset + '开始，我一共睡了' : '我这一觉睡了') + length + '。',
        storybook: name + '夜间的睡眠小记画上句号。' + span + length + '的睡眠。'
      }[style];
    }
    return when + {
      parent: (when.startsWith('等到') ? '' : name + '的') + event.sleepType + '结束了，这一觉有' + length + '。',
      baby: '我的' + event.sleepType + '结束了，这一觉睡了' + length + '。',
      storybook: '故事翻到了' + event.sleepType + '结束的时候，这一觉有' + length + '。'
    }[style];
  }
  if (kind === 'sleepStart') return when + {
    parent: name + '开始' + event.sleepType + '。',
    baby: '我开始' + event.sleepType + '。',
    storybook: name + '开始了' + event.sleepType + '，书页暂时停在这里。'
  }[style];
  if (kind === 'milk' || kind === 'water') {
    const what = kind === 'milk' ? '奶量' : '喝水量';
    const first = kind === 'milk' && event === firstMilk;
    return when + {
      parent: (first ? '今天的首笔' + what + '是' : '这一笔' + what + '写着') + event.amount + '毫升。',
      baby: '我的' + (first ? '首笔' : '这笔') + what + '写着' + event.amount + '毫升。',
      storybook: '成长的小书添了' + (first ? '首笔' : '一笔') + what + '，写着' + event.amount + '毫升。'
    }[style];
  }
  if (kind === 'meal') {
    // Meal slot is the linked label, not a guessed eating time.
    const slot = event.slot && event.time && (
      (event.slot === '早餐' && event.time.getHours() < 11)
      || (event.slot === '午餐' && event.time.getHours() >= 11 && event.time.getHours() < 14)
      || (event.slot === '晚餐' && event.time.getHours() >= 17 && event.time.getHours() < 22)
    ) ? event.slot : '餐食';
    const portion = event.portion ? '，份量写着' + event.portion : '';
    return when + {
      parent: '这次' + slot + '是' + event.food + portion + '。',
      baby: '我的' + slot + '里有' + event.food + portion + '。',
      storybook: slot + '这一笔写的是' + event.food + portion + '。'
    }[style];
  }
  if (kind === 'moment' || kind === 'mealMoment') {
    const label = kind === 'mealMoment' ? '餐食' : '生活';
    // Quoting the confirmed note avoids changing person, action, or quantity
    // when the note describes a scene rather than a complete observed event.
    return when + {
      parent: '还有一段' + label + '小记想留给你：“' + event.note + '”。',
      baby: '今天的' + label + '小记写着：“' + event.note + '”。',
      storybook: '书页旁记下这段' + label + '小事：“' + event.note + '”。'
    }[style];
  }
  if (kind === 'task') return when + {
    parent: '作息表上的“' + event.taskName + '”一项勾了完成。',
    baby: '我的作息表上，“' + event.taskName + '”一项勾了完成。',
    storybook: '小作息表的“' + event.taskName + '”一栏添上一个完成的勾。'
  }[style];
  if (kind === 'checkedMeal') return {
    parent: '餐单上还勾选了' + event.food + '。',
    baby: '我的餐单上还勾选了' + event.food + '。',
    storybook: '餐单的一角还勾着' + event.food + '。'
  }[style];
  if (kind === 'new-food') return when + {
    parent: '还有个值得留念的第一次：尝试了' + event.food + '。',
    baby: '今天我第一次尝试' + event.food + '。',
    storybook: '成长故事里添了个小小的第一次：尝试' + event.food + '。'
  }[style];
  if (kind === 'tooth') return when + {
    parent: '成长册里还记下了第' + event.number + '颗牙。',
    baby: '我的成长册里记下了第' + event.number + '颗牙。',
    storybook: '书页旁添了一笔：第' + event.number + '颗牙。'
  }[style];
  if (kind === 'growth') return when + {
    parent: '这一天也留下了成长的小数字：' + joinWords(event.values) + '。',
    baby: '我的成长页上还写着' + joinWords(event.values) + '。',
    storybook: '翻开成长的另一角，上面写着' + joinWords(event.values) + '。'
  }[style];
  return '';
}
function legacySleepText(events, style) {
  const bits = [];
  for (const type of ['夜间睡眠','小睡','睡眠']) {
    const group = events.filter(event => event.kind === 'legacySleep' && event.sleepType === type);
    // Multiple day slices may overlap. Never state a total or a wake time.
    if (group.length === 1) bits.push(duration(group[0].minutes) + '的' + type);
    else if (group.length > 1) bits.push('几段' + type + '的小记');
  }
  if (!bits.length) return '';
  return {
    parent: '只看这一天，还有' + joinWords(bits) + '。',
    baby: '只看我的这一天，还有' + joinWords(bits) + '。',
    storybook: '这一页也收进当天' + joinWords(bits) + '。'
  }[style];
}

function titleFor(events, style, name) {
  const food = events.find(event => event.kind === 'meal' || event.kind === 'new-food')?.food;
  const wake = events.find(event => event.kind === 'sleepEnd' && event.sleepType === '夜间睡眠');
  if (wake) {
    const first = events.find(event => event.time);
    return {
      parent: '从' + clock(first.time) + '讲起：' + name + '的一天',
      baby: first === wake ? '我的一天，从这一觉讲起' : '我的一天，从' + clock(first.time) + '讲起',
      storybook: clock(first.time) + '，成长的故事翻开一页'
    }[style];
  }
  if (food && [...food].length <= 14) return {
    parent: food + '与今天的小日子', baby: '我的' + food + '小记', storybook: food + '的故事书页'
  }[style];
  if (events.length) return { parent: name + '的生活小记', baby: '我的日常一页', storybook: '成长故事的一页' }[style];
  return { parent: '留给未来的一页', baby: '等我写下这一天', storybook: '等待落笔的书页' }[style];
}

function writeStory(events, comparisons, hasConflictingSleep, style, name, date, facts) {
  const timed = events.filter(event => event.time);
  const untimed = events.filter(event => !event.time);
  const selectedQuestions = questionTargets(events);
  const comparison = comparisonFor(events, comparisons, date, hasConflictingSleep, facts);
  // Only a trusted comparison confirms the chronological first milk marker.
  // A private/undated/zero/duplicate entry must not promote a later one.
  const firstMilk = events.find(event => event.kind === 'milk' && comparison.has(event));
  const groups = [];
  let paragraph = [], previous = null;
  for (const event of timed) {
    const nextPeriod = previous && period(event.time) !== period(previous.time);
    if (paragraph.length && (nextPeriod || paragraph.length >= 3)) {
      groups.push(paragraph.join('')); paragraph = [];
    }
    const prefix = spokenPrefix(event, previous, !paragraph.length);
    let line = sentence(event, prefix, style, name, firstMilk);
    if (!line) continue;
    line += comparison.get(event) || '';
    if (selectedQuestions.has(event)) line += question(event, style, name);
    paragraph.push(line);
    previous = event;
  }
  if (paragraph.length) groups.push(paragraph.join(''));

  const undated = [];
  const legacy = legacySleepText(untimed, style);
  if (legacy) undated.push(legacy);
  for (const event of untimed) {
    if (event.kind === 'legacySleep') continue;
    const value = sentence(event, '', style, name, null);
    if (value) undated.push(value + (selectedQuestions.has(event) ? question(event, style, name) : ''));
  }
  if (undated.length) {
    const lead = timed.length ? {
      parent: '没写下具体时刻的小事，也想留在这一页。',
      baby: '还有一些小事，没有记下具体时刻，也留给未来的我。',
      storybook: '书页的另一角，写着没留下具体时刻的小事。'
    }[style] : '';
    groups.push(lead + undated.join(''));
  }
  if (hasConflictingSleep) groups.push('这一天还留着时间重合的睡眠小记，等核对后再把那一段补进故事。');
  if (!groups.length) return '这一天暂时没有可写入日记的记录。你可以写下想记住的小事，让这页从你的文字开始。';
  // On sparse days offer one unobtrusive closing line. On fuller days the
  // questions and natural ending of the final event can stand on their own.
  if (!selectedQuestions.size && groups.length < 2) {
    const endings = {
      parent: ['把这些平常的小事留在成长册里，以后再翻看。','想把这样的小日子攒起来，慢慢装进成长册。'],
      baby: ['等我长大，再来翻看属于我的这一天。','给未来的我留一页，看看小时候的自己。'],
      storybook: ['把这一页轻轻合上，下一页留给新的故事。','把这一小段夹进书页，留给未来的小读者。']
    };
    groups.push(endings[style][Number(date.slice(-2)) % 2]);
  }
  return groups.join('\n\n');
}

/** Entirely local, deterministic, editable story. Neither source is mutated. */
export function generateDiaryDraft(facts, { style = 'parent' } = {}) {
  if (!facts || typeof facts !== 'object' || !Array.isArray(facts.entries)) throw new TypeError('日记事实无效');
  assertDate(facts.date);
  if (!STYLES.has(style)) throw new RangeError('未知日记风格');
  const context = facts.storyContext?.version === 1 && Array.isArray(facts.storyContext.events) ? facts.storyContext : null;
  const comparisons = Array.isArray(context?.comparisons) ? context.comparisons : [];
  const { events, hasConflictingSleep } = storyEvents(facts, context);
  const name = text(facts.babyName) || '宝宝';
  return { title: titleFor(events, style, name), body: writeStory(events, comparisons, hasConflictingSleep, style, name, facts.date, facts), style };
}

// AI receives only vetted public evidence, no identities, dates, health or notes.
export function buildAiDiaryPayload(facts, {style='parent'}={}) {
  if (!facts || !Array.isArray(facts.entries) || !STYLES.has(style)) throw new TypeError('日记数据无效');
  assertDate(facts.date);
  const context=facts.storyContext?.version===1&&Array.isArray(facts.storyContext.events)?facts.storyContext:null;
  const {events,hasConflictingSleep}=storyEvents(facts,context);
  const comparisons=comparisonFor(events,Array.isArray(context?.comparisons)?context.comparisons:[],facts.date,hasConflictingSleep,facts);
  const hhmm=t=>t?pad(t.getHours())+':'+pad(t.getMinutes()):'';
  const lines=[];
  for (const event of events) {
    const time=hhmm(event.time);let fact='';
    if(event.kind==='milk'||event.kind==='water') fact=(event.kind==='milk'?'喝奶':'喝水')+' '+event.amount+'ml';
    else if(event.kind==='sleepStart') fact='开始'+event.sleepType;
    else if(event.kind==='sleepEnd') {
      fact=event.sleepType+'结束，时长'+duration(event.minutes);
      if(event.start&&localDate(event.start)===yesterday(facts.date)) fact+='；昨天'+hhmm(event.start)+'开始';
    } else if(event.kind==='legacySleep') fact=event.sleepType+'记录时长'+duration(event.minutes)+'，没有可靠起止时间';
    else if(event.kind==='meal') {
      fact='实际餐食：'+(event.slot?event.slot+' ':'')+event.food.slice(0,100);
      if(event.portion&&/^\s*\d+(?:\.\d+)?\s*(?:g|ml|克|毫升|份|碗|勺)\s*$/iu.test(event.portion))fact+='，记录份量'+event.portion.trim();
    } else if(event.kind==='moment'||event.kind==='mealMoment') {
      // The gateway already validates 400 UTF-16 units per line. Keep the full
      // opted-in description (up to 1000 units) without splitting surrogate pairs.
      // Continuation lines deliberately have no invented timestamp.
      const label=event.kind==='mealMoment'?'餐食随记':'生活随记';
      let block='';
      const parts=[];
      for(const character of event.note){
        if(block.length+character.length>350){parts.push(block);block='';}
        block+=character;
      }
      if(block)parts.push(block);
      parts.forEach((part,index)=>lines.push((index===0&&time?time+' ':'')+label+(index===0?'（家长确认）：':'（续）：')+part));
      continue;
    } else if(event.kind==='task') fact='家长标记事项完成：'+event.taskName+'（仅为勾选，不代表实际摄入或睡眠）';
    else if(event.kind==='new-food') fact='首次尝试食物：'+event.food.slice(0,100);
    if(!fact)continue;
    if(comparisons.has(event))fact+='；'+comparisons.get(event);
    lines.push((time?time+' ':'')+fact);
  }
  if(!lines.length)throw new Error('暂无适合发送给 AI 的记录，可继续手写或使用本地模板。');
  if(lines.length>60||lines.join('\n').length>5000)throw new Error('当天记录过多，请使用本地模板或稍后再试。');
  return {style,lines};
}
