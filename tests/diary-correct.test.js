import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import { buildCuratedNarrativeRequest, generateCuratedDiaryDraft, buildDiaryRecordCard,
  verifyCuratedDraft, buildCuratedAiRequest } from '../src/features/diary/curated.js';
import { saveDiary } from '../src/features/diary/repository.js';
import { supportedTitle } from '../src/features/diary/prose-guard.js';

const date = '2026-12-24', babyId = 'synthetic';
async function sample(hour, amount = 160) {
  const repo = new MemoryRepository({ babies: [{ id: babyId, name: '合成' }],
    dailyRecords: [amount, 180, 180, 180].map((value, i) => ({
      id: 'milk' + i, babyId, type: 'milk', value, unit: 'ml',
      occurredAt: new Date(2026, 11, 24-i, hour, 5).toISOString()
    })) });
  const facts = await buildDiaryFacts(repo, { date, babyId, now: new Date(2026, 11, 25) });
  return { repo, facts };
}
function generate(facts, fields) {
  return buildCuratedNarrativeRequest(facts).resolveNarrative({
    mainId: 'none', title: '', opening: '', morning: '', midday: '', evening: '', ending: '', ...fields
  });
}

test('时间词必须对应真实时段，拒绝同一大段内的错位和新稿伪造', async () => {
  for (const [hour, field, wrong] of [[2,'morning','到了上午。'],[15,'midday','到了中午。'],[20,'evening','到了傍晚。']]) {
    const { repo, facts } = await sample(hour);
    const draft = generate(facts, { [field]: wrong });
    assert.equal(draft.curated.narrative[field], '');
    assert.ok(!draft.body.includes(wrong));
    const lockedBody = wrong + '\n' + draft.body;
    const old = { ...draft, body: lockedBody, curated: { ...draft.curated, lockedBody,
      narrative: { ...draft.curated.narrative, [field]: wrong } } };
    await assert.rejects(saveDiary(repo, { date, babyId, facts, ...old }), /日记内容无效/);
    assert.ok(verifyCuratedDraft(facts, old, { allowLegacy: true }));
  }
  const { facts } = await sample(8);
  assert.match(generate(facts, { morning: '到了早上。' }).body, /到了早上。/);
});

test('首顿奶与中位数的方向由同一份证据决定，冲突时不比较', async () => {
  for (const [value, direction, id] of [[160,'少','less'], [200,'多','more'], [180,'持平',null]]) {
    const { facts } = await sample(8, value);
    const draft = generate(facts, { morning: '上午那顿奶，比最近几天的第一顿奶多喝了一点。' });
    assert.match(draft.body, id ? new RegExp('比平时' + direction + '喝') : /差不多/);
    assert.ok(!draft.body.includes('最近几天的第一顿奶'));
    assert.ok(buildDiaryRecordCard(facts).comparisons[0].includes(id ? direction + ' 20 ml' : direction));
    const candidates = f => buildCuratedAiRequest(f).payload.reflectionCandidates.map(x=>x.id).filter(x=>x.startsWith('milk_'));
    assert.deepEqual(candidates(facts), id ? ['milk_' + id + '_guess'] : []);
    const list = facts.storyContext.comparisons;
    list.push({ ...list.find(x=>x.kind==='firstMilkRecent'), reference: 130 });
    assert.deepEqual(buildDiaryRecordCard(facts).comparisons, []);
    assert.deepEqual(candidates(facts), []);
    assert.doesNotMatch(generateCuratedDiaryDraft(facts).body, /多喝|少喝|差不多/);
  }
});

test('零毫升不能生成喝过奶的感想', async () => {
  const { facts } = await sample(8, 0);
  assert.doesNotMatch(generateCuratedDiaryDraft(facts).body, /少喝|多喝|喝了奶/);
  assert.throws(() => generateCuratedDiaryDraft(facts, { reflectionId: 'milk_less_guess' }));
});

test('不把称呼和感受拼成宝宝状态，保留家长感受和比喻', async () => {
  const { facts } = await sample(8);
  assert.throws(() => generate(facts, { ending: '是不是为了下午玩球才少喝奶呢？' }), /未授权事实/);
  for (const ending of ['宝宝，很开心。','小家伙、很期待。','晚安宝贝，很开心。','你专注的眼神。','你也乖乖喝完了。']) {
    assert.equal(generate(facts, { ending }).curated.narrative.ending, '', ending);
  }
  for (const ending of ['我真开心。','是不是跟周公学习去了？','晚安，小家伙。']) {
    assert.ok(generate(facts, { ending }).body.includes(ending));
  }
  assert.doesNotMatch(generateCuratedDiaryDraft(facts).body, /想换换节奏|想慢慢来/);
  assert.equal(supportedTitle('你会自己走路啦', '生活随记：还不能说，会自己走路了'), false);
  assert.equal(supportedTitle('你会自己走路啦', '生活随记：会自己走路了，一个人能走几米远了'), true);
});
