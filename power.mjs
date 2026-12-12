import {readFile,access,writeFile,rename} from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {nextEvent} from './schedule.mjs';
export async function powerStatus(power,dataDir){
 let status;try{status=JSON.parse(await readFile(path.join(dataDir,'power-status.json'),'utf8'));}catch{}
 const linux=process.platform==='linux';let rtc=false;try{await access('/sys/class/rtc/rtc0/wakealarm');rtc=true;}catch{}
 const helperReady=linux&&rtc&&status?.ready===true&&Date.now()-Date.parse(status.checkedAt)>=0&&Date.now()-Date.parse(status.checkedAt)<180000;
 return {linux,rtc,helperReady,enabled:power.enabled,nextWake:nextEvent(power,'wake'),nextShutdown:nextEvent(power,'shutdown'),timezone:power.timezone,lastAction:status?.lastAction,lastError:status?.lastError,message:!linux?'Echtes Herunterfahren und RTC-Wake sind nur auf dem Linux-Zielgerät verfügbar.':!rtc?'Keine RTC-Wake-Schnittstelle gefunden. BIOS/UEFI und Hardware prüfen.':!helperReady?'Linux-Helfer ist noch nicht bereit. Installationsanleitung unter deploy/ beachten.':'Linux-Helfer bereit. Das tatsächliche Aufwachen muss am Gerät getestet sein.'};
}
export async function powerRequest(action,power,dataDir){
 if(!['arm','shutdown'].includes(action))throw new Error('Unbekannte Geräteaktion.');
 const s=await powerStatus(power,dataDir);if(!s.helperReady||!power.rtcConfirmed||!power.enabled||!s.nextWake)throw new Error('Geräteaktion nicht möglich: aktiven Wochenplan, bestätigtes RTC-Wake und einen bereiten Linux-Helfer prüfen.');
 const request={id:crypto.randomUUID(),action,requestedAt:new Date().toISOString(),expiresAt:new Date(Date.now()+120000).toISOString()};const file=path.join(dataDir,'power-request.json');const temp=file+'.tmp';await writeFile(temp,JSON.stringify(request),{mode:0o600});await rename(temp,file);return {ok:true,nextWake:s.nextWake,message:action==='shutdown'?'Herunterfahren angefordert. Der Linux-Helfer programmiert zuerst den nächsten Start und fährt dann herunter.':'Nächsten RTC-Start angefordert. Der Linux-Helfer führt die Aktion innerhalb einer Minute aus.'};
}
