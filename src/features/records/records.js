// AD is an actual count record (not a dose amount, recommendation or inferred event).
export function isValidAdCount(value) { return Number.isSafeInteger(value) && value > 0; }
function readAdCount(value) {
  const parsed=typeof value==='number'?value:typeof value==='string'&&/^\d+$/.test(value.trim())?Number(value):NaN;
  if(!isValidAdCount(parsed))throw new Error('记录次数必须为正整数');
  return parsed;
}

export function createNumericRecord(input, createId = () => crypto.randomUUID()) {
  if(input.type==='ad')return createCountRecord({...input,count:readAdCount(input.value)},createId);
  const value = Number(input.value);
  if (!Number.isFinite(value)) throw new Error('请输入有效数值');
  if (value < 0) throw new Error('记录数值不能为负数');
  if (!input.babyId || Number.isNaN(new Date(input.occurredAt).getTime())) throw new Error('记录日期无效');
  const now = new Date().toISOString();
  return { id:createId(), babyId:input.babyId, type:input.type, value, unit:input.unit || (input.type === 'milk' || input.type === 'water' ? 'ml' : ''), occurredAt:new Date(input.occurredAt).toISOString(), note:String(input.note || '').trim(), createdAt:now, updatedAt:now };
}

export function createCountRecord(input, createId = () => crypto.randomUUID()) {
  if (!['stool','urine','ad'].includes(input?.type)) throw new Error('记录类型只允许便便、尿尿或维生素 AD');
  if (!input.babyId) throw new Error('记录缺少宝宝');
  const occurredAt = input.type==='ad'&&!(input.occurredAt instanceof Date)?parseDailyRecordTime(input.occurredAt):new Date(input.occurredAt);
  if (Number.isNaN(occurredAt.getTime())) throw new Error('记录时间无效');
  const value = input.count===undefined?1:input.type==='ad'?readAdCount(input.count):Number(input.count);
  if (!Number.isInteger(value) || value <= 0) throw new Error('记录次数必须为正整数');
  const now = new Date().toISOString();
  return { id:createId(), babyId:input.babyId, type:input.type, value, unit:'次', occurredAt:occurredAt.toISOString(), note:String(input.note || '').trim(), createdAt:now, updatedAt:now, ...(input.type==='ad'?{private:true}:{}) };
}

export async function persistCountRecord(repository, input, createId, now = () => new Date()) {
  const record=createCountRecord({...input,occurredAt:input.occurredAt ?? now()},createId);
  await repository.put('dailyRecords',record);
  return record;
}

// Strict local/ISO time parsing prevents impossible calendar dates and DST gaps
// from silently rolling into a different hour or day.
export function parseDailyRecordTime(value){
  if(typeof value!=='string')throw new Error('请输入有效的发生日期和时间');
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|([+-])(\d{2}):(\d{2}))?$/.exec(value);
  if(!match)throw new Error('请输入有效的发生日期和时间');
  const [,ys,ms,ds,hs,mins,ss='0',fraction='',zone,,offsetHours,offsetMinutes]=match;
  const [year,month,day,hour,minute,second]=[ys,ms,ds,hs,mins,ss].map(Number),millisecond=Number((fraction+'000').slice(0,3));
  const invalid=()=>{throw new Error('请输入有效的发生日期和时间')};
  if(year<1||month<1||month>12||day<1||hour>23||minute>59||second>59||(offsetHours!==undefined&&(Number(offsetHours)>23||Number(offsetMinutes)>59)))invalid();
  const calendar=new Date(0);calendar.setUTCFullYear(year,month-1,day);calendar.setUTCHours(hour,minute,second,millisecond);
  if(calendar.getUTCFullYear()!==year||calendar.getUTCMonth()!==month-1||calendar.getUTCDate()!==day)invalid();
  if(zone){const parsed=new Date(value);if(!Number.isFinite(parsed.getTime()))invalid();return parsed}
  const local=new Date(0);local.setFullYear(year,month-1,day);local.setHours(hour,minute,second,millisecond);
  if(local.getFullYear()!==year||local.getMonth()!==month-1||local.getDate()!==day||local.getHours()!==hour||local.getMinutes()!==minute||local.getSeconds()!==second)invalid();
  return local;
}

export async function updateDailyRecord(repository, patch, now = () => new Date()) {
  const stores=patch.expectedActiveBabyId===undefined?['dailyRecords']:['dailyRecords','appSettings'];
  return repository.transaction(stores,async tx=>{
    const item=await tx.get('dailyRecords',patch.id);
    if(!item)throw new Error('找不到记录');
    if(patch.babyId!==undefined&&item.babyId!==patch.babyId)throw new Error('这条记录不属于当前宝宝');
    if(patch.expectedActiveBabyId!==undefined){
      const settings=await tx.get('appSettings','global');
      if(settings?.activeBabyId&&settings.activeBabyId!==patch.expectedActiveBabyId)throw new Error('当前宝宝已切换，请重新打开记录');
    }
    const countType=['stool','urine','ad'].includes(item.type);
    const value=item.type==='ad'?readAdCount(patch.value):Number(patch.value);
    if(patch.value==null||String(patch.value).trim()===''||!Number.isFinite(value))throw new Error('请输入有效数值');
    if(countType&&(!Number.isInteger(value)||value<=0))throw new Error('记录次数必须为正整数');
    if(!countType&&value<0)throw new Error('记录数值不能为负数');
    const currentTime=now();
    if(!(currentTime instanceof Date)||!Number.isFinite(currentTime.getTime()))throw new Error('当前时间无效');
    const occurredDate=parseDailyRecordTime(patch.occurredAt===undefined?item.occurredAt:patch.occurredAt);
    if(occurredDate.getTime()>currentTime.getTime())throw new Error('发生时间不能晚于当前时间');
    // Unchanged minute input retains the source's exact time including seconds.
    const occurredAt=patch.occurredAt===undefined?item.occurredAt:occurredDate.toISOString();
    const updated={...item,value,occurredAt,note:String(patch.note??item.note??'').trim(),updatedAt:currentTime.toISOString(),...(item.type==='ad'?{unit:'次',private:true}:{})};
    await tx.put('dailyRecords',updated);
    return updated;
  });
}

export function updateById(records, id, patch) { let found=false; const result=records.map(item=>item.id===id?(found=true,{...item,...patch,id:item.id,updatedAt:new Date().toISOString()}):{...item}); if(!found)throw new Error('找不到记录'); return result; }
export function removeById(records, id) { if(!records.some(item=>item.id===id))throw new Error('找不到记录'); return records.filter(item=>item.id!==id).map(item=>({...item})); }

