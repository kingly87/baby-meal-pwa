import { localDateKey } from '../../core/dates.js';
import { dateRange } from './daily-trends.js';

const RANGES = new Set([7, 14, 30]);
const FIELDS = ['wake', 'milk', 'meals', 'napStart', 'napEnd', 'nightStart'];
const MEAL_KINDS = new Set(['breakfast', 'lunch', 'dinner', 'snack', 'afternoon']);
const ISO_TIMESTAMP = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-](\d{2}):(\d{2}))$/;

function parseActualTime(value) {
  // Never convert a date-only value, invalid calendar day, or plan to a clock time.
  if (typeof value !== 'string') return null;
  const match = ISO_TIMESTAMP.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, fraction = '', zone, offsetHour, offsetMinute] = match;
  if (zone !== 'Z' && (+offsetHour > 23 || +offsetMinute > 59)) return null;
  const parts = [year, month, day, hour, minute, second].map(Number);
  const calendar = new Date(0);
  calendar.setUTCFullYear(parts[0], parts[1] - 1, parts[2]);
  calendar.setUTCHours(parts[3], parts[4], parts[5], Number(fraction.slice(0, 3).padEnd(3, '0')));
  if (calendar.getUTCFullYear() !== parts[0] || calendar.getUTCMonth() !== parts[1] - 1 ||
      calendar.getUTCDate() !== parts[2] || calendar.getUTCHours() !== parts[3] ||
      calendar.getUTCMinutes() !== parts[4] || calendar.getUTCSeconds() !== parts[5]) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? time : null;
}

function byBaby(items, babyId) {
  const seen = new Set();
  return (Array.isArray(items) ? items : []).filter(item => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || item.babyId !== babyId) return false;
    if (item.id == null || item.id === '') return true;
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

const pad = value => String(value).padStart(2, '0');

export function clockComparisonModel({
  babyId, records = [], sleeps = [], menus = [], moments = [], days = 7, endDate, now = new Date()
} = {}) {
  if (typeof babyId !== 'string' || !babyId.trim()) throw new Error('请选择宝宝');
  if (!RANGES.has(days)) throw new Error('作息范围只能是 7、14 或 30 天');
  const nowDate = new Date(now);
  const nowMs = nowDate.getTime();
  if (!Number.isFinite(nowMs)) throw new Error('当前时间无效');
  const today = localDateKey(nowDate);
  const requestedEnd = endDate ?? today;
  dateRange(requestedEnd, 1); // Validate even a future date before clamping to today.
  const lastDate = requestedEnd > today ? today : requestedEnd;
  const rows = dateRange(lastDate, days).map(date => ({
    date, wake: [], milk: [], meals: [], napStart: [], napEnd: [], nightStart: []
  }));
  const byDate = new Map(rows.map(row => [row.date, row]));

  function add(field, at, kind) {
    if (at == null || at > nowMs) return;
    const timestamp = new Date(at);
    const row = byDate.get(localDateKey(timestamp));
    if (!row) return;
    const event = {
      occurredAt: timestamp.toISOString(),
      time: pad(timestamp.getHours()) + ':' + pad(timestamp.getMinutes())
    };
    if (kind) event.kind = kind;
    row[field].push(event);
  }

  for (const record of byBaby(records, babyId)) {
    if (record.type === 'milk') add('milk', parseActualTime(record.occurredAt));
  }

  for (const session of byBaby(sleeps, babyId)) {
    if (!['night', 'nap'].includes(session.type)) continue;
    const start = parseActualTime(session.startAt);
    if (start == null || start > nowMs) continue;
    const active = session.endAt == null || session.endAt === '';
    const end = active ? null : parseActualTime(session.endAt);
    // Malformed or future-ending completed sessions are not reliable evidence.
    if (!active && (end == null || end <= start || end > nowMs)) continue;
    // Each boundary belongs to its actual local date; open sessions have no invented end.
    add(session.type === 'night' ? 'nightStart' : 'napStart', start);
    if (!active) add(session.type === 'night' ? 'wake' : 'napEnd', end);
  }

  for (const menu of byBaby(menus, babyId)) {
    if (!Array.isArray(menu.days)) continue;
    const mealsSeen = new Set();
    for (const day of menu.days) {
      if (!Array.isArray(day?.meals) || (day.babyId != null && day.babyId !== babyId)) continue;
      for (const meal of day.meals) {
        if (!meal || typeof meal !== 'object' || Array.isArray(meal) ||
          (meal.babyId != null && meal.babyId !== babyId)) continue;
        if (meal.id != null && meal.id !== '' && mealsSeen.has(meal.id)) continue;
        const actual = meal.actualMeal;
        if (!actual || typeof actual !== 'object' || Array.isArray(actual) ||
          typeof actual.name !== 'string' || !actual.name.trim() ||
          (actual.babyId != null && actual.babyId !== babyId)) continue;
        const at = parseActualTime(actual.occurredAt);
        if (at == null || at > nowMs) continue;
        if (meal.id != null && meal.id !== '') mealsSeen.add(meal.id);
        // Planned day/status/completion time is not actual eating.
        // Meal type is only a stored label, never inferred from time of day.
        const kind = MEAL_KINDS.has(meal.mealType) ? meal.mealType : 'other';
        add('meals', at, kind);
      }
    }
  }

  // Parent-confirmed standalone meals also have actual clock times, without a planned menu.
  for (const moment of byBaby(moments,babyId)) {
    if(moment.category!=='meal'||moment.private===true||typeof moment.text!=='string'||!moment.text.trim()) continue;
    const at=parseActualTime(moment.occurredAt);
    if(at==null||at>nowMs)continue;
    if(moment.date&&moment.date!==localDateKey(new Date(at)))continue; // Original civil date is authoritative; its local clock is unknown in a different zone.
    const row=byDate.get(localDateKey(new Date(at)));
    if(!row||row.meals.some(event=>event.time===pad(new Date(at).getHours())+':'+pad(new Date(at).getMinutes())))continue;
    add('meals',at,'other');
  }

  for (const row of rows) for (const field of FIELDS) {
    // Every distinct recorded event is visible in chronological order.
    row[field].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  }
  return { days, endDate: lastDate, today, rows };
}
