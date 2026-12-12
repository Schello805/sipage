import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {endpointDefaults,probeProalpha,serverAddress,endpointUrl} from '../proalpha.mjs';

const rows={orders:[{Produktionsmenge:240,EndTermin:'2026-12-12',Firma:'100'}],operations:[{ProduktionsMenge:240,FertigMenge:186,EndTermin:'2026-12-12',BasisRessource:'M01'}],resources:[{Ressource:'M01',ProzessBereich:'H01',IdentAkt:1}]};
const production={daily:{actual:12,target:20},weekly:{actual:42,target:100,days:[{day:'Mo',actual:12,target:20}]},lines:[]};
async function listen(server){server.listen(0,'127.0.0.1');await once(server,'listening');return `http://127.0.0.1:${server.address().port}`;}

test('Read API: authentication, five-record requests, metadata, empty data and upstream errors',async()=>{
 let mode='ok';const requested=[];
 const mock=http.createServer((req,res)=>{requested.push({url:req.url,headers:req.headers});res.setHeader('Content-Type','application/json');if(mode==='401'){res.writeHead(401);return res.end('{}');}if(mode==='html')return res.end('<html>Login</html>');const key=Object.keys(endpointDefaults).find(k=>req.url.startsWith(endpointDefaults[k].replace('/list','')));if(req.url.includes('/metadata'))return res.end(JSON.stringify({fieldmetadata:Object.fromEntries(Object.keys(rows[key][0]).map(k=>[k,{}]))}));res.end(JSON.stringify({data:mode==='empty'?[]:rows[key],pagination:{lastRecord:true}}));});
 const url=await listen(mock);
 try{
 const result=await probeProalpha({url,company:'100',token:'test-token'});assert.equal(result.ok,true);assert.equal(result.results.length,3);assert.ok(result.results.every(r=>r.count===1));assert.equal(requested.length,6);for(const r of requested){assert.equal(r.headers.authorization,'Bearer test-token');assert.equal(r.headers['x-pa-company'],'100');if(r.url.includes('/list'))assert.match(r.url,/limit=5&offset=0/);}
 mode='empty';assert.equal((await probeProalpha({url,token:'test-token'})).ok,false);
 mode='401';const denied=await probeProalpha({url,token:'bad'});assert.equal(denied.ok,false);assert.ok(denied.results.every(r=>r.message.includes('HTTP 401')));
 mode='html';assert.ok((await probeProalpha({url,token:'test'})).results.every(r=>r.message.includes('kein JSON')));
 await assert.rejects(probeProalpha({url,token:''}),/Bearer-Token/);
 assert.throws(()=>serverAddress('https://api.proalpha.services'),/Dokumentationsportal/);
 assert.throws(()=>endpointUrl(url,'//example.com/list'),/einzelnen/);
 }finally{await new Promise(r=>mock.close(r));}
});

test('Admin page, protected configuration, direct probe and checked activation of display data',async()=>{
 const temp=await mkdtemp(path.join(os.tmpdir(),'hallmonitor-test-'));
 const portServer=http.createServer();await listen(portServer);const port=portServer.address().port;await new Promise(r=>portServer.close(r));
 let valid=true;const mock=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');if(req.url.startsWith('/display'))return res.end(JSON.stringify(valid?production:{...production,daily:{actual:-3,target:20}}));const key=Object.keys(endpointDefaults).find(k=>req.url.startsWith(endpointDefaults[k].replace('/list','')));if(req.url.includes('/metadata'))return res.end(JSON.stringify({fieldmetadata:{}}));res.end(JSON.stringify({data:rows[key]}));});const mockUrl=await listen(mock);
 const child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',ADMIN_PASSWORD:'password',CONFIG_FILE:path.join(temp,'config.json')},stdio:['ignore','pipe','pipe']});
 try{
 await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server did not start')),5000);child.stdout.once('data',()=>{clearTimeout(timeout);resolve();});child.once('exit',code=>{clearTimeout(timeout);reject(new Error(`Server exited: ${code}`));});});
 const base=`http://127.0.0.1:${port}`;
 let r=await fetch(base+'/admin');assert.equal(r.status,200);assert.match(await r.text(),/Direkt aus Ihrem ERP/);
 assert.equal((await fetch(base+'/api/admin/config')).status,401);
 r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'password'})});assert.equal(r.status,200);const cookie=r.headers.get('set-cookie').split(';')[0];
 const post=async(p,data)=>fetch(base+p,{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});
 const config={hall:'halle-01',widgets:{daily:true,weekly:true,lines:true,notice:true},notice:'Test',noticeDetail:'Test',source:{mode:'api',url:mockUrl,endpoint:'/display',token:'adapter-secret'},proalpha:{url:mockUrl,company:'100',token:'erp-secret',paths:endpointDefaults}};
 r=await post('/api/config',config);assert.equal(r.status,200);
 r=await fetch(base+'/api/config');const publicConfig=await r.json();assert.equal(publicConfig.source.mode,'api');assert.equal(typeof publicConfig.source.revision,'string');assert.equal(publicConfig.proalpha,undefined);assert.ok(!JSON.stringify(publicConfig).includes('secret'));assert.equal(publicConfig.views['halle-02'].source.mode,'demo');
 r=await fetch(base+'/api/admin/config',{headers:{Cookie:cookie}});const admin=await r.json();assert.equal(admin.proalpha.hasToken,true);assert.equal(admin.proalpha.token,undefined);assert.equal(admin.source.token,undefined);
 r=await post('/api/proalpha/test',{proalpha:{...config.proalpha,token:''}});assert.equal((await r.json()).ok,true);
 r=await post('/api/test',{source:config.source});assert.equal((await r.json()).preview.daily.actual,12);
 valid=false;r=await post('/api/config',{...config,notice:'Should not save'});assert.equal(r.status,400);
 r=await fetch(base+'/api/config');assert.equal((await r.json()).notice,'Test');
 r=await post('/api/logout',{});assert.equal(r.status,200);assert.equal((await fetch(base+'/api/admin/config',{headers:{Cookie:cookie}})).status,401);
 }finally{child.kill('SIGTERM');await once(child,'exit');await new Promise(r=>mock.close(r));await rm(temp,{recursive:true,force:true});}
});

test('Hall editors stay independent; real values survive an upstream outage and server restart',async()=>{
 const temp=await mkdtemp(path.join(os.tmpdir(),'hallmonitor-offline-'));
 const reservation=http.createServer();await listen(reservation);const port=reservation.address().port;await new Promise(r=>reservation.close(r));
 let online=true;const mock=http.createServer((req,res)=>{res.setHeader('Content-Type','application/json');if(!online){res.writeHead(503);return res.end('{}');}res.end(JSON.stringify(production));});const mockUrl=await listen(mock);let child;
 async function start(){child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',ADMIN_PASSWORD:'password',CONFIG_FILE:path.join(temp,'config.json')},stdio:['ignore','pipe','pipe']});await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server did not start')),5000);child.stdout.once('data',()=>{clearTimeout(timeout);resolve();});child.once('exit',code=>{clearTimeout(timeout);reject(new Error(`Server exited ${code}`));});});}
 async function stop(){child.kill('SIGTERM');await once(child,'exit');child=null;}
 const base=`http://127.0.0.1:${port}`;
 async function login(){const r=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'password'})});return r.headers.get('set-cookie').split(';')[0];}
 try{await start();let cookie=await login();const post=async data=>fetch(base+'/api/config',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});
 let r=await post({hall:'halle-01',defaultHall:'halle-02',hallViews:{'halle-01':{notice:'Montage A',widgets:{weekly:false},source:{mode:'api',url:mockUrl,endpoint:'/display',token:'private'}},'halle-02':{notice:'Vorfertigung B',widgets:{daily:false}}}});assert.equal(r.status,200);
 const c=await (await fetch(base+'/api/config?hall=halle-01')).json();assert.equal(c.hall,'halle-02');assert.equal(c.notice,'Montage A');assert.equal(c.widgets.weekly,false);assert.equal(c.views['halle-02'].notice,'Vorfertigung B');assert.equal(c.views['halle-02'].widgets.daily,false);
 let live=await (await fetch(base+'/api/production?hall=halle-01')).json();assert.equal(live.stale,false);assert.equal(live.daily.actual,12);
 online=false;let stale=await (await fetch(base+'/api/production?hall=halle-01')).json();assert.equal(stale.stale,true);assert.equal(stale.daily.actual,12);assert.equal(stale.updatedAt,live.updatedAt);
 const second=await (await fetch(base+'/api/production?hall=halle-02')).json();assert.equal(second.demo,true);assert.equal(second.stale,false);
 await stop();await start();stale=await (await fetch(base+'/api/production?hall=halle-01')).json();assert.equal(stale.stale,true);assert.equal(stale.updatedAt,live.updatedAt);cookie=await login();
 r=await fetch(base+'/api/power/action',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify({action:'shutdown',confirm:true})});assert.equal(r.status,400);
 assert.equal((await fetch(base+'/api/production?hall=not-a-hall')).status,400);
 online=true;r=await post({hall:'halle-01',hallViews:{'halle-01':{source:{token:'new-private'}}}});assert.equal(r.status,200);online=false;r=await fetch(base+'/api/production?hall=halle-01');assert.equal(r.status,400,'Snapshot from different source credentials must not be used');
 }finally{if(child)await stop();await new Promise(r=>mock.close(r));await rm(temp,{recursive:true,force:true});}
});

test('New and copied halls persist independently with private source tokens and their own display IDs',async()=>{
 const temp=await mkdtemp(path.join(os.tmpdir(),'hallmonitor-halls-'));
 const reservation=http.createServer();await listen(reservation);const port=reservation.address().port;await new Promise(r=>reservation.close(r));
 const requests=[];const mock=http.createServer((req,res)=>{requests.push({url:req.url,authorization:req.headers.authorization});res.setHeader('Content-Type','application/json');res.end(JSON.stringify(production));});const mockUrl=await listen(mock);let child;
 const base=`http://127.0.0.1:${port}`;
 async function start(){child=spawn(process.execPath,['server.mjs'],{env:{...process.env,PORT:String(port),HOST:'127.0.0.1',ADMIN_PASSWORD:'password',CONFIG_FILE:path.join(temp,'config.json')},stdio:['ignore','pipe','pipe']});await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('Server did not start')),5000);child.stdout.once('data',()=>{clearTimeout(timeout);resolve();});child.once('exit',code=>{clearTimeout(timeout);reject(new Error('Server exited '+code));});});}
 async function stop(){child.kill('SIGTERM');await once(child,'exit');child=null;}
 try{await start();const login=await fetch(base+'/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:'password'})});const cookie=login.headers.get('set-cookie').split(';')[0];const post=async data=>fetch(base+'/api/config',{method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(data)});
 const original=await (await fetch(base+'/api/config')).json();let r=await post({hall:'halle-01',notice:'Original',source:{mode:'api',url:mockUrl,endpoint:'/display',token:'copy-secret'}});assert.equal(r.status,200);
 const halls=[...original.halls,{id:'halle-neu',name:'Halle Neu',area:'Neuer Bereich'},{id:'verpackung',name:'Verpackung',area:'Versand'}];
 const changes={hall:'verpackung',halls,hallViews:{'halle-neu':{notice:'Neu',source:{mode:'demo'}},verpackung:{copyFrom:'halle-01',source:{mode:'demo',token:''},widgets:{weekly:false}}}};
 r=await fetch(base+'/api/config',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(changes)});assert.equal(r.status,401);
 r=await post(changes);assert.equal(r.status,200);const admin=await (await fetch(base+'/api/admin/config',{headers:{Cookie:cookie}})).json();assert.equal(admin.halls.length,5);assert.equal(admin.hallViews.verpackung.source.hasToken,true);assert.equal(admin.hallViews.verpackung.source.token,undefined);assert.equal(admin.hallViews.verpackung.notice,'Original');assert.equal(admin.hallViews['halle-01'].widgets.weekly,true);assert.equal(admin.hallViews.verpackung.widgets.weekly,false);
 r=await post({hall:'verpackung',hallViews:{verpackung:{notice:'Eigene Nachricht',source:{mode:'api',token:''}}}});assert.equal(r.status,200);assert.ok(requests.some(r=>r.url.includes('hall=verpackung')&&r.authorization==='Bearer copy-secret'));
 const pub=await (await fetch(base+'/api/config?hall=verpackung')).json();assert.equal(pub.notice,'Eigene Nachricht');assert.equal(pub.views['halle-01'].notice,'Original');assert.ok(!JSON.stringify(pub).includes('copy-secret'));
 const duplicate=await post({...changes,halls:[...halls,{id:'verpackung',name:'Doppelt'}]});assert.equal(duplicate.status,400);
 await stop();await start();const after=await (await fetch(base+'/api/config?hall=verpackung')).json();assert.equal(after.halls.length,5);assert.equal(after.notice,'Eigene Nachricht');const data=await (await fetch(base+'/api/production?hall=verpackung')).json();assert.equal(data.hall.id,'verpackung');assert.equal(data.hall.area,'Versand');const demo=await (await fetch(base+'/api/production?hall=halle-neu')).json();assert.equal(demo.demo,true);assert.equal(demo.hall.name,'Halle Neu');
 }finally{if(child)await stop();await new Promise(r=>mock.close(r));await rm(temp,{recursive:true,force:true});}
});
