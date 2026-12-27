import{esc,formatTimelineDate}from'./render.js';
import{dailyTrendChart}from'./daily-trends.js';
import{latestGrowthSummary}from'../features/growth/latest-summary.js';
import{growthEditModel,latestEditableGrowthRecord}from'../features/growth/edit.js';

export function chartSvg(model){
  if(!model?.ready)return'<div class="chart-empty">至少记录两次后显示趋势。</div>';
  const width=680,height=230,pad=36,points=model.points.map(point=>`${pad+point.x*(width-pad*2)},${pad+point.y*(height-pad*2)}`).join(' ');
  return`<svg class="growth-svg" viewBox="0 0 ${width} ${height}" role="img" aria-label="成长趋势图"><line x1="${pad}" y1="${height-pad}" x2="${width-pad}" y2="${height-pad}"/><polyline points="${points}"/>${model.points.map(point=>{const x=pad+point.x*(width-pad*2),y=pad+point.y*(height-pad*2);return`<circle cx="${x}" cy="${y}" r="5"/><text x="${x}" y="${y-12}">${point.value}</text>`}).join('')}</svg>`;
}

const labels={weight:'体重',height:'身高',tooth:'长牙',measurement:'成长'};
function editButton(record,store,field,className){
  if(!record||typeof record.id!=='string'||!record.id.trim())return '';
  try{growthEditModel(record,store,field)}catch{return ''}
  return `<button type="button" class="${className}" data-growth-edit="${field}" data-growth-store="${store}" data-id="${esc(record.id)}" aria-label="修改${labels[field]}记录${typeof record.date==='string'?'，'+esc(record.date):''}">修改</button>`;
}

export function growthEditDialog(record,store,field){
  const model=growthEditModel(record,store,field);
  const numberFields=model.fields.map(item=>`<label for="growth-edit-${item.name}">${item.label}（${item.unit}）</label><input id="growth-edit-${item.name}" name="${item.name}" type="number" min="${item.min}" step="${item.step}" value="${esc(item.value)}" required>`).join('');
  const shared=model.sharedDate?'<p class="muted">旧记录中的体重和身高共用一个日期。只改数值不会影响另一项；如果修改日期，两项会同时移到新日期，请确认。</p><label class="check-row"><input type="checkbox" name="confirmSharedDate">我确认同时修改这条体重和身高记录的共同日期（不改日期无需勾选）</label>':'';
  return {title:model.title,body:`<p class="muted">修改已有记录，不会新增一条重复记录。</p>${numberFields}<label for="growth-edit-date">日期</label><input id="growth-edit-date" name="date" type="date" value="${esc(model.date)}" required>${shared}<label for="growth-edit-note">备注</label><textarea id="growth-edit-note" name="note">${esc(model.note)}</textarea>`};
}

function summaryCard(field,item,record,value,fallback){
  const label=labels[field],store=field==='tooth'?'toothRecords':'growthMeasurements';
  const summary=item?`<strong>${esc(value(item.value))}</strong><time datetime="${esc(item.date)}">${esc(item.date)}</time>`:`<strong>${fallback}</strong>`;
  return `<div class="summary-card growth-summary-card"><button type="button" class="text-button growth-summary-add" data-growth="${field}" aria-label="新增${label}记录">新增</button><div class="growth-summary-value"><span class="label">${label}</span>${summary}</div>${editButton(record,store,field,'growth-summary-edit')}</div>`;
}

export function growthView({timeline=[],chart,trend,trendError='',measurements=[],teeth=[],clockComparisonHtml='',chartField='weight'}={}){
  const latest=latestGrowthSummary({measurements,teeth}),latestRecord=field=>latestEditableGrowthRecord({measurements,teeth},field);
  const trendSection=trend?`<section id="daily-trends" class="panel"><div class="section-heading"><h2>生活趋势</h2></div>${dailyTrendChart(trend)}</section>`:trendError?`<section id="daily-trends" class="panel"><div class="section-heading"><h2>生活趋势</h2></div><p class="empty" role="status">${esc(trendError)}</p></section>`:'';
  const measuresById=new Map(measurements.filter(item=>item&&typeof item.id==='string').map(item=>[item.id,item])),teethById=new Map(teeth.filter(item=>item&&typeof item.id==='string').map(item=>[item.id,item]));
  const timelineEdit=item=>item.type==='growth'?editButton(measuresById.get(item.sourceId),'growthMeasurements','measurement','growth-history-edit'):item.type==='tooth'?editButton(teethById.get(item.sourceId),'toothRecords','tooth','growth-history-edit'):item.type==='moment'?'<button type="button" class="text-button growth-history-edit" data-moment-edit="'+esc(item.sourceId)+'">编辑</button>':'';
  return`<div class="page-stack"><section class="page-title"><p class="eyebrow">成长轨迹</p><h2>慢慢长大的每一天</h2></section><div class="growth-record-heading section-heading"><h2>成长记录</h2><span class="muted">新增与修改分开</span></div><div class="feature-grid growth-summary-grid">${summaryCard('weight',latest.weight,latestRecord('weight'),value=>`${value} kg`,'添加记录')}${summaryCard('height',latest.height,latestRecord('height'),value=>`${value} cm`,'添加记录')}${summaryCard('tooth',latest.tooth,latestRecord('tooth'),value=>`第${value}颗`,'记录一颗牙')}</div><div id="diary-host"></div>${trendSection}${clockComparisonHtml}<section class="panel"><div class="section-heading"><h2>成长曲线</h2><select id="chart-type"><option value="weight"${chartField!=='height'?' selected':''}>体重</option><option value="height"${chartField==='height'?' selected':''}>身高</option></select></div><div id="growth-chart">${chartSvg(chart)}</div></section><section class="panel"><div class="section-heading"><h2 id="complete-timeline-title">完整时间线</h2><select id="timeline-filter"><option value="all">全部</option><option value="moment">随手拍 / 随手记</option><option value="growth">成长</option><option value="tooth">长牙</option><option value="new-food">新食材</option><option value="sleep">睡眠</option><option value="task">作息事项</option><option value="milk">喝奶</option><option value="water">喝水</option><option value="stool">便便</option><option value="ad">吃 AD</option><option value="urine">尿尿（旧记录）</option><option value="reminder">提醒</option></select></div><div class="timeline timeline-scroll" tabindex="0" role="region" aria-labelledby="complete-timeline-title">${timeline.map(item=>`<article data-type="${esc(item.type)}"><time>${esc(formatTimelineDate(item.date))}</time><p>${esc(item.title)}</p>${timelineEdit(item)}</article>`).join('')||'<div class="empty">还没有成长记录。</div>'}</div></section></div>`;
}
