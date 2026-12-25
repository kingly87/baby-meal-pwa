const fields = {
  weight:{label:'体重',unit:'kg'},
  height:{label:'身高',unit:'cm'},
  number:{label:'第几颗牙',unit:'颗'}
};

export function validGrowthDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const [year,month,day]=value.split('-').map(Number),date=new Date(Date.UTC(year,month-1,day));
  return date.getUTCFullYear()===year&&date.getUTCMonth()===month-1&&date.getUTCDate()===day;
}

// Same ordering as latestGrowthSummary: preserve sub-millisecond precision before ID ties.
function timestamp(value){
  if(typeof value!=='string')return null;
  const time=Date.parse(value);
  if(!Number.isFinite(time))return null;
  const fraction=value.match(/\.(\d+)(?:Z|[+-]\d{2}:?\d{2})$/)?.[1]||'';
  return {time,fraction:fraction.padEnd(9,'0').slice(0,9)};
}
function compareTimestamps(a,b){
  const left=timestamp(a),right=timestamp(b);
  if(!left||!right)return Number(Boolean(left))-Number(Boolean(right));
  return left.time-right.time||left.fraction.localeCompare(right.fraction);
}
function compareRecords(a,b){
  const date=String(a.date??'').localeCompare(String(b.date??''));
  if(date)return date;
  for(const field of ['updatedAt','createdAt']){
    const result=compareTimestamps(a[field],b[field]);
    if(result)return result;
  }
  return String(a.id??'').localeCompare(String(b.id??''));
}
const validNumber=(value,field)=>Number.isFinite(value)&&(field==='number'?Number.isInteger(value)&&value>0:value>=0);
const present=(record,field)=>Object.hasOwn(record,field)&&record[field]!=null&&record[field]!=='';
const validId=value=>typeof value==='string'&&value.trim().length>0;

export function latestEditableGrowthRecord({measurements=[],teeth=[]}={},field){
  if(!['weight','height','tooth'].includes(field))return null;
  const source=field==='tooth'?teeth:measurements,key=field==='tooth'?'number':field;
  const record=(Array.isArray(source)?source:[]).filter(item=>item&&validGrowthDate(item.date)&&validNumber(item[key],key)).slice().sort(compareRecords).at(-1);
  return record&&validId(record.id)?record:null;
}

export function growthEditModel(record,store,field=store==='toothRecords'?'tooth':'measurement'){
  if(!record||!validId(record.id))throw new Error('找不到这条成长记录');
  let requested,available,sharedDate=false,title;
  if(store==='toothRecords'){
    if(field!=='tooth')throw new Error('成长记录类型不匹配');
    requested=['number'];available=requested;title='修改长牙记录';
  }else if(store==='growthMeasurements'){
    available=['weight','height'].filter(key=>present(record,key));
    if(!available.length)throw new Error('这条成长记录没有可修改的体重或身高');
    if(field==='measurement')requested=available;
    else if(available.includes(field))requested=[field];
    else throw new Error('成长记录类型不匹配');
    sharedDate=available.length>1;
    title=requested.length>1?'修改体重和身高记录':`修改${fields[requested[0]].label}记录`;
  }else throw new Error('不支持的成长记录类型');
  return {title,field,store,id:record.id,date:validGrowthDate(record.date)?record.date:'',
    note:typeof record.note==='string'?record.note:'',
    sharedDate,available,
    fields:requested.map(key=>({name:key,...fields[key],value:validNumber(record[key],key)?record[key]:'',min:key==='number'?1:0,step:key==='number'?1:'any'}))};
}

function parseValue(value,field){
  if(typeof value==='string'&&value.trim()==='')throw new Error(`请输入${fields[field].label}`);
  if(!['string','number'].includes(typeof value)||!validNumber(Number(value),field))throw new Error(`请输入有效的${fields[field].label}`);
  return Number(value);
}
const acknowledged=value=>value===true||value==='on'||value==='yes'||value==='1';

// Record IDs and createdAt are never changed. Combined legacy values share one date;
// changing it explicitly moves both, rather than silently moving another field or splitting a row.
export function buildGrowthEdit(record,{store,field,values,updatedAt=new Date().toISOString()}){
  const model=growthEditModel(record,store,field);
  if(!values||!validGrowthDate(values.date))throw new Error('请选择有效的记录日期');
  if(model.sharedDate&&values.date!==record.date&&!acknowledged(values.confirmSharedDate))throw new Error('此条记录包含体重和身高，两项共用日期；请确认同时修改它们的日期');
  const patch={};
  for(const item of model.fields)patch[item.name]=parseValue(values[item.name],item.name);
  if(Object.hasOwn(values,'note')){
    if(typeof values.note!=='string')throw new Error('备注格式无效');
    patch.note=values.note.trim();
  }
  return {...record,...patch,date:values.date,updatedAt};
}

const snapshotFields=['id','babyId','date','weight','height','number','note','createdAt','updatedAt'];
function snapshotMatches(record,original){
  return snapshotFields.every(key=>Object.is(record[key],original[key]));
}

export async function persistGrowthEdit(repository,{store,id,babyId,field,values,original,isCurrent=()=>true,updatedAt=new Date().toISOString()}){
  if(!['growthMeasurements','toothRecords'].includes(store)||!validId(id)||!validId(babyId))throw new Error('成长记录参数无效');
  if(typeof isCurrent!=='function'||!isCurrent())throw new Error('宝宝已切换，请重新打开这条记录');
  if(original&&(!Object.is(original.id,id)||!Object.is(original.babyId,babyId)))throw new Error('成长记录不属于当前宝宝');
  return repository.transaction([store],async tx=>{
    const record=await tx.get(store,id);
    if(!isCurrent())throw new Error('宝宝已切换，请重新打开这条记录');
    if(!record||record.id!==id||record.babyId!==babyId)throw new Error('找不到当前宝宝的成长记录');
    if(original&&!snapshotMatches(record,original))throw new Error('这条成长记录已变化，请重新打开后修改');
    const next=buildGrowthEdit(record,{store,field,values,updatedAt});
    if(!isCurrent())throw new Error('宝宝已切换，请重新打开这条记录');
    await tx.put(store,next);
    return next;
  });
}
