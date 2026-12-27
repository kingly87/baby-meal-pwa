import { localDateKey } from '../../core/dates.js';
import { isValidAdCount } from '../records/records.js';

function dailyRecordTitle(item){
  if(item.type==='milk')return `喝奶 ${item.value} ml`;
  if(item.type==='water')return `喝水 ${item.value} ml`;
  const label=item.type==='ad'?'维生素 AD':item.type==='urine'?'尿尿':item.type==='stool'||item.type==='toilet'?'便便':'';
  if(!label)return '日常记录';
  // Do not invent a count for source rows that never recorded one.
  const valid=item.type==='ad'?isValidAdCount(item.value):Number.isFinite(item.value)&&item.value>=0;
  return valid?`${label} ${item.value} 次`:label;
}

const definitions={moments:{type:'moment',date:item=>item.date&&Number.isFinite(new Date(item.occurredAt).getTime())&&localDateKey(new Date(item.occurredAt))!==item.date?item.date:item.occurredAt,title:item=>item.private||item.category==='private'?'私密随手记':(item.category==='meal'?'实际进食：':'随手记：')+(item.text||'已保存照片')},growthMeasurements:{type:'growth',date:item=>item.date,title:item=>`成长记录：${item.weight?`体重 ${item.weight} kg`:''}${item.height?` 身高 ${item.height} cm`:''}`.trim()},toothRecords:{type:'tooth',date:item=>item.date,title:item=>`记录第 ${item.number} 颗牙`},dailyRecords:{type:item=>item.type,date:item=>item.occurredAt||item.date,title:dailyRecordTitle},sleepSessions:{type:'sleep',date:item=>item.endAt||item.startAt,title:item=>item.endAt?`睡眠 ${item.durationMinutes} 分钟`:'开始睡眠'},taskInstances:{type:'task',include:item=>item.status==='completed',date:item=>item.actualAt,title:item=>`完成：${item.title}`},newFoodObservations:{type:'new-food',date:item=>item.date,title:item=>`第一次尝试 ${item.name}`},reminders:{type:'reminder',date:item=>item.completedAt||item.dueDate,title:item=>item.title}};
export function buildTimeline(data,{babyId,type}={}){const result=[];for(const[store,def]of Object.entries(definitions))for(const item of data[store]||[]){const itemType=typeof def.type==='function'?def.type(item):def.type;if(item.babyId!==babyId||def.include&&!def.include(item)||type&&itemType!==type)continue;result.push({id:`${store}:${item.id}`,sourceId:item.id,type:itemType,date:def.date(item),title:def.title(item)})}return result.filter(item=>item.date).sort((a,b)=>b.date.localeCompare(a.date))}
