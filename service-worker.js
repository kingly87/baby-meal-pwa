const CACHE_NAME='baby-growth-v1-20260720-r53';
const APP_SHELL=[
  "./","./index.html","./manifest.webmanifest","./assets/styles/app.css","./assets/icons/icon.svg","./assets/icons/today-care.svg","./assets/icons/icon-192.svg","./assets/icons/icon-512.svg","./data/recipes.js","./data/recipes-base.js","./data/stage4-recipes-v2.js","./data/stage4-recipes-v2-rows.js","./data/curated-stage5-asian.js","./data/curated-stage5-breakfast.js","./data/curated-stage5-main.js",
  "./src/app.js","./src/db.js","./src/store.js","./src/router.js","./src/core/id.js","./src/core/dates.js","./src/core/schema.js",
  "./src/features/schedule/template.js","./src/features/schedule/engine.js","./src/features/schedule/select-current.js","./src/features/schedule/sleep-anchor.js",
  "./src/features/meals/planner.js","./src/features/meals/preferences.js","./src/features/meals/presentation.js","./src/features/meals/actual-meal.js","./src/features/meals/recipe-details.js","./src/features/meals/shopping.js","./src/features/meals/week-menu.js","./src/features/meals/menu-browser.js",
  "./src/features/records/records.js","./src/features/records/sleep.js","./src/features/records/new-food.js",
  "./src/features/moments/repository.js","./src/features/moments/ai-client.js","./src/features/moments/image-policy.js","./src/features/backup/media-backup.js","./src/ui/moments.js","./src/features/diary/facts.js","./src/features/diary/writer.js","./src/features/diary/ai-client.js","./src/features/diary/repository.js",
  "./src/features/growth/timeline.js","./src/features/growth/chart.js","./src/features/growth/daily-trends.js","./src/features/growth/latest-summary.js","./src/features/growth/edit.js","./src/features/growth/clock-comparison.js","./src/features/appearance/appearance.js","./src/features/backup/backup.js","./src/features/backup/validate.js","./src/features/migration/v2.js","./src/features/notifications/notifications.js",
  "./src/ui/render.js","./src/ui/today.js","./src/ui/meals.js","./src/ui/records.js","./src/ui/growth.js","./src/ui/diary.js","./src/ui/daily-trends.js","./src/ui/clock-comparison.js","./src/ui/settings.js","./src/ui/onboarding.js","./src/ui/feedback.js","./src/ui/dialogs.js"
];

self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('baby-growth-v1-')&&key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('message',event=>{if(event.data?.type==='SKIP_WAITING')self.skipWaiting();if(event.data?.type==='SCHEDULE_NOTIFICATION')event.waitUntil(self.registration.showNotification(event.data.title,{body:'打开应用查看当前事项',tag:`task-${event.data.taskId}`,data:{url:'./',taskId:event.data.taskId}}))});

async function navigationResponse(request){try{const response=await fetch(request);if(response.ok){const cache=await caches.open(CACHE_NAME);cache.put('./index.html',response.clone())}return response}catch{const cache=await caches.open(CACHE_NAME);return cache.match('./index.html')}}
async function assetResponse(request){const cache=await caches.open(CACHE_NAME),cached=await cache.match(request);if(cached)return cached;const response=await fetch(request);if(response.ok)cache.put(request,response.clone());return response}
self.addEventListener('fetch',event=>{const{request}=event;if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;if(request.mode === 'navigate')event.respondWith(navigationResponse(request));else event.respondWith(assetResponse(request))});
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{const existing=clients.find(client=>'focus'in client);return existing?existing.focus():self.clients.openWindow(event.notification.data?.url||'./')}))});
