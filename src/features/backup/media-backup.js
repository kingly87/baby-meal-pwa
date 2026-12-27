import { MOMENT_MEDIA_STORE } from '../../core/schema.js';
import { MOMENT_STORE, MAX_MEDIA_BYTES, MAX_MEDIA_COUNT, MAX_PHOTO_ORIGINAL_BYTES, MAX_PHOTO_DERIVATIVE_BYTES, matchesMomentMedia, isMomentMediaRow, validateMomentPhoto, assertMediaCapacity } from '../moments/repository.js';

// Separate bounded binary archive: magic (8 bytes), metadata length (4 bytes),
// UTF-8 JSON metadata, then each original/derivative pair. No base64 expansion or
// original image bytes in a standard JSON backup. Restore only with matching data.
const MAGIC = new Uint8Array([66,77,77,65,48,48,49,0]); // BMMA001\0
const HEADER_BYTES = 12;
const MAX_MANIFEST_BYTES = 1024*1024;
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8',{fatal:true});
const entryKeys = ['id','babyId','momentId','date','originalType','originalSize','originalSha256','derivativeType','derivativeSize','derivativeSha256'];
const validSize = (size,max) => Number.isSafeInteger(size)&&size>=1&&size<=max;
const sha256 = async blob => {
  if(!globalThis.crypto?.subtle)throw new Error('当前环境不支持照片备份校验');
  const digest=await globalThis.crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
};
const validHash = value => typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const error = () => new Error('照片备份文件无效或损坏');

export async function createMomentMediaBackup(repo){
  const rows=await repo.transaction([MOMENT_STORE,MOMENT_MEDIA_STORE],async tx=>{
    const moments=new Map((await tx.list(MOMENT_STORE)).map(moment=>[moment.id,moment]));
    const media=await tx.list(MOMENT_MEDIA_STORE);
    if(media.some(row=>!matchesMomentMedia(moments.get(row.momentId),row)))throw new Error('照片归属不符，无法导出');
    if(!media.length)throw new Error('本机没有可导出的照片');
    assertMediaCapacity(media);
    return media;
  });
  const entries=[];
  for(const row of rows)entries.push({id:row.id,babyId:row.babyId,momentId:row.momentId,date:row.date,
    originalType:row.original.type,originalSize:row.original.size,originalSha256:await sha256(row.original),
    derivativeType:row.derivative.type,derivativeSize:row.derivative.size,derivativeSha256:await sha256(row.derivative)});
  const manifest=textEncoder.encode(JSON.stringify({version:1,entries}));
  if(manifest.length>MAX_MANIFEST_BYTES)throw error();
  const header=new Uint8Array(HEADER_BYTES);
  header.set(MAGIC);
  new DataView(header.buffer).setUint32(8,manifest.length);
  return new Blob([header,manifest,...rows.flatMap(row=>[row.original,row.derivative])],{type:'application/octet-stream'});
}

async function parsePhotoArchive(blob){
  if(!(blob instanceof Blob)||blob.size<HEADER_BYTES+1||blob.size>HEADER_BYTES+MAX_MANIFEST_BYTES+MAX_MEDIA_BYTES)throw error();
  const header=new Uint8Array(await blob.slice(0,HEADER_BYTES).arrayBuffer());
  if(!MAGIC.every((byte,index)=>header[index]===byte))throw error();
  const manifestSize=new DataView(header.buffer).getUint32(8);
  if(!manifestSize||manifestSize>MAX_MANIFEST_BYTES||HEADER_BYTES+manifestSize>blob.size)throw error();
  let manifest;
  try{manifest=JSON.parse(textDecoder.decode(await blob.slice(HEADER_BYTES,HEADER_BYTES+manifestSize).arrayBuffer()))}catch{throw error()}
  if(!manifest||Object.keys(manifest).some(k=>!['version','entries'].includes(k))||manifest.version!==1||!Array.isArray(manifest.entries)||!manifest.entries.length||manifest.entries.length>MAX_MEDIA_COUNT)throw error();
  let offset=HEADER_BYTES+manifestSize;
  let ids=new Set(),moments=new Set(),rows=[];
  for(const entry of manifest.entries){
    if(!entry||typeof entry!=='object'||Object.keys(entry).length!==entryKeys.length||!entryKeys.every(k=>Object.hasOwn(entry,k))||
      !validSize(entry.originalSize,MAX_PHOTO_ORIGINAL_BYTES)||!validSize(entry.derivativeSize,MAX_PHOTO_DERIVATIVE_BYTES)||
      typeof entry.originalType!=='string'||typeof entry.derivativeType!=='string'||!validHash(entry.originalSha256)||!validHash(entry.derivativeSha256)||ids.has(entry.id)||moments.has(entry.momentId)||
      offset+entry.originalSize+entry.derivativeSize>blob.size)throw error();
    ids.add(entry.id);moments.add(entry.momentId);
    const original=blob.slice(offset,offset+entry.originalSize,entry.originalType);offset+=entry.originalSize;
    const derivative=blob.slice(offset,offset+entry.derivativeSize,entry.derivativeType);offset+=entry.derivativeSize;
    const row={id:entry.id,babyId:entry.babyId,momentId:entry.momentId,date:entry.date,original,derivative};
    if(!isMomentMediaRow(row))throw error();
    await validateMomentPhoto(row);
    if(await sha256(original)!==entry.originalSha256||await sha256(derivative)!==entry.derivativeSha256)throw error();
    rows.push(row);
  }
  if(offset!==blob.size)throw error();
  assertMediaCapacity(rows);
  return rows;
}
export async function restoreMomentMediaBackup(repo,blob){
  const rows=await parsePhotoArchive(blob);
  return repo.transaction(['babies',MOMENT_STORE,MOMENT_MEDIA_STORE],async tx=>{
    const moments=new Map((await tx.list(MOMENT_STORE)).map(moment=>[moment.id,moment]));
    const babies=new Set((await tx.list('babies')).map(baby=>baby.id));
    const media=await tx.list(MOMENT_MEDIA_STORE);
    if(media.some(row=>!matchesMomentMedia(moments.get(row.momentId),row)))throw new Error('本机照片归属不符，无法恢复');
    const local=new Map(media.map(row=>[row.id,row]));
    const added=[];
    for(const row of rows){
      if(!babies.has(row.babyId)||!matchesMomentMedia(moments.get(row.momentId),row))throw new Error('照片备份与当前记录不匹配，请先导入配套的数据 JSON 备份');
      if(local.has(row.id))continue; // Never overwrite an existing photo.
      added.push(row);
    }
    assertMediaCapacity([...media,...added]);
    for(const row of added)await tx.put(MOMENT_MEDIA_STORE,row);
    return {mediaCount:added.length,skippedCount:rows.length-added.length};
  });
}
