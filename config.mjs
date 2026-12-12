import crypto from 'node:crypto';
export const halls=[{id:'halle-01',name:'Halle 01',area:'Endmontage',target:240,actual:186},{id:'halle-02',name:'Halle 02',area:'Vorfertigung',target:320,actual:268},{id:'halle-03',name:'Halle 03',area:'Gerätemontage',target:180,actual:142}];
export const defaultView={title:'Unsere Produktion',description:'Transparenz auf einen Blick. Für ein starkes Team.',widgets:{daily:true,weekly:true,lines:true,notice:true},notice:'Gemeinsam besser. Jeden Tag.',noticeDetail:'Sicherheit beginnt bei uns allen. Bitte die markierten Laufwege freihalten.',lineFilter:[],source:{mode:'demo',url:'',endpoint:'',token:''}};
export const defaultPower={enabled:false,timezone:'Europe/Berlin',rtcConfirmed:false,days:Array.from({length:7},(_,i)=>({day:i+1,enabled:i<5,wake:'06:00',shutdown:'18:00'}))};
export function sourceRevision(source){return crypto.createHash('sha256').update(JSON.stringify([source.mode,source.url,source.endpoint,source.token])).digest('hex').slice(0,20);}
export function normalizeView(value={},previous=defaultView){
 const merged={...defaultView.source,...previous.source,...value.source};const source={mode:merged.mode,url:String(merged.url||''),endpoint:String(merged.endpoint||''),token:String(merged.token||'')};if(value.source?.token==='')source.token=previous.source?.token||'';
 return {title:String(value.title??previous.title??defaultView.title).slice(0,70),description:String(value.description??previous.description??defaultView.description).slice(0,140),widgets:Object.fromEntries(Object.keys(defaultView.widgets).map(k=>[k,value.widgets?.[k]===undefined?!!previous.widgets[k]:!!value.widgets[k]])),notice:String(value.notice??previous.notice).slice(0,120),noticeDetail:String(value.noticeDetail??previous.noticeDetail).slice(0,300),lineFilter:Array.isArray(value.lineFilter)?[...new Set(value.lineFilter.map(String).map(s=>s.trim()).filter(Boolean))].slice(0,30):previous.lineFilter||[],source};
}
export function migrateConfig(saved={}){
 const old={...defaultView,...saved,widgets:{...defaultView.widgets,...saved.widgets},source:{...defaultView.source,...saved.source}};
 return {hall:halls.some(h=>h.id===saved.hall)?saved.hall:halls[0].id,hallViews:Object.fromEntries(halls.map(h=>[h.id,normalizeView(saved.hallViews?.[h.id]||old)])),proalpha:{url:'',company:'',token:'',paths:{},...saved.proalpha},power:{...structuredClone(defaultPower),...saved.power}};
}
export function publicView(view){return {...view,source:{mode:view.source.mode,revision:sourceRevision(view.source)}};}
export function secretView(view){return {...view,source:{...view.source,token:undefined,hasToken:!!view.source.token}};}
