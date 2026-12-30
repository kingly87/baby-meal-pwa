 // AI may add a feeling or a transition. Event claims belong to the evidence renderer.
const periods = {
  morning: /^(?:到了)?(凌晨|早上|上午)(?:的日子慢慢展开)?$/,
  midday: /^(?:到了)?(中午|下午)(?:照常过着)?$/,
  evening: /^(?:到了)?(傍晚|晚上)$/
};
const feeling = /^(?:我|我心里|心里|让我|让人|我还是|我也|我真|我觉得|我有点|我忍不住|我心里有点)?(?:特别|真|很|有点|好|忍不住|满是|觉得|真是)?(?:开心|高兴|欢喜|欣慰|感动|惊喜|温暖|骄傲|舍不得|期待|幸福|为你骄傲|暖暖的|想笑|想把这一刻记下来)$/u;
const personal = /^(?:今天有一件小事|这份开心还在|真想把这一刻留住|我想记住这一刻|想想还挺有意思的|今天就先记到这里吧|晚安|小家伙|宝贝|宝宝|晚安小家伙|晚安宝贝|愿你(?:慢慢长大|平安快乐|健康快乐|快乐长大)|每一步都充满勇气与快乐|是不是跟周公学习去了)$/u;

export function acceptsAside(value, field, eventPeriods) {
  const parts = value.normalize('NFKC').split(/[，,。！？!?；;、\n]/u).map(s=>s.trim()).filter(Boolean);
  // A vocative must never supply the subject of a separate feeling.
  if (parts.some(part => /(?:宝宝|宝贝|小家伙)$/u.test(part))) {
    return (parts.length === 1 && /^晚安(?:小家伙|宝贝|宝宝)$/u.test(parts[0]))
      || (parts.length === 2 && parts[0] === '晚安' && /^(小家伙|宝贝|宝宝)$/u.test(parts[1]));
  }
  return parts.length > 0 && parts.every(part => {
    const word = periods[field]?.exec(part)?.[1];
    if (!word) return feeling.test(part) || personal.test(part);
    return !eventPeriods || (eventPeriods.length > 0 && eventPeriods.every(period => period === word));
  });
}

export function supportedTitle(title, summary) {
  const source = summary.replace(/^(生活随记|首次尝试新食材)：/u,'');
  const core = title.replace(/^你/u,'').replace(/[啦呀了啊！!。👣🌙\s]+$/gu,'');
  return core.length >= 2 && source.split(/[，。！？,!?；;]/u)[0]
    .replace(/^你/u,'').replace(/[啦呀了啊]+$/u,'') === core;
}

const REFLECTION_CHECKS = [
  { reason: '家长目击', pattern: /(?:看着|望着|瞧着|盯着|看到|看见|目睹|眼看着|听见|听到)/ },
  { reason: '宝宝神态动作', pattern: /(?:专注|认真|好奇|委屈|撇嘴|皱眉|眨眼|抬头|低头|伸手|抓着|捏着|叠积木|搭积木|玩球|的样子|的神情|的表情|的模样)/ },
  { reason: '擅定性别亲属', pattern: /(?:她|他|妈妈|爸爸|母亲|父亲|外婆|外公|奶奶|爷爷|女儿|儿子|丫头|小子)/ },
  { reason: '物件状态材质', pattern: /(?:稳稳|当当|立着|压在|贴在|靠在|倒了|歪了|红木|木头|塑料|硅胶|布艺|毛绒|那抹红|那抹黄|这积木|那积木)/ },
  { reason: '动机因果', pattern: /(?:为了|因为|所以|因此|于是|才[会能要少多]|或许会问|一定会|肯定会|大概是想|应该是为了)/ },
  { reason: '数值', pattern: /[0-9０-９]|(?:[一二两三四五六七八九十百千半]+(?:毫升|分钟|小时|点钟|次|克|斤|碗|勺|杯))/ }
];

const PERSONAL_CLAUSE_RE = /^(?:(?:我|我真|我还是|我偏偏)(?:喜欢|偏爱|舍不得忘|想记住|想留住)(?:这两种颜色|这一红一黄|这点小事|这一刻|这一页|这样的小日子|这个下午|这份平常)|连顺序都舍不得忘|连颜色都舍不得省掉|说不定是我太偏心了|是不是我有点小题大做|真想把这一页留给长大后的你|像给这一天夹了一枚书签|愿你慢慢长大|愿你有个好梦|晚安|我心里暖暖的|我想记住这一刻|我真开心|我有点舍不得|我很期待)$/;

export function checkReflection(text, field) {
  const s = String(text ?? '').trim();
  if (!s) return '';
  const prefix = field ? `${field}:` : '';
  for (const { reason, pattern } of REFLECTION_CHECKS) {
    if (pattern.test(s)) return `${prefix}${reason}`;
  }
  return '';
}

export function isPersonalNote(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (!trimmed) return false;
  const body = trimmed.replace(/[。！？]$/, '');
  if (!body) return false;
  const parts = body.split(/[，。！？；]/);
  if (parts.length < 1 || parts.length > 3) return false;
  return parts.every((part) => PERSONAL_CLAUSE_RE.test(part));
}

export const REFLECTION_GUIDE = [
  '感想仅允许从以下白名单中选取 1 至 3 个完整短句，用中文标点（，。！？；）组合，严禁自由发挥或新增未列字词：',
  '1. 组合句：[我|我真|我还是|我偏偏] + [喜欢|偏爱|舍不得忘|想记住|想留住] + [这两种颜色|这一红一黄|这点小事|这一刻|这一页|这样的小日子|这个下午|这份平常]。',
  '2. 固定句：连顺序都舍不得忘、连颜色都舍不得省掉、说不定是我太偏心了、是不是我有点小题大做、真想把这一页留给长大后的你、像给这一天夹了一枚书签、愿你慢慢长大、愿你有个好梦、晚安、我心里暖暖的、我想记住这一刻、我真开心、我有点舍不得、我很期待。',
  '3. 放置规则：早、中、晚感想须放在对应时段事件之后；涉及颜色与顺序的短句（这两种颜色、这一红一黄、连顺序都舍不得忘、连颜色都舍不得省掉）仅用于确有两色物件记录的时段。'
].join('\n');
