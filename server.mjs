import http from 'node:http';
import {readFile,writeFile,mkdir,rename,rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';
import {decodeLogo} from './branding.mjs';
import {probeProalpha,endpointUrl,readJson,serverAddress} from './proalpha.mjs';
import {defaultView,migrateConfig,normalizeView,publicView,secretView,sourceRevision,validateHalls} from './config.mjs';
import {validatePower} from './schedule.mjs';
import {powerStatus,powerRequest} from './power.mjs';
import {createUpdateChecker,projectUrl} from './updates.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const configFile=process.env.CONFIG_FILE||path.join(root,'data/config.json');
const dataDir=path.dirname(configFile);
const version=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version;
const checkUpdates=createUpdateChecker(version);
let config;
try{config=migrateConfig(JSON.parse(await readFile(configFile,'utf8')));}catch(e){if(e.code!=='ENOENT')throw new Error('Die Konfiguration konnte nicht gelesen werden. Bitte data/config.json prüfen.');config=migrateConfig();}
config.power=validatePower(config.power);
const sessions=new Map(),loginAttempts=new Map(),productionCache=new Map();
const adminPassword=process.env.ADMIN_PASSWORD||'password';
let saveQueue=Promise.resolve();
async function atomicJson(file,value){await mkdir(path.dirname(file),{recursive:true});const temp=file+'.'+crypto.randomUUID()+'.tmp';await writeFile(temp,JSON.stringify(value,null,2),{mode:0o600});await rename(temp,file);}
function demo(hallId){const h=config.halls.find(h=>h.id===hallId);const ratio=h.target/240;const days=[{day:'Mo',actual:238,target:240},{day:'Di',actual:254,target:240},{day:'Mi',actual:231,target:240},{day:'Do',actual:263,target:240},{day:'Fr',actual:0,target:240}].map(d=>({...d,actual:Math.round(d.actual*ratio),target:h.target}));const actuals=[Math.round(h.actual*.42),Math.round(h.actual*.34)];actuals.push(h.actual-actuals[0]-actuals[1]);const targets=[Math.round(h.target*.4),Math.round(h.target/3)];targets.push(h.target-targets[0]-targets[1]);return {hall:h,updatedAt:new Date().toISOString(),demo:true,stale:false,daily:{actual:h.actual,target:h.target},weekly:{actual:days.reduce((a,d)=>a+d.actual,0),target:h.target*5,days},lines:['SiLine Snack & Combi','SÜ 2020','Siamonie'].map((product,i)=>({name:`Linie 0${i+1}`,product,actual:actuals[i],target:targets[i],status:i===2?'changeover':'running'}))};}
function send(res,status,data){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));}
function sessionToken(req){return req.headers.cookie?.split('; ').find(x=>x.startsWith('session='))?.slice(8);}
function authorized(req){const token=sessionToken(req);return !!token&&sessions.get(token)>Date.now();}
function requireAdmin(req){if(!authorized(req))throw Object.assign(new Error('Bitte zuerst als Administrator anmelden.'),{status:401});}
async function body(req){let s='';for await(const chunk of req){s+=chunk;if(s.length>3000000)throw new Error('Anfrage zu groß');}try{return JSON.parse(s||'{}');}catch{throw new Error('Die Anfrage enthält kein gültiges JSON.');}}
function hallId(value){if(!config.halls.some(h=>h.id===value))throw new Error('Unbekannte Halle');return value;}
function validateSource(source){if(!['demo','api'].includes(source.mode))throw new Error('Ungültiger Datenmodus');if(source.mode==='api'){serverAddress(source.url);endpointUrl(source.url,source.endpoint);}}
function validateProduction(d){const quantity=v=>Number.isFinite(v)&&v>=0;const pair=v=>v&&quantity(v.actual)&&quantity(v.target);if(!d||!pair(d.daily)||!pair(d.weekly)||!Array.isArray(d.weekly.days)||!d.weekly.days.length||d.weekly.days.length>7||!d.weekly.days.every(v=>pair(v)&&typeof v.day==='string'&&v.day.length<=12)||!Array.isArray(d.lines)||!d.lines.every(v=>pair(v)&&typeof v.name==='string'&&v.name.length<=70&&typeof v.product==='string'&&v.product.length<=100&&['running','changeover','stopped'].includes(v.status))||(d.updatedAt&&!Number.isFinite(Date.parse(d.updatedAt))))throw new Error('Datenformat unvollständig: daily/weekly brauchen nichtnegative Zahlen actual und target; weekly.days braucht 1–7 Tage mit Zahlen; lines braucht Name, Produkt, Zahlen und gültigen Status.');return d;}
async function fetchProduction(source,hall,hallList=config.halls){validateSource(source);const url=endpointUrl(source.url,source.endpoint);url.searchParams.set('hall',hall);const d=validateProduction(await readJson(url,source.token?{Authorization:`Bearer ${source.token}`} : {}));return {...d,hall:hallList.find(h=>h.id===hall),demo:false,stale:false,updatedAt:d.updatedAt||new Date().toISOString()};}
async function production(hall){const source=config.hallViews[hall].source;if(source.mode==='demo')return demo(hall);const revision=sourceRevision(source);try{const data=await fetchProduction(source,hall);const entry={revision,cachedAt:new Date().toISOString(),data};productionCache.set(hall,entry);try{await atomicJson(path.join(dataDir,'cache',hall+'.json'),entry);}catch{console.error('Produktionscache konnte nicht gespeichert werden.');}return data;}catch(e){let entry=productionCache.get(hall);if(!entry){try{entry=JSON.parse(await readFile(path.join(dataDir,'cache',hall+'.json'),'utf8'));validateProduction(entry.data);}catch{entry=null;}}
 if(entry?.revision===revision)return {...entry.data,stale:true,cachedAt:entry.cachedAt,lastError:e.message};throw e;}}
function adminConfig(){const views=Object.fromEntries(config.halls.map(h=>[h.id,secretView(config.hallViews[h.id])]));return {...config,...views[config.hall],deletedHalls:Object.values(config.deletedHalls).map(v=>({id:v.hall.id,name:v.hall.name,deletedAt:v.deletedAt})),hallViews:views,proalpha:{...config.proalpha,token:undefined,hasToken:!!config.proalpha.token},halls:config.halls,version,projectUrl};}
function displayConfig(hall){const views=Object.fromEntries(config.halls.map(h=>[h.id,publicView(config.hallViews[h.id])]));return {hall:config.hall,...views[hall],views,branding:config.branding,halls:config.halls,version};}
async function saveConfiguration(b){
 const next=structuredClone(config);next.halls=b.halls?validateHalls(b.halls,config.halls):next.halls;
 for(const h of next.halls)if(Object.hasOwn(config.deletedHalls,h.id))throw new Error('Diese Hallen-ID liegt im Papierkorb. Bitte die Halle wiederherstellen oder eine andere ID wählen.');
 const checkHall=id=>{if(!next.halls.some(h=>h.id===id))throw new Error('Unbekannte Halle');return id;};
 const selected=checkHall(b.hall||config.hall);next.hall=b.defaultHall?checkHall(b.defaultHall):config.hall;
 const changes=b.hallViews||{[selected]:b};
 for(const hall of next.halls){
  const id=hall.id,value=changes[id];
  if(!value){if(!config.hallViews[id])throw new Error('Für neue Hallen fehlen die Anzeigeeinstellungen.');continue;}
  let previous=config.hallViews[id];
  if(!previous&&value.copyFrom){if(!Object.hasOwn(config.hallViews,value.copyFrom))throw new Error('Die zu kopierende Halle existiert noch nicht auf dem Server. Bitte zuerst speichern.');previous=config.hallViews[value.copyFrom];}
  const view=normalizeView(value,previous||defaultView);if(value.source?.clearToken&&!value.source.token)view.source.mode='demo';validateSource(view.source);
  if(view.source.mode==='api'&&(id===selected||!config.hallViews[id]||sourceRevision(view.source)!==sourceRevision(config.hallViews[id].source)))await fetchProduction(view.source,id,next.halls);
  next.hallViews[id]=view;
 }
 for(const id of Object.keys(changes))checkHall(id);
 if(b.branding)next.branding={...next.branding,alt:String(b.branding.alt||'Firmenlogo').slice(0,100)};
 if(b.proalpha){next.proalpha={...config.proalpha,...b.proalpha};if(b.proalpha.clearToken)next.proalpha.token=b.proalpha.token||'';else if(!b.proalpha.token)next.proalpha.token=config.proalpha.token;delete next.proalpha.clearToken;if(next.proalpha.url)serverAddress(next.proalpha.url);}
 if(b.power){next.power=validatePower(b.power);if(next.power.enabled){const status=await powerStatus(next.power,dataDir);if(!status.helperReady)throw new Error(status.message);}}
 const changedSources=next.halls.filter(h=>!config.hallViews[h.id]||sourceRevision(next.hallViews[h.id].source)!==sourceRevision(config.hallViews[h.id].source)).map(h=>h.id);await atomicJson(configFile,next);config=next;for(const id of changedSources){productionCache.delete(id);try{await rm(path.join(dataDir,'cache',id+'.json'),{force:true});}catch{console.error('Veralteter Quellen-Cache konnte nicht entfernt werden.');}}return {ok:true};
}
async function deleteHall(id){
 hallId(id);if(config.halls.length<=1)throw new Error('Die letzte Halle kann nicht gelöscht werden. Mindestens eine Hallenansicht muss bestehen bleiben.');
 const next=structuredClone(config);next.deletedHalls[id]={hall:next.halls.find(h=>h.id===id),view:next.hallViews[id],deletedAt:new Date().toISOString()};next.halls=next.halls.filter(h=>h.id!==id);delete next.hallViews[id];if(next.hall===id)next.hall=next.halls[0].id;
 await atomicJson(configFile,next);config=next;productionCache.delete(id);try{await rm(path.join(dataDir,'cache',id+'.json'),{force:true});}catch{console.error('Cache der gelöschten Halle konnte nicht entfernt werden.');}return {ok:true,defaultHall:next.hall};
}
async function restoreHall(id){
 if(!Object.hasOwn(config.deletedHalls,id))throw new Error('Diese Halle liegt nicht im Papierkorb.');const next=structuredClone(config),saved=next.deletedHalls[id];next.halls=validateHalls([...next.halls,saved.hall],next.halls);next.hallViews[id]=saved.view;delete next.deletedHalls[id];await atomicJson(configFile,next);config=next;return {ok:true};
}
async function updateLogo(input){
 const next=structuredClone(config);let logo;
 if(input){logo=decodeLogo(input);await mkdir(path.join(dataDir,'branding'),{recursive:true});await writeFile(path.join(dataDir,'branding',logo.file),logo.bytes,{mode:0o600});next.branding={logo:logo.url,alt:String(input.alt||'Firmenlogo').slice(0,100)};}
 else next.branding={logo:null,alt:'Firmenlogo'};
 const old=config.branding.logo;await atomicJson(configFile,next);config=next;if(old&&old!==next.branding.logo&&/^\/branding\/[a-f0-9]{64}\.(png|jpg|webp)$/.test(old)){try{await rm(path.join(dataDir,old.slice(1)),{force:true});}catch{}}
 return {ok:true,branding:next.branding};
}
const server=http.createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost');
 if(req.method==='POST'&&url.pathname==='/api/login'){
 const ip=req.socket.remoteAddress,attempt=loginAttempts.get(ip);if(attempt&&attempt.count>=10&&Date.now()-attempt.since<60000)return send(res,429,{error:'Zu viele Anmeldeversuche. Bitte eine Minute warten.'});
 const b=await body(req);if(b.password!==adminPassword){loginAttempts.set(ip,{count:attempt&&Date.now()-attempt.since<60000?attempt.count+1:1,since:attempt&&Date.now()-attempt.since<60000?attempt.since:Date.now()});return send(res,401,{error:'Das Passwort ist nicht korrekt.'});}
 loginAttempts.delete(ip);for(const [key,expiry] of sessions)if(expiry<Date.now())sessions.delete(key);const token=crypto.randomBytes(32).toString('hex');sessions.set(token,Date.now()+8*3600000);res.setHeader('Set-Cookie',`session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${process.env.COOKIE_SECURE==='1'?'; Secure':''}`);return send(res,200,{ok:true});}
 const hallAction=/^\/api\/halls\/([a-z0-9][a-z0-9-]{0,62})(\/restore)?$/.exec(url.pathname);
 if(hallAction&&((req.method==='DELETE'&&!hallAction[2])||(req.method==='POST'&&hallAction[2]))){requireAdmin(req);const job=saveQueue.then(()=>hallAction[2]?restoreHall(hallAction[1]):deleteHall(hallAction[1]));saveQueue=job.catch(()=>{});return send(res,200,await job);}
 if(url.pathname==='/api/admin/logo'&&['POST','DELETE'].includes(req.method)){requireAdmin(req);const input=req.method==='POST'?await body(req):null;const job=saveQueue.then(()=>updateLogo(input));saveQueue=job.catch(()=>{});return send(res,200,await job);}
 if(req.method==='GET'&&/^\/branding\/[a-f0-9]{64}\.(png|jpg|webp)$/.test(url.pathname)){if(url.pathname!==config.branding.logo)return send(res,404,{error:'Logo nicht vorhanden'});const image=await readFile(path.join(dataDir,url.pathname.slice(1)));res.writeHead(200,{'Content-Type':url.pathname.endsWith('.png')?'image/png':url.pathname.endsWith('.jpg')?'image/jpeg':'image/webp','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'});return res.end(image);}
 if(req.method==='GET'&&url.pathname==='/api/session')return send(res,200,{authenticated:authorized(req)});
 if(req.method==='POST'&&url.pathname==='/api/logout'){sessions.delete(sessionToken(req));res.setHeader('Set-Cookie','session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0');return send(res,200,{ok:true});}
 if(req.method==='GET'&&url.pathname==='/api/admin/config'){requireAdmin(req);return send(res,200,adminConfig());}
 if(req.method==='GET'&&url.pathname==='/api/admin/updates'){requireAdmin(req);return send(res,200,await checkUpdates(url.searchParams.get('force')==='1'));}
 if(req.method==='GET'&&url.pathname==='/api/admin/power'){requireAdmin(req);return send(res,200,await powerStatus(config.power,dataDir));}
 if(req.method==='POST'&&url.pathname==='/api/power/action'){requireAdmin(req);const b=await body(req);if(b.confirm!==true)throw new Error('Geräteaktion muss ausdrücklich bestätigt werden.');return send(res,200,await powerRequest(b.action,config.power,dataDir));}
 if(req.method==='GET'&&url.pathname==='/api/config')return send(res,200,displayConfig(hallId(url.searchParams.get('hall')||config.hall)));
 if(req.method==='GET'&&url.pathname==='/api/production')return send(res,200,await production(hallId(url.searchParams.get('hall')||config.hall)));
 if(req.method==='POST'&&url.pathname==='/api/proalpha/test'){requireAdmin(req);const b=await body(req);const settings={...config.proalpha,...b.proalpha};if(!settings.token&&!b.proalpha?.clearToken)settings.token=config.proalpha.token;return send(res,200,await probeProalpha(settings));}
 if(req.method==='POST'&&url.pathname==='/api/test'){requireAdmin(req);const b=await body(req);const hall=hallId(b.hall||config.hall);const source={...config.hallViews[hall].source,...b.source};if(b.source?.clearToken)source.token=b.source.token||'';else if(b.source?.token==='')source.token=config.hallViews[hall].source.token;validateSource(source);if(source.mode==='demo')return send(res,200,{ok:true,message:'Demodaten sind verfügbar.'});const d=await fetchProduction(source,hall);return send(res,200,{ok:true,message:'Anzeige-Abruf und Datenformat erfolgreich geprüft.',preview:{daily:d.daily,weekly:d.weekly,lineCount:d.lines.length,updatedAt:d.updatedAt}});}
 if(req.method==='POST'&&url.pathname==='/api/config'){requireAdmin(req);const b=await body(req);const job=saveQueue.then(()=>saveConfiguration(b));saveQueue=job.catch(()=>{});return send(res,200,await job);}
 if(url.pathname.startsWith('/api/'))return send(res,404,{error:'Nicht gefunden'});
 if(!['GET','HEAD'].includes(req.method))return send(res,405,{error:'Methode nicht erlaubt'});
 const files={'/':'index.html','/admin':'admin.html','/admin.js':'admin.js','/app.js':'app.js','/branding.js':'branding.js','/styles.css':'styles.css','/sielaff-logo.svg':'sielaff-logo.svg','/sw.js':'sw.js','/inter-latin.woff2':'inter-latin.woff2','/inter-license.txt':'inter-license.txt'};const file=files[url.pathname];if(!file)return send(res,404,{error:'Nicht gefunden'});
 const content=await readFile(path.join(root,'public',file));res.writeHead(200,{'Content-Type':file.endsWith('.woff2')?'font/woff2':file.endsWith('.txt')?'text/plain; charset=utf-8':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.html')?'text/html; charset=utf-8':file.endsWith('.css')?'text/css':'text/javascript','Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Content-Security-Policy':file.endsWith('.svg')?"default-src 'none'; style-src 'unsafe-inline'; sandbox":"default-src 'self'; style-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data:; worker-src 'self'; frame-ancestors 'none'"});res.end(req.method==='HEAD'?undefined:content);
 }catch(e){send(res,e.status||400,{error:e.message});}});
server.listen(Number(process.env.PORT)||3000,process.env.HOST||'0.0.0.0',()=>console.log(`Hallenmonitor ${version} läuft auf http://localhost:${process.env.PORT||3000}`));
