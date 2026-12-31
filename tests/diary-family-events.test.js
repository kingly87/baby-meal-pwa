// R82 tests/diary-family-events.test.js
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFamilyStory } from '../src/features/diary/family.js';

const mkPayload = (materials) => ({
  protocol: 'family-v1',
  style: 'parent',
  materials,
});

const INVALID_CASES = [
  {
    name: '替换物件：积木改为绘本',
    materials: [{ id: 'e1', period: '上午', text: '宝宝拿起积木' }],
    draft: { title: '宝宝拿起积木', body: '上午宝宝拿起绘本。' },
  },
  {
    name: '替换物件：勺子改为水杯',
    materials: [{ id: 'e1', period: '中午', text: '宝宝抓着勺子' }],
    draft: { title: '宝宝抓着勺子', body: '中午宝宝抓着水杯。' },
  },
  {
    name: '替换物件：苹果改为香蕉',
    materials: [{ id: 'e1', period: '下午', text: '宝宝咬了一口苹果' }],
    draft: { title: '宝宝咬了一口苹果', body: '下午宝宝咬了一口香蕉。' },
  },
  {
    name: '颠倒方向：把A放在B上交换宾语',
    materials: [{ id: 'e1', period: '上午', text: '宝宝把积木放在桌子上' }],
    draft: { title: '把积木放在桌子上', body: '上午宝宝把桌子放在积木上。' },
  },
  {
    name: '颠倒方向：将A放入B里交换宾语',
    materials: [{ id: 'e1', period: '下午', text: '宝宝将小勺放入碗里' }],
    draft: { title: '将小勺放入碗里', body: '下午宝宝将碗放入小勺里。' },
  },
  {
    name: '重复超源：走两步写了两次',
    materials: [{ id: 'e1', period: '上午', text: '宝宝扶着沙发走了两步' }],
    draft: { title: '走了两步', body: '上午宝宝扶着沙发走了两步，宝宝扶着沙发走了两步。' },
  },
  {
    name: '重复超源：变换标点跨段省略主语加又',
    materials: [{ id: 'e1', period: '上午', text: '宝宝拍了拍小手' }],
    draft: { title: '拍了拍小手', body: '上午宝宝拍了拍小手。\n\n又拍了拍小手！' },
  },
  {
    name: '重复超源：挥手复述',
    materials: [{ id: 'e1', period: '下午', text: '宝宝冲妈妈挥了挥手' }],
    draft: { title: '挥了挥手', body: '下午宝宝冲妈妈挥了挥手，还朝妈妈挥手。' },
  },
];

const VALID_CASES = [
  {
    name: '保留：真实两人动作相同',
    materials: [
      { id: 'e1', period: '上午', text: '妈妈拍手' },
      { id: 'e2', period: '上午', text: '宝宝拍手' },
    ],
    draft: { title: '宝宝拍手', body: '上午妈妈拍手，宝宝拍手。' },
  },
  {
    name: '保留：两时段分别记录完全相同动作',
    materials: [
      { id: 'e1', period: '上午', text: '宝宝挥手' },
      { id: 'e2', period: '下午', text: '宝宝挥手' },
    ],
    draft: { title: '宝宝挥手', body: '上午宝宝挥手。\n\n下午宝宝挥手。' },
  },
  {
    name: '保留：引用对白中的动作',
    materials: [
      { id: 'e1', period: '上午', text: '妈妈说“再挥手”，宝宝挥手' },
    ],
    draft: { title: '宝宝挥手', body: '上午妈妈说“再挥手”，宝宝挥手。' },
  },
  {
    name: '保留：不同物件分别放置',
    materials: [
      { id: 'e1', period: '上午', text: '宝宝把积木放在桌子上' },
      { id: 'e2', period: '下午', text: '宝宝将小勺放入碗里' },
    ],
    draft: {
      title: '把积木放在桌子上',
      body: '上午宝宝把积木放在桌子上。\n\n下午宝宝将小勺放入碗里。',
    },
  },
  {
    name: '保留：标题重复正文原词',
    materials: [{ id: 'e1', period: '上午', text: '宝宝扶着沙发走了两步' }],
    draft: { title: '走了两步', body: '上午宝宝扶着沙发走了两步。' },
  },
];

for (const c of INVALID_CASES) {
  test(`拦截 - ${c.name}`, () => {
    assert.throws(() => validateFamilyStory(mkPayload(c.materials), c.draft));
  });
}

for (const c of VALID_CASES) {
  test(`放行 - ${c.name}`, () => {
    const out = validateFamilyStory(mkPayload(c.materials), c.draft);
    assert.deepEqual(out, c.draft);
  });
}
