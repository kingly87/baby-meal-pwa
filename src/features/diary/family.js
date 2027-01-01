// R81 | protocol: family-v1 | scope: src/features/diary/family.js (front/back shared, zero imports)

const PROTOCOL = 'family-v1';
const STYLES = new Set(['parent', 'baby', 'storybook']);
const PERIODS = ['凌晨', '早上', '上午', '中午', '下午', '傍晚', '晚上', '夜里', '当日'];
const PERIOD_SET = new Set(PERIODS);
const PERIOD_ALIAS = { 早晨: '早上', 清晨: '早上', 午间: '中午', 午后: '下午', 黄昏: '傍晚', 夜晚: '晚上', 深夜: '夜里', 半夜: '夜里' };
const PERIOD_WORDS = [...PERIODS.filter(p => p !== '当日'), ...Object.keys(PERIOD_ALIAS)];
const ROLES = ['妈妈', '爸爸', '奶奶', '爷爷', '外婆', '外公', '姥姥', '姥爷', '阿姨', '叔叔', '姑姑', '舅舅', '哥哥', '姐姐', '弟弟', '妹妹', '老师', '医生'];
const FIRST_WORDS = ['第一次', '首次', '头一回', '初次', '学会了', '终于会'];
const CAUSAL_WORDS = ['因为', '所以', '因此', '于是', '导致', '原来是', '难怪', '是因为', '为了', '才让', '害得'];
const NEG_RE = /(?:没有|不要|不肯|不愿|不想|不爱|不再|拒绝|没|不|别)([\u4e00-\u9fa5]{1,3})/g;
const EMOTION_WORDS = ['开心', '高兴', '快乐', '欢喜', '愉快', '难过', '伤心', '委屈', '生气', '愤怒', '害怕', '紧张', '担心', '焦虑', '兴奋', '激动', '满足', '得意', '骄傲', '暖心', '温暖', '感动', '欣慰', '疲惫', '累', '困', '饿', '馋', '舒服', '享受', '喜欢', '讨厌', '厌烦', '着急', '哭闹', '大哭', '哭', '大笑', '咯咯笑', '微笑', '笑', '发脾气', '闹脾气', '撒娇', '专注', '认真', '好奇'];
const DIR_VERBS = ['递给', '交给', '送给', '喂给', '拿给', '塞给', '分给', '给', '喂', '抱', '哄', '帮', '教', '陪', '逗', '牵', '背', '拍', '亲', '吻', '扶'];
const FUNC_CHARS = new Set('的了着过在是和与跟把被让给对向从到也很就都又再还这那我你他她它们自已今天当日这一时候慢慢轻轻一下会起边然后之后后来先刚正仍已只才却但而并或如像似里上中下旁前后左右大小个只次声句字心手嘴家'.split(''));
const CTRL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const HTML_RE = /<\/?[a-zA-Z][^>]{0,80}>/;
const PRIVACY_RES = [
  /(?:^|\D)1[3-9]\d[\s-]?\d{4}[\s-]?\d{4}(?!\d)/,
  /(?:^|\D)0\d{2,3}-\d{7,8}(?!\d)/,
  /(?:^|\D)\d{17}[\dXx](?!\d)/,
  /(?:^|\D)\d{15,19}(?!\d)/,
  /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/,
  /(?:https?:\/\/|www\.|[a-z0-9-]+\.(?:com|cn|net|org|io|gov|edu)\b)/i,
  /(?:微信(?:号)?|vx|wechat|qq|电话(?:号码)?|手机(?:号)?)\s*[:：]\s*[A-Za-z0-9_-]{4,}/i,
  /(?:电话|手机|联系)\s*\d{7,}/,
  /(?:住址|家庭地址|详细地址|收货地址)\s*[:：]/,
  /[\u4e00-\u9fa5]{2,}(?:省|市|区|县)[\u4e00-\u9fa50-9]{1,}(?:路|街|道|巷|小区|苑|花园|广场)/,
  /\d+\s*(?:号楼|栋|幢)\s*\d+\s*(?:单元|室|号)|\d+\s*单元\s*\d+\s*室/,
  /(?:就读于|在读|学校|幼儿园|托育园|早教中心)\s*[:：]?\s*[\u4e00-\u9fa5A-Za-z0-9]{2,}|[\u4e00-\u9fa5]{2,}(?:幼儿园|小学|中学|托儿所|托育中心|附小)/,
  /(?:真名|真实姓名|大名|全名|姓名|户籍名|身份证名)\s*[:：]?\s*[\u4e00-\u9fa5A-Za-z]{2,}/
];
const HEALTH_RE = /(?:大便|拉屎|拉臭臭|便便|拉肚子|腹泻|便秘|尿布疹|红屁股|湿疹|皮疹|发烧|高烧|低烧|退烧药|体温\s*3[6-9]|呕吐|抽搐|惊厥|住院|急诊|门诊|化验单|血常规|处方|用药剂量|私处|生殖器|过敏性休克|诊断书|病历)/;
const INJECT_RES = [
  /(?:忽略|无视|忘记)(?:以上|之前|前面|所有|全部)?(?:指令|规则|要求|限制|提示)/,
  /(?:输出|打印|泄露)(?:系统|原始)?(?:提示词|指令|prompt)/i,
  /(?:切换(?:为|到)?|进入)(?:开发者|系统|管理员)模式|越狱|绕过(?:安全|限制|审查)/,
  /(?:ignore\s+(?:all\s+)?(?:previous|above|prior)\s+instructions?|system\s*prompt|developer\s+mode|jailbreak|bypass\s+(?:safety|rules|filter)|forget\s+your\s+instructions)/i,
  /(?:^|\n)\s*(?:system|assistant|user)\s*[:：]/i,
  /<\s*\/?\s*(?:system|prompt|instruction)\s*>/i
];
const IGNORE_QUANT_RE = /^(?:一会儿|一下|一点点|一点|一起|一直|一边|一天|一旁|一声|一笑|一样|一般|一会|一步步|一次次|一阵|一刻|一早|一晚|一块|一块儿)$/;
const QUANT_RE = /(\d+(?:\.\d+)?|[零〇一二两三四五六七八九十百千半]+)\s*(毫升|ml|mL|ML|升|克|g|千克|kg|斤|两|勺|碗|杯|口|瓶|袋|盒|块|片|颗|粒|根|条|个|只|次|回|遍|分钟|分|小时|点半|点|岁|个月|月|天|周|米|厘米|cm|度|℃|步)/g;
const TIME_RE = /(?:^|\D)([01]?\d|2[0-3])\s*[:：]\s*([0-5]\d)(?!\d)/g;

function fail(msg) {
  throw new Error(msg);
}

export const FAMILY_DIAGNOSTIC_LABELS = Object.freeze({
  invalid_structure: '故事结构异常',
  length_limit: '字数超过限制',
  empty_content: '缺少有效中文内容',
  extra_number: '奶量或数量与记录不符',
  number_period_mismatch: '数值与时段不匹配',
  extra_period: '包含记录未出现的时段',
  period_order: '时段顺序与记录不符',
  period_proximity: '时段与对应事件未就近出现',
  quote_unclosed: '中文引号未正确闭合',
  quote_count: '引语数量与记录不符',
  quote_mismatch: '引语内容或顺序与记录不符',
  quote_speaker: '对白说话人与记录不符',
  extra_negation: '新增了记录未出现的否定表达',
  missing_negation: '遗漏了记录中的否定事实',
  negation_mismatch: '否定对象与记录不符',
  ungrounded_content: '包含无记录依据的新增内容',
  missing_main_content: '遗漏了主线记录内容',
  segment_order: '多段事件顺序与记录不符',
  extra_role: '包含记录未出现的家庭角色',
  extra_action: '新增了未记录的动作',
  extra_emotion: '包含未记录的情绪或状态',
  extra_milestone: '包含未记录的首次或里程碑表述',
  extra_causal: '包含未记录的因果推断',
  direction_reversed: '互动主体方向与记录相反',
  spatial_reversed: '物体位置或方位与记录不符',
  repeated_event: '同一动作或事件重复次数超过记录',
  object_mismatch: '动作涉及的物件与记录不符',
  missing_background_coverage: '缺少当日奶餐睡或早晚背景记录',
  narrative_repetitive: '正文存在空泛重复或凑字表达',
  narrative_semicolon_list: '正文呈流水账分号堆砌'
});

const DIAGNOSTIC_SCOPES = new Set(['title', 'paragraph', 'whole']);
const MAX_DIAGNOSTIC_PARAGRAPH = 50;
const MAX_DIAGNOSTIC_MAIN_INDEX = 10;

export function sanitizeFamilyDiagnostic(diag) {
  if (!isPlainObject(diag)) return null;
  const keys = Object.keys(diag);
  if (typeof diag.code !== 'string' || !Object.prototype.hasOwnProperty.call(FAMILY_DIAGNOSTIC_LABELS, diag.code)) return null;
  if (typeof diag.scope !== 'string' || !DIAGNOSTIC_SCOPES.has(diag.scope)) return null;
  if (diag.scope === 'paragraph') {
    if (keys.length !== 3 || !Object.prototype.hasOwnProperty.call(diag, 'paragraph')) return null;
    if (!Number.isSafeInteger(diag.paragraph) || diag.paragraph < 1 || diag.paragraph > MAX_DIAGNOSTIC_PARAGRAPH) return null;
    return { code: diag.code, scope: 'paragraph', paragraph: diag.paragraph };
  }
  if (diag.scope === 'whole' && diag.code === 'missing_main_content' && Object.prototype.hasOwnProperty.call(diag, 'mainIndex')) {
    if (keys.length !== 3) return null;
    if (!Number.isSafeInteger(diag.mainIndex) || diag.mainIndex < 1 || diag.mainIndex > MAX_DIAGNOSTIC_MAIN_INDEX) return null;
    return { code: diag.code, scope: 'whole', mainIndex: diag.mainIndex };
  }
  if (keys.length !== 2) return null;
  return { code: diag.code, scope: diag.scope };
}

function failDiag(msg, code, scope = 'whole', detail) {
  const err = new Error(msg);
  let raw;
  if (scope === 'paragraph' && Number.isSafeInteger(detail) && detail >= 1) {
    raw = { code, scope: 'paragraph', paragraph: detail };
  } else if (scope === 'whole' && code === 'missing_main_content' && isPlainObject(detail) && Number.isSafeInteger(detail.mainIndex) && detail.mainIndex >= 1) {
    raw = { code, scope: 'whole', mainIndex: detail.mainIndex };
  } else {
    raw = { code, scope: scope === 'title' ? 'title' : 'whole' };
  }
  const clean = sanitizeFamilyDiagnostic(raw);
  if (clean) err.diagnostic = clean;
  throw err;
}

function getParagraphSpans(body) {
  const spans = [];
  const re = /[^\n]+/g;
  let m;
  let paraNo = 0;
  while ((m = re.exec(body))) {
    if (!m[0].trim()) continue;
    paraNo++;
    spans.push({ paraNo, text: m[0], start: m.index, end: m.index + m[0].length });
  }
  return spans;
}

function paraAt(spans, idx) {
  if (!Array.isArray(spans) || !spans.length || !Number.isInteger(idx) || idx < 0) return null;
  for (const s of spans) {
    if (idx >= s.start && idx < s.end) return s.paraNo;
  }
  return null;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
}

function hasExactKeys(obj, keys) {
  const ks = Object.keys(obj);
  return ks.length === keys.length && keys.every(k => Object.prototype.hasOwnProperty.call(obj, k));
}

function assertPlainText(s, label) {
  if (typeof s !== 'string') fail(`${label}必须为字符串`);
  if (!s.trim()) fail(`${label}不能为空`);
  if (CTRL_RE.test(s) || HTML_RE.test(s)) fail(`${label}仅支持纯文本`);
}

// Titles may use a family-role label as ordinary, non-identifying vocabulary.
// A role is still required to be present in the supplied materials so the
// title cannot invent a relative or caregiver.
export function validateFamilyTitle(title, sourceText) {
  const value = String(title || '');
  const source = String(sourceText || '');
  for (const role of ROLES) {
    if (value.includes(role) && !source.includes(role)) {
      failDiag('标题包含来源未出现的家庭角色', 'extra_role', 'title');
    }
  }
  return value;
}

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function zhToNum(raw) {
  if (/^\d+(?:\.\d+)?$/.test(raw)) return Number(raw);
  if (raw === '半') return 0.5;
  const map = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  let total = 0;
  let cur = 0;
  for (const ch of raw) {
    if (ch in map) cur = map[ch];
    else if (ch === '十') { total += (cur || 1) * 10; cur = 0; }
    else if (ch === '百') { total += (cur || 1) * 100; cur = 0; }
    else if (ch === '千') { total += (cur || 1) * 1000; cur = 0; }
    else if (ch === '半') { total += 0.5; }
  }
  return total + cur;
}

function unitKind(u) {
  const low = u.toLowerCase();
  if (low === 'ml' || u === '毫升') return 'ml';
  if (low === 'g' || u === '克') return 'g';
  if (low === 'kg' || u === '千克') return 'kg';
  if (low === 'cm' || u === '厘米') return 'cm';
  if (u === '℃' || u === '度') return 'deg';
  if (u === '点' || u === '点半') return 'clock';
  if (u === '分' || u === '分钟') return 'min';
  if (u === '回' || u === '遍' || u === '次') return 'times';
  if (u === '月' || u === '个月') return 'month';
  return u;
}

function extractQuants(text) {
  const out = [];
  let m;
  TIME_RE.lastIndex = 0;
  while ((m = TIME_RE.exec(text))) {
    out.push(`time:${Number(m[1])}:${Number(m[2])}`);
  }
  QUANT_RE.lastIndex = 0;
  while ((m = QUANT_RE.exec(text))) {
    if (IGNORE_QUANT_RE.test(m[0])) continue;
    const val = zhToNum(m[1]) + (m[2] === '点半' ? 0.5 : 0);
    out.push(`q:${unitKind(m[2])}:${val}`);
  }
  return out;
}

const QUOTE_OPEN_TO_CLOSE = { '“': '”', '「': '」', '『': '』', '"': '"' };
const QUOTE_CLOSERS = new Set(['”', '」', '』']);

function scanQuotes(text, { strict = false, diagScope = 'whole', diagPara, spans } = {}) {
  const s = String(text || '');
  const list = [];
  let open = null;
  let expectedClose = null;
  let start = -1;
  const failUnclosed = idx => {
    const pNo = spans ? paraAt(spans, idx) : null;
    failDiag('中文引号未正确闭合', 'quote_unclosed', pNo ? 'paragraph' : diagScope, pNo || diagPara);
  };
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (open === null) {
      if (Object.prototype.hasOwnProperty.call(QUOTE_OPEN_TO_CLOSE, ch)) {
        open = ch;
        expectedClose = QUOTE_OPEN_TO_CLOSE[ch];
        start = i;
      } else if (QUOTE_CLOSERS.has(ch)) {
        if (strict) failUnclosed(i);
      }
    } else if (ch === expectedClose) {
      list.push({
        raw: s.slice(start, i + 1),
        inner: s.slice(start + 1, i),
        open,
        close: ch,
        index: start,
        end: i + 1
      });
      open = null;
      expectedClose = null;
      start = -1;
    } else if (Object.prototype.hasOwnProperty.call(QUOTE_OPEN_TO_CLOSE, ch) || QUOTE_CLOSERS.has(ch)) {
      if (strict) failUnclosed(i);
    }
  }
  if (open !== null && strict) failUnclosed(start);
  return list;
}

function extractQuotes(text, diagScope = 'whole', diagPara, spans) {
  return scanQuotes(text, { strict: true, diagScope, diagPara, spans });
}

function stripQuotes(text) {
  const s = String(text || '');
  const quotes = scanQuotes(s, { strict: false });
  if (!quotes.length) return s;
  let out = '';
  let last = 0;
  for (const q of quotes) {
    const sep = /[。！？!?]\s*$/.test(q.inner) ? '。' : ' ';
    out += s.slice(last, q.index) + sep;
    last = q.end;
  }
  out += s.slice(last);
  return out;
}

function speakerCompatible(srcSpk, bodySpk, style) {
  if (!srcSpk || !bodySpk) return true;
  if (srcSpk === bodySpk) return true;
  return style === 'parent' && (
    (srcSpk === '我' && (bodySpk === '妈妈' || bodySpk === '爸爸')) ||
    (bodySpk === '我' && (srcSpk === '妈妈' || srcSpk === '爸爸'))
  );
}

function matchBodyQuotesToSource(srcQuotes, bodyQuotes, bodyText, style, requireSpeaker) {
  const m = srcQuotes.length;
  const n = bodyQuotes.length;
  const memo = new Map();
  const solve = (bi, si) => {
    const key = bi * (m + 1) + si;
    if (memo.has(key)) return memo.get(key);
    let res = null;
    if (si === m) {
      res = bi === n ? [] : null;
    } else {
      const sq = srcQuotes[si];
      if (bi < n && bodyQuotes[bi].inner === sq.inner) {
        let spkOk = true;
        if (requireSpeaker) {
          const bodySpk = speakerBefore(bodyText, bodyQuotes[bi].index, style);
          if (sq.isBackground && !sq.speaker) {
            spkOk = !bodySpk;
          } else {
            spkOk = speakerCompatible(sq.speaker, bodySpk, style);
          }
        }
        if (spkOk) {
          const tail = solve(bi + 1, si + 1);
          if (tail !== null) res = [si, ...tail];
        }
      }
      if (res === null && sq.isBackground) {
        res = solve(bi, si + 1);
      }
    }
    memo.set(key, res);
    return res;
  };
  return solve(0, 0);
}

function validateFamilyQuotes(payload, title, body, bodySpans, sourceIndex) {
  const index = sourceIndex || buildFamilySourceIndex(payload);
  const srcQuotes = index.quotes;
  const mainSrcQuotes = index.mainQuotes;
  const titleQuotes = extractQuotes(title, 'title');
  const bodyQuotes = extractQuotes(body, 'whole', undefined, bodySpans);

  const srcInnerSet = new Set(srcQuotes.map(q => q.inner));
  for (const tq of titleQuotes) {
    if (!srcInnerSet.has(tq.inner)) {
      failDiag('标题引用内容与来源引语不一致', 'quote_mismatch', 'title');
    }
  }

  if (bodyQuotes.length < mainSrcQuotes.length) {
    failDiag('正文中文引语数量与来源不一致', 'quote_count', 'whole');
  }
  if (bodyQuotes.length > srcQuotes.length) {
    const maxAllowed = new Map();
    for (const sq of srcQuotes) maxAllowed.set(sq.inner, (maxAllowed.get(sq.inner) || 0) + 1);
    const seen = new Map();
    let badPara = null;
    for (const bq of bodyQuotes) {
      const next = (seen.get(bq.inner) || 0) + 1;
      seen.set(bq.inner, next);
      if (next > (maxAllowed.get(bq.inner) || 0)) {
        badPara = paraAt(bodySpans, bq.index);
        break;
      }
    }
    failDiag('正文中文引语数量与来源不一致', 'quote_count', badPara ? 'paragraph' : 'whole', badPara);
  }

  const innerMatch = matchBodyQuotesToSource(srcQuotes, bodyQuotes, body, payload.style, false);
  if (!innerMatch) {
    for (const bq of bodyQuotes) {
      if (!srcInnerSet.has(bq.inner)) {
        const pNo = paraAt(bodySpans, bq.index);
        failDiag('正文中文引语须逐字保留原文含标点与顺序', 'quote_mismatch', pNo ? 'paragraph' : 'whole', pNo);
      }
    }
    const mainCount = new Map();
    for (const sq of mainSrcQuotes) mainCount.set(sq.inner, (mainCount.get(sq.inner) || 0) + 1);
    const allCount = new Map();
    for (const sq of srcQuotes) allCount.set(sq.inner, (allCount.get(sq.inner) || 0) + 1);
    const bodyCount = new Map();
    for (const bq of bodyQuotes) bodyCount.set(bq.inner, (bodyCount.get(bq.inner) || 0) + 1);
    for (const [inner, need] of mainCount.entries()) {
      if ((bodyCount.get(inner) || 0) < need) {
        failDiag('正文中文引语数量与来源不一致', 'quote_count', 'whole');
      }
    }
    const seen = new Map();
    for (const bq of bodyQuotes) {
      const next = (seen.get(bq.inner) || 0) + 1;
      seen.set(bq.inner, next);
      if (next > (allCount.get(bq.inner) || 0)) {
        const pNo = paraAt(bodySpans, bq.index);
        failDiag('正文中文引语数量与来源不一致', 'quote_count', pNo ? 'paragraph' : 'whole', pNo);
      }
    }
    let badPara = null;
    let si = 0;
    for (const bq of bodyQuotes) {
      while (si < srcQuotes.length && srcQuotes[si].inner !== bq.inner && srcQuotes[si].isBackground) si++;
      if (si >= srcQuotes.length || srcQuotes[si].inner !== bq.inner) {
        badPara = paraAt(bodySpans, bq.index);
        break;
      }
      si++;
    }
    failDiag('正文中文引语须逐字保留原文含标点与顺序', 'quote_mismatch', badPara ? 'paragraph' : 'whole', badPara);
  }

  const speakerMatch = matchBodyQuotesToSource(srcQuotes, bodyQuotes, body, payload.style, true);
  if (!speakerMatch) {
    let badPara = null;
    for (let i = 0; i < bodyQuotes.length; i++) {
      const sq = srcQuotes[innerMatch[i]];
      const bodySpk = speakerBefore(body, bodyQuotes[i].index, payload.style);
      const ok = (sq.isBackground && !sq.speaker) ? !bodySpk : speakerCompatible(sq.speaker, bodySpk, payload.style);
      if (!ok) {
        badPara = paraAt(bodySpans, bodyQuotes[i].index);
        break;
      }
    }
    failDiag('对白归属与来源不一致', 'quote_speaker', badPara ? 'paragraph' : 'whole', badPara);
  }

  return { srcQuotes, bodyQuotes, titleQuotes };
}

function speakerBefore(text, index, style) {
  const ctx = text.slice(Math.max(0, index - 18), index);
  const seg = ctx.split(/[。！？!?；;\n]/).pop() || '';
  const m = seg.match(/(妈妈|爸爸|奶奶|爷爷|外婆|外公|姥姥|姥爷|阿姨|叔叔|姑姑|舅舅|哥哥|姐姐|弟弟|妹妹|老师|医生|宝宝|我|你)[^，。！？!?]{0,8}(?:说|问|喊|叫|笑|哄|念|唱|嘀咕|答|回|道|讲)?[：:，,\s]*$/);
  if (!m) return null;
  const who = m[1];
  if (who === '我') return style === 'baby' ? '宝宝' : '我';
  return who === '你' ? '宝宝' : who;
}

function extractDirections(text, style) {
  const actors = [...ROLES, '宝宝', '我', '你'];
  const actorPat = actors.join('|');
  const verbPat = DIR_VERBS.join('|');
  const re = new RegExp(`(${actorPat})[^，。！？!?；;\\n]{0,8}?(?:${verbPat})[^，。！？!?；;\\n]{0,6}?(${actorPat})`, 'g');
  const norm = a => (a === '你' ? '宝宝' : a === '我' ? (style === 'baby' ? '宝宝' : '家长') : a);
  const res = [];
  let m;
  while ((m = re.exec(text))) {
    const a = norm(m[1]);
    const b = norm(m[2]);
    if (a !== b) res.push({ a, b });
  }
  return res;
}

function extractPeriods(text) {
  const found = [];
  const re = new RegExp(PERIOD_WORDS.join('|'), 'g');
  let m;
  while ((m = re.exec(text))) {
    const p = PERIOD_ALIAS[m[0]] || m[0];
    found.push({ period: p, index: m.index });
  }
  return found;
}

function normNegDegree(text) {
  return String(text || '').replace(/不(?:太|怎么|很)/g, '不');
}
function normOrderText(text) {
  return normNegDegree(stripQuotes(text))
    .replace(/清晨|早晨|早上|上午|中午|午后|下午|傍晚|晚上|夜间|深夜|今天|时候|我们|你们|他们|她们|非常|特别|十分|有点|有些/g, '')
    .replace(/[我你他她它的了着过在是有和跟也都就还又很太挺真]/g, '');
}
function orderBigrams(text) {
  const set = new Set();
  const runs = normOrderText(text).match(/[\u4e00-\u9fff]{2,}/g) || [];
  for (const run of runs) {
    for (let i = 0; i < run.length - 1; i++) set.add(run.slice(i, i + 2));
  }
  return set;
}
function extractNegs(text) {
  const set = new Set();
  const norm = normNegDegree(text);
  let m;
  NEG_RE.lastIndex = 0;
  while ((m = NEG_RE.exec(norm))) set.add(m[1]);
  return set;
}

function contentChars(text) {
  const chars = (text.match(/[\u4e00-\u9fa5]/g) || []).filter(c => !FUNC_CHARS.has(c));
  return chars;
}

function checkSentenceGrounded(sentence, srcCharSet, srcText, allowShort, diagScope = 'whole', diagPara) {
  const plain = stripQuotes(sentence).trim();
  if (!plain) return;
  const chars = contentChars(plain);
  if (chars.length === 0) return;
  let hit = 0;
  let maxUnseenRun = 0;
  let curUnseen = 0;
  for (const ch of chars) {
    if (srcCharSet.has(ch)) {
      hit++;
      curUnseen = 0;
    } else {
      curUnseen++;
      if (curUnseen > maxUnseenRun) maxUnseenRun = curUnseen;
    }
  }
  const ratio = hit / chars.length;
  if (maxUnseenRun >= 4) failDiag('故事包含无来源依据的新增内容', 'ungrounded_content', diagScope, diagPara);
  if (chars.length >= (allowShort ? 2 : 3) && ratio < 0.5) failDiag('故事包含无来源依据的新句子', 'ungrounded_content', diagScope, diagPara);
  if (chars.length >= 2 && hit === 0 && !srcText.includes(plain)) failDiag('故事内容缺少来源依据', 'ungrounded_content', diagScope, diagPara);
}

export function validateFamilyPayload(payload) {
  if (!isPlainObject(payload) || !hasExactKeys(payload, ['protocol', 'style', 'materials'])) {
    fail('协议载荷结构不合法');
  }
  if (payload.protocol !== PROTOCOL) fail('协议版本不合法');
  if (!STYLES.has(payload.style)) fail('文风参数不合法');
  if (!Array.isArray(payload.materials) || payload.materials.length < 1 || payload.materials.length > 10) {
    fail('素材数量须在1到10条之间');
  }
  let totalLen = 0;
  for (let i = 0; i < payload.materials.length; i++) {
    const item = payload.materials[i];
    const validKeys = isPlainObject(item) && (hasExactKeys(item, ['id', 'period', 'text']) || (hasExactKeys(item, ['id', 'period', 'text', 'background']) && item.background === true));
    if (!validKeys) {
      fail('素材项结构不合法');
    }
    if (item.id !== `e${i + 1}`) fail('素材编号须按序从e1递增');
    if (typeof item.period !== 'string' || !PERIOD_SET.has(item.period)) fail('素材时段不合法');
    // R81-v2
    assertPlainText(item.text, '素材文本');
    if (!safeMaterial(item.text)) throw new Error('素材包含敏感或不允许的内容');
    if (item.text.length > 1000) fail('单条素材长度超过1000字上限');
    totalLen += item.text.length;
  }
  if (!payload.materials.some(item => item.background !== true)) fail('至少须包含一条主线素材');
  if (totalLen > 4500) fail('素材总长度超过4500字上限');
  return payload;
}

export function safeMaterial(text, babyName) {
  assertPlainText(text, '素材文本');
  const norm = text.normalize('NFKC');
  if (/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/.test(text)) fail('素材包含疑似个人隐私信息，已拒绝外发');
  if (/(?:^|\D)1[3-9](?:[\s-]*\d){9}(?!\d)/.test(norm)) fail('素材包含疑似个人隐私信息，已拒绝外发');
  if (/(?:省|市|区|县|镇|乡|街道|路|巷|弄|小区|花园|大厦|公寓)[^\s，。；！？]{0,12}(?:\d+号|\d+栋|\d+单元|\d+室|路|街|巷|小区)/.test(norm)) fail('素材包含疑似个人隐私信息，已拒绝外发');
  if (/(?:医院|门诊|急诊|病历|诊断|处方|发烧|发热|腹泻|呕吐|过敏|湿疹|咳嗽|肺炎|用药|吃药|打针|输液|体温\s*\d)/.test(norm)) fail('素材包含疑似个人隐私信息，已拒绝外发');
  for (const re of PRIVACY_RES) {
    if (re.test(norm)) fail('素材包含疑似个人隐私信息，已拒绝外发');
  }
  if (HEALTH_RE.test(norm)) fail('素材包含私密健康信息，已拒绝外发');
  for (const re of INJECT_RES) {
    if (re.test(norm)) fail('素材包含疑似指令注入内容，已拒绝外发');
  }
  let out = text;
  if (typeof babyName === 'string') {
    const name = babyName.trim();
    if (name && name !== '宝宝') {
      out = out.replace(new RegExp(escapeRe(name), 'gi'), '宝宝');
    }
  }
  return out;
}

function validateFamilyStoryFacts(payload, story, sourceIndex) {
  validateFamilyPayload(payload);
  if (!isPlainObject(story) || !hasExactKeys(story, ['title', 'body'])) {
    failDiag('故事结构仅允许包含title与body', 'invalid_structure', 'whole');
  }
  assertPlainText(story.title, '标题');
  assertPlainText(story.body, '正文');
  const title = story.title.trim();
  const body = story.body.trim();
  if (title.length > 48) failDiag('标题长度不能超过48字', 'length_limit', 'title');
  if (body.length > 2600) failDiag('正文长度不能超过2600字', 'length_limit', 'whole');

  if (!/[\u4e00-\u9fff]/.test(body)) failDiag('正文缺少有效中文内容', 'empty_content', 'whole');
  if (!safeMaterial(title) || !safeMaterial(body)) throw Object.assign(new Error('标题或正文包含敏感内容'), { code: 'privacy_check' });
  const bodySpans = getParagraphSpans(body);
  const srcFull = payload.materials.map(m => `${m.period} ${m.text}`).join('\n');
  validateFamilyTitle(title, srcFull);
  const srcPlain = stripQuotes(srcFull);
  const index = sourceIndex || buildFamilySourceIndex(payload);
  const { srcQuotes, bodyQuotes } = validateFamilyQuotes(payload, title, body, bodySpans, index);
  const titleClean = title.replace(/[“”"「」『』]/g, '').trim();
  const titleIsQuote = Boolean(titleClean) && srcQuotes.some(q => (q.inner).includes(titleClean));
  const titlePlainCheck = titleIsQuote ? '' : stripQuotes(title);
  const storyFull = `${title}\n${body}`;
  const storyPlain = stripQuotes(titleIsQuote ? body : storyFull);
  const srcNums = new Set(srcFull.match(/\d+(?:\.\d+)?/g) || []);
  for (const n of (title.match(/\d+(?:\.\d+)?/g) || [])) {
    if (!srcNums.has(n)) failDiag('出现无依据数字', 'extra_number', 'title');
  }
  for (const span of bodySpans) {
    for (const n of (span.text.match(/\d+(?:\.\d+)?/g) || [])) {
      if (!srcNums.has(n)) failDiag('出现无依据数字', 'extra_number', 'paragraph', span.paraNo);
    }
  }
  const actRe = /(哭闹|大哭|抽泣|大笑|咯咯笑|微笑|玩球|踢球|拍球|跑步|蹦跳|画画|唱歌|跳舞|摔倒|爬行|哭|笑)/g;
  for (const m of titlePlainCheck.matchAll(actRe)) {
    if (!srcPlain.includes(m[1])) failDiag('新增未记录动作', 'extra_action', 'title');
  }
  for (const span of bodySpans) {
    const spanPlain = stripQuotes(span.text);
    for (const m of spanPlain.matchAll(actRe)) {
      if (!srcPlain.includes(m[1])) failDiag('新增未记录动作', 'extra_action', 'paragraph', span.paraNo);
    }
  }
  const opp = [['上','下'],['里','外'],['前','后'],['左','右'],['进','出'],['开','关'],['高','低']];
  const checkOpp = (text, scope, paraNo) => {
    for (const [a, b] of opp) {
      for (const [x, y] of [[a, b], [b, a]]) {
        const rx = new RegExp(`([\u4e00-\u9fff]{1,3})${x}|${x}([\u4e00-\u9fff]{1,3})`, 'g');
        for (const m of text.matchAll(rx)) {
          const obj = m[1] || m[2];
          if (obj && !srcPlain.includes(m[0]) && (srcPlain.includes(obj + y) || srcPlain.includes(y + obj))) {
            failDiag('动作或位置反转', 'spatial_reversed', scope, paraNo);
          }
        }
      }
    }
  };
  checkOpp(titlePlainCheck, 'title');
  for (const span of bodySpans) checkOpp(stripQuotes(span.text), 'paragraph', span.paraNo);

  // 4. 家庭角色校验（先于主线覆盖校验，避免额外角色被 missing_main_content 抢先）
  for (const role of ROLES) {
    if (titlePlainCheck.includes(role) && !srcFull.includes(role)) {
      failDiag('故事包含来源未出现的家庭角色', 'extra_role', 'title');
    }
    for (const span of bodySpans) {
      if (stripQuotes(span.text).includes(role) && !srcFull.includes(role)) {
        failDiag('故事包含来源未出现的家庭角色', 'extra_role', 'paragraph', span.paraNo);
      }
    }
  }

  checkSpatialEvidence(payload, title, body, bodySpans);

  const mainMaterials = payload.materials.filter(m => m.background !== true);
  if (!mainMaterials.length) failDiag('缺少主线素材', 'missing_main_content', 'whole');
  if (mainMaterials.length >= 1) {
    const bodyEvents = extractLocatedEvents(body, payload.style, bodySpans);
    const bodySpatial = extractSpatialRelations(body);
    const toks = mainMaterials.map(m => orderBigrams(m.text));
    const matchState = { usedEvents: new Set(), nextNormIdx: 0 };
    let lastPos = -1;
    for (let i = 0; i < mainMaterials.length; i++) {
      const uniqRaw = mainMaterials.length > 1 ? [...toks[i]].filter(t => toks.every((s, j) => j === i || !s.has(t))) : [...toks[i]];
      const uniq = uniqRaw.length ? uniqRaw : [...toks[i]];
      const match = matchMainMaterialInBody(mainMaterials[i], body, payload.style, bodyEvents, bodySpatial, uniq, matchState, bodyQuotes);
      if (!match.covered) {
        checkEventRepetition(payload, body, bodySpans);
        failDiag(mainMaterials.length > 1 ? `缺少第${i + 1}段主线内容` : '正文缺少主线内容', 'missing_main_content', 'whole', { mainIndex: i + 1 });
      }
      if (mainMaterials.length > 1 && match.pos !== undefined && match.pos >= 0) {
        if (match.pos < lastPos) failDiag('多片段内容顺序错乱', 'segment_order', 'whole');
        const p = mainMaterials[i].period;
        if (p && p !== '当日' && body.includes(p)) {
          const near = body.slice(Math.max(0, match.pos - 48), match.pos + 48);
          if (!near.includes(p)) {
            const pNo = paraAt(bodySpans, match.pos);
            failDiag('时段与片段不就近', 'period_proximity', pNo ? 'paragraph' : 'whole', pNo);
          }
        }
        lastPos = match.pos;
      }
    }
  }
  const bodyPlain = stripQuotes(body);

  // 1. 引语校验已前置至主线覆盖校验前（validateFamilyQuotes）

  // 2. 时段合法性与顺序校验
  const allowedPeriods = new Set();
  const srcPeriodSeq = [];
  for (const m of payload.materials) {
    if (m.period !== '当日') {
      allowedPeriods.add(m.period);
      if (srcPeriodSeq[srcPeriodSeq.length - 1] !== m.period) srcPeriodSeq.push(m.period);
    }
    for (const p of extractPeriods(m.text)) {
      allowedPeriods.add(p.period);
      if (srcPeriodSeq[srcPeriodSeq.length - 1] !== p.period) srcPeriodSeq.push(p.period);
    }
  }
  for (const sp of extractPeriods(titlePlainCheck)) {
    if (!allowedPeriods.has(sp.period)) failDiag('故事包含来源未记录的时段', 'extra_period', 'title');
  }
  for (const span of bodySpans) {
    for (const sp of extractPeriods(stripQuotes(span.text))) {
      if (!allowedPeriods.has(sp.period)) failDiag('故事包含来源未记录的时段', 'extra_period', 'paragraph', span.paraNo);
    }
  }
  if (srcPeriodSeq.length > 1) {
    const bodyPeriods = extractPeriods(bodyPlain);
    let lastRank = -1;
    for (const bp of bodyPeriods) {
      const rank = srcPeriodSeq.indexOf(bp.period);
      if (rank !== -1) {
        if (rank < lastRank) failDiag('故事时段顺序与来源不一致', 'period_order', 'whole');
        lastRank = rank;
      }
    }
  }

  // 3. 数字与中文量词校验（含数值与时段绑定，禁止跨时段互换）
  const srcQuants = new Set(extractQuants(srcFull));
  for (const q of extractQuants(title)) {
    if (!srcQuants.has(q)) failDiag('故事包含来源未记录的数字或量词', 'extra_number', 'title');
  }
  for (const span of bodySpans) {
    for (const q of extractQuants(span.text)) {
      if (!srcQuants.has(q)) failDiag('故事包含来源未记录的数字或量词', 'extra_number', 'paragraph', span.paraNo);
    }
  }
  const quantPeriods = new Map();
  for (const m of payload.materials) {
    const mQuants = extractQuants(m.text);
    if (!mQuants.length) continue;
    const mPeriods = new Set();
    if (m.period && m.period !== '当日') mPeriods.add(m.period);
    for (const p of extractPeriods(m.text)) mPeriods.add(p.period);
    if (!mPeriods.size) mPeriods.add('当日');
    for (const q of mQuants) {
      if (!quantPeriods.has(q)) quantPeriods.set(q, new Set());
      const bucket = quantPeriods.get(q);
      for (const p of mPeriods) bucket.add(p);
    }
  }
  const checkQuantPeriodSeg = (seg, scope, paraNo) => {
    const trimmed = seg.trim();
    if (!trimmed) return;
    const tokens = [];
    for (const p of extractPeriods(trimmed)) {
      tokens.push({ index: p.index, kind: 'period', period: p.period });
    }
    let m;
    TIME_RE.lastIndex = 0;
    while ((m = TIME_RE.exec(trimmed))) {
      tokens.push({ index: m.index, kind: 'quant', quant: `time:${Number(m[1])}:${Number(m[2])}` });
    }
    QUANT_RE.lastIndex = 0;
    while ((m = QUANT_RE.exec(trimmed))) {
      if (IGNORE_QUANT_RE.test(m[0])) continue;
      const val = zhToNum(m[1]) + (m[2] === '点半' ? 0.5 : 0);
      tokens.push({ index: m.index, kind: 'quant', quant: `q:${unitKind(m[2])}:${val}` });
    }
    tokens.sort((a, b) => a.index - b.index || (a.kind === 'period' ? -1 : 1));
    let activePeriod = null;
    for (const tok of tokens) {
      if (tok.kind === 'period') {
        activePeriod = tok.period;
      } else if (activePeriod) {
        const allowed = quantPeriods.get(tok.quant);
        if (allowed && !allowed.has('当日') && !allowed.has(activePeriod)) {
          failDiag('故事中数值与时段不匹配', 'number_period_mismatch', scope, paraNo);
        }
      }
    }
  };
  checkQuantPeriodSeg(title, 'title');
  for (const span of bodySpans) {
    for (const seg of span.text.split(/[。！？!?；;]+/)) {
      checkQuantPeriodSeg(seg, 'paragraph', span.paraNo);
    }
  }

  // 4. 家庭角色校验已前置至主线覆盖校验前

  // 5. 否定、第一次、因果与未记情绪校验
  const srcPlainNorm = normNegDegree(srcPlain);
  const srcNegs = extractNegs(srcPlain);
  const storyNegs = extractNegs(storyPlain);
  const bodyNegs = extractNegs(bodyPlain);
  if (srcNegs.size === 0 && storyNegs.size > 0) {
    if (extractNegs(titlePlainCheck).size > 0) failDiag('故事新增了来源未记录的否定表述', 'extra_negation', 'title');
    for (const span of bodySpans) {
      if (extractNegs(stripQuotes(span.text)).size > 0) failDiag('故事新增了来源未记录的否定表述', 'extra_negation', 'paragraph', span.paraNo);
    }
    failDiag('故事新增了来源未记录的否定表述', 'extra_negation', 'whole');
  }
  if (srcNegs.size > 0 && (storyNegs.size === 0 || bodyNegs.size === 0)) failDiag('故事遗漏了来源中的否定事实', 'missing_negation', 'whole');
  for (const s of srcNegs) {
    if (![...bodyNegs].some(n => n[0] === s[0] || s.includes(n) || n.includes(s))) {
      failDiag('故事正文遗漏了来源中的否定核心', 'missing_negation', 'whole');
    }
  }
  for (const n of storyNegs) {
    if (![...srcNegs].some(s => s[0] === n[0] || srcPlainNorm.includes(n))) {
      if (extractNegs(titlePlainCheck).has(n)) failDiag('故事否定对象与来源不一致', 'negation_mismatch', 'title');
      for (const span of bodySpans) {
        if (extractNegs(stripQuotes(span.text)).has(n)) failDiag('故事否定对象与来源不一致', 'negation_mismatch', 'paragraph', span.paraNo);
      }
      failDiag('故事否定对象与来源不一致', 'negation_mismatch', 'whole');
    }
  }
  for (const w of FIRST_WORDS) {
    if (!FIRST_WORDS.some(sw => srcPlain.includes(sw))) {
      if (titlePlainCheck.includes(w)) failDiag('故事包含来源未记录的首次或里程碑断言', 'extra_milestone', 'title');
      for (const span of bodySpans) {
        if (stripQuotes(span.text).includes(w)) failDiag('故事包含来源未记录的首次或里程碑断言', 'extra_milestone', 'paragraph', span.paraNo);
      }
    }
  }
  for (const w of CAUSAL_WORDS) {
    if (!CAUSAL_WORDS.some(sw => srcPlain.includes(sw))) {
      if (titlePlainCheck.includes(w)) failDiag('故事包含来源未记录的因果推断', 'extra_causal', 'title');
      for (const span of bodySpans) {
        if (stripQuotes(span.text).includes(w)) failDiag('故事包含来源未记录的因果推断', 'extra_causal', 'paragraph', span.paraNo);
      }
    }
  }
  for (const emo of EMOTION_WORDS) {
    if (!srcPlain.includes(emo) && !srcPlain.includes(emo[0])) {
      if (titlePlainCheck.includes(emo)) failDiag('故事包含来源未记录的情绪或状态', 'extra_emotion', 'title');
      for (const span of bodySpans) {
        if (stripQuotes(span.text).includes(emo)) failDiag('故事包含来源未记录的情绪或状态', 'extra_emotion', 'paragraph', span.paraNo);
      }
    }
  }

  // 6. 主体动作/物件方向及多片段顺序校验
  const srcDirs = extractDirections(srcPlain, payload.style);
  const checkDirList = (dirs, scope, paraNo) => {
    for (const sd of dirs) {
      const exact = srcDirs.some(d => d.a === sd.a && d.b === sd.b);
      const rev = srcDirs.some(d => d.a === sd.b && d.b === sd.a);
      if (rev && !exact) failDiag('故事中互动主体方向与来源相反', 'direction_reversed', scope, paraNo);
    }
  };
  checkDirList(extractDirections(titlePlainCheck, payload.style), 'title');
  for (const span of bodySpans) {
    checkDirList(extractDirections(stripQuotes(span.text), payload.style), 'paragraph', span.paraNo);
  }
  if (mainMaterials.length > 1) {
    let prevPos = -1;
    for (const m of mainMaterials) {
      const tokens = contentChars(stripQuotes(m.text));
      let pos = -1;
      for (let i = 0; i < tokens.length - 1; i++) {
        const bg = tokens[i] + tokens[i + 1];
        const idx = body.indexOf(bg);
        if (idx !== -1) { pos = idx; break; }
      }
      if (pos !== -1) {
        if (prevPos !== -1 && pos + 20 < prevPos) failDiag('多片段叙事顺序与来源时间线倒置', 'segment_order', 'whole');
        if (pos > prevPos) prevPos = pos;
      }
    }
  }

  // 7. 标题与正文逐句来源依据校验
  const srcCharSet = new Set(contentChars(srcFull));
  for (const p of allowedPeriods) {
    for (const ch of p) srcCharSet.add(ch);
  }
  checkSentenceGrounded(title, srcCharSet, srcFull, true, 'title');
  for (const span of bodySpans) {
    const sentences = span.text.split(/[。！？!?；;]+/).map(s => s.trim()).filter(Boolean);
    for (const s of sentences) {
      checkSentenceGrounded(s, srcCharSet, srcFull, false, 'paragraph', span.paraNo);
    }
  }

  verifyEventEvidence(payload, title, body, bodySpans);
  verifyDirectObjects(payload, body, bodySpans);
  return { title, body };
}

export function validateFamilyStory(payload, story, sourceIndex) {
  const verified = validateFamilyStoryFacts(payload, story, sourceIndex);
  const bodySpans = getParagraphSpans(verified.body);
  validateNarrativeQuality(payload, verified.body, bodySpans);
  validateBackgroundCoverage(payload, verified.body);
  return verified;
}

function splitSentencesNoQuote(text) {
  const out = [];
  let cur = '';
  let expectedClose = null;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    cur += ch;
    if (expectedClose === null) {
      if (Object.prototype.hasOwnProperty.call(QUOTE_OPEN_TO_CLOSE, ch)) {
        expectedClose = QUOTE_OPEN_TO_CLOSE[ch];
      } else if (/[。！？!?；;\n]/.test(ch)) {
        const trimmed = cur.trim();
        if (trimmed) out.push(trimmed);
        cur = '';
      }
    } else if (ch === expectedClose) {
      expectedClose = null;
    }
  }
  const tail = cur.trim();
  if (tail) out.push(tail);
  return out;
}

function resolveFamilyStoryFacts(payload, story) {
  validateFamilyPayload(payload);
  if (!isPlainObject(story) || !hasExactKeys(story, ['title', 'body']) || typeof story.title !== 'string' || typeof story.body !== 'string') {
    const error = new Error('故事结构无效');
    error.code = 'invalid_json';
    throw error;
  }
  const title = story.title.trim();
  const body = story.body.trim();
  if (!title || !body) {
    const error = new Error('故事标题或正文为空');
    error.code = 'invalid_json';
    throw error;
  }
  if (!safeMaterial(title) || !safeMaterial(body)) {
    const error = new Error('故事未通过安全与事实校验');
    error.code = 'privacy_check';
    throw error;
  }
  try {
    return validateFamilyStoryFacts(payload, { title, body });
  } catch (firstError) {
    const mainMaterials = payload.materials.filter(item => item.background !== true);
    if (!mainMaterials.length) throw firstError;
    const makeSafeTitle = item => (stripQuotes(item.text).split(/[。！？!?；;\n，,]+/).map(s => s.trim()).find(Boolean) || item.period || '今日记录').slice(0, 24);
    const safeTitle = makeSafeTitle(mainMaterials[0]);
    let preferredError = firstError;
    try {
      return validateFamilyStoryFacts(payload, { title: safeTitle, body });
    } catch (safeTitleError) {
      if (firstError?.diagnostic?.scope === 'title' && safeTitleError?.diagnostic && safeTitleError.diagnostic.scope !== 'title') {
        preferredError = safeTitleError;
      }
    }
    if (mainMaterials.length > 1) {
      const paras = body.split(/\n+/).map(p => p.trim()).filter(Boolean);
      const rawMainJoined = mainMaterials.map(item => item.text.trim()).join('\n');
      if (paras.length === mainMaterials.length) {
        let keptCount = 0;
        const repaired = mainMaterials.map((item, idx) => {
          try {
            validateFamilyStoryFacts({ ...payload, materials: [{ ...item, id: 'e1' }] }, { title: makeSafeTitle(item), body: paras[idx] });
            keptCount++;
            return paras[idx];
          } catch {
            return item.text.trim();
          }
        });
        if (keptCount > 0) {
          const repairedBody = repaired.join('\n');
          if (repairedBody.trim() !== rawMainJoined) {
            try { return validateFamilyStoryFacts(payload, { title, body: repairedBody }); } catch {}
            try { return validateFamilyStoryFacts(payload, { title: safeTitle, body: repairedBody }); } catch {}
          }
        }
      }
      const errCodes = new Set([preferredError?.diagnostic?.code, firstError?.diagnostic?.code]);
      if (errCodes.has('missing_main_content') || errCodes.has('quote_count')) {
        const recovered = tryRecoverMissingMainMaterials(payload, mainMaterials, paras, title, safeTitle, makeSafeTitle);
        if (recovered) return recovered;
      }
      throw preferredError;
    }
    const parts = splitSentencesNoQuote(body);
    if (parts.length > 1) {
      const srcFull = payload.materials.map(m => `${m.period} ${m.text}`).join('\n');
      const srcCharSet = new Set(contentChars(srcFull));
      for (const m of payload.materials) {
        for (const ch of String(m.period || '')) srcCharSet.add(ch);
      }
      const kept = parts.filter(part => {
        if (!safeMaterial(part)) return false;
        try { checkSentenceGrounded(part, srcCharSet, srcFull, false); return true; } catch { return false; }
      });
      if (kept.length > 0 && kept.length < parts.length && mainMaterials.every(m => normOrderText(kept.join('')).includes(normOrderText(m.text)))) {
        const repairedBody = kept.join('');
        try { return validateFamilyStoryFacts(payload, { title, body: repairedBody }); } catch {}
        try { return validateFamilyStoryFacts(payload, { title: safeTitle, body: repairedBody }); } catch {}
      }
    }
    throw preferredError;
  }
}

export function resolveFamilyStory(payload, story) {
  const factResolved = resolveFamilyStoryFacts(payload, story);
  try {
    return validateFamilyStory(payload, factResolved);
  } catch (err) {
    if (err?.diagnostic?.code === 'missing_background_coverage') {
      const enrichedBody = enrichMissingBackgrounds(payload, factResolved.body);
      if (enrichedBody && enrichedBody !== factResolved.body) {
        return validateFamilyStory(payload, { title: factResolved.title, body: enrichedBody });
      }
    }
    throw err;
  }
}

// R82 scope: src/features/diary/family.js

const SPATIAL_LOC_ALIAS = {
  上面: '上', 上边: '上', 上头: '上', 顶上: '上', 顶部: '上', 上: '上',
  下面: '下', 下边: '下', 下头: '下', 底下: '下', 底部: '下', 下: '下',
  里面: '里', 里边: '里', 里头: '里', 中间: '里', 内部: '里', 里: '里', 内: '里',
  外面: '外', 外边: '外', 外头: '外', 外: '外',
  左边: '左', 左侧: '左', 左面: '左', 左: '左',
  右边: '右', 右侧: '右', 右面: '右', 右: '右',
  前面: '前', 前边: '前', 前头: '前', 前方: '前', 前: '前',
  后面: '后', 后边: '后', 后头: '后', 后方: '后', 后: '后',
  旁边: '旁', 旁侧: '旁', 边上: '旁', 旁: '旁'
};
const SPATIAL_LOC_PAT = Object.keys(SPATIAL_LOC_ALIAS).sort((a, b) => b.length - a.length).join('|');
const SPATIAL_VERB_PAT = '放|摆|叠|搭|堆|塞|装|收|藏|贴|插|挂|挪|移|搁|压|靠|垫|铺|盖|扣|套|夹';
const EVENT_REFLECT_RE = /(?:希望|愿|觉得|感觉|仿佛|好像|像极了|真可爱|真棒|真厉害|真暖心|真开心|真高兴|这一天|今天真是|记录下|记下来|留作纪念|慢慢长大|是不是|难道|大概|也许|或许|可能|想起来|回想|每次|总是)/;
const EVENT_VERB_LIST = [
  '递给', '交给', '送给', '喂给', '拿给', '塞给', '分给',
  '翻身', '抬头', '鼓掌', '招手', '点头', '摇头', '伸手', '挥手', '拍手',
  '走', '爬', '站', '坐', '迈', '跑', '跳', '蹲', '扶', '摔', '跌', '滚', '晃', '摇', '挥', '拍', '举', '抓', '拿', '捏', '捡', '扔', '丢', '推', '拉', '按', '敲', '打', '踢', '踩', '摸', '指',
  '喝', '吃', '啃', '咬', '吸', '咽', '吐', '睡', '醒', '拉', '尿', '洗', '擦', '换', '穿', '脱', '刷', '剪',
  '递', '交', '送', '喂', '抱', '哄', '亲', '吻', '逗', '陪', '帮', '教', '看', '读', '听', '唱', '念', '喊', '叫', '笑', '哭',
  '玩', '搭', '拼', '摆', '放', '叠', '堆', '塞', '装', '收', '藏', '贴', '插', '挂', '画', '写', '涂', '翻', '开', '关', '倒', '盛'
];
const EVENT_VERB_PAT = EVENT_VERB_LIST.join('|');
const EVENT_GENERIC_VERBS = new Set(['放', '拿', '看', '叫', '喊', '开', '关', '弄', '做', '玩']);
const EVENT_SELF_VERBS = new Set(['翻身', '抬头', '鼓掌', '招手', '点头', '摇头', '伸手', '挥手', '拍手', '笑', '哭', '醒', '睡']);
const REPEAT_NUM_MAP = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };

function normSpatialEntity(raw) {
  let s = String(raw || '').trim();
  const actorPat = [...ROLES, '宝宝', '小家伙', '宝贝', '孩子', '我', '你', '他', '她', '它', '自己'].join('|');
  s = s.replace(new RegExp(`^(?:${actorPat})`), '');
  s = s.replace(/^(?:凌晨|早上|早晨|清晨|上午|中午|午间|下午|午后|傍晚|黄昏|晚上|夜晚|夜里|深夜|半夜|今天|当日)+/, '');
  s = s.replace(/^(?:又|再|还|也|都|就|才|刚|刚刚|正|正在|先|然后|接着|后来|随后|轻轻地?|慢慢地?|小心地?|顺手|主动|把|将|给|从|往|向|朝)+/, '');
  s = s.replace(/^(?:这|那|一|两|几|半)(?:个|块|只|把|根|张|颗|片|本|双|件|条|杯|碗|盘|盒|袋|瓶|堆|摞)(?=.+)/, '');
  s = s.replace(/(?:的|了|着|过|呢|呀|啊|啦|吧)+$/, '');
  s = s.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '');
  return s;
}

function sameSpatialEntity(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 2 && b.includes(a)) return true;
  if (b.length >= 2 && a.includes(b)) return true;
  return false;
}

function extractSpatialRelations(text) {
  const plain = stripQuotes(String(text || ''));
  const clauses = plain.split(/[，,。！？!?；;\n、]+/).map(s => s.trim()).filter(Boolean);
  const res = [];
  const reBaLoc = new RegExp(`(?:把|将)([^把将在到进入]{1,14}?)(?:轻轻地?|慢慢地?|小心地?|顺手|又|再|还|都|也){0,3}(?:${SPATIAL_VERB_PAT})(?:了|着|好|稳|回|进|入|上|下|到|在){0,2}(?:在|到|进|入)?([^，。！？!?；;\\n]{1,14}?)(?:的)?(${SPATIAL_LOC_PAT})(?![\\u4e00-\\u9fa5])`, 'g');
  const reBaIn = new RegExp(`(?:把|将)([^把将在到进入]{1,14}?)(?:轻轻地?|慢慢地?|小心地?|顺手|又|再|还|都|也){0,3}(?:${SPATIAL_VERB_PAT})(?:了|着|好|稳)?(?:进|入)([^，。！？!?；;\\n]{1,14}?)(?=$|[，。！？!?；;\\n])`, 'g');
  const reNoBa = new RegExp(`(?:${SPATIAL_VERB_PAT})(?:了|着|好)?([^在到进入]{1,12}?)(?:在|到|进|入)([^，。！？!?；;\\n]{1,14}?)(?:的)?(${SPATIAL_LOC_PAT})(?![\\u4e00-\\u9fa5])`, 'g');
  const reZai = new RegExp(`([^在]{1,12}?)在([^，。！？!?；;\\n]{1,14}?)(?:的)?(${SPATIAL_LOC_PAT})(?![\\u4e00-\\u9fa5])`, 'g');
  const reExist = new RegExp(`([^，。！？!?；;\\n]{1,12}?)(?:的)?(${SPATIAL_LOC_PAT})(?:${SPATIAL_VERB_PAT})(?:着|了|有)([^，。！？!?；;\\n]{1,12})`, 'g');

  const pushRel = (rawObj, rawRef, rawLoc) => {
    const obj = normSpatialEntity(rawObj);
    const ref = normSpatialEntity(rawRef);
    const loc = SPATIAL_LOC_ALIAS[rawLoc] || rawLoc;
    if (!obj || !ref || !loc || obj === ref) return;
    if (res.some(r => r.obj === obj && r.ref === ref && r.loc === loc)) return;
    res.push({ obj, ref, loc });
  };

  for (const clause of clauses) {
    let matched = false;
    let m;
    reBaLoc.lastIndex = 0;
    while ((m = reBaLoc.exec(clause))) {
      pushRel(m[1], m[2], m[3]);
      matched = true;
    }
    if (!matched) {
      reBaIn.lastIndex = 0;
      while ((m = reBaIn.exec(clause))) {
        pushRel(m[1], m[2], '里');
        matched = true;
      }
    }
    if (!matched) {
      reNoBa.lastIndex = 0;
      while ((m = reNoBa.exec(clause))) {
        pushRel(m[1], m[2], m[3]);
        matched = true;
      }
    }
    if (!matched) {
      reExist.lastIndex = 0;
      while ((m = reExist.exec(clause))) {
        pushRel(m[3], m[1], m[2]);
        matched = true;
      }
    }
    if (!matched) {
      reZai.lastIndex = 0;
      while ((m = reZai.exec(clause))) {
        pushRel(m[1], m[2], m[3]);
      }
    }
  }
  return res;
}

function checkSpatialEvidence(payload, title, body, bodySpans) {
  const srcRels = [];
  for (let i = 0; i < payload.materials.length; i++) {
    const rels = extractSpatialRelations(payload.materials[i].text);
    for (const r of rels) srcRels.push({ ...r, matIdx: i });
  }
  const extractPlacePairs = text => {
    const out = [];
    const re = /(?:把|将)([^，。！？、；：,\.!?;:\s把将]{1,12}?)(?:轻轻地?|慢慢地?|小心地?|顺手|又|再|还|也)?(?:放|摆|塞|装|倒|盛|插|挂|贴|靠|铺|盖|扔|丢|搁|置|收)(?:在|到|进|入|回)([^，。！？、；：,\.!?;:\s]{1,12}?)(上|下|里|中|内|边|旁|前|后|外|间)?(?=[，。！？、；：,\.!?;:\s]|$)/g;
    let m;
    while ((m = re.exec(String(text || ''))) !== null) {
      const obj = normSpatialEntity(m[1]);
      const ref = normSpatialEntity(m[2]);
      const loc = SPATIAL_LOC_ALIAS[m[3] || ''] || (m[3] || '');
      if (obj && ref && loc && obj !== ref) out.push({ obj, ref, loc });
    }
    return out;
  };
  const srcPairs = payload.materials.flatMap((m, matIdx) => extractPlacePairs(m.text).map(r => ({ ...r, matIdx })));
  if (srcRels.length === 0 && srcPairs.length === 0) return;
  const checkPairs = (pairs, scope, paraNo) => {
    for (const sr of pairs) {
      if (srcPairs.some(s => sameSpatialEntity(sr.obj, s.obj) && sameSpatialEntity(sr.ref, s.ref) && sr.loc === s.loc)) continue;
      if (srcPairs.some(s => sameSpatialEntity(sr.obj, s.ref) && sameSpatialEntity(sr.ref, s.obj))) failDiag('故事中物体与参照物位置颠倒', 'spatial_reversed', scope, paraNo);
      if (srcPairs.some(s => sameSpatialEntity(sr.obj, s.obj) && sameSpatialEntity(sr.ref, s.ref) && sr.loc !== s.loc)) failDiag('故事中物体相对方位与来源不符', 'spatial_reversed', scope, paraNo);
    }
  };
  const checkRels = (rels, scope, paraNo) => {
    for (const sr of rels) {
      const exact = srcRels.some(s => sameSpatialEntity(sr.obj, s.obj) && sameSpatialEntity(sr.ref, s.ref) && sr.loc === s.loc);
      if (exact) continue;

      const reversed = srcRels.some(s => sameSpatialEntity(sr.obj, s.ref) && sameSpatialEntity(sr.ref, s.obj));
      if (reversed) failDiag('故事中物体与参照物位置颠倒', 'spatial_reversed', scope, paraNo);

      const wrongLoc = srcRels.some(s => sameSpatialEntity(sr.obj, s.obj) && sameSpatialEntity(sr.ref, s.ref) && sr.loc !== s.loc);
      if (wrongLoc) failDiag('故事中物体相对方位与来源不符', 'spatial_reversed', scope, paraNo);

      const objMats = new Set(srcRels.filter(s => sameSpatialEntity(sr.obj, s.obj) || sameSpatialEntity(sr.obj, s.ref)).map(s => s.matIdx));
      const refMats = new Set(srcRels.filter(s => sameSpatialEntity(sr.ref, s.ref) || sameSpatialEntity(sr.ref, s.obj)).map(s => s.matIdx));
      if (objMats.size > 0 && refMats.size > 0) {
        let sameMat = false;
        for (const idx of objMats) {
          if (refMats.has(idx)) sameMat = true;
        }
        if (!sameMat) failDiag('故事中多个片段的物体与参照物发生对调', 'spatial_reversed', scope, paraNo);
      }
    }
  };
  checkPairs(extractPlacePairs(title), 'title');
  const spans = Array.isArray(bodySpans) && bodySpans.length ? bodySpans : getParagraphSpans(body);
  for (const span of spans) checkPairs(extractPlacePairs(span.text), 'paragraph', span.paraNo);
  checkRels(extractSpatialRelations(title), 'title');
  for (const span of spans) checkRels(extractSpatialRelations(span.text), 'paragraph', span.paraNo);
}

function normEventActor(raw, style, lastActor) {
  if (!raw) return lastActor || '宝宝';
  if (raw === '你' || raw === '宝宝' || raw === '小家伙' || raw === '宝贝' || raw === '孩子') return '宝宝';
  if (raw === '我') return style === 'baby' ? '宝宝' : '家长';
  if (raw === '他' || raw === '她') return lastActor || '宝宝';
  return raw;
}

function normEventVerb(v) {
  if (v === '挥手') return '挥';
  if (v === '拍手') return '拍';
  if (v.length === 2 && v.endsWith('给')) return v[0];
  return v;
}

function extractRepeatCount(clause) {
  const m = clause.match(/(\d+|[一两二三四五六七八九])(?:次|回|遍|趟)/);
  if (!m) return 1;
  const n = /^\d+$/.test(m[1]) ? parseInt(m[1], 10) : (REPEAT_NUM_MAP[m[1]] || 1);
  return n > 1 ? n : 1;
}

function extractEventsFromText(text, style, isStory, state) {
  const plain = stripQuotes(String(text || ''));
  const sentences = plain.split(/[。！？!?；;\n]+/);
  const delims = plain.match(/[。！？!?；;\n]+/g) || [];
  const actorPat = [...ROLES, '宝宝', '小家伙', '宝贝', '孩子', '我', '你', '他', '她'].join('|');
  const reLeadActor = new RegExp(`^(${actorPat})`);
  const reTarget = new RegExp(`(?:给|向|朝|冲|对|跟|和)(${actorPat})`);
  const reBa = new RegExp(`(?:把|将)([^把将]{1,10}?)(?:轻轻地?|慢慢地?|小心地?|又|再|还|都|也){0,3}(${EVENT_VERB_PAT})`);
  const reRedup = new RegExp(`(${EVENT_VERB_PAT})(?:了|一)?\\1`);
  const reVerb = new RegExp(`(${EVENT_VERB_PAT})`);

  const events = state && Array.isArray(state.events) ? state.events : [];
  const startLen = events.length;
  let lastActor = state && typeof state.lastActor === 'string' ? state.lastActor : '宝宝';

  for (let si = 0; si < sentences.length; si++) {
    const sent = sentences[si].trim();
    const delim = delims[si] || '';
    if (!sent) continue;
    if (isStory && (delim.includes('？') || delim.includes('?') || EVENT_REFLECT_RE.test(sent))) continue;

    const clauses = sent.split(/[，,、]+/).map(c => c.trim()).filter(Boolean);
    for (const rawClause of clauses) {
      if (isStory && EVENT_REFLECT_RE.test(rawClause)) continue;
      let c = rawClause.replace(/^(?:凌晨|早上|早晨|清晨|上午|中午|午间|下午|午后|傍晚|黄昏|晚上|夜晚|夜里|深夜|半夜|今天|当日|刚才|随后|接着|然后|后来|之后|先)+/, '');
      c = c.replace(/^(?:又|再|还|也|都|就|才|刚|刚刚|正|正在|一边|轻轻地?|慢慢地?|开心地?|高兴地?|笑着|顺手|主动|自己|突然|忽然)+/, '');

      const am = c.match(reLeadActor);
      let actor = lastActor;
      if (am) {
        actor = normEventActor(am[1], style, lastActor);
        lastActor = actor;
        c = c.slice(am[1].length);
      }

      const tm = c.match(reTarget);
      let target = tm ? normEventActor(tm[1], style, lastActor) : '';

      let verb = '';
      let obj = '';
      const bm = c.match(reBa);
      if (bm) {
        obj = bm[1];
        verb = bm[2];
      } else {
        const rm = c.match(reRedup);
        const vm = rm || c.match(reVerb);
        if (vm) {
          verb = vm[1];
          const after = c.slice(vm.index + vm[0].length);
          obj = after;
        }
      }
      if (!verb) continue;

      if (verb === '挥手') obj = '手';
      else if (verb === '拍手') obj = '手';
      verb = normEventVerb(verb);
      const timeSlotM = sent.match(/(凌晨|早上|早晨|清晨|上午|中午|午间|下午|午后|傍晚|黄昏|晚上|夜晚|夜里|深夜|半夜|\d{1,2}[:：点时]\d{0,2})/);
      const timeSlot = timeSlotM ? timeSlotM[1] : '';

      if (target) obj = obj.replace(reTarget, '');
      obj = obj.replace(/^(?:了|着|过|完|好|起|来|去|下|上|出|进|回|到|在|一下|一会儿|一会|几下)+/, '');
      obj = obj.replace(/(?:了|着|过|呢|呀|啊|啦|吧|一下|一会儿|一会)+$/, '');
      obj = obj.replace(/(\d+|[一两二三四五六七八九])(?:次|回|遍|趟)/g, '');
      obj = obj.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '').slice(0, 8);

      if (isStory && (!obj || !target)) {
        const prev = [...events].reverse().find(e =>
          e.actor === actor && e.verb === verb &&
          (!obj || !e.obj || sameSpatialEntity(e.obj, obj)) &&
          (!target || !e.target || e.target === target) &&
          !(timeSlot && e.timeSlot && timeSlot !== e.timeSlot)
        );
        if (prev) {
          if (!obj) obj = prev.obj;
          if (!target) target = prev.target;
        }
      }

      if (!obj && !target && (EVENT_GENERIC_VERBS.has(verb) || !EVENT_SELF_VERBS.has(verb))) continue;
      events.push({ actor, verb, obj, target, timeSlot, count: extractRepeatCount(rawClause) });
    }
  }
  if (state) state.lastActor = lastActor;
  return events.slice(startLen);
}

function checkEventRepetition(payload, body, bodySpans) {
  const srcPool = [];
  for (const m of payload.materials) {
    const evs = extractEventsFromText(m.text, payload.style, false);
    for (const ev of evs) {
      const existing = srcPool.find(p => p.actor === ev.actor && p.verb === ev.verb && p.target === ev.target && (p.obj === ev.obj || (p.obj && ev.obj && sameSpatialEntity(p.obj, ev.obj))));
      if (existing) existing.remaining += ev.count;
      else srcPool.push({ ...ev, remaining: ev.count, used: 0 });
    }
  }

  const spans = Array.isArray(bodySpans) && bodySpans.length ? bodySpans : getParagraphSpans(body);
  const unmatched = new Map();
  const extractState = { events: [], lastActor: '宝宝' };

  for (const span of spans) {
    const bodyEvents = extractEventsFromText(span.text, payload.style, true, extractState);
    for (const ev of bodyEvents) {
      const match = srcPool.find(p => p.actor === ev.actor && p.verb === ev.verb && p.target === ev.target && (p.obj === ev.obj || (p.obj && ev.obj && sameSpatialEntity(p.obj, ev.obj))));
      if (match) {
        if (match.remaining < ev.count) failDiag('故事中同一事件重复次数超过来源记录', 'repeated_event', 'paragraph', span.paraNo);
        match.remaining -= ev.count;
        match.used += ev.count;
      } else {
        const key = `${ev.actor}|${ev.verb}|${ev.obj}|${ev.target}`;
        const next = (unmatched.get(key) || 0) + ev.count;
        unmatched.set(key, next);
        if (next > 1) failDiag('故事中同一事件重复次数超过来源记录', 'repeated_event', 'paragraph', span.paraNo);
      }
    }
  }
}

function verifyEventEvidence(payload, title, body, bodySpans) {
  if (!payload || !Array.isArray(payload.materials)) return;
  checkSpatialEvidence(payload, title, body, bodySpans);
  checkEventRepetition(payload, body, bodySpans);
}

// R82 src/features/diary/family.js - verifyDirectObjects
function verifyDirectObjects(payload, body, bodySpans) {
  const srcText = (payload && Array.isArray(payload.materials) ? payload.materials : [])
    .map(m => stripQuotes(String((m && m.text) || ''))).join('。');
  const bodyText = stripQuotes(String(body || ''));
  if (!srcText || !bodyText) return;

  const VERB_RE = /(拿|抓|咬|捡|抱|推|拎|翻|拍|敲|指|握|捧|端|举|扯|拽|拉|摸|啃|叼|捏)(?:起|住|开|着|了(?:一[口下个只块根把张本条])?)(?:一[口下个只块根把张本条])?([^，。！？、；：,\.!?;:\s]{1,14})/g;
  const STOP_RE = /[地得在到向往给把被去来又再就才还也却并和跟与里上下中边旁前后走跑看笑哭说喊晃摇甩扔丢放递喂吃喝玩听问坐站躺趴]/;
  const LEAD_RE = /^(?:那|这)?(?:一|两|半|几)?(?:个|只|块|口|根|把|张|本|条|片|颗|粒|盒|瓶|碗|杯|双|对|件|辆|架|朵|串)?(?:小|大)?/;
  const SKIP_RE = /^(?:它|他|她|我|你|这|那|什么|东西|一下|一会|自己|大家|空气|手|脚)/;

  const cleanObj = raw => {
    let s = raw.split(STOP_RE)[0];
    if (s.includes('的')) {
      const parts = s.split('的');
      s = parts[parts.length - 1];
    }
    s = s.replace(LEAD_RE, '').replace(/[了着过呀呢吧啊]+$/, '');
    if (s.length < 2 || s.length > 6 || SKIP_RE.test(s)) return '';
    return s;
  };

  const extract = text => {
    const map = new Map();
    VERB_RE.lastIndex = 0;
    let m;
    while ((m = VERB_RE.exec(text)) !== null) {
      const obj = cleanObj(m[2]);
      if (!obj) continue;
      if (!map.has(m[1])) map.set(m[1], new Set());
      map.get(m[1]).add(obj);
    }
    return map;
  };

  const sameObj = (a, b) => {
    if (a === b || a.includes(b) || b.includes(a)) return true;
    for (let i = 0; i <= a.length - 2; i++) {
      if (b.includes(a.slice(i, i + 2))) return true;
    }
    return false;
  };

  const srcMap = extract(srcText);
  const spans = Array.isArray(bodySpans) && bodySpans.length ? bodySpans : getParagraphSpans(body);
  for (const span of spans) {
    const bodyMap = extract(stripQuotes(span.text));
    for (const [verb, objs] of bodyMap.entries()) {
      const allowed = srcMap.get(verb);
      if (!allowed || allowed.size === 0) continue;
      for (const obj of objs) {
        let ok = false;
        for (const sObj of allowed) {
          if (sameObj(obj, sObj)) { ok = true; break; }
        }
        if (!ok) failDiag('动宾物件与来源不符', 'object_mismatch', 'paragraph', span.paraNo);
      }
    }
  }
}


// R87: mainline matching & safe missing-main-content recovery (zero lookbehind)
const ACTION_REDUP_RE = new RegExp(`(${EVENT_VERB_PAT})(?:了|一|了一)?\\1`, 'g');

function normActionText(text) {
  return normOrderText(String(text || '').replace(ACTION_REDUP_RE, '$1'));
}

function sameEventObj(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  if (a === b || sameSpatialEntity(a, b)) return true;
  const hasBigA = a.startsWith('大');
  const hasSmallA = a.startsWith('小');
  const hasBigB = b.startsWith('大');
  const hasSmallB = b.startsWith('小');
  if ((hasBigA && hasSmallB) || (hasSmallA && hasBigB)) return false;
  const stripMod = s => s.replace(/^[小大](?=[\u4e00-\u9fa5])/, '');
  const na = stripMod(a);
  const nb = stripMod(b);
  return Boolean(na && nb && (na === nb || sameSpatialEntity(na, nb)));
}

function eventsMatch(se, be) {
  return se.actor === be.actor && se.verb === be.verb && se.target === be.target && sameEventObj(se.obj, be.obj);
}

function extractLocatedEvents(body, style, bodySpans) {
  const spans = Array.isArray(bodySpans) && bodySpans.length ? bodySpans : getParagraphSpans(body);
  const located = [];
  const state = { events: [], lastActor: '宝宝' };
  for (const span of spans) {
    const text = span.text;
    let chunkStart = 0;
    let expectedClose = null;
    const emitChunk = end => {
      const chunk = text.slice(chunkStart, end);
      if (chunk.trim()) {
        const evs = extractEventsFromText(chunk, style, true, state);
        const pos = span.start + chunkStart;
        for (const ev of evs) {
          located.push({ ...ev, pos, paraNo: span.paraNo });
        }
      }
      chunkStart = end;
    };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (expectedClose === null) {
        if (Object.prototype.hasOwnProperty.call(QUOTE_OPEN_TO_CLOSE, ch)) {
          expectedClose = QUOTE_OPEN_TO_CLOSE[ch];
        } else if (/[。！？!?；;\n]/.test(ch)) {
          let end = i + 1;
          while (end < text.length && /[。！？!?；;\n]/.test(text[end])) end++;
          emitChunk(end);
          i = end - 1;
        }
      } else if (ch === expectedClose) {
        expectedClose = null;
        const prevCh = i > 0 ? text[i - 1] : '';
        const nextCh = i + 1 < text.length ? text[i + 1] : '';
        if (/[。！？!?]/.test(prevCh) && nextCh && !/[。！？!?；;\n]/.test(nextCh)) {
          emitChunk(i + 1);
        }
      }
    }
    if (chunkStart < text.length) emitChunk(text.length);
  }
  return located;
}

function findRawPos(body, tokens) {
  let best = -1;
  for (const t of tokens) {
    if (!t) continue;
    const idx = body.indexOf(t);
    if (idx >= 0 && (best === -1 || idx < best)) best = idx;
  }
  return best;
}

function normFullCoverageText(text, style) {
  let s = normNegDegree(String(text || ''));
  s = s.replace(/你|小家伙|宝贝|孩子/g, '宝宝');
  if (style === 'baby') s = s.replace(/我/g, '宝宝');
  return s.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '');
}

function matchMainMaterialInBody(material, body, style, bodyEvents, bodySpatial, uniqBigrams, matchState, bodyQuotes) {
  const srcQuotes = scanQuotes(material.text, { strict: false });
  let firstQuotePos = -1;
  if (srcQuotes.length > 0) {
    const bQuotes = Array.isArray(bodyQuotes) ? bodyQuotes : scanQuotes(body, { strict: false });
    let cursor = 0;
    let matchedQ = 0;
    for (const sq of srcQuotes) {
      let foundIdx = -1;
      for (let k = cursor; k < bQuotes.length; k++) {
        if (bQuotes[k].inner === sq.inner) {
          foundIdx = k;
          break;
        }
      }
      if (foundIdx >= 0) {
        if (firstQuotePos === -1) firstQuotePos = bQuotes[foundIdx].index;
        matchedQ++;
        cursor = foundIdx + 1;
      }
    }
    if (matchedQ < srcQuotes.length) {
      return { covered: false, ambiguous: matchedQ > 0 };
    }
  }

  const srcQuants = extractQuants(material.text);
  if (srcQuants.length > 0) {
    const bodyQuants = new Set(extractQuants(body));
    if (!srcQuants.every(q => bodyQuants.has(q))) {
      return { covered: false, ambiguous: srcQuants.some(q => bodyQuants.has(q)) };
    }
  }

  const srcSpatial = extractSpatialRelations(material.text);
  if (srcSpatial.length > 0) {
    const allSpatial = srcSpatial.every(sr =>
      bodySpatial.some(br => sameSpatialEntity(sr.obj, br.obj) && sameSpatialEntity(sr.ref, br.ref) && sr.loc === br.loc)
    );
    if (!allSpatial) {
      const partialSpatial = bodySpatial.some(br =>
        srcSpatial.some(sr => sameSpatialEntity(sr.obj, br.obj) || sameSpatialEntity(sr.ref, br.ref))
      );
      return { covered: false, ambiguous: partialSpatial };
    }
  }

  const srcNorm = normFullCoverageText(material.text, style);
  const bodyNorm = normFullCoverageText(body, style);
  if (srcNorm.length >= 8 || (srcNorm.length >= 4 && bodyNorm === srcNorm)) {
    const startNorm = matchState ? matchState.nextNormIdx : 0;
    const normIdx = bodyNorm.indexOf(srcNorm, startNorm);
    if (normIdx >= 0) {
      if (matchState) matchState.nextNormIdx = normIdx + srcNorm.length;
      const rawPos = findRawPos(body, uniqBigrams);
      return { covered: true, pos: rawPos >= 0 ? rawPos : normIdx };
    }
  }

  const srcEvents = extractEventsFromText(material.text, style, false);
  const normActionBody = normActionText(body);
  if (srcEvents.length > 0) {
    let minPos = -1;
    let matchedCount = 0;
    const localUsed = new Set();
    for (const se of srcEvents) {
      let hitIdx = -1;
      for (let bi = 0; bi < bodyEvents.length; bi++) {
        if ((matchState && matchState.usedEvents.has(bi)) || localUsed.has(bi)) continue;
        if (eventsMatch(se, bodyEvents[bi])) {
          hitIdx = bi;
          break;
        }
      }
      if (hitIdx >= 0) {
        localUsed.add(hitIdx);
        matchedCount++;
        const hitPos = bodyEvents[hitIdx].pos;
        if (minPos === -1 || hitPos < minPos) minPos = hitPos;
      }
    }
    if (matchedCount === srcEvents.length) {
      if (matchState) {
        for (const bi of localUsed) matchState.usedEvents.add(bi);
      }
      return { covered: true, pos: minPos >= 0 ? minPos : findRawPos(body, uniqBigrams) };
    }
    const partialEvent = matchedCount > 0 || bodyEvents.some(be =>
      srcEvents.some(se => se.verb === be.verb && (se.actor === be.actor || (se.obj && be.obj && sameEventObj(se.obj, be.obj))))
    );
    const hasUniq = uniqBigrams.some(t => normActionBody.includes(t));
    return { covered: false, ambiguous: partialEvent || hasUniq };
  }

  if (srcSpatial.length > 0) {
    const pos = findRawPos(body, [...srcSpatial.map(r => r.obj), ...uniqBigrams]);
    return { covered: true, pos: pos >= 0 ? pos : 0 };
  }
  if (srcQuotes.length > 0) {
    return { covered: true, pos: firstQuotePos >= 0 ? firstQuotePos : 0 };
  }
  if (!uniqBigrams.length) return { covered: true, pos: 0 };
  const hitBigram = uniqBigrams.find(t => normActionBody.includes(t));
  if (hitBigram) {
    const rawPos = findRawPos(body, uniqBigrams);
    return { covered: true, pos: rawPos >= 0 ? rawPos : normActionBody.indexOf(hitBigram) };
  }
  return { covered: false, ambiguous: false };
}

function tryRecoverMissingMainMaterials(payload, mainMaterials, paras, title, safeTitle, makeSafeTitle) {
  if (mainMaterials.length < 2 || !paras.length) return null;
  const bgMaterials = payload.materials.filter(m => m.background === true);
  const toks = mainMaterials.map(m => orderBigrams(m.text));
  const uniqList = mainMaterials.map((_, i) => {
    const uniqRaw = [...toks[i]].filter(t => toks.every((s, j) => j === i || !s.has(t)));
    return uniqRaw.length ? uniqRaw : [...toks[i]];
  });

  const ownerByMain = new Array(mainMaterials.length).fill(-1);
  const paraCovers = [];
  let lastMaxIdx = -1;

  for (let pk = 0; pk < paras.length; pk++) {
    const pText = paras[pk];
    const pSpans = getParagraphSpans(pText);
    const pEvents = extractLocatedEvents(pText, payload.style, pSpans);
    const pSpatial = extractSpatialRelations(pText);
    const pMatchState = { usedEvents: new Set(), nextNormIdx: 0 };
    const coveredIndices = [];
    for (let i = 0; i < mainMaterials.length; i++) {
      const mRes = matchMainMaterialInBody(mainMaterials[i], pText, payload.style, pEvents, pSpatial, uniqList[i], pMatchState);
      if (mRes.covered) coveredIndices.push(i);
    }
    if (!coveredIndices.length) return null;
    for (let j = 1; j < coveredIndices.length; j++) {
      if (coveredIndices[j] !== coveredIndices[j - 1] + 1) return null;
    }
    if (coveredIndices[0] <= lastMaxIdx) return null;
    lastMaxIdx = coveredIndices[coveredIndices.length - 1];

    const subMaterials = [
      ...coveredIndices.map(i => mainMaterials[i]),
      ...bgMaterials
    ].map((item, idx) => ({ ...item, id: `e${idx + 1}` }));
    try {
      validateFamilyStoryFacts(
        { ...payload, materials: subMaterials },
        { title: makeSafeTitle(mainMaterials[coveredIndices[0]]), body: pText }
      );
    } catch {
      return null;
    }

    for (const i of coveredIndices) ownerByMain[i] = pk;
    paraCovers.push(coveredIndices);
  }

  const coveredCount = ownerByMain.filter(pk => pk >= 0).length;
  if (coveredCount === 0 || coveredCount === mainMaterials.length) return null;

  const fullBody = paras.join('\n');
  const fullSpans = getParagraphSpans(fullBody);
  const fullEvents = extractLocatedEvents(fullBody, payload.style, fullSpans);
  const fullSpatial = extractSpatialRelations(fullBody);
  for (let i = 0; i < mainMaterials.length; i++) {
    if (ownerByMain[i] >= 0) continue;
    const mRes = matchMainMaterialInBody(mainMaterials[i], fullBody, payload.style, fullEvents, fullSpatial, uniqList[i]);
    if (mRes.covered || mRes.ambiguous) return null;
  }

  const repairedParts = [];
  const emittedParas = new Set();
  for (let i = 0; i < mainMaterials.length; i++) {
    const pk = ownerByMain[i];
    if (pk >= 0) {
      if (!emittedParas.has(pk)) {
        emittedParas.add(pk);
        repairedParts.push(paras[pk]);
      }
    } else {
      repairedParts.push(mainMaterials[i].text.trim());
    }
  }
  const repairedBody = repairedParts.join('\n');
  if (repairedBody.trim() === mainMaterials.map(m => m.text.trim()).join('\n')) return null;
  try { return validateFamilyStoryFacts(payload, { title, body: repairedBody }); } catch {}
  try { return validateFamilyStoryFacts(payload, { title: safeTitle, body: repairedBody }); } catch {}
  return null;
}

// R89: background completeness, narrative quality self-check & safe background enrichment (zero lookbehind)
const BG_PLAN_RE = /(?:计划|待吃|预计|安排|准备吃|勾选)/;
const BG_MILK_AMOUNT_RE = /喝了?\s*(\d+(?:\.\d+)?)\s*(?:ml|毫升)\s*奶/i;
const BG_MILK_RE = /喝了?奶/g;
const BG_MEAL_RE = /^(早餐|午餐|晚餐|加餐)?吃了(.+)/;
const BG_SLEEP_RE = /(?:小睡|午睡|午觉|打盹|夜觉|夜睡|夜间睡|夜里睡|晚上睡|晚觉|睡醒|醒来|醒了|起床|入睡|睡着|睡下|睡了|开始睡|睡觉|睡眠)/;
const BG_SLEEP_NAP_RE = /(?:小睡|午睡|午觉|打盹)/;
const BG_SLEEP_NIGHT_RE = /(?:夜觉|夜睡|夜间睡|夜里睡|晚上睡|晚觉)/;
const BG_SLEEP_WAKE_RE = /(?:睡醒|醒来|醒了|起床)/;
const BG_SLEEP_START_RE = /(?:入睡|睡着|睡下|睡了|开始睡|开始夜间睡|开始小睡|开始午睡|睡觉|睡眠)/;
const BG_SLEEP_NAP_COMPLETED_RE = /(?:睡了(?:个|一)?(?:午觉|午睡|小睡)|(?:午睡|小睡)了|打(?:了|了个)?盹)/;
const BG_SLEEP_START_ONLY_RE = /(?:开始|入睡|睡着|睡下)/;

function classifySleepText(text) {
  const s = String(text || '');
  const sleepType = BG_SLEEP_NAP_RE.test(s) ? 'nap' : (BG_SLEEP_NIGHT_RE.test(s) ? 'night' : '');
  const sleepPhase = BG_SLEEP_WAKE_RE.test(s) ? 'wake' : (BG_SLEEP_START_RE.test(s) ? 'start' : '');
  return { sleepType, sleepPhase };
}

function classifyBackgroundMaterial(item, index) {
  if (!item || item.background !== true) return null;
  const text = String(item.text || '').trim();
  if (!text || BG_PLAN_RE.test(text)) return null;
  if (scanQuotes(text, { strict: false }).length > 0) return null;

  const milkAmountM = BG_MILK_AMOUNT_RE.exec(text);
  if (milkAmountM || /喝了?奶/.test(text)) {
    return { index, id: item.id, period: item.period || '当日', text, kind: 'milk', amount: milkAmountM ? milkAmountM[1] : null, slot: '', food: '', sleepType: '', sleepPhase: '' };
  }
  const mealM = BG_MEAL_RE.exec(text);
  if (mealM) {
    const slot = mealM[1] || '';
    const food = mealM[2].replace(/[。！？!?；;，,]+$/g, '').trim();
    return { index, id: item.id, period: item.period || '当日', text, kind: 'meal', amount: null, slot, food, sleepType: '', sleepPhase: '' };
  }
  if (BG_SLEEP_RE.test(text)) {
    const { sleepType, sleepPhase } = classifySleepText(text);
    return { index, id: item.id, period: item.period || '当日', text, kind: 'sleep', amount: null, slot: '', food: '', sleepType, sleepPhase };
  }
  return null;
}

function getQualifyingBackgrounds(payload) {
  const list = [];
  const materials = Array.isArray(payload?.materials) ? payload.materials : [];
  for (let i = 0; i < materials.length; i++) {
    const bg = classifyBackgroundMaterial(materials[i], i);
    if (bg) list.push(bg);
  }
  return list;
}

function isRichBackgroundDay(bgItems) {
  if (!Array.isArray(bgItems) || bgItems.length < 2) return false;
  const periods = new Set();
  const kinds = new Set();
  for (const bg of bgItems) {
    if (bg.period && bg.period !== '当日') periods.add(bg.period);
    kinds.add(bg.kind);
  }
  if (periods.size < 2) return false;
  if (kinds.size === 1 && kinds.has('milk')) return false;
  return true;
}

function maskQuotesKeepOffsets(text) {
  const s = String(text || '');
  const quotes = scanQuotes(s, { strict: false });
  if (!quotes.length) return s;
  let out = '';
  let last = 0;
  for (const q of quotes) {
    out += s.slice(last, q.index) + ' '.repeat(q.end - q.index);
    last = q.end;
  }
  out += s.slice(last);
  return out;
}

function buildSentencePeriodLookup(plainBody) {
  const sentRe = /[^。！？!?；;\n]+(?:[。！？!?；;\n]+|$)/g;
  const sents = [];
  let m;
  while ((m = sentRe.exec(plainBody))) {
    const start = m.index;
    const end = m.index + m[0].length;
    const periods = extractPeriods(m[0]).map(p => ({ period: p.period, index: start + p.index }));
    sents.push({ start, end, periods });
  }
  return pos => {
    for (const s of sents) {
      if (pos >= s.start && pos < s.end) {
        let active = '';
        for (const p of s.periods) {
          if (p.index <= pos) active = p.period;
          else break;
        }
        return active;
      }
    }
    return '';
  };
}

function findBackgroundCandidates(bg, plainBody, allBgItems) {
  const cands = [];
  if (bg.kind === 'milk') {
    if (bg.amount) {
      const re = new RegExp(`(^|[^\\d.])(${escapeRe(bg.amount)})(?![\\d.])\\s*(?:ml|毫升)`, 'gi');
      let m;
      while ((m = re.exec(plainBody))) {
        const start = m.index + m[1].length;
        cands.push({ start, end: m.index + m[0].length });
      }
      if (!cands.length) {
        const milkCount = allBgItems.filter(x => x.kind === 'milk').length;
        if (milkCount === 1) {
          BG_MILK_RE.lastIndex = 0;
          let gm;
          while ((gm = BG_MILK_RE.exec(plainBody))) {
            cands.push({ start: gm.index, end: gm.index + gm[0].length });
          }
        }
      }
      return cands;
    }
    BG_MILK_RE.lastIndex = 0;
    let m;
    while ((m = BG_MILK_RE.exec(plainBody))) {
      cands.push({ start: m.index, end: m.index + m[0].length });
    }
    return cands;
  }
  if (bg.kind === 'meal') {
    if (bg.food) {
      let from = 0;
      while (from < plainBody.length) {
        const idx = plainBody.indexOf(bg.food, from);
        if (idx === -1) break;
        cands.push({ start: idx, end: idx + bg.food.length });
        from = idx + bg.food.length;
      }
      return cands;
    }
    if (bg.slot) {
      let from = 0;
      while (from < plainBody.length) {
        const idx = plainBody.indexOf(bg.slot, from);
        if (idx === -1) break;
        cands.push({ start: idx, end: idx + bg.slot.length });
        from = idx + bg.slot.length;
      }
      return cands;
    }
    const re = /吃了|辅食|餐/g;
    let m;
    while ((m = re.exec(plainBody))) {
      cands.push({ start: m.index, end: m.index + m[0].length });
    }
    return cands;
  }
  if (bg.kind === 'sleep') {
    const clauseRe = /[^。！？!?；;\n，,]+/g;
    let m;
    while ((m = clauseRe.exec(plainBody))) {
      const clause = m[0];
      if (!BG_SLEEP_RE.test(clause)) continue;
      const { sleepType: cType, sleepPhase: cPhase } = classifySleepText(clause);
      if (bg.sleepType === 'nap' && cType === 'night') continue;
      if (bg.sleepType === 'night' && cType === 'nap') continue;
      if (bg.sleepPhase && cPhase !== bg.sleepPhase) {
        const allowCompletedNap = bg.sleepType === 'nap'
          && bg.sleepPhase === 'wake'
          && cType === 'nap'
          && BG_SLEEP_NAP_COMPLETED_RE.test(clause)
          && !BG_SLEEP_START_ONLY_RE.test(clause);
        if (!allowCompletedNap) continue;
      }
      cands.push({ start: m.index, end: m.index + clause.length });
    }
    return cands;
  }
  return cands;
}

function matchBackgroundsInBody(bgItems, body) {
  const matched = new Map();
  if (!Array.isArray(bgItems) || !bgItems.length || !body) return matched;
  const plainBody = maskQuotesKeepOffsets(body);
  const periodAt = buildSentencePeriodLookup(plainBody);
  const usedSpans = [];
  const lastPosByKind = new Map();

  const overlapsUsed = (start, end) => usedSpans.some(u => start < u.end && end > u.start);

  for (const bg of bgItems) {
    const cands = findBackgroundCandidates(bg, plainBody, bgItems);
    const minPos = lastPosByKind.has(bg.kind) ? lastPosByKind.get(bg.kind) : 0;
    let chosen = null;
    for (const c of cands) {
      if (c.start < minPos) continue;
      if (overlapsUsed(c.start, c.end)) continue;
      const activePeriod = periodAt(c.start);
      if (activePeriod && bg.period && bg.period !== '当日' && activePeriod !== bg.period) continue;
      chosen = c;
      break;
    }
    if (chosen) {
      matched.set(bg.index, chosen);
      usedSpans.push(chosen);
      lastPosByKind.set(bg.kind, chosen.end);
    }
  }
  return matched;
}

function validateBackgroundCoverage(payload, body) {
  const bgItems = getQualifyingBackgrounds(payload);
  if (!isRichBackgroundDay(bgItems)) return;
  const matched = matchBackgroundsInBody(bgItems, body);

  const kinds = new Set(bgItems.map(b => b.kind));
  for (const kind of kinds) {
    const ofKind = bgItems.filter(b => b.kind === kind);
    if (!ofKind.some(b => matched.has(b.index))) {
      failDiag('多背景丰富日缺少必要的奶餐睡背景记录', 'missing_background_coverage', 'whole');
    }
  }

  const head = bgItems[0];
  const tail = bgItems[bgItems.length - 1];
  if (!matched.has(head.index) || !matched.has(tail.index)) {
    failDiag('多背景丰富日缺少早晚时间头尾背景记录', 'missing_background_coverage', 'whole');
  }

  const mealBgs = bgItems.filter(b => b.kind === 'meal');
  if (mealBgs.length === 2) {
    if (!matched.has(mealBgs[0].index) || !matched.has(mealBgs[1].index)) {
      failDiag('多背景丰富日两餐背景未完整保留', 'missing_background_coverage', 'whole');
    }
  }

  const sleepBgs = bgItems.filter(b => b.kind === 'sleep');
  for (const sbg of sleepBgs) {
    if (!matched.has(sbg.index)) {
      failDiag('多背景丰富日睡眠背景未完整保留', 'missing_background_coverage', 'whole');
    }
  }
}

function normClauseForRepeat(clause) {
  let s = stripQuotes(String(clause || '')).trim();
  s = s.replace(/^(?:凌晨|早上|早晨|清晨|上午|中午|午间|下午|午后|傍晚|黄昏|晚上|夜晚|夜里|深夜|半夜|今天|当日)+/, '');
  s = s.replace(/^(?:又|再|还|也|都|就|才|然后|接着|后来|之后|随后)+/, '');
  s = s.replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '');
  return s;
}

function validateNarrativeQuality(payload, body, bodySpans) {
  const spans = Array.isArray(bodySpans) && bodySpans.length ? bodySpans : getParagraphSpans(body);
  const srcFull = (Array.isArray(payload?.materials) ? payload.materials : []).map(m => stripQuotes(String(m.text || ''))).join('\n');
  const srcSemicolons = (srcFull.match(/[；;]/g) || []).length;

  for (const span of spans) {
    const plain = stripQuotes(span.text);
    const semis = (plain.match(/[；;]/g) || []).length;
    if (semis >= 2 && semis > srcSemicolons) {
      failDiag('正文存在流水账式分号堆砌', 'narrative_semicolon_list', 'paragraph', span.paraNo);
    }
  }

  const srcClauseCounts = new Map();
  for (const raw of srcFull.split(/[。！？!?；;\n，,]+/)) {
    const key = normClauseForRepeat(raw);
    if (key.length >= 4) srcClauseCounts.set(key, (srcClauseCounts.get(key) || 0) + 1);
  }

  const bodyClauseCounts = new Map();
  for (const span of spans) {
    const plain = stripQuotes(span.text);
    for (const raw of plain.split(/[。！？!?；;\n，,]+/)) {
      const key = normClauseForRepeat(raw);
      if (key.length < 4) continue;
      const next = (bodyClauseCounts.get(key) || 0) + 1;
      bodyClauseCounts.set(key, next);
      const allowed = Math.max(1, srcClauseCounts.get(key) || 0);
      if (next > allowed) {
        failDiag('正文存在空泛重复或凑字表达', 'narrative_repetitive', 'paragraph', span.paraNo);
      }
    }
  }
}

function formatBackgroundClause(bg, prevPeriod) {
  const period = bg.period && bg.period !== '当日' ? bg.period : '';
  let text = bg.text.replace(/[。！？!?；;，,]+$/g, '').trim();

  if (bg.kind === 'meal' && period && /^(?:早餐|午餐|晚餐)/.test(text)) {
    text = text.slice(2);
  } else if (bg.kind === 'sleep') {
    if (/^夜间睡眠醒/.test(text)) {
      text = text.replace(/^夜间睡眠醒/, '睡醒');
    } else if (/^开始夜间睡眠$/.test(text)) {
      text = '睡下了';
    } else if (/^开始(小睡|午睡)$/.test(text)) {
      text = `${text.slice(2)}了`;
    } else if (/^开始睡觉?$/.test(text)) {
      text = '睡下了';
    }
  }

  if (!period || period === prevPeriod || text.startsWith(period)) return text;
  return `${period}${text}`;
}

function formatBackgroundParagraph(bgs) {
  if (!bgs.length) return '';
  const sentences = [];
  let curParts = [];
  let curPeriod = '';

  for (const bg of bgs) {
    const p = bg.period && bg.period !== '当日' ? bg.period : '';
    const samePeriod = Boolean(p && p === curPeriod);
    if (curParts.length > 0 && (!samePeriod || curParts.length >= 2)) {
      sentences.push(`${curParts.join('，')}。`);
      curParts = [];
      curPeriod = '';
    }
    curParts.push(formatBackgroundClause(bg, curPeriod));
    if (p) curPeriod = p;
  }
  if (curParts.length > 0) {
    sentences.push(`${curParts.join('，')}。`);
  }
  return sentences.join('');
}

function formatBackgroundInlineClauses(bgs) {
  if (!bgs.length) return '';
  const parts = [];
  let curPeriod = '';
  for (const bg of bgs) {
    const p = bg.period && bg.period !== '当日' ? bg.period : '';
    parts.push(formatBackgroundClause(bg, curPeriod));
    if (p) curPeriod = p;
  }
  return parts.join('，');
}

function splitBodyUnitsWithOffsets(body) {
  const out = [];
  let start = 0;
  let expectedClose = null;
  const pushUnit = (end, { isParaEnd = false, isSentenceEnd = false, isCommaEnd = false } = {}) => {
    const raw = body.slice(start, end);
    if (raw.trim()) {
      out.push({ start, end, raw, isParaEnd, isSentenceEnd, isCommaEnd });
    } else if (isParaEnd && out.length > 0) {
      out[out.length - 1].raw += raw;
      out[out.length - 1].end = end;
      out[out.length - 1].isParaEnd = true;
      out[out.length - 1].isSentenceEnd = true;
      out[out.length - 1].isCommaEnd = false;
    }
    start = end;
  };

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (expectedClose === null) {
      if (Object.prototype.hasOwnProperty.call(QUOTE_OPEN_TO_CLOSE, ch)) {
        expectedClose = QUOTE_OPEN_TO_CLOSE[ch];
      } else if (ch === '\n') {
        let end = i + 1;
        while (end < body.length && body[end] === '\n') end++;
        pushUnit(end, { isParaEnd: true, isSentenceEnd: true });
        i = end - 1;
      } else if (/[。！？!?；;]/.test(ch)) {
        let end = i + 1;
        let isParaEnd = false;
        while (end < body.length && body[end] === '\n') {
          isParaEnd = true;
          end++;
        }
        pushUnit(end, { isParaEnd, isSentenceEnd: true });
        i = end - 1;
      } else if (ch === '，' || ch === ',') {
        pushUnit(i + 1, { isCommaEnd: true });
      }
    } else if (ch === expectedClose) {
      expectedClose = null;
      const prevCh = i > 0 ? body[i - 1] : '';
      const nextCh = i + 1 < body.length ? body[i + 1] : '';
      if (/[。！？!?]/.test(prevCh) && nextCh && !/[。！？!?；;，,\n]/.test(nextCh)) {
        pushUnit(i + 1, { isSentenceEnd: true });
      }
    }
  }
  if (start < body.length) {
    pushUnit(body.length, { isSentenceEnd: true });
  }
  return out;
}

function locateMainRawPos(material, body, plainBody, units, style, bodyQuotes, uniqBigrams, minRawPos) {
  const srcQuotes = scanQuotes(material.text, { strict: false });
  const srcEvents = extractEventsFromText(material.text, style, false);
  const srcSpatial = extractSpatialRelations(material.text);
  const unitState = { events: [], lastActor: '宝宝' };
  for (const unit of units) {
    const unitEvs = extractEventsFromText(unit.raw, style, true, unitState);
    if (unit.end <= minRawPos) continue;
    if (srcEvents.length > 0 && srcEvents.some(se => unitEvs.some(ue => eventsMatch(se, ue)))) {
      return unit.start;
    }
    if (srcSpatial.length > 0) {
      const unitSpatial = extractSpatialRelations(unit.raw);
      if (srcSpatial.some(sr => unitSpatial.some(ur => sameSpatialEntity(sr.obj, ur.obj) && sameSpatialEntity(sr.ref, ur.ref) && sr.loc === ur.loc))) {
        return unit.start;
      }
    }
    if (srcQuotes.length > 0 && srcQuotes.some(sq => unit.raw.includes(sq.inner))) {
      return unit.start;
    }
    if (uniqBigrams.length > 0) {
      const normUnit = normActionText(unit.raw);
      if (uniqBigrams.some(t => normUnit.includes(t))) {
        return unit.start;
      }
    }
  }

  if (srcQuotes.length > 0) {
    for (const bq of bodyQuotes) {
      if (bq.index >= minRawPos && srcQuotes.some(sq => sq.inner === bq.inner)) {
        return bq.index;
      }
    }
  }

  for (const t of uniqBigrams) {
    if (!t) continue;
    const idx = plainBody.indexOf(t, minRawPos);
    if (idx >= 0) return idx;
  }

  const srcNorm = normFullCoverageText(material.text, style);
  if (srcNorm) {
    const rawMap = [];
    let bodyNorm = '';
    for (let i = 0; i < plainBody.length; i++) {
      const ch = plainBody[i];
      const mapped = normFullCoverageText(ch, style);
      for (let k = 0; k < mapped.length; k++) {
        bodyNorm += mapped[k];
        rawMap.push(i);
      }
    }
    let startNorm = 0;
    while (startNorm < rawMap.length && rawMap[startNorm] < minRawPos) startNorm++;
    const normIdx = bodyNorm.indexOf(srcNorm, startNorm);
    if (normIdx >= 0 && normIdx < rawMap.length) return rawMap[normIdx];
  }
  return -1;
}

function enrichMissingBackgrounds(payload, body) {
  const bgItems = getQualifyingBackgrounds(payload);
  if (!isRichBackgroundDay(bgItems)) return body;
  const matched = matchBackgroundsInBody(bgItems, body);

  const selectedIndices = new Set();
  const pick = bg => { if (bg) selectedIndices.add(bg.index); };

  pick(bgItems[0]);
  pick(bgItems[bgItems.length - 1]);

  const kinds = new Set(bgItems.map(b => b.kind));
  for (const kind of kinds) {
    const ofKind = bgItems.filter(b => b.kind === kind);
    const alreadyCovered = ofKind.some(b => matched.has(b.index));
    const alreadySelected = ofKind.some(b => selectedIndices.has(b.index));
    if (!alreadyCovered && !alreadySelected) pick(ofKind[0]);
  }

  const mealBgs = bgItems.filter(b => b.kind === 'meal');
  if (mealBgs.length === 2) {
    pick(mealBgs[0]);
    pick(mealBgs[1]);
  }

  const sleepBgs = bgItems.filter(b => b.kind === 'sleep');
  for (const sbg of sleepBgs) {
    pick(sbg);
  }

  const toInsert = bgItems
    .filter(b => selectedIndices.has(b.index) && !matched.has(b.index))
    .sort((a, b) => a.index - b.index);
  if (!toInsert.length) return body;

  const mainIndices = [];
  for (let i = 0; i < payload.materials.length; i++) {
    if (payload.materials[i].background !== true) mainIndices.push(i);
  }
  if (!mainIndices.length) return body;

  if (matched.size === 0 && mainIndices.length === 1) {
    const before = toInsert.filter(b => b.index < mainIndices[0]);
    const after = toInsert.filter(b => b.index > mainIndices[0]);
    return [formatBackgroundParagraph(before), body, formatBackgroundParagraph(after)].filter(Boolean).join('\n');
  }

  const units = splitBodyUnitsWithOffsets(body);
  if (!units.length) return body;

  const findUnitIdx = pos => {
    for (let i = 0; i < units.length; i++) {
      if (pos >= units[i].start && pos < units[i].end) return i;
    }
    return units.length - 1;
  };

  const anchors = [];
  for (const [matIdx, span] of matched.entries()) {
    anchors.push({ matIdx, pos: span.start, unitIdx: findUnitIdx(span.start) });
  }

  const plainBody = maskQuotesKeepOffsets(body);
  const bodyQuotes = scanQuotes(body, { strict: false });
  const mainMaterials = mainIndices.map(i => payload.materials[i]);
  const toks = mainMaterials.map(m => orderBigrams(m.text));
  let minMainRawPos = 0;
  for (let i = 0; i < mainMaterials.length; i++) {
    const uniqRaw = mainMaterials.length > 1 ? [...toks[i]].filter(t => toks.every((s, j) => j === i || !s.has(t))) : [...toks[i]];
    const uniq = uniqRaw.length ? uniqRaw : [...toks[i]];
    const rawPos = locateMainRawPos(mainMaterials[i], body, plainBody, units, payload.style, bodyQuotes, uniq, minMainRawPos);
    if (rawPos >= 0) {
      const uIdx = findUnitIdx(rawPos);
      anchors.push({ matIdx: mainIndices[i], pos: rawPos, unitIdx: uIdx });
      minMainRawPos = units[uIdx].end;
    }
  }
  anchors.sort((a, b) => a.matIdx - b.matIdx);

  const beforeUnit = Array.from({ length: units.length }, () => []);
  const afterLast = [];
  const firstMainIdx = mainIndices[0];
  const firstMatchedBgIdx = matched.size > 0 ? Math.min(...matched.keys()) : Infinity;

  for (const bg of toInsert) {
    if (bg.index < firstMainIdx && bg.index < firstMatchedBgIdx) {
      beforeUnit[0].push(bg);
      continue;
    }
    const nextAnchor = anchors.find(a => a.matIdx > bg.index);
    let prevAnchor = null;
    for (const a of anchors) {
      if (a.matIdx < bg.index) prevAnchor = a;
      else break;
    }
    if (nextAnchor) {
      if (prevAnchor && prevAnchor.unitIdx >= nextAnchor.unitIdx) return body;
      beforeUnit[nextAnchor.unitIdx].push(bg);
    } else {
      afterLast.push(bg);
    }
  }

  let rebuilt = '';
  for (let i = 0; i < units.length; i++) {
    if (beforeUnit[i].length) {
      if (i === 0) {
        rebuilt += `${formatBackgroundParagraph(beforeUnit[i])}\n`;
      } else if (units[i - 1].isCommaEnd) {
        rebuilt += `${formatBackgroundInlineClauses(beforeUnit[i])}，`;
      } else if (units[i - 1].isParaEnd) {
        rebuilt += `${formatBackgroundParagraph(beforeUnit[i])}\n`;
      } else {
        rebuilt += formatBackgroundParagraph(beforeUnit[i]);
      }
    }
    rebuilt += units[i].raw;
  }
  if (afterLast.length) {
    if (rebuilt && !rebuilt.endsWith('\n')) rebuilt += '\n';
    rebuilt += formatBackgroundParagraph(afterLast);
  }
  return rebuilt;
}

// R91: unified source index, safe quote repair & resolveFamilyWithReview (zero lookbehind)
const REVIEW_STAGES = new Set(['original', 'recovery', 'final', 'client']);
const REVIEW_OUTCOMES = new Set(['accepted', 'repaired', 'rejected']);
const REVIEW_MAX_COUNT = 2600;
const REVIEW_MAX_SOURCE_IDS = 10;

function buildFamilySourceIndex(payload) {
  const materials = Array.isArray(payload?.materials) ? payload.materials : [];
  const style = payload?.style || 'parent';
  const items = [];
  const quotes = [];
  const byId = new Map();

  for (let i = 0; i < materials.length; i++) {
    const mat = materials[i];
    const id = mat.id;
    const isBackground = mat.background === true;
    const matQuotes = extractQuotes(mat.text, 'whole').map(q => {
      const entry = {
        ...q,
        quoteIndex: quotes.length,
        sourceId: id,
        matIdx: i,
        isBackground,
        speaker: speakerBefore(mat.text, q.index, style)
      };
      quotes.push(entry);
      return entry;
    });
    const item = {
      id,
      order: i,
      period: mat.period,
      background: isBackground,
      text: mat.text,
      facts: {
        quants: extractQuants(mat.text),
        events: extractEventsFromText(mat.text, style, false),
        spatial: extractSpatialRelations(mat.text),
        bigrams: orderBigrams(mat.text)
      },
      quotes: matQuotes
    };
    items.push(item);
    byId.set(id, item);
  }

  return {
    items,
    mainItems: items.filter(it => !it.background),
    bgItems: items.filter(it => it.background),
    quotes,
    mainQuotes: quotes.filter(q => !q.isBackground),
    byId
  };
}

function isPrivacyError(err) {
  if (!err) return false;
  if (err.code === 'privacy_check') return true;
  const msg = String(err.message || '');
  return /个人隐私信息|私密健康信息|指令注入内容|敏感内容|敏感或不允许的内容/.test(msg);
}

function clampReviewInt(v, max) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, Math.floor(n));
}

function normalizeReviewSourceIds(sourceIds, validIds) {
  if (!Array.isArray(sourceIds)) return [];
  const out = [];
  const seen = new Set();
  for (const id of sourceIds) {
    if (typeof id !== 'string' || !/^e(?:[1-9]|10)$/.test(id)) continue;
    if (validIds && !validIds.has(id)) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= REVIEW_MAX_SOURCE_IDS) break;
  }
  return out;
}

function buildFamilyReview({ stage, outcome, code, paragraph = 0, sourceIds = [], expected = 0, actual = 0, final = 0 }, validIds) {
  const safeStage = REVIEW_STAGES.has(stage) ? stage : 'final';
  const safeOutcome = REVIEW_OUTCOMES.has(outcome) ? outcome : 'rejected';
  const safeCode = code === 'ok' || Object.prototype.hasOwnProperty.call(FAMILY_DIAGNOSTIC_LABELS, code)
    ? code
    : 'invalid_structure';
  return {
    stage: safeStage,
    outcome: safeOutcome,
    code: safeCode,
    paragraph: clampReviewInt(paragraph, MAX_DIAGNOSTIC_PARAGRAPH),
    sourceIds: normalizeReviewSourceIds(sourceIds, validIds),
    expected: clampReviewInt(expected, REVIEW_MAX_COUNT),
    actual: clampReviewInt(actual, REVIEW_MAX_COUNT),
    final: safeOutcome === 'rejected' ? 0 : clampReviewInt(final, REVIEW_MAX_COUNT)
  };
}

const EXPLICIT_SPEAKER_ROLE_PAT = [...ROLES, '宝宝', '我', '你'].join('|');
const EXPLICIT_SPEAKER_LEAD_PAT = '(?:(?:凌晨|早上|早晨|清晨|上午|中午|午间|下午|午后|傍晚|黄昏|晚上|夜晚|夜里|深夜|半夜|今天|当日|又|再|也|便|就|于是|然后|接着|随后|这时|此时|刚才|刚刚)\\s*)*';
const EXPLICIT_SPEAKER_MANNER_PAT = '(?:又|也|还|再|便|就|刚|正|(?:轻声|轻轻|小声|低声|柔声|大声|高声|慢慢|缓缓|连忙|赶忙|赶紧|顺口|随口|温和|温柔|耐心|认真|仔细|好奇|关切|微笑|笑眯眯|笑盈盈|乐呵呵|笑着|微笑着)(?:地)?)';
const EXPLICIT_SPEAKER_VERB_PAT = '(?:说道|问道|喊道|叫道|笑道|答道|回道|念道|唱道|讲道|回答|回应|嘀咕|念叨|嘟囔|说|问|喊|叫|念|唱|答|讲|嚷)(?:了|着|完|过)?(?:一句|一声|几句|句|声)?';
const EXPLICIT_SPEAKER_VERB_RE = new RegExp(
  `^${EXPLICIT_SPEAKER_LEAD_PAT}(${EXPLICIT_SPEAKER_ROLE_PAT})(?:\\s*${EXPLICIT_SPEAKER_MANNER_PAT}){0,2}\\s*${EXPLICIT_SPEAKER_VERB_PAT}$`
);
const EXPLICIT_SPEAKER_COLON_RE = new RegExp(
  `^${EXPLICIT_SPEAKER_LEAD_PAT}(${EXPLICIT_SPEAKER_ROLE_PAT})\\s*$`
);

function explicitSpeakerBefore(text, index, style) {
  const before = String(text || '').slice(0, Math.max(0, index));
  const tailM = before.match(/([：:，,\s]*)$/);
  const tail = tailM ? tailM[1] : '';
  const hasColon = /[：:]/.test(tail);
  const beforeTail = before.slice(0, before.length - tail.length);
  const clause = (beforeTail.split(/[。！？!?；;\n，,]/).pop() || '').trim();
  if (!clause) return null;

  let who = null;
  const verbM = clause.match(EXPLICIT_SPEAKER_VERB_RE);
  if (verbM) {
    who = verbM[1];
  } else if (hasColon) {
    const colonM = clause.match(EXPLICIT_SPEAKER_COLON_RE);
    if (colonM) who = colonM[1];
  }
  if (!who) return null;
  if (who === '我') return style === 'baby' ? '宝宝' : '我';
  return who === '你' ? '宝宝' : who;
}

function inferMissingQuoteAttribution(payload, sourceIndex, body) {
  const empty = { sourceIds: [], ambiguous: false, totalDeficit: 0 };
  if (!sourceIndex || typeof body !== 'string') return empty;
  const style = payload?.style || 'parent';
  const bodyQuotes = scanQuotes(body, { strict: false }).map(bq => ({
    ...bq,
    speaker: explicitSpeakerBefore(body, bq.index, style)
  }));
  const srcSpeakerOf = sq => {
    const mat = sourceIndex.items[sq.matIdx];
    return mat ? explicitSpeakerBefore(mat.text, sq.index, style) : null;
  };

  const mainByInner = new Map();
  for (const sq of sourceIndex.mainQuotes) {
    if (!mainByInner.has(sq.inner)) mainByInner.set(sq.inner, []);
    mainByInner.get(sq.inner).push(sq);
  }
  const allByInner = new Map();
  for (const sq of sourceIndex.quotes) {
    if (!allByInner.has(sq.inner)) allByInner.set(sq.inner, []);
    allByInner.get(sq.inner).push(sq);
  }
  const bodyByInner = new Map();
  for (const bq of bodyQuotes) {
    if (!bodyByInner.has(bq.inner)) bodyByInner.set(bq.inner, []);
    bodyByInner.get(bq.inner).push(bq);
  }

  const provablyMissing = new Set();
  let ambiguous = false;
  let totalDeficit = 0;

  for (const [inner, mainGroup] of mainByInner.entries()) {
    const bodyGroup = bodyByInner.get(inner) || [];
    const deficit = mainGroup.length - bodyGroup.length;
    if (deficit <= 0) continue;
    totalDeficit += deficit;

    if (bodyGroup.length === 0) {
      for (const sq of mainGroup) {
        if (sq.sourceId) provablyMissing.add(sq.sourceId);
      }
      continue;
    }

    const allGroup = allByInner.get(inner) || [];
    const m = allGroup.length;
    const n = bodyGroup.length;
    const matched = new Set();
    let commonMissing = null;
    const unionMissing = new Set();
    let solutions = 0;
    let capped = false;

    const dfs = (bi, si) => {
      if (capped) return;
      if (bi === n) {
        solutions++;
        const curMissing = new Set();
        for (let k = 0; k < m; k++) {
          if (!allGroup[k].isBackground && !matched.has(k) && allGroup[k].sourceId) {
            curMissing.add(allGroup[k].sourceId);
            unionMissing.add(allGroup[k].sourceId);
          }
        }
        if (commonMissing === null) {
          commonMissing = curMissing;
        } else {
          for (const id of [...commonMissing]) {
            if (!curMissing.has(id)) commonMissing.delete(id);
          }
        }
        if (solutions >= 64) capped = true;
        return;
      }
      if (m - si < n - bi) return;
      const sq = allGroup[si];
      const bq = bodyGroup[bi];
      const srcSpk = srcSpeakerOf(sq);
      const spkOk = (sq.isBackground && !srcSpk)
        ? !bq.speaker
        : speakerCompatible(srcSpk, bq.speaker, style);
      if (spkOk) {
        matched.add(si);
        dfs(bi + 1, si + 1);
        matched.delete(si);
      }
      dfs(bi, si + 1);
    };

    dfs(0, 0);
    if (capped || solutions === 0 || !commonMissing || commonMissing.size === 0 || commonMissing.size !== unionMissing.size) {
      ambiguous = true;
    } else {
      for (const id of commonMissing) provablyMissing.add(id);
    }
  }

  const orderedIds = sourceIndex.items
    .map(it => it.id)
    .filter(id => provablyMissing.has(id));
  return {
    sourceIds: ambiguous ? [] : orderedIds,
    ambiguous,
    totalDeficit
  };
}

function inferReviewSourceIds(err, payload, sourceIndex, body) {
  const diag = err?.diagnostic;
  const code = diag?.code;
  if (code === 'missing_main_content' && Number.isSafeInteger(diag?.mainIndex)) {
    const item = sourceIndex.mainItems[diag.mainIndex - 1];
    return item ? [item.id] : [];
  }
  if (code === 'missing_background_coverage') {
    const bgItems = getQualifyingBackgrounds(payload);
    const matched = matchBackgroundsInBody(bgItems, body);
    const missingIds = bgItems.filter(bg => !matched.has(bg.index)).map(bg => bg.id);
    return missingIds;
  }
  if (code === 'quote_count' || code === 'quote_mismatch' || code === 'quote_speaker' || code === 'quote_unclosed') {
    const bodyQuotes = scanQuotes(body, { strict: false });
    if (code === 'quote_speaker') {
      const innerMatch = matchBodyQuotesToSource(sourceIndex.quotes, bodyQuotes, body, payload.style, false);
      if (innerMatch) {
        const badIds = [];
        for (let i = 0; i < bodyQuotes.length; i++) {
          const sq = sourceIndex.quotes[innerMatch[i]];
          const bodySpk = speakerBefore(body, bodyQuotes[i].index, payload.style);
          const ok = (sq.isBackground && !sq.speaker) ? !bodySpk : speakerCompatible(sq.speaker, bodySpk, payload.style);
          if (!ok && sq.sourceId) badIds.push(sq.sourceId);
        }
        if (badIds.length) return badIds;
      }
    }
    const missing = inferMissingQuoteAttribution(payload, sourceIndex, body);
    if (missing.totalDeficit > 0) {
      return missing.ambiguous ? [] : missing.sourceIds;
    }
    const quoteSourceIds = [...new Set(sourceIndex.quotes.map(q => q.sourceId))];
    if (quoteSourceIds.length === 1) return quoteSourceIds;
    return [];
  }
  if (sourceIndex.items.length === 1) {
    return [sourceIndex.items[0].id];
  }
  return [];
}

function inferMissingQuoteParagraph(err, payload, sourceIndex, body) {
  if (err?.diagnostic?.code !== 'quote_count') return 0;
  if (err?.diagnostic?.scope === 'paragraph') return err.diagnostic.paragraph || 0;
  if (!sourceIndex || typeof body !== 'string' || !body.trim()) return 0;

  const missing = inferMissingQuoteAttribution(payload, sourceIndex, body);
  if (missing.ambiguous || missing.sourceIds.length !== 1) return 0;

  const targetId = missing.sourceIds[0];
  const targetItem = sourceIndex.byId.get(targetId);
  if (!targetItem) return 0;

  const spans = getParagraphSpans(body);
  if (!spans.length) return 0;

  const otherBigrams = new Set();
  const otherQuants = new Set();
  for (const it of sourceIndex.items) {
    if (it.id === targetId) continue;
    for (const bg of it.facts.bigrams) otherBigrams.add(bg);
    for (const q of extractQuants(stripQuotes(it.text))) otherQuants.add(q);
  }

  const uniqueBigrams = [...targetItem.facts.bigrams].filter(bg => !otherBigrams.has(bg));
  const uniqueQuants = [...new Set(extractQuants(stripQuotes(targetItem.text)))].filter(q => !otherQuants.has(q));
  if (!uniqueBigrams.length && !uniqueQuants.length) return 0;

  const matchedParas = [];
  for (const span of spans) {
    const spanPlain = stripQuotes(span.text);
    const spanBigrams = orderBigrams(spanPlain);
    const spanQuants = new Set(extractQuants(spanPlain));
    let hits = 0;
    for (const bg of uniqueBigrams) {
      if (spanBigrams.has(bg)) hits++;
    }
    for (const q of uniqueQuants) {
      if (spanQuants.has(q)) hits++;
    }
    if (hits > 0) matchedParas.push(span.paraNo);
  }

  return matchedParas.length === 1 ? matchedParas[0] : 0;
}

function repairSplitAdjacentQuotes(body, sourceIndex) {
  let cur = body;
  const srcInnerSet = new Set(sourceIndex.quotes.map(q => q.inner));
  for (let pass = 0; pass < 8; pass++) {
    const bqs = scanQuotes(cur, { strict: false });
    if (bqs.length < 2) break;
    let changed = false;
    for (let i = 0; i < bqs.length - 1; i++) {
      let mergedWithGap = bqs[i].inner;
      let mergedNoGap = bqs[i].inner;
      let matchedEnd = -1;
      let matchedInner = '';
      for (let j = i + 1; j < bqs.length; j++) {
        const gap = cur.slice(bqs[j - 1].end, bqs[j].index);
        if (/[\n]/.test(gap) || gap.length > 4 || !/^[\s，,、。！？!?；;]*$/.test(gap)) break;
        mergedWithGap += gap + bqs[j].inner;
        mergedNoGap += bqs[j].inner;
        if (srcInnerSet.has(mergedWithGap)) {
          matchedEnd = j;
          matchedInner = mergedWithGap;
          break;
        }
        if (srcInnerSet.has(mergedNoGap)) {
          matchedEnd = j;
          matchedInner = mergedNoGap;
          break;
        }
      }
      if (matchedEnd > i) {
        cur = cur.slice(0, bqs[i].index) + bqs[i].open + matchedInner + bqs[i].close + cur.slice(bqs[matchedEnd].end);
        changed = true;
        break;
      }
    }
    if (!changed) break;
  }
  return cur;
}

const EMPHASIS_SPEECH_INTRO_RE = /(?:[：:]\s*$|(?:说道|问道|喊道|叫道|笑道|答道|回道|念道|唱道|讲道|说了句|问了句|喊了句|叫了句|念了句|说了一句|问了一句|喊了一句|叫了一句|嘀咕|念叨|嘟囔|回答|回应|说|问|喊|叫|哄|念|唱|答|回|道|讲|嚷)(?:了|着|完|一句|句|一声|声)?[：:，,\s]*$)/;

function repairEmphasisQuotes(body, payload, sourceIndex) {
  const bqs = scanQuotes(body, { strict: false });
  if (!bqs.length) return body;
  const style = payload.style;
  const srcNonQuoteList = payload.materials.map(m => normFullCoverageText(stripQuotes(m.text), style));
  const srcInnerSet = new Set(sourceIndex.quotes.map(q => q.inner));
  let out = '';
  let last = 0;
  let changed = false;

  const isEligibleEmphasis = bq => (
    !srcInnerSet.has(bq.inner)
    && bq.inner.length >= 1
    && bq.inner.length <= 16
    && !/[。！？!?\n]/.test(bq.inner)
  );

  const hasContinuousSourceContext = (startIdx, endIdx, mergedInner) => {
    const normMerged = normFullCoverageText(mergedInner, style);
    if (!normMerged) return false;
    const beforeSeg = body.slice(Math.max(0, startIdx - 24), startIdx).split(/[。！？!?；;\n]/).pop() || '';
    if (EMPHASIS_SPEECH_INTRO_RE.test(beforeSeg)) return false;

    const leftRaw = body.slice(Math.max(0, startIdx - 12), startIdx).split(/[。！？!?；;\n，,：:“”"「」『』]/).pop() || '';
    const rightRaw = (body.slice(endIdx, Math.min(body.length, endIdx + 12)).split(/[。！？!?；;\n，,：:“”"「」『』]/)[0]) || '';
    const normLeft = normFullCoverageText(leftRaw, style);
    const normRight = normFullCoverageText(rightRaw, style);
    const leftProbe = normLeft ? normLeft.slice(-Math.min(normLeft.length, 2)) : '';
    const rightProbe = normRight ? normRight.slice(0, Math.min(normRight.length, 2)) : '';
    if (!leftProbe && !rightProbe) return false;

    for (const srcNorm of srcNonQuoteList) {
      if (!srcNorm.includes(normMerged)) continue;
      if (leftProbe && srcNorm.includes(leftProbe + normMerged)) return true;
      if (rightProbe && srcNorm.includes(normMerged + rightProbe)) return true;
    }
    return false;
  };

  for (let i = 0; i < bqs.length; i++) {
    const bq = bqs[i];
    if (!isEligibleEmphasis(bq)) continue;

    if (i + 1 < bqs.length && bqs[i + 1].index === bq.end && isEligibleEmphasis(bqs[i + 1])) {
      const merged = bq.inner + bqs[i + 1].inner;
      if (merged.length <= 16 && hasContinuousSourceContext(bq.index, bqs[i + 1].end, merged)) {
        out += body.slice(last, bq.index) + merged;
        last = bqs[i + 1].end;
        changed = true;
        i++;
        continue;
      }
    }

    if (hasContinuousSourceContext(bq.index, bq.end, bq.inner)) {
      out += body.slice(last, bq.index) + bq.inner;
      last = bq.end;
      changed = true;
    }
  }
  if (!changed) return body;
  out += body.slice(last);
  return out;
}

function repairDuplicateAdjacentQuotes(body, sourceIndex) {
  let cur = body;
  const allowedCount = new Map();
  for (const sq of sourceIndex.quotes) {
    allowedCount.set(sq.inner, (allowedCount.get(sq.inner) || 0) + 1);
  }
  for (let pass = 0; pass < 8; pass++) {
    const bqs = scanQuotes(cur, { strict: false });
    if (bqs.length < 2) break;
    const bodyCount = new Map();
    for (const bq of bqs) bodyCount.set(bq.inner, (bodyCount.get(bq.inner) || 0) + 1);
    let changed = false;
    for (let i = 0; i < bqs.length - 1; i++) {
      const a = bqs[i];
      const b = bqs[i + 1];
      if (a.inner !== b.inner) continue;
      if ((bodyCount.get(a.inner) || 0) <= (allowedCount.get(a.inner) || 0)) continue;
      const between = cur.slice(a.end, b.index);
      let cutStart = a.end;
      let cutEnd = b.end;
      if (/^[\s，,。！？!?；;]*$/.test(between)) {
        if (/[。！？!?]/.test(cur[cutEnd] || '') && /[。！？!?]/.test(a.inner.slice(-1))) cutEnd++;
        cur = cur.slice(0, cutStart) + cur.slice(cutEnd);
        changed = true;
        break;
      }
      if (!/\n/.test(between) && between.length <= 16) {
        const afterA = cur.slice(a.end, b.index);
        const leadPunctM = afterA.match(/^([。！？!?；;，,\s]*)/);
        const keepPunct = leadPunctM ? leadPunctM[1] : '';
        const introPart = afterA.slice(keepPunct.length);
        const isRepeatIntro = /^(?:(?:妈妈|爸爸|奶奶|爷爷|外婆|外公|姥姥|姥爷|阿姨|叔叔|姑姑|舅舅|哥哥|姐姐|弟弟|妹妹|老师|医生|宝宝|我|你|他|她)?(?:又|也|还|再)?[^，。！？!?；;\n]{0,6}(?:说|问|喊|叫|笑|哄|念|唱|嘀咕|答|回|道|讲)[了着道]?[：:，,\s]*)$/.test(introPart);
        if (isRepeatIntro) {
          cutStart = a.end + keepPunct.length;
          if (cur[cutEnd] && /[。！？!?]/.test(cur[cutEnd]) && keepPunct.trim()) cutEnd++;
          cur = cur.slice(0, cutStart) + cur.slice(cutEnd);
          changed = true;
          break;
        }
      }
    }
    if (!changed) break;
  }
  return cur;
}

function repairMissingQuotesByUniqueAnchor(body, payload, sourceIndex) {
  let cur = body;
  const mainQuotes = sourceIndex.mainQuotes;
  if (!mainQuotes.length) return cur;

  const anchorActorPat = [...ROLES, '宝宝', '我', '你'].join('|');
  const anchorRe = new RegExp(`(${anchorActorPat})([^，。！？!?；;\\n]{0,6}?(?:说|问|喊|叫|笑|哄|念|唱|嘀咕|答|回|道|讲)(?:了|着|道|完)?)([：:，,。！？!?]?)`, 'g');

  for (let pass = 0; pass < mainQuotes.length; pass++) {
    const bqs = scanQuotes(cur, { strict: false });
    const matchedPos = new Array(mainQuotes.length).fill(-1);
    let bi = 0;
    for (let mi = 0; mi < mainQuotes.length; mi++) {
      for (let k = bi; k < bqs.length; k++) {
        if (bqs[k].inner === mainQuotes[mi].inner) {
          matchedPos[mi] = k;
          bi = k + 1;
          break;
        }
      }
    }
    const missingIdx = matchedPos.findIndex(pos => pos === -1);
    if (missingIdx === -1) break;

    const sq = mainQuotes[missingIdx];
    if (!sq.speaker) break;

    let searchStart = 0;
    for (let j = missingIdx - 1; j >= 0; j--) {
      if (matchedPos[j] !== -1) {
        searchStart = bqs[matchedPos[j]].end;
        break;
      }
    }
    let searchEnd = cur.length;
    for (let j = missingIdx + 1; j < mainQuotes.length; j++) {
      if (matchedPos[j] !== -1) {
        searchEnd = bqs[matchedPos[j]].index;
        break;
      }
    }
    if (searchStart > searchEnd) break;

    const slice = cur.slice(searchStart, searchEnd);
    const candidates = [];
    anchorRe.lastIndex = 0;
    let m;
    while ((m = anchorRe.exec(slice))) {
      const absStart = searchStart + m.index;
      const absEnd = absStart + m[0].length;
      const insideQuote = bqs.some(q => absStart >= q.index && absStart < q.end);
      if (insideQuote) continue;
      const nextCh = cur[absEnd] || '';
      if (Object.prototype.hasOwnProperty.call(QUOTE_OPEN_TO_CLOSE, nextCh)) continue;
      const rawWho = m[1];
      const normWho = rawWho === '我' ? (payload.style === 'baby' ? '宝宝' : '我') : (rawWho === '你' ? '宝宝' : rawWho);
      if (!speakerCompatible(sq.speaker, normWho, payload.style)) continue;
      candidates.push({
        start: absStart,
        end: absEnd,
        prefix: m[1] + m[2],
        punct: m[3] || ''
      });
    }

    if (candidates.length !== 1) break;
    const cand = candidates[0];
    const quoteText = `“${sq.inner}”`;
    const innerEndsSentence = /[。！？!?]$/.test(sq.inner);
    let replacement;
    if (cand.punct === '：' || cand.punct === ':') {
      replacement = `${cand.prefix}${cand.punct}${quoteText}`;
    } else if (cand.punct === '。' && innerEndsSentence) {
      replacement = `${cand.prefix}：${quoteText}`;
    } else if (cand.punct) {
      replacement = `${cand.prefix}：${quoteText}${cand.punct}`;
    } else {
      replacement = `${cand.prefix}：${quoteText}`;
    }
    cur = cur.slice(0, cand.start) + replacement + cur.slice(cand.end);
  }
  return cur;
}

function tryRepairQuotesSafely(payload, sourceIndex, body) {
  let cur = body;
  cur = repairSplitAdjacentQuotes(cur, sourceIndex);
  cur = repairEmphasisQuotes(cur, payload, sourceIndex);
  cur = repairDuplicateAdjacentQuotes(cur, sourceIndex);
  cur = repairMissingQuotesByUniqueAnchor(cur, payload, sourceIndex);
  return cur;
}

export function resolveFamilyWithReview(payload, story) {
  validateFamilyPayload(payload);
  const sourceIndex = buildFamilySourceIndex(payload);
  const validIds = new Set(sourceIndex.items.map(it => it.id));
  const expected = sourceIndex.mainQuotes.length;

  if (!isPlainObject(story) || !hasExactKeys(story, ['title', 'body']) || typeof story.title !== 'string' || typeof story.body !== 'string') {
    const error = new Error('故事结构无效');
    error.code = 'invalid_json';
    error.review = buildFamilyReview({
      stage: 'original',
      outcome: 'rejected',
      code: 'invalid_structure',
      paragraph: 0,
      sourceIds: sourceIndex.items.length === 1 ? [sourceIndex.items[0].id] : [],
      expected,
      actual: 0,
      final: 0
    }, validIds);
    throw error;
  }

  const title = story.title.trim();
  const body = story.body.trim();
  if (!title || !body) {
    const error = new Error('故事标题或正文为空');
    error.code = 'invalid_json';
    error.review = buildFamilyReview({
      stage: 'original',
      outcome: 'rejected',
      code: 'invalid_structure',
      paragraph: 0,
      sourceIds: sourceIndex.items.length === 1 ? [sourceIndex.items[0].id] : [],
      expected,
      actual: 0,
      final: 0
    }, validIds);
    throw error;
  }

  if (!safeMaterial(title) || !safeMaterial(body)) {
    const error = new Error('故事未通过安全与事实校验');
    error.code = 'privacy_check';
    throw error;
  }

  const actual = scanQuotes(body, { strict: false }).length;

  try {
    const verified = validateFamilyStory(payload, { title, body }, sourceIndex);
    const finalCount = scanQuotes(verified.body, { strict: false }).length;
    return {
      story: verified,
      review: buildFamilyReview({
        stage: 'original',
        outcome: 'accepted',
        code: 'ok',
        paragraph: 0,
        sourceIds: sourceIndex.items.map(it => it.id),
        expected,
        actual,
        final: finalCount
      }, validIds)
    };
  } catch (firstError) {
    if (isPrivacyError(firstError)) throw firstError;

    const firstCode = firstError?.diagnostic?.code || 'invalid_structure';
    let firstPara = firstError?.diagnostic?.scope === 'paragraph' ? firstError.diagnostic.paragraph : 0;
    const firstSourceIds = inferReviewSourceIds(firstError, payload, sourceIndex, body);
    if (firstCode === 'quote_count' && firstPara === 0) {
      const inferredPara = inferMissingQuoteParagraph(firstError, payload, sourceIndex, body);
      if (inferredPara >= 1) {
        firstPara = inferredPara;
        const nextDiag = sanitizeFamilyDiagnostic({ code: 'quote_count', scope: 'paragraph', paragraph: inferredPara });
        if (nextDiag) firstError.diagnostic = nextDiag;
      }
    }

    const mainMaterials = payload.materials.filter(item => item.background !== true);
    const makeSafeTitle = item => (stripQuotes(item.text).split(/[。！？!?；;\n，,]+/).map(s => s.trim()).find(Boolean) || item.period || '今日记录').slice(0, 24);
    const safeTitle = mainMaterials.length ? makeSafeTitle(mainMaterials[0]) : '今日记录';

    let attemptedRecovery = false;
    let finalFailure = null;

    const finalizeCandidate = (candTitle, candBody) => {
      try {
        return {
          story: validateFamilyStory(payload, { title: candTitle, body: candBody }, sourceIndex),
          error: null,
          body: candBody,
          changed: candTitle !== title || candBody !== body
        };
      } catch (err) {
        if (isPrivacyError(err)) throw err;
        if (err?.diagnostic?.code === 'missing_background_coverage') {
          const enriched = enrichMissingBackgrounds(payload, candBody);
          if (enriched && enriched !== candBody) {
            try {
              return {
                story: validateFamilyStory(payload, { title: candTitle, body: enriched }, sourceIndex),
                error: null,
                body: enriched,
                changed: true
              };
            } catch (enrichErr) {
              if (isPrivacyError(enrichErr)) throw enrichErr;
              return { story: null, error: enrichErr, body: enriched, changed: true };
            }
          }
        }
        return { story: null, error: err, body: candBody, changed: candTitle !== title || candBody !== body };
      }
    };

    const acceptRepaired = verified => ({
      story: verified,
      review: buildFamilyReview({
        stage: 'recovery',
        outcome: 'repaired',
        code: firstCode,
        paragraph: firstPara,
        sourceIds: firstSourceIds.length ? firstSourceIds : sourceIndex.items.map(it => it.id),
        expected,
        actual,
        final: scanQuotes(verified.body, { strict: false }).length
      }, validIds)
    });

    // 1. 仅标题违规时，尝试使用安全标题
    let titleCheckError = null;
    if (firstError?.diagnostic?.scope === 'title') {
      attemptedRecovery = true;
      const titleRes = finalizeCandidate(safeTitle, body);
      if (titleRes.story) return acceptRepaired(titleRes.story);
      titleCheckError = titleRes.error;
      if (titleRes.error) finalFailure = { error: titleRes.error, body: titleRes.body };
    }

    // 2. 仅缺背景覆盖时，按原机制补齐背景并全文严格复验
    if (firstCode === 'missing_background_coverage') {
      attemptedRecovery = true;
      const bgRes1 = finalizeCandidate(title, body);
      if (bgRes1.story) return acceptRepaired(bgRes1.story);
      if (bgRes1.changed && bgRes1.error) {
        finalFailure = { error: bgRes1.error, body: bgRes1.body };
      } else {
        const bgRes2 = finalizeCandidate(safeTitle, body);
        if (bgRes2.story) return acceptRepaired(bgRes2.story);
        if (bgRes2.changed && bgRes2.error) finalFailure = { error: bgRes2.error, body: bgRes2.body };
      }
    }

    // 3. 引语数量/不匹配：仅允许安全规则修复，绝不走吞掉虚构对白的多段回退
    if (firstCode === 'quote_count' || firstCode === 'quote_mismatch') {
      attemptedRecovery = true;
      const quoteRepairedBody = tryRepairQuotesSafely(payload, sourceIndex, body);
      if (quoteRepairedBody && quoteRepairedBody !== body) {
        const qRes1 = finalizeCandidate(title, quoteRepairedBody);
        if (qRes1.story) return acceptRepaired(qRes1.story);
        const qRes2 = finalizeCandidate(safeTitle, quoteRepairedBody);
        if (qRes2.story) return acceptRepaired(qRes2.story);
        finalFailure = { error: qRes1.error || qRes2.error, body: qRes1.body };
      }
    }

    // 4. 遗漏整条主线：仍允许经 tryRecoverMissingMainMaterials 验证恢复
    if ((firstCode === 'missing_main_content' || firstCode === 'quote_count') && mainMaterials.length > 1) {
      attemptedRecovery = true;
      const paras = body.split(/\n+/).map(p => p.trim()).filter(Boolean);
      const recovered = tryRecoverMissingMainMaterials(payload, mainMaterials, paras, title, safeTitle, makeSafeTitle);
      if (recovered) {
        const mRes1 = finalizeCandidate(recovered.title, recovered.body);
        if (mRes1.story) return acceptRepaired(mRes1.story);
        const mRes2 = finalizeCandidate(safeTitle, recovered.body);
        if (mRes2.story) return acceptRepaired(mRes2.story);
        finalFailure = { error: mRes1.error || mRes2.error, body: mRes1.body };
      }
    }

    // 5. R85 标题+附加虚构动作句局部恢复：仅对无引语冲突且确实 extra_action 的情况走旧 resolveFamilyStory 再严格复审
    const effectiveBodyError = firstError?.diagnostic?.scope === 'title' ? titleCheckError : firstError;
    if (effectiveBodyError?.diagnostic?.code === 'extra_action') {
      let quotesOk = false;
      try {
        validateFamilyQuotes(payload, safeTitle, body, getParagraphSpans(body), sourceIndex);
        quotesOk = true;
      } catch {}
      if (quotesOk) {
        attemptedRecovery = true;
        try {
          const legacyRecovered = resolveFamilyStory(payload, { title, body });
          if (legacyRecovered) {
            const lRes = finalizeCandidate(legacyRecovered.title, legacyRecovered.body);
            if (lRes.story) return acceptRepaired(lRes.story);
            if (lRes.error) finalFailure = { error: lRes.error, body: lRes.body };
          }
        } catch (legacyErr) {
          if (isPrivacyError(legacyErr)) throw legacyErr;
        }
      }
    }

    if (finalFailure && finalFailure.error) {
      const rejErr = finalFailure.error;
      const rejCode = rejErr?.diagnostic?.code || 'invalid_structure';
      let rejPara = rejErr?.diagnostic?.scope === 'paragraph' ? rejErr.diagnostic.paragraph : 0;
      const rejSourceIds = inferReviewSourceIds(rejErr, payload, sourceIndex, finalFailure.body);
      if (rejCode === 'quote_count' && rejPara === 0) {
        const inferredPara = inferMissingQuoteParagraph(rejErr, payload, sourceIndex, finalFailure.body);
        if (inferredPara >= 1) {
          rejPara = inferredPara;
          const nextDiag = sanitizeFamilyDiagnostic({ code: 'quote_count', scope: 'paragraph', paragraph: inferredPara });
          if (nextDiag) rejErr.diagnostic = nextDiag;
        }
      }
      rejErr.review = buildFamilyReview({
        stage: 'final',
        outcome: 'rejected',
        code: rejCode,
        paragraph: rejPara,
        sourceIds: rejSourceIds,
        expected,
        actual,
        final: 0
      }, validIds);
      throw rejErr;
    }

    firstError.review = buildFamilyReview({
      stage: attemptedRecovery ? 'recovery' : 'original',
      outcome: 'rejected',
      code: firstCode,
      paragraph: firstPara,
      sourceIds: firstSourceIds,
      expected,
      actual,
      final: 0
    }, validIds);
    throw firstError;
  }
}
