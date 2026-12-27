import {AI_CONFIG_KEY} from '../diary/ai-client.js';
import { SCHEMA_VERSION, STORE_NAMES, DB_STORE_NAMES } from '../../core/schema.js';
import { parseAndValidateBackup } from './validate.js';
export { createMomentMediaBackup, restoreMomentMediaBackup } from './media-backup.js';

export async function createBackup(repository, now = () => new Date().toISOString()) {
  const data = await repository.exportAll();
  const counts = Object.fromEntries(STORE_NAMES.map(store => [store, data[store]?.length || 0]));
  return { photoReferenceCount:data.moments.filter(item=>item.mediaId).length, app: 'baby-growth-assistant', schemaVersion: SCHEMA_VERSION, exportedAt: now(), counts, data };
}

export function previewBackup(text) {
  const backup = parseAndValidateBackup(text);
  return { photoReferenceCount:backup.data.moments.filter(item=>item.mediaId).length, schemaVersion: backup.schemaVersion, exportedAt: backup.exportedAt, babyCount: backup.data.babies.length, recordCount: STORE_NAMES.reduce((sum, store) => sum + backup.data[store].length, 0) };
}

export async function importBackup(repository, text, options) { const backup = parseAndValidateBackup(text); await repository.replaceAll(backup.data,options); return previewBackup(backup); }
export async function restoreBackupIntoEmpty(repository, text) {
  const backup=parseAndValidateBackup(text);
  return repository.transaction(DB_STORE_NAMES,async tx=>{
    const recordsByStore=await Promise.all(DB_STORE_NAMES.map(store=>tx.list(store)));
    if(recordsByStore.some(records=>records.length)) throw new Error('当前已有数据，不能直接覆盖');
    for(const store of STORE_NAMES) {
      await tx.clear(store);
      for(const item of backup.data[store]) await tx.put(store,item);
    }
    return {photoReferenceCount:backup.data.moments.filter(item=>item.mediaId).length,schemaVersion:backup.schemaVersion,exportedAt:backup.exportedAt,babyCount:backup.data.babies.length,recordCount:STORE_NAMES.reduce((sum,store)=>sum+backup.data[store].length,0)};
  });
}
export async function resetApplication(repository, storage = globalThis.localStorage) { await repository.clearAll(); storage?.removeItem?.('babyGrowthAssistantV1Ui'); storage?.removeItem?.('babyGrowthAssistantV1LastExport'); storage?.removeItem?.(AI_CONFIG_KEY); globalThis.sessionStorage?.removeItem('baby-diary-ai-session-v1'); }
