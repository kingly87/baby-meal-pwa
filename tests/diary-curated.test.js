import test from 'node:test';
import assert from 'node:assert/strict';
import { MemoryRepository } from '../src/db.js';
import { buildDiaryFacts } from '../src/features/diary/facts.js';
import {
  generateCuratedDiaryDraft,
  buildDiaryRecordCard,
  buildCuratedAiRequest,
  buildCuratedNarrativeRequest,
  combineCuratedBody,
  isMilestoneMoment
} from '../src/features/diary/curated.js';
import { generateCuratedAiDiary, generateAiDiary } from '../src/features/diary/ai-client.js';
import { getDiary, saveDiary } from '../src/features/diary/repository.js';
import { createDiarySession, createDiaryPanel, diaryView } from '../src/ui/diary.js';
import { handler, validatePayload } from '../server/diary/worker.js';
import { createBackup, restoreBackupIntoEmpty, importBackup } from '../src/features/backup/backup.js';

const day = '2026-12-24';
const yesterday = '2026-12-23';
const at = (d, hour, minute = 0) => new Date(`${d}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`).toISOString();
const now = new Date(at(day, 22, 30));
const styles = ['parent', 'baby', 'storybook'];
const origin = 'https://kingly87.github.io';
const config = { endpoint: 'https://worker.example/api/diary', token: 'fake-family-authorization-token' };
const env = {
  APP_ORIGINS: origin,
  DIARY_ACCESS_TOKEN: config.token,
  DASHSCOPE_API_KEY: 'synthetic-test-key',
  RATE_LIMIT_KEY_SECRET: 'fixture-only-rate-limit-hmac-secret-12345678',
  DIARY_POST_LIMITER: { limit: async () => ({ success: true }) },
  QUOTA: { idFromName: () => 1, get: () => ({ fetch: async () => new Response('{}', { status: 200 }) }) }
};

function makeWalkingDayRepo() {
  return new MemoryRepository({
    babies: [{ id: 'b1', name: '小团子', birthday: '2025-08-20' }, { id: 'b2', name: '另一个宝宝' }],
    sleepSessions: [
      { id: 'prev-night', babyId: 'b1', type: 'night', startAt: at('2026-12-22', 22, 30), endAt: at(yesterday, 7, 30), durationMinutes: 540 },
      { id: 'night', babyId: 'b1', type: 'night', startAt: at(yesterday, 22, 15), endAt: at(day, 8, 35), durationMinutes: 620 },
      { id: 'nap', babyId: 'b1', type: 'nap', startAt: at(day, 14, 10), endAt: at(day, 15, 25), durationMinutes: 75 }
    ],
    dailyRecords: [
      { id: 'm-prev1', babyId: 'b1', type: 'milk', value: 180, unit: 'ml', occurredAt: at(yesterday, 9, 0) },
      { id: 'm-prev2', babyId: 'b1', type: 'milk', value: 180, unit: 'ml', occurredAt: at('2026-12-22', 9, 0) },
      { id: 'm-prev3', babyId: 'b1', type: 'milk', value: 190, unit: 'ml', occurredAt: at('2026-12-21', 9, 0) },
      { id: 'm1', babyId: 'b1', type: 'milk', value: 160, unit: 'ml', occurredAt: at(day, 9, 15) },
      { id: 'm2', babyId: 'b1', type: 'milk', value: 180, unit: 'ml', occurredAt: at(day, 20, 10) },
      { id: 'private-stool', babyId: 'b1', type: 'stool', value: 1, unit: '次', occurredAt: at(day, 11, 0), note: '私密观察' },
      { id: 'private-ad', babyId: 'b1', type: 'ad', value: 1, unit: '次', occurredAt: at(day, 10, 0) }
    ],
    weeklyMenus: [{
      id: 'w1',
      babyId: 'b1',
      startDate: day,
      days: [{
        date: day,
        meals: [
          { id: 'lunch', status: 'eaten', name: '计划午餐', mealType: 'lunch', actualMeal: { name: '番茄牛肉面', occurredAt: at(day, 12, 20), amount: '90g', note: '', createdAt: at(day, 12, 25), updatedAt: at(day, 12, 25) } },
          { id: 'dinner', status: 'eaten', name: '计划晚餐', mealType: 'dinner', actualMeal: { name: '南瓜软饭', occurredAt: at(day, 18, 15), amount: '85g', note: '', createdAt: at(day, 18, 20), updatedAt: at(day, 18, 20) } },
          { id: 'checked-only', status: 'eaten', name: '清蒸鳕鱼', mealType: 'breakfast' }
        ]
      }]
    }],
    moments: [
      {
        id: 'walk1',
        babyId: 'b1',
        date: day,
        occurredAt: at(day, 16, 30),
        text: '会自己走路了，一个人能走几米远了。',
        category: 'memory',
        includeInDiary: true,
        private: false,
        createdAt: at(day, 16, 35),
        updatedAt: at(day, 16, 35)
      },
      {
        id: 'opted-out',
        babyId: 'b1',
        date: day,
        occurredAt: at(day, 17, 0),
        text: '未勾选的随记不应出现',
        category: 'memory',
        includeInDiary: false,
        private: false,
        createdAt: at(day, 17, 5),
        updatedAt: at(day, 17, 5)
      }
    ]
  });
}

test('curated diary uses confirmed milestone moment as opening mainline, weaves morning/midday/evening naturally without exact times or numbers', async () => {
  const repo = makeWalkingDayRepo();
  const facts = await buildDiaryFacts(repo, { babyId: 'b1', date: day, now });
  const drafts = styles.map(style => generateCuratedDiaryDraft(facts, { style }));
  assert.equal(new Set(drafts.map(d => d.title)).size, 3);
  assert.equal(new Set(drafts.map(d => d.body)).size, 3);

  for (const draft of drafts) {
    assert.ok(draft.curated && draft.curated.version === 1);
    assert.equal(draft.body, combineCuratedBody(draft.curated.lockedBody, draft.curated.reflection));
    // Opening mainline is the confirmed milestone moment, not repeated and no cliché bridge.
    const paragraphs = draft.curated.lockedBody.split('\n\n');
    assert.match(paragraphs[0], /会自己走路了，一个人能走几米远了/);
    assert.equal(draft.body.split('会自己走路了').length - 1, 1);
    assert.doesNotMatch(draft.body, /不过今天最想写的还是/);
    // Natural qualitative comparisons and daily meals/nap.
    assert.match(draft.curated.lockedBody, /比昨天多睡了一个多小时/);
    assert.match(draft.curated.lockedBody, /比平时少喝了一点/);
    assert.match(draft.curated.lockedBody, /番茄牛肉面/);
    assert.match(draft.curated.lockedBody, /南瓜软饭/);
    assert.match(draft.curated.lockedBody, /午觉|小睡/);
    // No exact clocks or exact quantities in title or prose.
    const fullText = `${draft.title}\n${draft.body}`;
    assert.doesNotMatch(fullText, /\d{1,2}:\d{2}|[0-9]+点|\d+\s*(?:ml|毫升|g|克|分钟|小时|kg|cm)/iu);
    // No private/unselected content.
    assert.doesNotMatch(fullText, /私密观察|便便|维生素|未勾选的随记/);
  }
});

test('milestone detector generalizes beyond walking and rejects negated, unhappened, or other-subject moments', async () => {
  assert.equal(isMilestoneMoment('会自己走路了，一个人能走几米远了。'), true);
  assert.equal(isMilestoneMoment('今天第一次翻身成功了。'), true);
  assert.equal(isMilestoneMoment('学会了自己拿勺子吃饭。'), true);
  assert.equal(isMilestoneMoment('今天会叫妈妈了。'), true);
  // Negated / unhappened / other subject must NOT be treated as baby milestones.
  assert.equal(isMilestoneMoment('还不会自己走路，需要扶着。'), false);
  assert.equal(isMilestoneMoment('差点自己站起来了，但没站稳。'), false);
  assert.equal(isMilestoneMoment('希望下个月能学会走路。'), false);
  assert.equal(isMilestoneMoment('看到哥哥会自己走路了，一直盯着看。'), false);
  assert.equal(isMilestoneMoment('邻居家小朋友已经会自己走路了。'), false);

  const repo = new MemoryRepository({
    babies: [{ id: 'b1', name: '小团子' }],
    dailyRecords: [{ id: 'm1', babyId: 'b1', type: 'milk', value: 150, unit: 'ml', occurredAt: at(day, 9, 0) }],
    moments: [{
      id: 'neg',
      babyId: 'b1',
      date: day,
      occurredAt: at(day, 10, 0),
      text: '还不会自己走路，扶着沙发站了一会儿。',
      category: 'memory',
      includeInDiary: true,
      private: false,
      createdAt: at(day, 10, 5),
      updatedAt: at(day, 10, 5)
    }]
  });
  const facts = await buildDiaryFacts(repo, { babyId: 'b1', date: day, now });
  const draft = generateCuratedDiaryDraft(facts, { style: 'parent' });
  assert.equal(draft.curated.mainId, null);
  assert.doesNotMatch(draft.title, /新本领|成长小记/);
});

test('milestone opening preserves the confirmed subject instead of prepending another baby name', async () => {
  const repo = new MemoryRepository({
    babies: [{ id: 'b1', name: '小团子' }],
    moments: [{ id: 'named', babyId: 'b1', date: day, occurredAt: at(day, 16, 30),
      text: '小明会自己走路了。', category: 'memory', includeInDiary: true, private: false,
      createdAt: at(day, 16, 35), updatedAt: at(day, 16, 35) }]
  });
  const facts = await buildDiaryFacts(repo, { babyId: 'b1', date: day, now });
  const draft = generateCuratedDiaryDraft(facts, { style: 'parent' });
  assert.match(draft.curated.lockedBody.split('\n\n')[0], /^今天，小明会自己走路了。$/u);
  assert.doesNotMatch(draft.curated.lockedBody, /小团子小明/u);
});

test('moments with precise numbers or sensitive keywords stay out of prose while remaining safe', async () => {
  const repo = new MemoryRepository({
    babies: [{ id: 'b1', name: '小团子' }],
    dailyRecords: [{ id: 'm1', babyId: 'b1', type: 'milk', value: 150, unit: 'ml', occurredAt: at(day, 9, 0) }],
    moments: [
      { id: 'num', babyId: 'b1', date: day, occurredAt: at(day, 10, 15), text: '10:15走了12步，量了36.8度。', category: 'memory', includeInDiary: true, private: false, createdAt: at(day, 10, 20), updatedAt: at(day, 10, 20) }
    ]
  });
  const facts = await buildDiaryFacts(repo, { babyId: 'b1', date: day, now });
  const draft = generateCuratedDiaryDraft(facts, { style: 'parent' });
  assert.doesNotMatch(draft.body, /10:15|12步|36\.8/);
  const card = buildDiaryRecordCard(facts);
  assert.ok(card.items.some(item => item.text.includes('10:15走了12步')));
});

test('data card renders single collapsed details with exact times, overnight sleep, confirmed moments, trusted comparisons and verifiable totals', async () => {
  const repo = makeWalkingDayRepo();
  const facts = await buildDiaryFacts(repo, { babyId: 'b1', date: day, now });
  const card = buildDiaryRecordCard(facts);

  // Chronological exact items
  assert.ok(card.items.some(item => item.time === '08:35' && /夜间睡眠结束/.test(item.text) && /22:15/.test(item.text)));
  assert.ok(card.items.some(item => item.time === '09:15' && /160 ml/.test(item.text)));
  assert.ok(card.items.some(item => item.time === '12:20' && /番茄牛肉面/.test(item.text) && /90g/.test(item.text)));
  assert.ok(card.items.some(item => item.time === '16:30' && /会自己走路了/.test(item.text)));
  assert.ok(card.items.some(item => /菜单勾选：清蒸鳕鱼/.test(item.text)));

  // Verifiable totals: milk 160 + 180 = 340 ml (2 times); actual meals 2 (90g + 85g = 175g), NOT counting checked-only meal!
  assert.ok(card.totals.some(line => /340 ml/.test(line) && /2 次/.test(line)));
  assert.ok(card.totals.some(line => /2 顿/.test(line) && /175 g/.test(line)));
  assert.ok(!card.totals.some(line => /3 顿/.test(line)));
  // No unknown zero-fill for water (no water records today)
  assert.ok(!card.totals.some(line => /喝水/.test(line)));
  // Comparisons present with exact numbers
  assert.ok(card.comparisons.some(line => /昨天/.test(line) && /1小时20分钟/.test(line)));
  assert.ok(card.comparisons.some(line => /180 ml/.test(line) && /160 ml/.test(line)));
  // No private records
  assert.doesNotMatch(JSON.stringify(card), /私密观察|便便|维生素|未勾选/);
});

test('production UI locks facts after generation and reload, allows independent reflection edit/clear, and preserves manual and legacy diaries', async () => {
  const repo = makeWalkingDayRepo();
  const session = createDiarySession({ repository: repo, now: () => now, confirm: () => true });
  await session.setBaby('b1', '小团子', '2025-08-20');
  assert.equal(await session.generateDraft('local'), true);

  const generated = session.state();
  assert.ok(generated.curated);
  const originalTitle = generated.title;
  const originalLocked = generated.curated.lockedBody;

  // Attempting to tamper with locked title or body is ignored.
  session.edit('title', '篡改标题');
  session.edit('body', '篡改正文，宝宝喝了999ml奶。');
  assert.equal(session.state().title, originalTitle);
  assert.equal(session.state().curated.lockedBody, originalLocked);
  assert.doesNotMatch(session.state().body, /999ml|篡改/);

  // Reflection can be edited independently.
  session.beginEdit();
  const editHtml = diaryView(session.state(), { today: day });
  assert.match(editHtml, /id="diary-reflection"/);
  assert.doesNotMatch(editHtml, /id="diary-entry-title"|id="diary-body"/);
  session.edit('reflection', '真想把这一天悄悄记在心里。');
  assert.equal(session.state().curated.reflection, '真想把这一天悄悄记在心里。');
  assert.equal(session.state().body, combineCuratedBody(originalLocked, '真想把这一天悄悄记在心里。'));

  // Save and reload: facts stay locked, data card is single default-collapsed details at bottom.
  assert.equal(await session.save(), true);
  await session.setDate(yesterday);
  await session.setDate(day);
  const reloaded = session.state();
  assert.equal(reloaded.title, originalTitle);
  assert.equal(reloaded.curated.lockedBody, originalLocked);
  assert.equal(reloaded.curated.reflection, '真想把这一天悄悄记在心里。');

  // Even after reload, locked facts cannot be tampered with, while reflection can be cleared.
  session.edit('body', '重载后篡改');
  assert.equal(session.state().curated.lockedBody, originalLocked);
  session.edit('reflection', '');
  assert.equal(session.state().curated.reflection, '');
  assert.equal(session.state().body, originalLocked);
  assert.equal(await session.save(), true);

  const readHtml = diaryView(session.state(), { today: day });
  assert.match(readHtml, /<details id="diary-record-card" class="diary-record-card"><summary>今天的小记录<\/summary>/);
  assert.doesNotMatch(readHtml, /<details id="diary-record-card"[^>]*\bopen\b/);
  assert.match(readHtml, /340 ml/);
  assert.match(readHtml, /175 g/);

  // Backup round-trip preserves curated diary intact.
  const backup = await createBackup(repo);
  const restored = new MemoryRepository();
  await restoreBackupIntoEmpty(restored, JSON.stringify(backup));
  const savedAfterRestore = await getDiary(restored, { babyId: 'b1', date: day });
  assert.equal(savedAfterRestore.curated.lockedBody, originalLocked);
  assert.equal(savedAfterRestore.curated.reflection, '');

  // Repository rejects tampered lockedBody or title on save.
  await assert.rejects(
    saveDiary(repo, {
      babyId: 'b1',
      date: day,
      title: originalTitle,
      body: '被篡改的事实句',
      style: 'parent',
      facts: reloaded.facts,
      curated: { ...reloaded.curated, lockedBody: '被篡改的事实句', reflection: '' }
    }),
    /日记内容无效/
  );

  // Read validation must reject tampered curated records too, even when the
  // attacker changes body to match the altered metadata.
  for (const mutate of [
    value => ({ ...value, lockedBody: '下午玩了球。' }),
    value => ({ ...value, mainId: 'moment:unknown' }),
    value => ({ ...value, reflectionId: 'unknown-reflection' })
  ]) {
    const tampered = structuredClone(await getDiary(repo, { babyId: 'b1', date: day }));
    tampered.curated = mutate(tampered.curated);
    tampered.body = combineCuratedBody(tampered.curated.lockedBody, tampered.curated.reflection);
    await repo.put('growthDiaries', tampered);
    await assert.rejects(
      getDiary(repo, { babyId: 'b1', date: day }),
      /日记数据无效/
    );
    await repo.put('growthDiaries', await getDiary(restored, { babyId: 'b1', date: day }));
  }
});

test('AI constrained selection protocol selects vetted IDs only, never injects model free text, and rejects invalid IDs', async () => {
  const repo = makeWalkingDayRepo();
  const facts = await buildDiaryFacts(repo, { babyId: 'b1', date: day, now });
  const reqData = buildCuratedAiRequest(facts, { style: 'parent' });
  assert.equal(reqData.payload.protocol, 'select-v1');
  assert.doesNotMatch(JSON.stringify(reqData.payload), /小团子|b1|walk1|2026-12-24|私密观察/);
  assert.deepEqual(validatePayload(reqData.payload), reqData.payload);
  assert.ok(reqData.payload.reflectionCandidates.some(c => c.id === 'sleep_more_zhougong'));
  assert.ok(reqData.payload.reflectionCandidates.some(c => c.id === 'milk_less_guess'));

  // End-to-end: client -> real worker handler -> mock Qwen returning valid IDs -> local assembly.
  const validMainId = reqData.payload.mainCandidates[0].id;
  const draft = await generateCuratedAiDiary(facts, {
    style: 'parent',
    config,
    confirm: prompt => prompt.includes('会自己走路了'),
    fetcher: async (url, init) => {
      const req = new Request(url, {
        method: init.method,
        headers: { ...init.headers, Origin: origin, 'CF-Connecting-IP': '192.0.2.9' },
        body: init.body
      });
      return handler(req, env, {
        fetcher: async () => Response.json({
          choices: [{
            finish_reason: 'stop',
            message: { content: JSON.stringify({ mainId: validMainId, reflectionId: 'sleep_more_zhougong' }) }
          }]
        })
      });
    }
  });
  assert.equal(draft.curated.mode, 'ai');
  assert.equal(draft.curated.reflectionId, 'sleep_more_zhougong');
  assert.match(draft.curated.reflection, /周公/);
  assert.match(draft.curated.lockedBody, /会自己走路了，一个人能走几米远了/);
  assert.doesNotMatch(draft.body, /\d{1,2}:\d{2}|\d+\s*ml/iu);

  // Model returning unknown/ineligible ID or free text is rejected cleanly with 422 selection_check.
  await assert.rejects(
    () => generateCuratedAiDiary(facts, {
      style: 'parent',
      config,
      confirm: () => true,
      fetcher: async (url, init) => {
        const req = new Request(url, {
          method: init.method,
          headers: { ...init.headers, Origin: origin, 'CF-Connecting-IP': '192.0.2.9' },
          body: init.body
        });
        return handler(req, env, {
          fetcher: async () => Response.json({
            choices: [{
              finish_reason: 'stop',
              message: { content: JSON.stringify({ mainId: validMainId, reflectionId: 'invented_id', body: '是不是为了下午玩球才少喝奶呢？' }) }
            }]
          })
        });
      }
    }),
    /未通过选稿校验|原稿保留/
  );

  // Legacy AI protocol continues to work unchanged alongside select-v1.
  const legacyRes = await generateAiDiary(facts, {
    style: 'parent',
    config,
    confirm: () => true,
    fetcher: async (_url, init) => {
      const body = JSON.parse(init.body);
      assert.equal(body.protocol, undefined);
      assert.equal(body.localNamePlaceholder, true);
      return Response.json({ title: '旧协议', body: '08:35夜睡结束。' });
    }
  });
  assert.equal(legacyRes.style, 'parent');
});

test('old meal snapshots retain their original locked text',async()=>{
  const repo=makeWalkingDayRepo();
  const facts={babyId:'b1',babyName:'小团子',date:day,entries:[
    {kind:'meal',id:'b',occurredAt:at(day,12,15),label:'实际餐食记录：番茄牛肉面',detail:'关联餐次：晚餐',private:false},
    {kind:'meal',id:'a',occurredAt:at(day,18,40),label:'实际餐食记录：南瓜软饭',detail:'关联餐次：午餐',private:false}
  ]};
  const draft=buildCuratedNarrativeRequest(facts).resolveNarrative({mainId:'none',title:'',opening:'',morning:'',midday:'',evening:'到了晚上。',ending:''});
  assert.match(draft.body,/晚饭吃了番茄牛肉面。\s+到了晚上。\s+午餐吃了南瓜软饭。/);
  const oldBody='到了晚上。\n晚饭吃了番茄牛肉面。\n\n午餐吃了南瓜软饭。';
  const old={babyId:'b1',date:day,facts,...draft,body:oldBody,curated:{...draft.curated,lockedBody:oldBody}};
  await assert.rejects(saveDiary(repo,old),/日记内容无效/);
  await saveDiary(repo,{babyId:'b1',date:day,facts,...draft});
  const saved=await getDiary(repo,{babyId:'b1',date:day});
  const restored=new MemoryRepository({babies:[{id:'b1',name:'小梨'}],growthDiaries:[{...saved,...old}]});
  assert.equal((await getDiary(restored,old)).body,oldBody);
  await saveDiary(restored,{...old,body:oldBody+'\n\n晚安。',curated:{...old.curated,reflection:'晚安。'}});
  await assert.rejects(saveDiary(restored,{...old,body:oldBody+'假',curated:{...old.curated,lockedBody:oldBody+'假'}}),/日记内容无效/);
});

test('narrative-v1 keeps facts local and only accepts safe prose fragments', async () => {
  const repo = makeWalkingDayRepo();
  const facts = await buildDiaryFacts(repo, { babyId: 'b1', date: day, now });
  const request = buildCuratedNarrativeRequest(facts, { style: 'parent' });
  assert.equal(request.payload.protocol, 'narrative-v1');
  assert.deepEqual(request.payload.output, ['mainId', 'title', 'opening', 'morning', 'midday', 'evening', 'ending']);
  const mainId = request.payload.mainCandidates[0].id;
  const draft = request.resolveNarrative({
    mainId,
    title: '你会自己走路啦',
    opening: '今天有一件小事，让人忍不住开心。',
    morning: '早上的日子慢慢展开。',
    midday: '中午和下午照常过着。',
    evening: '到了晚上，这份开心还在。',
    ending: '晚安，小家伙。'
  });
  assert.match(draft.curated.lockedBody, /会自己走路了，一个人能走几米远了/);
  assert.match(draft.curated.lockedBody, /今天有一件小事/);
  assert.doesNotMatch(draft.curated.lockedBody, /\d{1,2}:\d{2}|\d+\s*(?:ml|毫升|g|克|分钟|小时)/iu);
  assert.throws(() => request.resolveNarrative({
    mainId, opening: '今天是08:00。', morning: '', midday: '', evening: '', ending: ''
  }));
});

test('narrative-v1 title survives save, reload, and backup round-trip', async () => {
  const repo = makeWalkingDayRepo();
  const facts = await buildDiaryFacts(repo, { babyId: 'b1', date: day, now });
  const request = buildCuratedNarrativeRequest(facts, { style: 'parent' });
  const draft = request.resolveNarrative({
    mainId: request.payload.mainCandidates[0].id,
    title: '你会自己走路啦',
    opening: '今天有一件小事，让人忍不住开心。',
    morning: '早上的日子慢慢展开。',
    midday: '中午和下午照常过着。',
    evening: '到了晚上，这份开心还在。',
    ending: '晚安，小家伙。'
  });
  await saveDiary(repo, { babyId: 'b1', date: day, ...draft, facts });
  const saved = await getDiary(repo, { babyId: 'b1', date: day });
  assert.equal(saved.title, '你会自己走路啦');
  assert.equal(saved.curated.narrative.title, '你会自己走路啦');
  const restored = new MemoryRepository();
  await restoreBackupIntoEmpty(restored, JSON.stringify(await createBackup(repo)));
  const roundTrip = await getDiary(restored, { babyId: 'b1', date: day });
  assert.equal(roundTrip.title, '你会自己走路啦');
  assert.equal(roundTrip.curated.narrative.title, '你会自己走路啦');
});

test('AI additions cannot reverse milk, move an event or introduce an unsupported detail',async()=>{
  const repo=makeWalkingDayRepo();
  const facts=await buildDiaryFacts(repo,{babyId:'b1',date:day,now});
  const request=buildCuratedNarrativeRequest(facts);
  const mainId=request.payload.mainCandidates[0].id;
  const base={mainId,title:'你会自己走路啦',opening:'我真开心。',morning:'',midday:'',evening:'到了晚上。',ending:'晚安，小家伙。'};
  const good=request.resolveNarrative(base);
  assert.match(good.body,/比平时少喝了一点/);
  assert.match(good.body,/我真开心。/);
  assert.match(good.body,/晚安，小家伙。/);
  for(const [field,value] of [
    ['morning','上午那顿奶比平时多喝了一点。'],['morning','昨晚多睡了四十分钟，所以今天醒得更晚。'],
    ['morning','到了晚上。'],['evening','早上你喝了奶。'],['midday','你抬头看了我一眼。'],
    ['opening','是不是下午玩球才少喝的呢？'],['ending','你专注地笑了。'],['ending','汤底有点酸。'],
    ['midday','下午四点你才睡醒。'],['ending','你把积木稳稳地放好了。'],
    ['title','你会自己走路还会跑啦'],['title','你会自己走路的那个雨天']
  ]){
    const draft=request.resolveNarrative({...base,[field]:value});
    assert.equal(draft.curated.narrative[field],'',value);
    assert.equal(draft.body,request.resolveNarrative({...base,[field]:''}).body);
    assert.ok(!draft.title.includes(value));
  }
  const bad='上午那顿奶比平时多喝了一点。';
  const lockedBody=good.body.replace('我真开心。',bad);
  await assert.rejects(saveDiary(repo,{...good,babyId:'b1',date:day,facts,body:lockedBody,
    curated:{...good.curated,lockedBody,narrative:{...good.curated.narrative,opening:bad}}}),/日记内容无效/);
  await saveDiary(repo,{...good,babyId:'b1',date:day,facts});
  await assert.rejects(saveDiary(repo,{...good,babyId:'b1',date:day,facts,title:'你会自己走路还会跑啦',
    curated:{...good.curated,narrative:{...good.curated.narrative,title:'你会自己走路还会跑啦'}}}),/日记内容无效/);
});

test('milk time follows local clock boundaries and the first feed drives comparison both ways',async()=>{
  for(const [hour,when] of [[2,'凌晨'],[8,'早上'],[11,'上午'],[12,'中午'],[13,'下午'],[20,'晚上']]){
    const repo=new MemoryRepository({babies:[{id:'b1',name:'合成'}], dailyRecords:[
      {id:'m',babyId:'b1',type:'milk',value:200,unit:'ml',occurredAt:at(day,hour,15)},
      ...[yesterday,'2026-12-22','2026-12-21'].map((date,i)=>({id:'prev'+i,babyId:'b1',type:'milk',value:180,unit:'ml',occurredAt:at(date,8)}))
    ]});
    const facts=await buildDiaryFacts(repo,{babyId:'b1',date:day,now});
    const draft=buildCuratedNarrativeRequest(facts).resolveNarrative({mainId:'none',title:'',opening:'',morning:'比平时少喝了一点。',midday:'',evening:'',ending:''});
    assert.ok(draft.body.includes(when+'的奶比平时多喝了一点'),draft.body);
    assert.doesNotMatch(draft.body,/少喝/);
    await saveDiary(repo,{babyId:'b1',date:day,facts,...draft});
    assert.equal((await getDiary(repo,{babyId:'b1',date:day})).body,draft.body);
  }
});
