const CACHE='sipage-shell-1.5.0';
const SHELL=['/','/styles.css','/app.js','/branding.js','/inter-latin.woff2'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('sipage-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin||url.pathname.startsWith('/api/')||url.pathname.startsWith('/admin'))return;if(url.pathname!=='/'&&!SHELL.includes(url.pathname)&&!url.pathname.startsWith('/branding/'))return;
 event.respondWith(fetch(event.request).then(response=>{if(response.ok){const copy=response.clone();event.waitUntil(caches.open(CACHE).then(cache=>cache.put(url.pathname==='/'?'/':event.request,copy)));}return response;}).catch(async()=>await caches.match(url.pathname==='/'?'/':event.request)||Response.error()));});
