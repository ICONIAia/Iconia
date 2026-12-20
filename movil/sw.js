const key='iconia-movil-v2';
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll(['./','./index.html','./app.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'])));
self.onactivate=e=>e.waitUntil(caches.delete('iconia-movil-v1').then(()=>self.clients.claim()));
self.onfetch=e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
 e.respondWith(fetch(e.request).catch(async()=> (await (await caches.open(key)).match(e.request,{ignoreSearch:true}))||Response.error()))
};
