/* R81 2026-12-30(4fdc881) 范围: src/ui/diary.js, src/features/diary/repository.js */
import { combineCuratedBody, verifyCuratedDraft } from './curated.js';
import { buildFamilyPayload } from './ai-client.js';
import { validateFamilyStory } from './family.js';

const STYLES = new Set(['parent', 'baby', 'storybook']);
const STORE = 'growthDiaries';
const isText = value => typeof value === 'string' && Boolean(value.trim());
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

export function isDiaryDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(0);
  parsed.setUTCFullYear(year, month - 1, day);
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === day;
}

function isTimestamp(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-](\d{2}):(\d{2}))$/.exec(value);
  return Boolean(match && isDiaryDate(match[1]) && Number(match[2]) < 24
    && Number(match[3]) < 60 && Number(match[4]) < 60
    && (match[5] === 'Z' || (Number(match[6]) < 24 && Number(match[7]) < 60))
    && Number.isFinite(Date.parse(value)));
}

export function diaryId(babyId, date) {
  if (!isText(babyId) || !isDiaryDate(date)) throw new Error('宝宝或日记日期无效');
  return `diary:${JSON.stringify([babyId, date])}`;
}

const STORY_KINDS = new Set(['milk', 'water', 'meal', 'growth', 'tooth', 'new-food', 'sleepStart', 'sleepEnd', 'task', 'moment', 'mealMoment']);
const ENTRY_KEYS = new Set(['kind', 'id', 'occurredAt', 'label', 'detail', 'private']);
const FACT_KEYS = new Set(['babyId', 'date', 'babyName', 'entries', 'storyContext']);
const RECORD_KEYS = new Set(['id', 'babyId', 'date', 'title', 'body', 'style', 'facts', 'curated', 'origin', 'createdAt', 'updatedAt']);
const ORIGINS = new Set(['family-ai', 'family-edited']);
const CURATED_KEYS = new Set(['version', 'mode', 'mainId', 'reflectionId', 'narrative', 'lockedBody', 'reflection']);
const CONTEXT_KEYS = new Set(['version', 'events', 'comparisons']);
const COMPARISON_KEYS = new Set(['kind', 'current', 'reference', 'unit', 'referenceDate', 'sampleCount']);
const COMPARISON_UNITS = new Map([['nightSleep', 'min'], ['firstMilk', 'ml'], ['firstMilkRecent', 'ml']]);
const hasOnlyKeys = (value, allowed) => Object.keys(value).every(key => allowed.has(key));
const nonNegative = value => Number.isFinite(value) && value >= 0;

function isEntry(entry) {
  return isObject(entry) && isText(entry.kind) && isText(entry.id)
    && (isTimestamp(entry.occurredAt) || isDiaryDate(entry.occurredAt))
    && isText(entry.label) && typeof entry.detail === 'string'
    && (!Object.hasOwn(entry, 'private') || typeof entry.private === 'boolean');
}

function onPlausibleDiaryDay(value, date) {
  if (isDiaryDate(value)) return value === date;
  // Facts use the device's local day but persist UTC timestamps. Permit any real-world
  // civil time zone (up to +14h or -12h) so moving a backup between zones is safe.
  if (!isTimestamp(value)) return false;
  const midnight = Date.parse(`${date}T00:00:00Z`);
  const instant = Date.parse(value);
  return instant >= midnight - 14 * 3600000 && instant < midnight + 36 * 3600000;
}

function previousDate(date) {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

function isComparison(comparison, date) {
  if (!isObject(comparison) || !hasOnlyKeys(comparison, COMPARISON_KEYS)
    || !COMPARISON_UNITS.has(comparison.kind) || COMPARISON_UNITS.get(comparison.kind) !== comparison.unit
    || !nonNegative(comparison.current) || !nonNegative(comparison.reference)) return false;
  if (comparison.kind === 'firstMilkRecent') {
    return !Object.hasOwn(comparison, 'referenceDate') && Number.isInteger(comparison.sampleCount)
      && comparison.sampleCount >= 3 && comparison.sampleCount <= 7;
  }
  return !Object.hasOwn(comparison, 'sampleCount') && isDiaryDate(comparison.referenceDate)
    && comparison.referenceDate === previousDate(date);
}

function isMomentEntry(entry) {
  if (!['moment', 'mealMoment'].includes(entry.kind)) return true;
  return entry.private === false && entry.id.startsWith('moments:') && entry.id.length > 8 &&
    (isTimestamp(entry.occurredAt) || isDiaryDate(entry.occurredAt)) && entry.label === (entry.kind === 'mealMoment' ? '餐食随记' : '生活随记') &&
    Boolean(entry.detail.trim()) && entry.detail.length <= 1000;
}
function isStoryContext(value, date) {
  if (!isObject(value) || !hasOnlyKeys(value, CONTEXT_KEYS) || value.version !== 1
    || !Array.isArray(value.events) || !Array.isArray(value.comparisons)) return false;
  const events = Array.from(value.events);
  const comparisons = Array.from(value.comparisons);
  return events.every(entry => isEntry(entry) && hasOnlyKeys(entry, ENTRY_KEYS) && STORY_KINDS.has(entry.kind)
      && entry.private !== true && isMomentEntry(entry) && onPlausibleDiaryDay(entry.occurredAt, date))
    && new Set(events.map(entry => JSON.stringify([entry.kind, entry.id]))).size === events.length
    && comparisons.every(comparison => isComparison(comparison, date))
    && new Set(comparisons.map(comparison => comparison.kind)).size === comparisons.length;
}

function isFacts(value, babyId, date) {
  return isObject(value) && value.babyId === babyId && value.date === date
    && isText(value.babyName) && Array.isArray(value.entries)
    && Array.from(value.entries).every(entry => isEntry(entry) && isMomentEntry(entry) &&
      (!['moment','mealMoment'].includes(entry.kind) || onPlausibleDiaryDay(entry.occurredAt, date)))
    && (!Object.hasOwn(value, 'storyContext') || (isStoryContext(value.storyContext, date)
      && !value.storyContext.events.some(event => value.entries.some(entry => entry.private === true && entry.id === event.id))
      && value.storyContext.events.filter(event => ['moment','mealMoment'].includes(event.kind)).every(event =>
        value.entries.some(entry => entry.kind === event.kind && entry.id === event.id && entry.private === false &&
          entry.occurredAt === event.occurredAt && entry.label === event.label && entry.detail === event.detail))));
}

function copyEntry(entry) {
  return { kind: entry.kind, id: entry.id, occurredAt: entry.occurredAt, label: entry.label, detail: entry.detail,
    ...(Object.hasOwn(entry, 'private') ? { private: entry.private } : {}) };
}

function copyStoryContext(context) {
  return { version: 1, events: context.events.map(copyEntry), comparisons: context.comparisons.map(comparison => ({
    kind: comparison.kind, current: comparison.current, reference: comparison.reference, unit: comparison.unit,
    ...(Object.hasOwn(comparison, 'referenceDate') ? { referenceDate: comparison.referenceDate } : {}),
    ...(Object.hasOwn(comparison, 'sampleCount') ? { sampleCount: comparison.sampleCount } : {})
  })) };
}

function isCuratedMeta(value, body) {
  if (!isObject(value) || !hasOnlyKeys(value, CURATED_KEYS)) return false;
  if (value.version !== 1 || !['local', 'ai'].includes(value.mode)) return false;
  if (value.mainId !== null && (!isText(value.mainId) || value.mainId.length > 200)) return false;
  if (value.reflectionId !== null && (!isText(value.reflectionId) || value.reflectionId.length > 80)) return false;
  if (!isText(value.lockedBody) || value.lockedBody.length > 3000) return false;
  if (typeof value.reflection !== 'string' || value.reflection.length > 300) return false;
  if (value.narrative !== undefined && (!value.narrative || typeof value.narrative !== 'object' || Array.isArray(value.narrative)
    || Object.keys(value.narrative).some(key => !['title', 'opening', 'morning', 'midday', 'evening', 'ending'].includes(key))
    || Object.keys(value.narrative).length !== 6
    || Object.values(value.narrative).some(text => typeof text !== 'string' || text.length > 220))) return false;
  return body === combineCuratedBody(value.lockedBody, value.reflection);
}

function copyCurated(value) {
  return {
    version: 1,
    mode: value.mode,
    mainId: value.mainId,
    reflectionId: value.reflectionId,
    ...(value.narrative ? { narrative: structuredClone(value.narrative) } : {}),
    lockedBody: value.lockedBody,
    reflection: typeof value.reflection === 'string' ? value.reflection.trim() : ''
  };
}

export function isDiaryRecord(record) {
  const baseValid = isObject(record) && isText(record.babyId) && isDiaryDate(record.date)
    && record.id === diaryId(record.babyId, record.date) && STYLES.has(record.style)
    && isText(record.title) && isText(record.body)
    && isFacts(record.facts, record.babyId, record.date)
    && (!Object.hasOwn(record.facts, 'storyContext') || (hasOnlyKeys(record, RECORD_KEYS)
      && hasOnlyKeys(record.facts, FACT_KEYS) && record.facts.entries.every(entry => hasOnlyKeys(entry, ENTRY_KEYS))))
    && isTimestamp(record.createdAt) && isTimestamp(record.updatedAt)
    && Date.parse(record.createdAt) <= Date.parse(record.updatedAt);
  if (!baseValid) return false;
  if (Object.hasOwn(record, 'origin') && (!ORIGINS.has(record.origin) || Object.hasOwn(record, 'curated'))) return false;
  if (!Object.hasOwn(record, 'curated')) return true;
  return isCuratedMeta(record.curated, record.body)
    && verifyCuratedDraft(record.facts, {
      style: record.style,
      title: record.title,
      body: record.body,
      curated: record.curated
    }, { allowLegacy: true });
}

function assertDiaryRecord(record, babyId, date) {
  if (!isDiaryRecord(record) || record.babyId !== babyId || record.date !== date) throw new Error('日记数据无效');
  return record;
}

export async function getDiary(repository, { babyId, date }) {
  const result = await repository.get(STORE, diaryId(babyId, date));
  return result === undefined ? undefined : assertDiaryRecord(result, babyId, date);
}

export async function listDiaries(repository, { babyId }) {
  if (!isText(babyId)) throw new Error('宝宝无效');
  const records = await repository.list(STORE, { babyId });
  return records.map(record => assertDiaryRecord(record, babyId, record.date)).sort((a, b) => b.date.localeCompare(a.date));
}

export async function saveDiary(repository, { babyId, date, title, body, style, facts, curated, origin },
  { now = () => new Date().toISOString() } = {}) {
  const id = diaryId(babyId, date);
  if (!isText(title) || !isText(body) || !STYLES.has(style) || !isFacts(facts, babyId, date)) throw new Error('日记内容无效');
  // Persist only known, serializable fields from the evidence snapshot, not UI state or services.
  const evidence = { babyId, date, babyName: facts.babyName, entries: facts.entries.map(copyEntry),
    ...(Object.hasOwn(facts, 'storyContext') ? { storyContext: copyStoryContext(facts.storyContext) } : {}) };
  let persistedCurated, persistedOrigin;
  if (origin !== undefined && origin !== null) {
    if (!ORIGINS.has(origin) || (curated !== undefined && curated !== null)) throw new Error('日记来源无效');
    if (origin === 'family-ai') {
      const check = validateFamilyStory(buildFamilyPayload(evidence, { style }), { title, body });
      if (check === false || (check && typeof check === 'object' && (check.ok === false || check.valid === false))) throw new Error(check.reason || check.error || 'AI 日记校验未通过');
    }
    persistedOrigin = origin;
  }
  if (curated !== undefined && curated !== null) {
    if (!isObject(curated)) throw new Error('日记内容无效');
    persistedCurated = copyCurated(curated);
    if (!isCuratedMeta(persistedCurated, body)) {
      throw new Error('日记内容无效');
    }
  }
  return repository.transaction(['babies', STORE], async tx => {
    if (!await tx.get('babies', babyId)) throw new Error('找不到日记所属宝宝');
    const previous = await tx.get(STORE, id);
    if (previous !== undefined) assertDiaryRecord(previous, babyId, date);
    if (persistedCurated && !verifyCuratedDraft(evidence, { style, title, body, curated: persistedCurated }, {
      allowLegacy: previous?.curated?.lockedBody === persistedCurated.lockedBody && previous.title === title
        && JSON.stringify(previous.curated.narrative) === JSON.stringify(persistedCurated.narrative)
    })) throw new Error('日记内容无效');
    const time = now();
    if (!isTimestamp(time)) throw new Error('日记保存时间无效');
    const updatedAt = previous && Date.parse(previous.updatedAt) > Date.parse(time) ? previous.updatedAt : time;
    const record = { id, babyId, date, title, body, style, facts: evidence,
      ...(persistedCurated ? { curated: persistedCurated } : {}),
      ...(persistedOrigin ? { origin: persistedOrigin } : {}),
      createdAt: previous?.createdAt ?? time, updatedAt };
    return tx.put(STORE, assertDiaryRecord(record, babyId, date));
  });
}

export async function deleteDiary(repository, { babyId, date }) {
  const id = diaryId(babyId, date);
  return repository.transaction([STORE], async tx => {
    const previous = await tx.get(STORE, id);
    if (previous === undefined) return false;
    assertDiaryRecord(previous, babyId, date);
    return tx.delete(STORE, id);
  });
}
