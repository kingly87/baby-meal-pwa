import { extractDiaryEvidence, buildAiDiaryPayload } from './writer.js';
import { acceptsAside, checkReflection, isPersonalNote, supportedTitle } from './prose-guard.js';

const STYLES = new Set(['parent', 'baby', 'storybook']);
const pad = n => String(n).padStart(2, '0');
const clean = value => typeof value === 'string' ? value.replace(/\s+/gu, ' ').trim() : '';
const hhmm = time => time ? `${pad(time.getHours())}:${pad(time.getMinutes())}` : '';
const localDate = time => `${String(time.getFullYear()).padStart(4, '0')}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;

function yesterday(date) {
  const day = new Date(date + 'T00:00:00.000Z');
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

function durationText(minutes) {
  if (minutes === 0) return '不到1分钟';
  if (minutes < 60) return `${minutes}分钟`;
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  return rest ? `${hours}小时${rest}分钟` : `${hours}小时`;
}

function formatNum(value) {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

const SENSITIVE_RE = /发烧|体温|吃药|医院|急诊|拉肚子|腹泻|呕吐|咳嗽|湿疹|过敏|红疹|地址|电话|手机|身份证|小区|门牌|银行|密码|疫苗|打针|便便|尿布/u;
const NEGATION_RE = /还没|还没有|还未|不会|不能|没能|没学会|差点|差一点|快要|准备|打算|希望|要是|如果|假装|不敢|没走|没翻|没爬|没叫|没长|没说话|没站|不肯|拒绝|失败/u;
const OBJECT_PERSON_RE = /(?:叫|喊|找|看|牵|抱|陪|给|向|对)(?:着)?(?:爸爸|妈妈|爷爷|奶奶|外公|外婆|哥哥|姐姐|弟弟|妹妹|阿姨|叔叔)/gu;
const OTHER_SUBJECT_RE = /爸爸|妈妈|爷爷|奶奶|外公|外婆|哥哥|姐姐|弟弟|妹妹|阿姨|叔叔|老师|医生|小朋友|别人|邻居|表哥|表姐|小狗|小猫|宠物/u;
const MILESTONE_CUE_RE = /第一次|首次|学会|会自己|独立|自己能|独自|终于会|开始会|迈出|站起来|独站|翻身|独坐|会坐|会爬|爬行|叫爸爸|叫妈妈|喊爸爸|喊妈妈|开口|说话|招手|拍手|再见|指认|自己吃|自己拿勺|用吸管|脱鞋|穿鞋|长出|萌出|走稳|走路|会走/u;

export function isProseSafeText(value) {
  const s = clean(value);
  if (!s || s.length > 200) return false;
  if (SENSITIVE_RE.test(s)) return false;
  if (/\d/u.test(s)) return false;
  return true;
}

export function isMilestoneMoment(value) {
  const s = clean(value);
  if (!isProseSafeText(s)) return false;
  if (NEGATION_RE.test(s)) return false;
  const withoutObjects = s.replace(OBJECT_PERSON_RE, '');
  if (OTHER_SUBJECT_RE.test(withoutObjects)) return false;
  return MILESTONE_CUE_RE.test(s);
}

function sanitizeProseFood(food) {
  const s = clean(food);
  if (!s || SENSITIVE_RE.test(s)) return '';
  const stripped = s.replace(/\d+(?:\.\d+)?\s*(?:ml|毫升|g|克|碗|勺|份|个|块|片|根|颗)/giu, '').trim();
  if (!stripped || /\d/u.test(stripped)) return '';
  return stripped.slice(0, 30);
}

function ensureSentenceEnd(value) {
  const s = clean(value);
  if (!s) return '';
  return /[。！？]$/u.test(s) ? s : `${s}。`;
}

function stripLeadingToday(value) {
  return clean(value).replace(/^今天(?:的)?/u, '').trim();
}

function nightMagnitude(comp) {
  if (!comp) return '';
  const diff = comp.current - comp.reference;
  const abs = Math.abs(diff);
  if (abs < 15) return '和昨天差不多长';
  if (abs < 45) return `比昨天${diff > 0 ? '多睡了一会儿' : '少睡了一会儿'}`;
  if (abs < 75) return `比昨天${diff > 0 ? '多睡了快一个小时' : '少睡了快一个小时'}`;
  if (abs < 110) return `比昨天${diff > 0 ? '多睡了一个多小时' : '少睡了一个多小时'}`;
  return `比昨天${diff > 0 ? '多睡了好一会儿' : '少睡了不少'}`;
}

function milkMagnitude(comp) {
  if (!comp || comp.current === 0) return '';
  const refWord = comp.kind === 'firstMilkRecent' ? '平时' : '昨天';
  const diff = comp.delta;
  const abs = Math.abs(diff);
  if (abs < 10) return `和${refWord}差不多`;
  if (abs < 35) return `比${refWord}${diff > 0 ? '多喝了一点' : '少喝了一点'}`;
  return `比${refWord}${diff > 0 ? '多喝了不少' : '少喝了一些'}`;
}

const REFLECTION_POOL = [
  {
    id: 'milestone_warm',
    hint: '成长里程碑的温暖感受与愿望',
    when: ctx => ctx.hasMilestone,
    texts: {
      parent: '看着你一点点长大，心里满是欢喜，愿你一直按自己的节奏慢慢往前。',
      baby: '真希望未来的我翻到这一页时，还能想起今天这份小小的骄傲。',
      storybook: '成长总在不经意间悄悄发生，愿每一小步都被温柔记住。'
    }
  },
  {
    id: 'milestone_wish',
    hint: '记录新本领的温和祝愿',
    when: ctx => ctx.hasMilestone,
    texts: {
      parent: '真想把这一刻悄悄收进记忆里，愿往后的日子也这样自在生长。',
      baby: '把今天这份新成长收进小口袋，希望以后也能一步步更稳。',
      storybook: '合上这一页，愿小主人公带着今天这份勇气，继续去认识更大的世界。'
    }
  },
  {
    id: 'sleep_more_zhougong',
    hint: '多睡对比的周公趣味比喻问句',
    when: ctx => ctx.nightSleepDiff !== null && ctx.nightSleepDiff > 15,
    texts: {
      parent: '今天多睡了一会儿，是不是在梦里跟周公学习去了？',
      baby: '今天多睡了这么久，我是不是在梦里跟周公下棋去了？',
      storybook: '多睡的这一觉，说不定是在梦里跟周公聊了很久呢？'
    }
  },
  {
    id: 'sleep_more_dream',
    hint: '多睡对比的梦境比喻问句',
    when: ctx => ctx.nightSleepDiff !== null && ctx.nightSleepDiff > 15,
    texts: {
      parent: '今天睡得比昨天久，说不定是做了一个绵长的好梦吧？',
      baby: '睡得比昨天久，我是不是在梦里逛了一趟云朵花园呢？',
      storybook: '比昨天更长的这一觉，莫不是藏着一个舍不得醒来的梦？'
    }
  },
  {
    id: 'sleep_less_curious',
    hint: '少睡对比的猜测问句',
    when: ctx => ctx.nightSleepDiff !== null && ctx.nightSleepDiff < -15,
    texts: {
      parent: '比昨天短的这一觉，是不是一首小小的短诗呢？',
      baby: '今天少睡了一会儿，这一觉是不是像首短诗呢？',
      storybook: '比昨天短了些的这一觉，是不是像短短的一页故事呢？'
    }
  },
  {
    id: 'milk_less_guess',
    hint: '奶量偏少对比的温和猜测问句',
    when: ctx => ctx.firstMilkDiff !== null && ctx.firstMilkDiff < -10,
    texts: {
      parent: '首顿奶少了些。以后翻到这一页，还会记得这样的小细节吗？',
      baby: '我的首顿奶少了些。长大后再翻到这一页，我还会记得今天吗？',
      storybook: '首顿奶少了些。以后翻开这一页，还会想起今天的小片段吗？'
    }
  },
  {
    id: 'milk_more_guess',
    hint: '奶量偏多对比的温和猜测问句',
    when: ctx => ctx.firstMilkDiff !== null && ctx.firstMilkDiff > 10,
    texts: {
      parent: '首顿奶多了些。以后翻到这一页，还会记得这样的小变化吗？',
      baby: '我的首顿奶多了些。长大后再翻到这一页，我还会记得今天的小变化吗？',
      storybook: '首顿奶多了些。以后翻开这一页，还会想起今天的小变化吗？'
    }
  },
  {
    id: 'new_food_wish',
    hint: '尝试新食材的愿望',
    when: ctx => ctx.hasNewFood,
    texts: {
      parent: '又多认识了一种新味道，愿你往后也能慢慢尝遍世间烟火。',
      baby: '今天又解锁了一种新味道，希望以后能认识更多好吃的。',
      storybook: '舌尖又多了一份新记忆，愿未来的餐桌一直充满惊喜。'
    }
  },
  {
    id: 'daily_warm',
    hint: '日常随笔的温暖收尾',
    when: ctx => ctx.hasEvents,
    texts: {
      parent: '平平淡淡的一天，记下来就成了以后翻看时的暖意。',
      baby: '把这平凡的一天轻轻收好，留给长大后的自己慢慢看。',
      storybook: '寻常的日子也有温柔的光，把这一页轻轻夹进成长册里。'
    }
  },
  {
    id: 'daily_quiet',
    hint: '安静陪伴的家长当下感受',
    when: ctx => ctx.hasEvents,
    texts: {
      parent: '一天忙完静下来回想，能陪着你过好这些小日子，真好。',
      baby: '安安静静地过完这一天，真希望明天也一样舒心。',
      storybook: '故事不急不缓地翻过一页，明天还会有新的日常等着落笔。'
    }
  },
  {
    id: 'none',
    hint: '不加额外感想，直接留在事实收尾',
    when: ctx => ctx.hasEvents,
    texts: { parent: '', baby: '', storybook: '' }
  }
];

function eventKey(event) {
  return event.id ? `${event.kind}:${event.id}` : `${event.kind}#${event.order}`;
}

function collectMainCandidates(events) {
  const candidates = [];
  for (const event of events) {
    if (event.kind === 'moment' && isMilestoneMoment(event.note)) {
      candidates.push({ key: eventKey(event), priority: 1, kind: 'milestoneMoment', event, summary: `生活随记：${event.note.slice(0, 120)}` });
    } else if (event.kind === 'tooth') {
      candidates.push({ key: eventKey(event), priority: 2, kind: 'tooth', event, summary: '长出新牙记录' });
    } else if (event.kind === 'new-food') {
      const food = sanitizeProseFood(event.food);
      if (food) candidates.push({ key: eventKey(event), priority: 3, kind: 'new-food', event, summary: `首次尝试新食材：${food}` });
    }
  }
  candidates.sort((a, b) => a.priority - b.priority || a.event.order - b.event.order);
  return candidates;
}

function buildContextFlags(events, verifiedComparisons, mainCandidate) {
  let nightSleepDiff = null;
  let firstMilkDiff = null;
  for (const comp of verifiedComparisons.values()) {
    if (comp.kind === 'nightSleep') nightSleepDiff = comp.current - comp.reference;
    if (comp.kind === 'firstMilk' || comp.kind === 'firstMilkRecent') firstMilkDiff = comp.current > 0 ? comp.delta : null;
  }
  return {
    hasEvents: events.length > 0,
    hasMilestone: Boolean(mainCandidate && (mainCandidate.kind === 'milestoneMoment' || mainCandidate.kind === 'tooth')),
    hasNewFood: events.some(e => e.kind === 'new-food'),
    nightSleepDiff,
    firstMilkDiff
  };
}

function eligibleReflections(flags) {
  return REFLECTION_POOL.filter(item => item.when(flags));
}

function defaultReflectionId(flags) {
  if (flags.hasMilestone) return 'milestone_warm';
  if (flags.nightSleepDiff !== null && flags.nightSleepDiff > 15) return 'sleep_more_zhougong';
  if (flags.firstMilkDiff !== null && flags.firstMilkDiff < -10) return 'milk_less_guess';
  if (flags.nightSleepDiff !== null && flags.nightSleepDiff < -15) return 'sleep_less_curious';
  if (flags.firstMilkDiff !== null && flags.firstMilkDiff > 10) return 'milk_more_guess';
  if (flags.hasNewFood) return 'new_food_wish';
  return 'daily_warm';
}

function openingFor(mainCandidate, style, name, r84 = false) {
  if (!mainCandidate) return '';
  if (mainCandidate.kind === 'milestoneMoment') {
    const raw = String(mainCandidate.event.note || '').trim();
    const stripped = ensureSentenceEnd(stripLeadingToday(raw));
    if (style === 'storybook') return `这一页记下了一件小小的成长：${stripped}`;
    if (r84) return `今天，${stripped}`;
    return /^(?:我|你|宝宝)?今天/u.test(raw) ? ensureSentenceEnd(raw) : `今天，${stripped}`;
  }
  if (mainCandidate.kind === 'tooth') {
    return {
      parent: `今天成长记录里新添了一颗小牙，是值得留念的小进展。`,
      baby: `今天我的成长记录里新添了一颗小牙。`,
      storybook: `这一页从一颗悄悄冒出的小牙讲起。`
    }[style];
  }
  if (mainCandidate.kind === 'new-food') {
    const food = sanitizeProseFood(mainCandidate.event.food);
    return {
      parent: `今天${name}第一次尝试了${food}。`,
      baby: `今天我第一次尝试了${food}。`,
      storybook: `今天的故事里添了一种新味道：${name}第一次尝试了${food}。`
    }[style];
  }
  return '';
}

function titleFor(mainCandidate, events, style, name) {
  if (mainCandidate?.kind === 'milestoneMoment') {
    return {
      parent: `${name}的成长小记`,
      baby: '我的成长新一页',
      storybook: '成长里的新一页'
    }[style];
  }
  if (mainCandidate?.kind === 'tooth') {
    return {
      parent: `${name}的新牙小记`,
      baby: '我的新牙小记',
      storybook: '新牙的故事书页'
    }[style];
  }
  if (mainCandidate?.kind === 'new-food') {
    const food = sanitizeProseFood(mainCandidate.event.food);
    if (food && [...food].length <= 10) {
      return {
        parent: `初尝${food}的一天`,
        baby: `第一次尝${food}`,
        storybook: `${food}的故事书页`
      }[style];
    }
  }
  if (events.length) {
    return {
      parent: `${name}的日常随笔`,
      baby: '我的日常一页',
      storybook: '平凡日子的一页'
    }[style];
  }
  return {
    parent: '留给未来的一页',
    baby: '等我写下这一天',
    storybook: '等待落笔的书页'
  }[style];
}

function timeWord(time) {
  const h = time.getHours();
  return h < 5 ? '凌晨' : h < 9 ? '早上' : h < 12 ? '上午' : h < 13 ? '中午' : h < 17 ? '下午' : h < 18 ? '傍晚' : '晚上';
}

function storyFocus(events, style, reflectionId, name) {
  if (!Array.isArray(events) || events.length === 0) return null;
  const RELATION_RE = /^把([一-龥]{1,8})(叠|放|摆|搭)在([一-龥]{1,8})(上|里|中|边)[。！]?$/;
  const HYPOTHETICAL_RE = /(?:如果|假如|要是|假设|差点|想把|准备|打算|快要|好像|似乎|可能|也许|大概)/;
  const COLOR_RE = /[红黄蓝绿白黑粉紫橙灰棕青金银彩]/;

  let picked = null;
  for (const e of events) {
    if (!e || e.kind !== 'moment' || !e.time || e.private || e.planned) continue;
    const raw = typeof e.note === 'string' ? e.note.trim() : '';
    if (!raw || !isProseSafeText(raw)) continue;
    if (NEGATION_RE.test(raw) || OTHER_SUBJECT_RE.test(raw) || HYPOTHETICAL_RE.test(raw)) continue;
    const match = raw.match(RELATION_RE);
    if (!match) continue;
    const tw = timeWord(e.time);
    if (!tw) continue;
    picked = {
      event: e,
      a: match[1],
      verb: match[2],
      b: match[3],
      loc: match[4],
      action: raw.replace(/[。！]+$/, ''),
      tw,
    };
    break;
  }

  if (!picked) return null;

  const { event, a, verb, b, loc, action, tw } = picked;
  const subject = name || '宝宝';
  const hasColor = COLOR_RE.test(a) || COLOR_RE.test(b);

  if (style === 'parent') {
    if (reflectionId === 'sleep_more_zhougong') {
      return {
        event,
        voice: 'parent_zhougong',
        title: `${a}${verb}在${b}${loc}`,
        paragraph: hasColor
          ? `${tw}，你${action}。写到这里，我连颜色都舍不得省掉`
          : `${tw}，你${action}。写到这里，我连细节都舍不得省掉`,
      };
    }
    return {
      event,
      voice: 'parent_quiet',
      title: `给${a}和${b}留一页`,
      paragraph: `${tw}，你${action}。我喜欢这个画面，真想把它夹在这一页里`,
    };
  }

  if (style === 'baby') {
    return {
      event,
      voice: 'baby_milk',
      title: `我的${a}和${b}`,
      paragraph: hasColor
        ? `${tw}，我${action}。真希望长大以后，我还能记得它们的颜色`
        : `${tw}，我${action}。真希望长大以后，我还能记得这一刻`,
    };
  }

  if (reflectionId === 'sleep_more_dream') {
    return {
      event,
      voice: 'storybook_dream',
      title: `${a}和${b}的故事`,
      paragraph: `把书翻到${tw}这一页。${subject}${action}。要是给这页配幅画，就从这两样东西画起吧`,
    };
  }

  return {
    event,
    voice: 'storybook_warm',
    title: `${a}和${b}之间`,
    paragraph: `${tw}的故事很短，短得一行就写得下。${subject}${action}`,
  };
}

function selectStoryNote(narrative, events, main, focus, verifiedComparisons) {
  if (!narrative || typeof narrative !== 'object') return;
  const slots = ['morning', 'midday', 'evening'];
  const timeOnlyRe = /^(到了?(清晨|早上|上午|中午|午后|下午|傍晚|晚上|夜里|白天)|清晨|早上|上午|中午|午后|下午|傍晚|晚上|夜里)[，。！？!?]*$/;
  const bedtimeRe = /(晚安|好梦)/;
  const zhougongRe = /周公/;
  const isTimeOnly = (text) => typeof text === 'string' && timeOnlyRe.test(text.trim());
  const slotOf = (event) => {
    if (!event || !event.time || typeof event.time.getHours !== 'function') return '';
    const hour = event.time.getHours();
    return hour < 12 ? 'morning' : hour < 17 ? 'midday' : 'evening';
  };
  const clearNonTime = (slot) => {
    if (narrative[slot] && !isTimeOnly(narrative[slot])) narrative[slot] = '';
  };

  if (main) {
    for (const slot of slots) clearNonTime(slot);
    return;
  }

  const list = Array.isArray(events) ? events : [];
  const storyEvent = (focus && focus.event && focus.event.time)
    ? focus.event
    : list.find((event) => (
      event
      && event.kind === 'moment'
      && event.time
      && typeof event.note === 'string'
      && isProseSafeText(event.note)
      && !NEGATION_RE.test(event.note)
      && !OTHER_SUBJECT_RE.test(event.note)
    )) || null;

  if (storyEvent) {
    const targetSlot = slotOf(storyEvent);
    narrative.opening = '';
    narrative.ending = '';
    for (const slot of slots) {
      if (slot !== targetSlot) {
        clearNonTime(slot);
      } else if (slot !== 'evening' && typeof narrative[slot] === 'string' && bedtimeRe.test(narrative[slot])) {
        narrative[slot] = '';
      }
    }
    return;
  }

  const bySlot = new Set();
  for (const [event, cmp] of verifiedComparisons.entries()) {
    if (cmp.kind === 'nightSleep' && cmp.current > cmp.reference) bySlot.add(slotOf(event));
  }
  for (const slot of slots) {
    const line = String(narrative[slot] || '').trim();
    if (!line) continue;
    if (bySlot.has(slot) && zhougongRe.test(line)) continue;
    clearNonTime(slot);
  }
}

function letterFocus(focus, narrative, r67 = false) {
  if (!focus || !focus.event || typeof focus.event.note !== 'string') return focus;
  const trimmed = focus.event.note.trim();
  const match = trimmed.match(/^把([一-龥]{1,8})(叠|放|摆|搭)在([一-龥]{1,8})(上|里|中|边)[。！]?$/);
  if (!match) return focus;
  const [, itemA, , itemB, pos] = match;
  const action = trimmed.replace(/[。！]+$/, '');
  let index = 0;
  if (r67) {
    const clean = String((narrative && narrative.morning) || '')
      .trim()
      .replace(/[，。！？、；：,.!?;:\s]/g, '');
    const openers = ['我想记住这一刻', '我真开心', '我心里暖暖的', '我有点舍不得', '我很期待'];
    index = openers.findIndex((prefix) => clean.startsWith(prefix));
    if (index < 0) index = clean.length % 5;
  } else {
    const hour = focus.event.time.getHours();
    const slot = hour < 12 ? 'morning' : hour < 17 ? 'midday' : 'evening';
    const note = String((narrative && narrative[slot]) || '').trim();
    const rules = [
      [/小题大做|偏心/, 1],
      [/顺序|颜色|红一黄/, 0],
      [/长大|未来/, 2],
      [/书签|书页/, 3],
      [/记住|留住/, 4]
    ];
    const hit = rules.find(([re]) => re.test(note));
    index = hit ? hit[1] : (note ? note.replace(/[，。！？、；：,.!?;:\s]/g, '').length % 5 : 4);
  }
  const titles = [
    `${itemA}和${itemB}`,
    `${itemB}${pos}的${itemA}`,
    `关于${itemA}与${itemB}`,
    `${itemA}与${itemB}的小片刻`,
    `留住${itemA}和${itemB}`,
  ];
  const when = timeWord(focus.event.time);
  const paragraphs = r67 ? [
    `${when}，你${action}`,
    `到了${when}，你${action}`,
    `${when}那会儿，你${action}`,
    `就在${when}，你${action}`,
    `${when}的时候，你${action}`,
  ] : [
    `${when}，你${action}`,
    `这天${when}，你${action}`,
    `${when}那会儿，你${action}`,
    `就在${when}，你${action}`,
    `${when}的时候，你${action}`,
  ];
  return {
    ...focus,
    edition: index,
    title: titles[index],
    paragraph: paragraphs[index],
  };
}

function letterLines(index, kind, a, b) {
  if (kind === 'morning') {
    return [
      `早上醒来，昨晚这一觉${a}。早上这顿奶，你${b}。`,
      `你早上醒来的时候，昨晚那一觉已经${a}。今天的第一顿奶${b}。`,
      `早上醒来，算下来昨晚这一觉${a}。早上的奶，你${b}。`,
      `早上醒来，昨晚那一觉${a}。早上喝的这顿奶${b}。`,
      `早上醒来时，昨晚的一觉${a}。今天早上的奶，你${b}。`
    ][index];
  }
  if (kind === 'midday') {
    return [
      `午餐吃的是${a}。下午，你睡了午觉。`,
      `今天的午餐是${a}。到了下午，你睡了个午觉。`,
      `午餐吃了${a}。到了下午，你睡了午觉。`,
      `午餐你吃了${a}。下午的时候，你睡了午觉。`,
      `这顿午餐是${a}。下午，你睡了个午觉。`
    ][index];
  }
  if (kind === 'evening') {
    return [
      `晚饭吃了${a}。晚上喝过奶，后来你入睡了。`,
      `晚饭吃的是${a}。晚上喝了奶。后来，你入睡了。`,
      `今天的晚饭是${a}。晚上喝了奶。后来你入睡了。`,
      `晚饭你吃了${a}。到了晚上喝了奶。后来，你入睡了。`,
      `这顿晚饭是${a}。晚上喝过奶。后来，你入睡了。`
    ][index];
  }
  return '';
}

function storyParagraphs(clauses, focus) {
  if (!Array.isArray(clauses) || clauses.length === 0) return '';
  const voice = focus && typeof focus.voice === 'string' ? focus.voice : 'parent_zhougong';
  const focusPara = focus && typeof focus.paragraph === 'string' ? focus.paragraph.trim() : '';

  const withPeriod = (text) => {
    const s = String(text || '').trim();
    if (!s) return '';
    return /[。！？]$/.test(s) ? s : `${s}。`;
  };

  const isFocus = (text) => Boolean(focusPara && String(text || '').trim() === focusPara);

  const renderMorningPair = (subj, sleepCmp, milkCmp) => {
    if (Number.isInteger(focus?.edition)) return letterLines(focus.edition, 'morning', sleepCmp, milkCmp);
    switch (voice) {
      case 'baby_milk':
        return `我早上醒来。这一觉${sleepCmp}，早上的奶倒${milkCmp}。`;
      case 'storybook_dream':
        return `${subj ? `故事从${subj}早上醒来写起` : '故事从早上醒来写起'}。昨夜${sleepCmp}，早上的奶${milkCmp}。`;
      case 'parent_quiet':
        return `这一天从早上醒来记起，${subj ? `${subj}` : '这一觉'}${sleepCmp}。早上的奶也记下，${milkCmp}。`;
      case 'storybook_warm':
        return `新的一页写到${subj}早上醒来，昨夜${sleepCmp}。早上的奶则${milkCmp}。`;
      case 'parent_zhougong':
      default:
        return `早上醒来，昨晚这一觉${sleepCmp}。早上这顿奶，你${milkCmp}。`;
    }
  };

  const renderMiddayPair = (subj, dish) => {
    if (Number.isInteger(focus?.edition)) return letterLines(focus.edition, 'midday', dish);
    switch (voice) {
      case 'baby_milk':
        return `我午餐吃了${dish}，下午还睡了午觉。`;
      case 'storybook_dream':
        return `${subj}午餐吃的是${dish}，下午睡了午觉。`;
      case 'parent_quiet':
        return `午餐这顿吃了${dish}，下午睡了午觉。`;
      case 'storybook_warm':
        return `${subj}午餐吃了${dish}，下午睡了午觉。`;
      case 'parent_zhougong':
      default:
        return `午餐吃了${dish}，下午也睡了午觉。`;
    }
  };

  const renderEveningTriple = (subj, dinner) => {
    if (Number.isInteger(focus?.edition)) return letterLines(focus.edition, 'evening', dinner);
    switch (voice) {
      case 'baby_milk':
        return `晚饭我吃了${dinner}。晚上喝了奶，后来就入睡了。`;
      case 'storybook_dream':
        return `晚饭吃的是${dinner}。晚上喝过奶，后来${subj}入睡了。`;
      case 'parent_quiet':
        return `晚饭吃了${dinner}。晚上喝了奶，再往下写，就是你入睡的时间了。`;
      case 'storybook_warm':
        return `晚饭是${dinner}。晚上喝了奶，${subj}的故事就写到入睡这一刻。`;
      case 'parent_zhougong':
      default:
        return `晚饭吃了${dinner}，晚上喝了奶。这一天就写到你入睡了。`;
    }
  };

  const morningWakeRe = /^早上醒来，([^，。]*?)(比昨天(?:多睡|少睡)[^，。]*)$/;
  const morningMilkRe = /^([^，。]*?)早上的奶(比平时(?:多喝|少喝)[^，。]*)$/;
  const lunchRe = /^()午餐吃了(.+)$/;
  const napRe = /^([^，。]*?)下午睡了午觉$/;
  const dinnerRe = /^()晚饭吃了(.+)$/;
  const eveningMilkRe = /^([^，。]*?)晚上喝了奶$/;
  const nightSleepRe = /^([^，。]*?)晚上开始夜睡$/;

  const list = clauses.map((c) => String(c || '').trim()).filter(Boolean);
  const paragraphs = [];
  let buffer = [];

  const flushBuffer = () => {
    if (buffer.length > 0) {
      paragraphs.push(buffer.join(''));
      buffer = [];
    }
  };

  for (let i = 0; i < list.length; ) {
    const cur = list[i];
    if (isFocus(cur)) {
      flushBuffer();
      paragraphs.push(withPeriod(cur));
      i += 1;
      continue;
    }

    if (i + 2 < list.length && !isFocus(list[i + 1]) && !isFocus(list[i + 2])) {
      const mDinner = cur.match(dinnerRe);
      const mMilk = list[i + 1].match(eveningMilkRe);
      const mSleep = list[i + 2].match(nightSleepRe);
      if (mDinner && mMilk && mSleep) {
        const subj = mSleep[1] || mDinner[1] || mMilk[1] || '';
        buffer.push(renderEveningTriple(subj, mDinner[2]));
        i += 3;
        continue;
      }
    }

    if (i + 1 < list.length && !isFocus(list[i + 1])) {
      const mWake = cur.match(morningWakeRe);
      const mMilk = list[i + 1].match(morningMilkRe);
      if (mWake && mMilk) {
        buffer.push(renderMorningPair(mWake[1] || '', mWake[2], mMilk[2]));
        i += 2;
        continue;
      }

      const mLunch = cur.match(lunchRe);
      const mNap = list[i + 1].match(napRe);
      if (mLunch && mNap) {
        const subj = mLunch[1] || mNap[1] || '';
        buffer.push(renderMiddayPair(subj, mLunch[2]));
        i += 2;
        continue;
      }
    }

    buffer.push(withPeriod(cur));
    i += 1;
  }

  flushBuffer();
  return paragraphs.filter(Boolean).join('\n\n');
}

function composePeriodSentence(bucket, items, verifiedComparisons, style, name, endedSleepIds, historical, focus = null, snapshot = false) {
  const clauses = [];
  const prefix = bucket === 'morning' ? '早上' : bucket === 'midday' ? '中午' : '晚上';
  const subject = style === 'baby' ? '我' : style === 'storybook' ? name : '';
  let mentionedNap = false;
  let mentionedMilk = false;
  let mentionedWater = false;
  const hasCoreEvents = !historical && !snapshot && items.some(event =>
    event.kind === 'moment' || event.kind === 'mealMoment' || event.kind === 'meal' ||
    event.kind === 'sleepEnd' || (event.kind === 'milk' && event.amount > 0)
  );

  for (const event of items) {
    const period = timeWord(event.time);
    if (event.kind === 'sleepEnd' && event.sleepType === '夜间睡眠') {
      const wake = historical ? '早上' : period;
      const mag = nightMagnitude(verifiedComparisons.get(event));
      if (mag) {
        clauses.push(`${wake}醒来，${subject}${mag}`);
      } else {
        clauses.push(`${style === 'storybook' ? name : ''}${wake}结束了夜里的睡眠`);
      }
    } else if (event.kind === 'sleepEnd' && event.sleepType === '小睡') {
      if (!mentionedNap) {
        mentionedNap = true;
        const when = !historical ? period : bucket === 'morning' ? '上午' : bucket === 'midday' ? '下午' : '傍晚';
        clauses.push(when === '下午' ? '下午睡了午觉' : `${when}小睡了一会儿`);
      }
    } else if (event.kind === 'sleepStart') {
      if (event.id && endedSleepIds.has(event.id)) continue;
      if (event.sleepType === '夜间睡眠') {
        clauses.push(`${style === 'storybook' ? name : ''}${historical ? '晚上' : period}开始夜睡`);
      } else if (!mentionedNap) {
        mentionedNap = true;
        const when = !historical ? period : bucket === 'morning' ? '上午' : bucket === 'midday' ? '下午' : '晚上';
        clauses.push(`${when}开始小睡`);
      }
    } else if (event.kind === 'milk') {
      const comp = verifiedComparisons.get(event);
      const mag = milkMagnitude(comp);
      const milkWhen = !historical ? period
        : bucket === 'morning'
        ? (event.time && event.time.getHours() >= 9 ? '上午' : '早上')
        : (bucket === 'midday' ? '下午' : '晚上');
      if (mag) {
        clauses.push(`${milkWhen}的奶${mag}`);
        mentionedMilk = true;
      } else if (!mentionedMilk) {
        mentionedMilk = true;
        if (event.amount === 0 && hasCoreEvents) continue;
        if (event.amount === 0) clauses.push(`${milkWhen}留了一笔奶量记录`);
        else clauses.push(`${milkWhen}喝了奶`);
      }
    } else if (event.kind === 'water') {
      if (hasCoreEvents) continue;
      if (!mentionedWater && event.amount > 0) {
        mentionedWater = true;
        clauses.push('喝了点水');
      }
    } else if (event.kind === 'meal') {
      const food = sanitizeProseFood(event.food);
      const mealBucket = event.time.getHours() === 11 ? 'midday' : bucket;
      const mealWord = event.slot === '早餐' || (mealBucket === 'morning' && !event.slot)
        ? '早餐'
        : event.slot === '午餐' || (mealBucket === 'midday' && !event.slot)
          ? '午餐'
          : event.slot === '晚餐' || (bucket === 'evening' && !event.slot)
            ? '晚饭'
            : '辅食';
      if (food) clauses.push(`${mealWord}吃了${food}`);
      else clauses.push(`记了一顿${mealWord}`);
    } else if (event.kind === 'moment') {
      if (focus?.event === event) {
        clauses.push(focus.paragraph);
      } else if (isProseSafeText(event.note)) {
        clauses.push(`记下了一段小事：${clean(event.note).replace(/[。！？]+$/u, '')}`);
      }
    } else if (event.kind === 'mealMoment') {
      if (isProseSafeText(event.note)) {
        clauses.push(`餐食随记写着「${clean(event.note).replace(/[。！？]+$/u, '')}」`);
      }
    } else if (event.kind === 'task') {
      if (hasCoreEvents) continue;
      clauses.push(`${historical ? prefix : period}作息表里勾了${event.taskName}`);
    }
  }
  if (!clauses.length) return '';
  if (focus) return storyParagraphs(clauses, focus);
  return clauses.join(snapshot ? '；' : '。') + '。';
}

function composeLockedBody(events, verifiedComparisons, hasConflictingSleep, mainCandidate, style, name, narrative = null, legacy = false, historical = false, snapshot = false, focus = null, r66 = false, r84 = false) {
  const consumed = new Set(mainCandidate ? [mainCandidate.key] : []);
  const endedSleepIds = new Set(events.filter(e => e.kind === 'sleepEnd' && e.id).map(e => e.id));
  const paragraphs = [];

  const opening = openingFor(mainCandidate, style, name, r84);
  if (opening) paragraphs.push(narrative?.opening ? `${narrative.opening}\n\n${opening}` : opening);

  const buckets = { morning: [], midday: [], evening: [] };
  const untimed = [];
  for (const event of events) {
    if (consumed.has(eventKey(event))) continue;
    if (!event.time) {
      untimed.push(event);
      continue;
    }
    const hour = event.time.getHours();
    if (hour < (historical ? 11 : 12)) buckets.morning.push(event);
    else if (hour < 17) buckets.midday.push(event);
    else buckets.evening.push(event);
  }

  const periodLines = [];
  const focusPara = focus && typeof focus.paragraph === 'string' ? focus.paragraph.trim() : '';
  for (const key of ['morning', 'midday', 'evening']) {
    const line = composePeriodSentence(key, buckets[key], verifiedComparisons, style, name, endedSleepIds, historical, focus, snapshot);
    const hasFocus = Boolean(focusPara && line && line.includes(focusPara));
    let isTransition = false;
    if (!snapshot && narrative?.[key]) {
      const text = narrative[key];
      // A transition labels the entire paragraph, even if several events share a bucket.
      const eventPeriods = buckets[key].map(event => timeWord(event.time));
      const asideOk = acceptsAside(text, key, eventPeriods);
      if (r66) {
        isTransition = asideOk;
        if (!line || !isTransition) {
          narrative[key] = '';
        }
      } else {
        const hasTimeWord = /(?:清晨|早上|上午|中午|午后|下午|傍晚|晚上|夜里|深夜)/.test(text);
        isTransition = asideOk && hasTimeWord;
        const isSafeNote = asideOk || (!checkReflection(text, key) && isPersonalNote(text));
        const afternoonOk = !text.includes('这个下午') || eventPeriods.includes('下午');
        const nightOk = !/(?:晚安|好梦)/.test(text) || key === 'evening';
        const needsColor = /(?:颜色|一红一黄|顺序)/.test(text);
        const noteColors = new Set(String(focus?.event?.note || '').match(/[红黄蓝绿白黑粉紫橙灰棕]/g) || []);
        const colorOk = !needsColor || (hasFocus && noteColors.size >= 2 && (!text.includes('一红一黄') || (noteColors.has('红') && noteColors.has('黄'))));
        if (!line || !isSafeNote || !afternoonOk || !nightOk || !colorOk) {
          narrative[key] = '';
        }
      }
    }
    if (line) {
      if (!legacy && narrative?.[key]) {
        if (r66 || isTransition || snapshot) {
          periodLines.push(`${narrative[key]}\n${line}`);
        } else if (hasFocus) {
          const focusAnchor = !focusPara.endsWith('。') && line.includes(`${focusPara}。`) ? `${focusPara}。` : focusPara;
          periodLines.push(line.replace(focusAnchor, `${focusAnchor}\n${narrative[key]}`));
        } else {
          periodLines.push(`${line}\n${narrative[key]}`);
        }
      } else {
        periodLines.push(line);
      }
    }
  }
  if (periodLines.length) {
    const bridge = legacy ? ['morning', 'midday', 'evening'].map(key => narrative?.[key] || '').filter(Boolean) : [];
    paragraphs.push(bridge.length ? periodLines.map((line, index) => bridge[index] ? `${bridge[index]}\n${line}` : line).join('\n\n') : periodLines.join(focus ? '\n\n' : '\n'));
  }

  const extraClauses = [];
  for (const event of untimed) {
    if (event.kind === 'new-food') {
      const food = sanitizeProseFood(event.food);
      if (food) extraClauses.push(`第一次尝了${food}`);
    } else if (event.kind === 'tooth') {
      extraClauses.push('新添了一颗小牙的记录');
    } else if (event.kind === 'growth') {
      extraClauses.push('记了成长测量');
    } else if (event.kind === 'checkedMeal') {
      const food = sanitizeProseFood(event.food);
      if (food) extraClauses.push(`在餐单上勾了${food}`);
    } else if (event.kind === 'legacySleep') {
      if (!extraClauses.includes('留有当天的睡眠记录')) extraClauses.push('留有当天的睡眠记录');
    } else if (event.kind === 'moment' && isProseSafeText(event.note)) {
      extraClauses.push(`留下一段生活随记：${clean(event.note).replace(/[。！？]+$/u, '')}`);
    } else if (event.kind === 'mealMoment' && isProseSafeText(event.note)) {
      extraClauses.push(`餐食随记写着「${clean(event.note).replace(/[。！？]+$/u, '')}」`);
    }
  }
  if (extraClauses.length) paragraphs.push(`另外，今天还${extraClauses.join('，')}。`);
  if (hasConflictingSleep) paragraphs.push('当天另有时间重合的睡眠记录，留在下面明细里待核对。');
  if (!paragraphs.length && events.length) {
    paragraphs.push('今天的详细记录已整理在下方「今天的小记录」里。');
  }
  if (narrative?.ending) paragraphs.push(narrative.ending);
  return paragraphs.join('\n\n');
}

const NARRATIVE_KEYS = new Set(['title', 'opening', 'morning', 'midday', 'evening', 'ending']);
const NARRATIVE_FACT_CUE_RE = /会自己|独立|走路|翻身|会爬|第一次|喝奶|喝水|奶量|吃了|午餐|晚饭|早餐|睡眠|小睡|醒来|开始|结束|新牙|草莓|米饭|辅食/u;
function isSafeNarrativeText(value) {
  const text = clean(value);
  return text.length <= 220 && (!text || !SENSITIVE_RE.test(text))
    && !/[0-9０-９]/u.test(text) && !/\d{1,2}:\d{2}|\d+\s*(?:ml|毫升|g|克|分钟|小时|kg|cm)/iu.test(text)
    && !/[\u0000-\u001f]/u.test(text);
}
function normalizeNarrative(value, historical = false) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || Object.keys(value).some(key => !NARRATIVE_KEYS.has(key))) return null;
  const narrative = {};
  for (const key of NARRATIVE_KEYS) {
    if (typeof value[key] !== 'string') return null;
    const safe = isSafeNarrativeText(value[key]) && (key === 'title' || !NARRATIVE_FACT_CUE_RE.test(value[key]));
    if (!safe) return null;
    narrative[key] = historical || key === 'title' || (!checkReflection(value[key], key) && ((['morning', 'midday', 'evening'].includes(key) && isPersonalNote(value[key])) || acceptsAside(value[key], key))) ? clean(value[key]) : '';
  }
  return narrative;
}
function hasTitleAnchor(title, summary) {
  const candidate = clean(title), source = clean(summary);
  if (!candidate) return true;
  const chars = [...source].filter(char => /[\u4e00-\u9fff]/u.test(char));
  for (let index = 0; index < chars.length - 1; index++) {
    if (candidate.includes(chars[index] + chars[index + 1])) return true;
  }
  return false;
}

function composeNarrativeBody(facts, { style = 'parent', mainId, reflectionId, narrative } = {}) {
  const { events, hasConflictingSleep, verifiedComparisons, name } = extractDiaryEvidence(facts);
  const candidates = collectMainCandidates(events);
  const mainCandidate = mainId ? candidates.find(c => c.key === mainId) || null : candidates[0] || null;
  const flags = buildContextFlags(events, verifiedComparisons, mainCandidate);
  const allowed = eligibleReflections(flags);
  const reflection = reflectionId ? allowed.find(item => item.id === reflectionId)?.texts[style] || '' : '';
  const normalized = normalizeNarrative(narrative);
  const lockedBody = composeLockedBody(events, verifiedComparisons, hasConflictingSleep, mainCandidate, style, name, normalized);
  return { lockedBody, reflection };
}

export function combineCuratedBody(lockedBody, reflection = '') {
  const locked = typeof lockedBody === 'string' ? lockedBody.trim() : '';
  const extra = typeof reflection === 'string' ? reflection.trim() : '';
  return extra ? `${locked}\n\n${extra}` : locked;
}

export function curatedDraftOrigin(curated) {
  if (!curated || typeof curated !== 'object') return 'manual';
  return curated.mode === 'ai' ? 'ai' : 'local';
}

export function generateCuratedDiaryDraft(facts, options = {}) {
  return renderDraft(facts, options, false);
}

function renderDraft(facts, { style = 'parent', mainId, reflectionId, mode = 'local', narrative }, legacy, historical = false, snapshot = false, r66 = false, r67 = false, r84 = false) {
  if (!STYLES.has(style)) throw new RangeError('未知日记风格');
  const { events, hasConflictingSleep, verifiedComparisons, name } = extractDiaryEvidence(facts);
  if (!events.length && !hasConflictingSleep) {
    return {
      title: titleFor(null, [], style, name),
      body: '这一天暂时没有可写入日记的记录。你可以点击「自己写」记录想留下的小事。',
      style,
      curated: null
    };
  }
  const candidates = collectMainCandidates(events);
  let chosenMain = null;
  if (mainId === undefined) {
    chosenMain = candidates[0] || null;
  } else if (mainId !== null) {
    chosenMain = candidates.find(c => c.key === mainId) || null;
    if (!chosenMain) throw new Error('主线候选项无效');
  }

  const flags = buildContextFlags(events, verifiedComparisons, chosenMain);
  const allowedReflections = eligibleReflections(flags);
  let chosenReflectionId = reflectionId === undefined ? defaultReflectionId(flags) : reflectionId;
  if (!snapshot && !r66 && !r67 && reflectionId === undefined && mode !== 'ai') {
    chosenReflectionId = null;
  }
  if (
    !snapshot &&
    !r66 &&
    !r67 &&
    reflectionId === undefined &&
    !chosenMain &&
    (events.some((event) => event.kind === 'moment') ||
      (events.length > 0 &&
        events.every(
          (event) => event.kind === 'milk' || event.kind === 'meal' || event.kind === 'water'
        )) ||
      chosenReflectionId === 'daily_warm')
  ) {
    chosenReflectionId = null;
  }
  let reflectionObj = null;
  if (chosenReflectionId !== null) {
    reflectionObj = allowedReflections.find(r => r.id === chosenReflectionId) || null;
    if (!reflectionObj && snapshot && chosenReflectionId === 'milk_less_guess'
        && [...verifiedComparisons.values()].some(c => c.unit === 'ml' && c.current === 0 && c.delta < -10)) {
      reflectionObj = REFLECTION_POOL.find(r => r.id === chosenReflectionId);
    }
    if (!reflectionObj) throw new Error('感想候选项无效');
  }

  const normalizedNarrative = normalizeNarrative(narrative, snapshot);
  if (!snapshot && normalizedNarrative?.title && !supportedTitle(normalizedNarrative.title, chosenMain?.summary || '')) {
    normalizedNarrative.title = '';
  }
  const baseFocus = !chosenMain && !snapshot ? storyFocus(events, style, reflectionObj?.id || '', name) : null;
  const plainEvent = !chosenMain && !snapshot && !r66 && !r67 && !baseFocus
    ? (Array.isArray(events) ? events : []).find((event) => (
      event
      && event.kind === 'moment'
      && event.time
      && typeof event.note === 'string'
      && isProseSafeText(event.note)
      && !NEGATION_RE.test(event.note)
      && !OTHER_SUBJECT_RE.test(event.note)
    )) || null
    : null;
  const plainFocus = plainEvent ? { event: plainEvent, title: '', paragraph: plainEvent.note.trim(), para: plainEvent.note.trim() } : null;
  if (!snapshot && !r66 && !r67) selectStoryNote(normalizedNarrative, events, chosenMain, baseFocus || plainFocus, verifiedComparisons);

  const focus = (!r66 && normalizedNarrative && style === 'parent' && baseFocus ? letterFocus(baseFocus, normalizedNarrative, r67) : baseFocus) || plainFocus;
  const title = normalizedNarrative?.title || focus?.title || titleFor(chosenMain, events, style, name);
  const lockedBody = composeLockedBody(events, verifiedComparisons, hasConflictingSleep, chosenMain, style, name, normalizedNarrative, legacy, historical, snapshot, focus, r66, r84);
  const reflection = normalizedNarrative ? '' : reflectionObj ? reflectionObj.texts[style] : '';
  const body = combineCuratedBody(lockedBody, reflection);
  return {
    title,
    body,
    style,
    curated: {
      version: 1,
      mode: mode === 'ai' ? 'ai' : 'local',
      mainId: chosenMain ? chosenMain.key : null,
      reflectionId: reflectionObj ? reflectionObj.id : null,
      ...(normalizedNarrative ? { narrative: normalizedNarrative } : {}),
      lockedBody,
      reflection
    }
  };
}

export function verifyCuratedDraft(facts, { style, title, body, curated }, { allowLegacy = false } = {}) {
  if (!curated || typeof curated !== 'object' || curated.version !== 1) return false;
  if (!['local', 'ai'].includes(curated.mode)) return false;
  if (typeof curated.lockedBody !== 'string' || !curated.lockedBody.trim()) return false;
  if (typeof curated.reflection !== 'string' || curated.reflection.length > 300) return false;
  const narrative = curated.narrative === undefined ? undefined : normalizeNarrative(curated.narrative, allowLegacy);
  if (curated.narrative !== undefined && !narrative) return false;
  try {
    const matches = draft => Boolean(draft?.curated) && title === draft.title &&
      curated.lockedBody === draft.curated.lockedBody &&
      (!narrative || [...NARRATIVE_KEYS].every(key => curated.narrative[key] === draft.curated.narrative?.[key]));
    const tryRender = (legacy, snapshot, allow, r66 = false, r67 = false, r84 = false) => {
      try {
        return matches(renderDraft(facts, {
          style,
          mainId: curated.mainId,
          reflectionId: curated.reflectionId,
          narrative,
          mode: curated.mode
        }, legacy, snapshot, allow, r66, r67, r84));
      } catch {
        return false;
      }
    };
    // Only previously stored snapshots may match the earlier time buckets and paragraph grouping.
    const matchedLegacy = allowLegacy && (
      [[false, true], [true, true], [false, false]].some(([legacy, snapshot]) => tryRender(legacy, snapshot, true, false))
      || tryRender(false, false, false, true)
      || tryRender(false, false, false, false, true)
      || tryRender(false, false, false, false, false, true)
    );
    if (!matchedLegacy && !tryRender(false, false, false, false)) return false;
    if (body !== combineCuratedBody(curated.lockedBody, curated.reflection)) return false;
    return true;
  } catch {
    return false;
  }
}

export function buildCuratedAiRequest(facts, { style = 'parent' } = {}) {
  if (!STYLES.has(style)) throw new RangeError('未知日记风格');
  const basePayload = buildAiDiaryPayload(facts, { style });
  const { events, verifiedComparisons } = extractDiaryEvidence(facts);
  const rawMains = collectMainCandidates(events).slice(0, 9);

  // Use opaque short IDs so raw database record IDs are never sent over the network.
  const mainKeyByOpaque = new Map();
  const mainCandidates = rawMains.map((item, idx) => {
    const opaqueId = `m${idx}`;
    mainKeyByOpaque.set(opaqueId, item.key);
    return { id: opaqueId, summary: item.summary.slice(0, 180) };
  });
  mainCandidates.push({ id: 'none', summary: '无特别主线，按日常自然简写' });
  mainKeyByOpaque.set('none', null);

  // Compute eligible reflections for each possible main choice (all flags except hasMilestone are invariant).
  const flagsWithBest = buildContextFlags(events, verifiedComparisons, rawMains[0] || null);
  const reflectionCandidates = eligibleReflections(flagsWithBest).slice(0, 10).map(item => ({
    id: item.id,
    hint: item.hint
  }));

  const payload = {
    protocol: 'select-v1',
    style,
    lines: basePayload.lines,
    mainCandidates,
    reflectionCandidates
  };

  function resolveSelection(selection) {
    if (!selection || typeof selection !== 'object' || selection.protocol !== 'select-v1') {
      throw new Error('AI 选稿返回格式异常，原稿保留。');
    }
    const { mainId, reflectionId } = selection;
    if (typeof mainId !== 'string' || !mainKeyByOpaque.has(mainId)) {
      throw new Error('AI 未通过选稿校验，原稿保留。');
    }
    const resolvedMainKey = mainKeyByOpaque.get(mainId);
    const chosenMain = resolvedMainKey ? rawMains.find(c => c.key === resolvedMainKey) || null : null;
    const actualFlags = buildContextFlags(events, verifiedComparisons, chosenMain);
    const actualAllowedIds = new Set(eligibleReflections(actualFlags).map(r => r.id));
    if (typeof reflectionId !== 'string' || !actualAllowedIds.has(reflectionId)) {
      throw new Error('AI 未通过选稿校验，原稿保留。');
    }
    return generateCuratedDiaryDraft(facts, {
      style,
      mainId: resolvedMainKey,
      reflectionId,
      mode: 'ai'
    });
  }

  return { payload, resolveSelection };
}

export function buildCuratedNarrativeRequest(facts, { style = 'parent' } = {}) {
  if (!STYLES.has(style)) throw new RangeError('未知日记风格');
  const basePayload = buildAiDiaryPayload(facts, { style });
  const { events } = extractDiaryEvidence(facts);
  const rawMains = collectMainCandidates(events).slice(0, 9);
  const mainKeyByOpaque = new Map();
  const mainCandidates = rawMains.map((item, index) => {
    const id = `m${index}`;
    mainKeyByOpaque.set(id, item.key);
    return { id, summary: item.summary.slice(0, 180) };
  });
  mainCandidates.push({ id: 'none', summary: '无特别主线，按日常自然简写' });
  mainKeyByOpaque.set('none', null);
  const payload = {
    protocol: 'narrative-v1', style, facts: basePayload.lines, mainCandidates,
    output: ['mainId', 'title', 'opening', 'morning', 'midday', 'evening', 'ending']
  };
  function resolveNarrative(selection) {
    if (!selection || typeof selection !== 'object' || Array.isArray(selection)
      || Object.keys(selection).sort().join(',') !== 'ending,evening,mainId,midday,morning,opening,title') {
      throw new Error('AI 叙事返回格式异常，原稿保留。');
    }
    if (typeof selection.mainId !== 'string' || !mainKeyByOpaque.has(selection.mainId)) {
      throw new Error('AI 未通过主线校验，原稿保留。');
    }
    if (selection && selection.mainId === 'none') {
      const focus = storyFocus(events, style, '', '宝宝');
      if (focus && focus.event && focus.event.time) {
        const hour = focus.event.time.getHours();
        const slot = hour < 12 ? 'morning' : hour < 17 ? 'midday' : 'evening';
        const raw = selection[slot];
        const action = String(focus.event.note || '').trim().replace(/[。！]+$/, '');
        if (typeof raw === 'string' && raw.length <= 220 && action) {
          const trimmed = raw.trim();
          if (trimmed.startsWith(`${action}，`)) {
            const tail = trimmed.slice(action.length + 1).trim();
            if (tail && isPersonalNote(tail) && !checkReflection(tail, slot)) {
              selection = { ...selection, [slot]: tail };
            }
          }
        }
      }
    }
    const narrative = normalizeNarrative({ title: selection.title, opening: selection.opening, morning: selection.morning,
      midday: selection.midday, evening: selection.evening, ending: selection.ending });
    if (!narrative) throw new Error('AI 叙事含有未授权事实或格式异常，原稿保留。');
    const summary = mainCandidates.find(item => item.id === selection.mainId)?.summary || '';
    // A generic model title is safe to discard because the local title is
    // derived from the verified main event. Do not reject the whole draft for
    // this recoverable presentation issue.
    if (!hasTitleAnchor(narrative.title, summary)) narrative.title = '';
    return generateCuratedDiaryDraft(facts, {
      style, mainId: mainKeyByOpaque.get(selection.mainId), reflectionId: null,
      narrative, mode: 'ai'
    });
  }
  return { payload, resolveNarrative };
}

export function buildDiaryRecordCard(facts) {
  if (!facts || typeof facts !== 'object' || !Array.isArray(facts.entries)) {
    return { items: [], comparisons: [], totals: [] };
  }
  const { date, events, hasConflictingSleep, verifiedComparisons } = extractDiaryEvidence(facts);
  const prevDay = yesterday(date);
  const items = [];
  let milkTotal = 0, milkCount = 0;
  let waterTotal = 0, waterCount = 0;
  let mealCount = 0, mealGramCount = 0, mealGrams = 0;
  let completedSleepCount = 0, completedSleepMin = 0, hasOvernightSleep = false;

  for (const event of events) {
    const time = hhmm(event.time) || '当日';
    if (event.kind === 'sleepEnd') {
      completedSleepCount++;
      completedSleepMin += event.minutes;
      let suffix = '';
      if (event.start && localDate(event.start) === prevDay) {
        hasOvernightSleep = true;
        suffix = `（跨夜，昨晚 ${hhmm(event.start)} 开始）`;
      } else if (event.start) {
        suffix = `（${hhmm(event.start)} 开始）`;
      }
      items.push({ time, text: `${event.sleepType}结束，共 ${durationText(event.minutes)}${suffix}` });
    } else if (event.kind === 'sleepStart') {
      items.push({ time, text: `开始${event.sleepType}` });
    } else if (event.kind === 'legacySleep') {
      items.push({ time, text: `${event.sleepType} ${durationText(event.minutes)}（当日切片）` });
    } else if (event.kind === 'milk') {
      milkCount++;
      milkTotal += event.amount;
      items.push({ time, text: `喝奶 ${formatNum(event.amount)} ml` });
    } else if (event.kind === 'water') {
      waterCount++;
      waterTotal += event.amount;
      items.push({ time, text: `喝水 ${formatNum(event.amount)} ml` });
    } else if (event.kind === 'meal') {
      mealCount++;
      const gramMatch = /^\s*(\d+(?:\.\d+)?)\s*(?:g|克)\s*$/iu.exec(event.portion || '');
      if (gramMatch && Number.isFinite(Number(gramMatch[1]))) {
        mealGramCount++;
        mealGrams += Number(gramMatch[1]);
      }
      const portion = event.portion ? `（${event.portion}）` : '';
      const slot = event.slot ? event.slot + " " : "";
      items.push({ time, text: "实际餐食：" + slot + event.food + portion });
    } else if (event.kind === 'checkedMeal') {
      items.push({ time, text: `菜单勾选：${event.food}（仅标记吃过，未记实际用餐）` });
    } else if (event.kind === 'moment') {
      items.push({ time, text: `生活随记：${event.note}` });
    } else if (event.kind === 'mealMoment') {
      items.push({ time, text: `餐食随记：${event.note}` });
    } else if (event.kind === 'new-food') {
      items.push({ time, text: `首次尝试：${event.food}` });
    } else if (event.kind === 'tooth') {
      items.push({ time, text: `第 ${event.number} 颗牙` });
    } else if (event.kind === 'growth') {
      items.push({ time, text: `成长测量：${event.values.join('、')}` });
    } else if (event.kind === 'task') {
      items.push({ time, text: `作息勾选：${event.taskName}（仅标记完成）` });
    }
  }

  const comparisons = [];
  for (const comp of verifiedComparisons.values()) {
    if (comp.kind === 'nightSleep') {
      const diff = comp.current - comp.reference;
      const diffText = diff === 0 ? '持平' : `${diff > 0 ? '多' : '少'} ${durationText(Math.abs(diff))}`;
      comparisons.push(`夜睡对比：本次 ${durationText(comp.current)}，昨天 ${durationText(comp.reference)}（${diffText}）`);
    } else if (comp.kind === 'firstMilkRecent') {
      const diff = comp.delta;
      const diffText = diff === 0 ? '持平' : `${diff > 0 ? '多' : '少'} ${formatNum(Math.abs(diff))} ml`;
      comparisons.push(`首顿奶对比：本次 ${formatNum(comp.current)} ml，近 7 天 ${comp.sampleCount} 个有效日中位数 ${formatNum(comp.reference)} ml（${diffText}）`);
    } else if (comp.kind === 'firstMilk') {
      const diff = comp.delta;
      const diffText = diff === 0 ? '持平' : `${diff > 0 ? '多' : '少'} ${formatNum(Math.abs(diff))} ml`;
      comparisons.push(`首顿奶对比：本次 ${formatNum(comp.current)} ml，昨天 ${formatNum(comp.reference)} ml（${diffText}）`);
    }
  }

  const totals = [];
  if (milkCount > 0) totals.push(`喝奶汇总：${formatNum(milkTotal)} ml（${milkCount} 次）`);
  if (waterCount > 0) totals.push(`喝水汇总：${formatNum(waterTotal)} ml（${waterCount} 次）`);
  if (mealCount > 0) {
    if (mealGramCount === mealCount) totals.push(`实际餐食汇总：${mealCount} 顿，共 ${formatNum(mealGrams)} g`);
    else if (mealGramCount > 0) totals.push(`实际餐食汇总：${mealCount} 顿（其中 ${mealGramCount} 顿已记克数，共 ${formatNum(mealGrams)} g；其余未记克数）`);
    else totals.push(`实际餐食汇总：${mealCount} 顿（未记录克数）`);
  }
  if (hasConflictingSleep) {
    totals.push('睡眠汇总：存在时间重合记录，未自动合计');
  } else if (completedSleepCount > 0) {
    totals.push(`已结束睡眠：${completedSleepCount} 段，共 ${durationText(completedSleepMin)}${hasOvernightSleep ? '（含跨夜完整时长）' : ''}`);
  }

  return { items, comparisons, totals };
}
