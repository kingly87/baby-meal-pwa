import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import { getDiary, listDiaries, saveDiary } from '../src/features/diary/repository.js';
import { createBackup, importBackup } from '../src/features/backup/backup.js';

const day = '2026-07-20';
const day2 = '2026-07-21';
const at = (hour, minute = 0, d = day) =>
  new Date(d + 'T' + String(hour).padStart(2, '0') + ':' + String(minute).padStart(2, '0') + ':00').toISOString();
const now = new Date(at(23, 30));
const now2 = new Date(at(23, 30, day2));
const row = (id, text, patch = {}) => ({
  id,
  babyId: 'b1',
  date: day,
  occurredAt: at(10),
  text,
  category: 'memory',
  includeInDiary: true,
  private: false,
  createdAt: at(22),
  updatedAt: at(22),
  ...patch
});
const seed = (extra = {}) =>
  new MemoryRepository({
    babies: [
      { id: 'b1', name: '保密姓名' },
      { id: 'b2', name: '另一个宝宝' }
    ],
    dailyRecords: [{ id: 'milk', babyId: 'b1', occurredAt: at(8), type: 'milk', value: 180, unit: 'ml' }],
    ...extra
  });

test('release: legacy diary, family-ai, family-edited round-trip with backup, list, snapshot, and origin validation', async () => {
  const repo = seed({
    moments: [
      row('m1', '你把两只鞋摆在门口', { date: day2, occurredAt: at(10, 0, day2), createdAt: at(22, 0, day2), updatedAt: at(22, 0, day2) }),
      row('m2', '你把两只鞋摆在门口', { babyId: 'b2', date: day, occurredAt: at(10, 0, day) })
    ]
  });

  const legacyRepo = globalThis.legacyDiaryRepo ?? { saveDiary };
  const legacyFacts = await buildDiaryFacts(repo, { babyId: 'b1', date: day, now });
  const legacySaved = await legacyRepo.saveDiary(repo, {
    babyId: 'b1',
    date: day,
    title: '喝奶的小日子',
    body: '上午喝了180ml奶。',
    style: 'parent',
    facts: legacyFacts
  });
  assert.equal(legacySaved.title, '喝奶的小日子');
  assert.ok(legacySaved.factsSnapshot || legacySaved.facts);

  const backup1 = await createBackup(repo);
  const restored1 = new MemoryRepository();
  await importBackup(restored1, JSON.stringify(backup1));
  const legacyAfterImport = await getDiary(restored1, { babyId: 'b1', date: day });
  assert.deepEqual(legacyAfterImport, legacySaved);

  const aiFacts = await buildDiaryFacts(restored1, { babyId: 'b1', date: day2, now: now2 });
  const aiSaved = await saveDiary(restored1, {
    babyId: 'b1',
    date: day2,
    title: '门口的两只鞋',
    body: '上午，你把两只鞋摆在门口。',
    style: 'parent',
    facts: aiFacts,
    origin: 'family-ai'
  });
  assert.equal(aiSaved.origin, 'family-ai');
  assert.equal((aiSaved.factsSnapshot || aiSaved.facts)?.date, day2);

  const editedFacts = await buildDiaryFacts(restored1, { babyId: 'b2', date: day, now });
  const editedSaved = await saveDiary(restored1, {
    babyId: 'b2',
    date: day,
    title: '门口的两只鞋',
    body: '上午，你把两只鞋摆在门口。妈妈记下了这一刻。',
    style: 'parent',
    facts: editedFacts,
    origin: 'family-edited'
  });
  assert.equal(editedSaved.origin, 'family-edited');

  const aiRead = await getDiary(restored1, { babyId: 'b1', date: day2 });
  assert.equal(aiRead?.title, '门口的两只鞋');
  assert.equal(aiRead?.body, '上午，你把两只鞋摆在门口。');
  assert.equal(aiRead?.origin, 'family-ai');

  const editedRead = await getDiary(restored1, { babyId: 'b2', date: day });
  assert.equal(editedRead?.origin, 'family-edited');

  const backup2 = await createBackup(restored1);
  const restored2 = new MemoryRepository();
  await importBackup(restored2, JSON.stringify(backup2));

  const b1List = await listDiaries(restored2, { babyId: 'b1' });
  const b2List = await listDiaries(restored2, { babyId: 'b2' });
  assert.equal(b1List.length, 2);
  assert.equal(b2List.length, 1);

  const aiAfterBackup = await getDiary(restored2, { babyId: 'b1', date: day2 });
  assert.deepEqual(aiAfterBackup, aiSaved);

  const editedAfterBackup = await getDiary(restored2, { babyId: 'b2', date: day });
  assert.deepEqual(editedAfterBackup, editedSaved);

  await assert.rejects(() =>
    saveDiary(restored2, {
      babyId: 'b1',
      date: day,
      title: '非法来源',
      body: '不应保存。',
      style: 'parent',
      facts: legacyFacts,
      origin: 'invalid-origin'
    })
  );
});
