import { esc } from './render.js';

const RANGES = [7, 14, 30];
const COLUMNS = [
  ['wake', '起床', '夜睡结束'],
  ['milk', '喝奶', '所有实际记录'],
  ['meals', '实际餐食', '按已记餐次'],
  ['napStart', '午睡开始', ''],
  ['napEnd', '午睡结束', ''],
  ['nightStart', '夜睡开始', '']
];
const MEALS = { breakfast: '早餐', lunch: '午餐', dinner: '晚餐', snack: '加餐', afternoon: '下午茶', other: '其他餐食' };
const VALID_DATE = /^\d{4}-\d{2}-\d{2}$/;
const VALID_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

function rangeControls(days) {
  return '<div class="clock-ranges" role="group" aria-label="实际作息时间范围">' +
    RANGES.map(range => '<button type="button" data-clock-days="' + range + '" aria-pressed="' + (range === days) + '">' + range + '天</button>').join('') +
    '</div>';
}

function renderCell(field, source) {
  const entries = Array.isArray(source) ? source.filter(entry => entry && VALID_TIME.test(entry.time)) : [];
  if (!entries.length) return '<td class="clock-cell" data-missing="true"><span aria-label="无实际记录">—</span></td>';
  const times = entries.map(entry => {
    const kind = Object.hasOwn(MEALS, entry.kind) ? MEALS[entry.kind] : MEALS.other;
    const label = field === 'meals' ? '<span class="clock-meal-kind">' + esc(kind) + ' </span>' : '';
    return '<span class="clock-entry">' + label + '<time datetime="' + esc(entry.occurredAt) + '">' + esc(entry.time) + '</time></span>';
  }).join('');
  return '<td class="clock-cell" data-missing="false"><div class="clock-values">' + times + '</div></td>';
}

export function clockComparisonView(model, { error = '', days } = {}) {
  const selectedDays = RANGES.includes(model?.days) ? model.days : RANGES.includes(days) ? days : 7;
  const heading = '<div class="section-heading"><h2 id="clock-comparison-title">每日实际作息对比</h2>' + rangeControls(selectedDays) + '</div>';
  const rows = Array.isArray(model?.rows) ? model.rows.filter(row => row && VALID_DATE.test(row.date)) : [];
  let content;
  if (error) content = '<p class="empty" role="status">' + esc(error) + '</p>';
  else if (!rows.length) content = '<p class="empty" role="status">暂无实际作息数据。</p>';
  else {
    const headers = COLUMNS.map(([, label, detail]) =>
      '<th scope="col">' + esc(label) + (detail ? '<small>' + esc(detail) + '</small>' : '') + '</th>').join('');
    const body = [...rows].reverse().map(row => {
      const date = row.date;
      const isToday = date === model.today;
      const label = date.slice(5).replace('-', '/');
      return '<tr data-clock-date="' + esc(date) + '"><th scope="row" class="clock-date"><time datetime="' + esc(date) + '">' + esc(label) +
        '</time>' + (isToday ? '<small>今天</small>' : '') + '</th>' + COLUMNS.map(([field]) => renderCell(field, row[field])).join('') + '</tr>';
    }).join('');
    content = '<div class="clock-scroll" role="region" aria-labelledby="clock-comparison-title" tabindex="0"><table class="clock-table"><thead><tr><th scope="col">日期</th>' + headers + '</tr></thead><tbody>' + body + '</tbody></table></div>';
  }
  const note = '<p class="clock-note">只展示实际记录时间，不使用计划或完成事项的时间。多次记录按发生顺序全部显示；跨日睡眠的开始和结束各归实际日期。“—”表示没有实际记录，不代表未发生。</p>';
  return '<section id="clock-comparison" class="panel clock-comparison" aria-labelledby="clock-comparison-title">' + heading + content + note + '</section>';
}
