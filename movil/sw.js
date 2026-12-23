const key='iconia-movil-v6';
self.oninstall=e=>e.waitUntil(caches.open(key).then(c=>c.addAll(['./','./index.html','./app.webmanifest','./icon-180.png','./icon-192.png','./icon-512.png'])));
self.onactivate=e=>e.waitUntil(caches.delete('iconia-movil-v5').then(()=>self.clients.claim()));
self.onfetch=e=>{
 const {request}=e,scope=self.registration.scope;
 if(request.method!=='GET'||!request.url.startsWith(scope))return;
 const url=new URL(request.url);
 const page=new URL('index.html',scope);
 const demo=request.mode==='navigate'&&(url.pathname===page.pathname||url.pathname===new URL(scope).pathname);
 const network=fetch(request);
 if(demo&&!url.search){
  // Actualizar solo el HTML público. Un fallo de caché no debe impedir la visita.
  e.waitUntil(network.then(response=>{
   if(response.status!==200||response.redirected||
      !/^text\/html(?:;|$)/i.test(response.headers.get('content-type')||'')||
      /\b(no-store|private)\b/i.test(response.headers.get('cache-control')||''))return;
   const copy=response.clone();
   return caches.open(key).then(cache=>cache.put(page.href,copy));
  }).catch(()=>{}));
 }
 e.respondWith(network.catch(async()=>{
  const cache=await caches.open(key);
  return (demo&&await cache.match(page.href))||
   await cache.match(request,{ignoreSearch:true})||Response.error();
 }));
};
