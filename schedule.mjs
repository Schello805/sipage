import {defaultPower} from './config.mjs';
export function validatePower(value={}){
 const p={...structuredClone(defaultPower),...value};
 try{new Intl.DateTimeFormat('de-DE',{timeZone:p.timezone}).format();}catch{throw new Error('Die Zeitzone ist ungültig. Beispiel: Europe/Berlin.');}
 if(typeof p.enabled!=='boolean'||typeof p.rtcConfirmed!=='boolean'||!Array.isArray(p.days)||p.days.length!==7)throw new Error('Der Wochenplan muss sieben Wochentage enthalten.');
 const used=new Set();p.days=p.days.map(d=>{if(!Number.isInteger(d.day)||d.day<1||d.day>7||used.has(d.day)||typeof d.enabled!=='boolean'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.wake)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.shutdown))throw new Error('Bitte jeden Wochentag genau einmal mit gültigen Uhrzeiten ausfüllen.');used.add(d.day);if(d.enabled&&d.wake>=d.shutdown)throw new Error('Die Startzeit muss am selben Tag vor der Ausschaltzeit liegen.');return {day:d.day,enabled:d.enabled,wake:d.wake,shutdown:d.shutdown};});
 if(p.enabled&&(!p.days.some(d=>d.enabled)||!p.rtcConfirmed))throw new Error('Für den aktiven Wochenplan sind mindestens ein Tag und die bestätigte RTC-Wake-Unterstützung erforderlich.');
 return p;
}
function parts(date,zone){const values=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);return Object.fromEntries(values.filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));}
function wallDate(year,month,day,time,zone){const [hour,minute]=time.split(':').map(Number);const target=Date.UTC(year,month-1,day,hour,minute);let guess=target;for(let i=0;i<4;i++){const p=parts(new Date(guess),zone);const delta=target-Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second);guess+=delta;if(!delta)break;}const p=parts(new Date(guess),zone);if(!(p.year===year&&p.month===month&&p.day===day&&p.hour===hour&&p.minute===minute))return null;let earliest=guess;for(let delta=1800000;delta<=7200000;delta+=1800000){const v=parts(new Date(guess-delta),zone);if(v.year===year&&v.month===month&&v.day===day&&v.hour===hour&&v.minute===minute)earliest=guess-delta;}return new Date(earliest);}
export function nextEvent(power,event,now=new Date()){
 const p=parts(now,power.timezone);const localDay=new Date(Date.UTC(p.year,p.month-1,p.day));
 for(let offset=0;offset<=8;offset++){const d=new Date(localDay);d.setUTCDate(d.getUTCDate()+offset);const day=power.days.find(v=>v.day===(d.getUTCDay()||7)&&v.enabled);if(!day)continue;const candidate=wallDate(d.getUTCFullYear(),d.getUTCMonth()+1,d.getUTCDate(),day[event],power.timezone);if(candidate&&candidate>now)return candidate.toISOString();}return null;
}
