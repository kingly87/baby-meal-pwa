export const SCHEMA_VERSION = 3;
// Only these text-record stores are included in the standard JSON backup and
// application render snapshot. Binary originals/derivatives never enter it.
export const STORE_NAMES = Object.freeze([
  'babies','scheduleTemplates','taskInstances','dailyRecords','sleepSessions',
  'growthMeasurements','toothRecords','newFoodObservations','reminders',
  'weeklyMenus','shoppingItems','foodPreferences','appSettings','growthDiaries','moments'
]);
export const MOMENT_MEDIA_STORE = 'momentMedia';
export const DB_STORE_NAMES = Object.freeze([...STORE_NAMES, MOMENT_MEDIA_STORE]);

export function assertStore(name) {
  if (!DB_STORE_NAMES.includes(name)) throw new Error(`未知数据类型：${name}`);
}
