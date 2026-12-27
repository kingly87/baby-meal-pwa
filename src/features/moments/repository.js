import { localDateKey } from '../../core/dates.js';
import { createId } from '../../core/id.js';
import { MOMENT_MEDIA_STORE } from '../../core/schema.js';
import { parseDailyRecordTime } from '../records/records.js';

export const MOMENT_STORE = 'moments';
export const MAX_MOMENT_TEXT = 1000;
export const MAX_PHOTO_ORIGINAL_BYTES = 20 * 1024 * 1024;
export const MAX_PHOTO_DERIVATIVE_BYTES = 2 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 256 * 1024 * 1024;
export const MAX_MEDIA_COUNT = 500;
const CATEGORIES = new Set(['memory','meal','private']);
const DERIVATIVE_TYPES = new Set(['image/jpeg','image/png','image/webp']);
const ORIGINAL_TYPES = new Set([...DERIVATIVE_TYPES,'image/heic','image/heif','image/heic-sequence','image/heif-sequence']);
const keys = new Set(['id','babyId','date','occurredAt','text','category','includeInDiary','private','mediaId','createdAt','updatedAt']);
const isText = value => typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= 256;
const isPlain = value => !!value && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
const strictTimestamp = value => {
  if(typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value))return false;
  try{return parseDailyRecordTime(value).toISOString()===value}catch{return false}
};
function validDay(value){
  if(typeof value !== 'string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  try{return parseDailyRecordTime(value+'T00:00:00.000Z').toISOString().slice(0,10)===value}catch{return false}
}
export function isMomentRecord(row){
  if(!isPlain(row)||!Object.keys(row).every(k=>keys.has(k))||!isText(row.id)||!isText(row.babyId)||!validDay(row.date)||!strictTimestamp(row.occurredAt)||!strictTimestamp(row.createdAt)||!strictTimestamp(row.updatedAt)||row.createdAt>row.updatedAt||row.occurredAt>row.updatedAt||
    typeof row.text!=='string'||row.text.trim()!==row.text||row.text.length>MAX_MOMENT_TEXT||!CATEGORIES.has(row.category)||
    typeof row.includeInDiary!=='boolean'||row.private!==(row.category==='private')||((row.private||!row.text)&&row.includeInDiary))return false;
  // UTC timestamps survive cross-zone backup/restore while preserving business day.
  const midnight=Date.parse(row.date+'T00:00:00.000Z'),time=Date.parse(row.occurredAt);
  if(time<midnight-14*3600000||time>=midnight+36*3600000)return false;
  return (!Object.hasOwn(row,'mediaId')||isText(row.mediaId)) && (!!row.text||!!row.mediaId);
}
function validBlob(blob,types,max){
  return blob instanceof Blob && blob.size>0 && blob.size<=max && types.has(blob.type);
}
export function isMomentMediaRow(row){
  return isPlain(row)&&isText(row.id)&&isText(row.babyId)&&isText(row.momentId)&&validDay(row.date)&&
    validBlob(row.original,ORIGINAL_TYPES,MAX_PHOTO_ORIGINAL_BYTES)&&validBlob(row.derivative,DERIVATIVE_TYPES,MAX_PHOTO_DERIVATIVE_BYTES);
}
export function matchesMomentMedia(moment,media){
  return isMomentRecord(moment)&&isMomentMediaRow(media)&&moment.mediaId===media.id&&moment.id===media.momentId&&moment.babyId===media.babyId&&moment.date===media.date;
}
async function validateSignature(blob){
  const bytes=new Uint8Array(await blob.slice(0,64).arrayBuffer());
  const has=(...values)=>values.every((v,i)=>bytes[i]===v);
  const string=(start,end)=>String.fromCharCode(...bytes.slice(start,end));
  let valid=false;
  if(blob.type==='image/jpeg')valid=has(0xff,0xd8,0xff);
  else if(blob.type==='image/png')valid=has(0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a);
  else if(blob.type==='image/webp')valid=string(0,4)==='RIFF'&&string(8,12)==='WEBP';
  else if(/^image\/hei[cf](?:-sequence)?$/.test(blob.type))valid=string(4,8)==='ftyp'&&['heic','heix','hevc','hevx','heim','heis','hevm','hevs','mif1','msf1'].some(brand=>string(8,64).includes(brand));
  if(!valid)throw new Error('照片内容与图片格式不符');
}
export async function validateMomentPhoto(photo){
  if(!photo||!validBlob(photo.original,ORIGINAL_TYPES,MAX_PHOTO_ORIGINAL_BYTES)||!validBlob(photo.derivative,DERIVATIVE_TYPES,MAX_PHOTO_DERIVATIVE_BYTES))throw new Error('照片格式不支持或文件过大（原图最大 20 MB，压缩图最大 2 MB）');
  await Promise.all([validateSignature(photo.original),validateSignature(photo.derivative)]);
}
export function assertMediaCapacity(rows){
  if(rows.length>MAX_MEDIA_COUNT||rows.reduce((size,row)=>size+row.original.size+row.derivative.size,0)>MAX_MEDIA_BYTES)throw new Error('本机照片容量已达上限（最多 500 张或 256 MB），请先导出备份并清理照片');
}
async function verifyBaby(tx,babyId,expectedActiveBabyId){
  const baby=await tx.get('babies',babyId);
  if(!baby||baby.id!==babyId)throw new Error('找不到当前宝宝');
  const active=(await tx.get('appSettings','global'))?.activeBabyId;
  if((expectedActiveBabyId!==undefined&&expectedActiveBabyId!==babyId)||(active&&active!==babyId))throw new Error('当前宝宝已切换，请重新打开记录');
}
export async function saveMoment(repo,input,{now=()=>new Date(),idFactory=createId}={}){
  if(!isText(input?.babyId))throw new Error('找不到当前宝宝');
  if(input.id!==undefined&&!isText(input.id))throw new Error('记录 ID 无效');
  if(input.photo!==undefined&&input.photo!==null)await validateMomentPhoto(input.photo);
  return repo.transaction(['babies','appSettings',MOMENT_STORE,MOMENT_MEDIA_STORE],async tx=>{
    const {babyId,id,expectedActiveBabyId}=input;
    await verifyBaby(tx,babyId,expectedActiveBabyId);
    const old=id===undefined?null:await tx.get(MOMENT_STORE,id);
    if(id!==undefined&&(!isMomentRecord(old)||old.babyId!==babyId))throw new Error('找不到当前宝宝的手记');
    const current=now();
    if(!(current instanceof Date)||!Number.isFinite(current.getTime()))throw new Error('当前时间无效');
    const stamp=current.toISOString();
    const occurredValue=input.occurredAt===undefined?old?.occurredAt:input.occurredAt;
    const occurredDate=occurredValue instanceof Date?occurredValue:parseDailyRecordTime(occurredValue);
    if(!Number.isFinite(occurredDate.getTime())||occurredDate.getTime()>current.getTime())throw new Error('发生时间不能晚于当前时间');
    const textValue=input.text===undefined?old?.text??'':input.text;
    if(typeof textValue!=='string'||textValue.trim().length>MAX_MOMENT_TEXT)throw new Error('手记内容最多 1000 字');
    const text=textValue.trim();
    const category=input.category??old?.category??'memory';
    if(!CATEGORIES.has(category))throw new Error('手记类型无效');
    const includeInDiary=input.includeInDiary??old?.includeInDiary??false;
    if(typeof includeInDiary!=='boolean')throw new Error('日记授权设置无效');
    const momentId=old?.id??idFactory();
    if(!isText(momentId)||(!old&&await tx.get(MOMENT_STORE,momentId)))throw new Error('重复记录 ID，请重试');
    const occurredAt=occurredDate.toISOString();
    const date=old?.occurredAt===occurredAt?old.date:localDateKey(occurredDate);
    const previous=old?.mediaId?await tx.get(MOMENT_MEDIA_STORE,old.mediaId):null;
    if(previous&&!matchesMomentMedia(old,previous))throw new Error('照片归属不符，无法修改');
    let mediaId=old?.mediaId;
    if(input.photo===null)mediaId=undefined;
    else if(input.photo!==undefined){
      mediaId=idFactory();
      if(!isText(mediaId)||await tx.get(MOMENT_MEDIA_STORE,mediaId))throw new Error('重复照片 ID，请重试');
      const next={id:mediaId,babyId,momentId,date,original:input.photo.original,derivative:input.photo.derivative};
      const mediaRows=(await tx.list(MOMENT_MEDIA_STORE)).filter(row=>row.id!==previous?.id);
      if(mediaRows.some(row=>!isMomentMediaRow(row)))throw new Error('本机照片数据异常');
      assertMediaCapacity([...mediaRows,next]);
      await tx.put(MOMENT_MEDIA_STORE,next);
    }else if(previous&&previous.date!==date)await tx.put(MOMENT_MEDIA_STORE,{...previous,date});
    if(!text&&!mediaId)throw new Error('请填写文字或添加照片');
    if(previous&&previous.id!==mediaId)await tx.delete(MOMENT_MEDIA_STORE,previous.id);
    const item={id:momentId,babyId,date,occurredAt,text,category,includeInDiary:!!text&&category!=='private'&&includeInDiary,private:category==='private',...(mediaId?{mediaId}:{}),createdAt:old?.createdAt??stamp,updatedAt:stamp};
    if(!isMomentRecord(item))throw new Error('手记字段无效');
    await tx.put(MOMENT_STORE,item);
    return item;
  });
}
export async function getMomentMedia(repo,{babyId,id}){
  return repo.transaction([MOMENT_STORE,MOMENT_MEDIA_STORE],async tx=>{
    const moment=await tx.get(MOMENT_STORE,id);
    if(!isMomentRecord(moment)||moment.babyId!==babyId)throw new Error('找不到当前宝宝的手记');
    if(!moment.mediaId)return null;
    const media=await tx.get(MOMENT_MEDIA_STORE,moment.mediaId);
    if(!media)return null;
    if(!matchesMomentMedia(moment,media))throw new Error('照片归属不符');
    return {original:media.original,derivative:media.derivative};
  });
}
export async function deleteMoment(repo,{babyId,id,expectedActiveBabyId}){
  return repo.transaction(['babies','appSettings',MOMENT_STORE,MOMENT_MEDIA_STORE],async tx=>{
    await verifyBaby(tx,babyId,expectedActiveBabyId);
    const moment=await tx.get(MOMENT_STORE,id);
    if(!isMomentRecord(moment)||moment.babyId!==babyId)throw new Error('找不到当前宝宝的手记');
    if(moment.mediaId){
      const media=await tx.get(MOMENT_MEDIA_STORE,moment.mediaId);
      if(media&&!matchesMomentMedia(moment,media))throw new Error('照片归属不符，无法删除');
      if(media)await tx.delete(MOMENT_MEDIA_STORE,media.id);
    }
    await tx.delete(MOMENT_STORE,id);
    return true;
  });
}
