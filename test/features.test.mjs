import {test} from 'node:test';
import assert from 'node:assert/strict';
import {migrateConfig,normalizeView,sourceRevision,validateHalls} from '../config.mjs';
import {validatePower,nextEvent} from '../schedule.mjs';
import {compareVersions,createUpdateChecker} from '../updates.mjs';

test('Existing settings migrate to independent hall views without losing data',()=>{
 const c=migrateConfig({hall:'halle-02',notice:'Bestehende Nachricht',widgets:{weekly:false},source:{mode:'api',url:'http://old.local',token:'secret'}});
 assert.equal(c.hall,'halle-02');assert.equal(c.hallViews['halle-01'].notice,'Bestehende Nachricht');assert.equal(c.hallViews['halle-02'].widgets.weekly,false);
 c.hallViews['halle-01'].widgets.weekly=true;assert.equal(c.hallViews['halle-02'].widgets.weekly,false);
 const v=normalizeView({source:{token:''},lineFilter:['Linie 01',' Linie 01 ','Linie 03']},c.hallViews['halle-02']);assert.equal(v.source.token,'secret');assert.deepEqual(v.lineFilter,['Linie 01','Linie 03']);assert.notEqual(sourceRevision(v.source),sourceRevision({...v.source,token:'different'}));
});

test('Weekly RTC plan validates and finds next startup across weekends and DST',()=>{
 const p=validatePower({enabled:true,rtcConfirmed:true});assert.equal(nextEvent(p,'wake',new Date('2026-12-11T18:00:00Z')),'2026-12-14T05:00:00.000Z');assert.equal(nextEvent(p,'shutdown',new Date('2026-12-14T08:00:00Z')),'2026-12-14T17:00:00.000Z');
 assert.throws(()=>validatePower({...p,rtcConfirmed:false}),/RTC/);assert.throws(()=>validatePower({...p,timezone:'Not/AZone'}),/Zeitzone/);assert.throws(()=>validatePower({...p,days:p.days.map(d=>({...d,wake:'22:00',shutdown:'06:00'}))}),/Startzeit/);
 const sunday=structuredClone(p);sunday.days[6]={day:7,enabled:true,wake:'02:30',shutdown:'18:00'};assert.equal(nextEvent(sunday,'wake',new Date('2026-03-28T22:00:00Z')),'2026-03-30T04:00:00.000Z');assert.equal(nextEvent(sunday,'wake',new Date('2026-10-25T00:45:00Z')),'2026-10-26T05:00:00.000Z');
});

test('Update check finds newer releases, caches requests and does not claim current when offline',async()=>{
 assert.equal(compareVersions('v1.2.0','1.1.9'),1);assert.equal(compareVersions('1.10.0','1.9.9'),1);assert.equal(compareVersions('1.1.0','1.1.0'),0);
 let calls=0,offline=false;const check=createUpdateChecker('1.1.0',{fetcher:async()=>{calls++;if(offline)throw new Error('No internet');return {status:200,ok:true,json:async()=>({tag_name:'v1.2.0',html_url:'https://github.com/Schello805/sipage/releases/tag/v1.2.0'})};}});
 assert.equal((await check()).available,true);await check();assert.equal(calls,1);offline=true;const failed=await check(true);assert.equal(failed.status,'unavailable');assert.equal(failed.available,null);assert.equal(failed.lastKnown.latestVersion,'v1.2.0');
});

test('Update check falls back to repository version when no release exists',async()=>{
 const check=createUpdateChecker('1.1.0',{fetcher:async url=>url.endsWith('releases/latest')?{status:404}:{status:200,ok:true,json:async()=>({version:'1.1.0'})}});assert.equal((await check()).status,'current');
});


test('Dynamic hall definitions keep stable IDs and reject duplicates or accidental removal',()=>{
 const c=migrateConfig();const definitions=[...c.halls,{id:'halle-ost',name:'Halle Ost',area:'Verpackung'}];const saved=migrateConfig({...c,halls:definitions,hallViews:{...c.hallViews,'halle-ost':normalizeView({notice:'Nur Ost'})}});assert.equal(saved.halls.length,4);assert.equal(saved.hallViews['halle-ost'].notice,'Nur Ost');assert.equal(saved.halls[1].target,320);
 assert.throws(()=>validateHalls([...definitions,{id:'halle-ost',name:'Andere Halle'}]),/eindeutig/);assert.throws(()=>validateHalls([...definitions,{id:'andere',name:'HALLE OST'}]),/eindeutig/);assert.throws(()=>validateHalls(definitions.slice(1),c.halls),/entfernt/);assert.throws(()=>validateHalls([{id:'../secret',name:'Unsicher'}]),/Hallen-IDs/);
});

test('Logo decoding accepts local raster images and rejects active content or oversized payloads',async()=>{
 const {decodeLogo}=await import('../branding.mjs');const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
 const result=decodeLogo({base64:png});assert.equal(result.mime,'image/png');assert.match(result.url,/^\/branding\/[a-f0-9]{64}\.png$/);assert.throws(()=>decodeLogo({base64:Buffer.from('<svg onload="alert(1)"></svg>').toString('base64')}),/PNG/);assert.throws(()=>decodeLogo({base64:'A'.repeat(2800001)}),/2 MB/);
});
