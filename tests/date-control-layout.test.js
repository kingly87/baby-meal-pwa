import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dailyRecordEditModel,dailyRecordFormPatch} from '../src/app.js';

test('native temporal dialog fields use a single-column grid, full-width inputs and target iOS internal value',()=>{
  const css=readFileSync(new URL('../assets/styles/app.css',import.meta.url),'utf8');
  assert.match(css,/\.modal \.form-stack,\.modal \.dialog-body\{[^}]*display:grid;grid-template-columns:minmax\(0,1fr\);min-width:0/);
  assert.match(css,/\.modal \.dialog-body>label,\.modal \.form-stack>label\{min-width:0;max-width:100%/);
  assert.match(css,/\.modal :is\(input\[type="date"\],input\[type="time"\],input\[type="datetime-local"\]\)\{[^}]*width:100%;min-width:0;max-width:100%;min-height:44px;[^}]*font-size:max\(16px,1rem\)/);
  assert.match(css,/::-webkit-date-and-time-value\{[^}]*white-space:nowrap/);
});
test('milk edit keeps its actual timestamp, and date/time field remains a native editable control',()=>{
  const item={id:'milk',babyId:'b',type:'milk',value:180,occurredAt:new Date(2026,11,24,10,37,42).toISOString()};
  const model=dailyRecordEditModel(item);
  assert.match(model.body,/<label for="daily-record-occurred-at">发生日期和时间<\/label><input id="daily-record-occurred-at" name="occurredAt" type="datetime-local"/);
  assert.equal(dailyRecordFormPatch(item,{value:'180',occurredAt:model.originalLocal},model).occurredAt,undefined);
  assert.equal(dailyRecordFormPatch(item,{value:'185',occurredAt:'2026-12-24T10:38'},model).occurredAt,'2026-12-24T10:38');
});
