export const endpointDefaults = {
 orders: '/api/web/v1/readapi/production/workorder_order/_00001/list',
 operations: '/api/web/v1/readapi/production/workorder_operation/_00001/list',
 resources: '/api/web/v1/readapi/production/workorder_operationres/_00001/list'
};
const expected = {
 orders: ['Produktionsmenge','EndTermin','Firma'],
 operations: ['ProduktionsMenge','FertigMenge','EndTermin','BasisRessource'],
 resources: ['Ressource','ProzessBereich','IdentAkt']
};
export function serverAddress(value) {
 let url; try { url = new URL(value); } catch { throw new Error('Serveradresse fehlt oder ist ungültig. Beispiel: http://proalpha.firma.local:35053'); }
 if (!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash||!['','/'].includes(url.pathname)) throw new Error('Bitte nur Protokoll, Host und Port eingeben – ohne API-Pfad, Zugangsdaten oder Parameter.');
 if (url.hostname==='api.proalpha.services') throw new Error('api.proalpha.services ist das Dokumentationsportal. Bitte die Serveradresse Ihrer eigenen Proalpha-Installation eingeben.');
 return url;
}
export function endpointUrl(base,path) {
 if(typeof path!=='string'||!path.startsWith('/')||path.startsWith('//')||path.includes('\\'))throw new Error('API-Pfade müssen mit einem einzelnen / beginnen.');
 const url=new URL(path,base);if(url.origin!==new URL(base).origin||url.hash)throw new Error('Der API-Pfad muss zum angegebenen Server gehören.');return url;
}
export function connectionError(error) {
 if(error.name==='TimeoutError')return 'Zeitüberschreitung nach 8 Sekunden. Serveradresse, Port und Firewall prüfen.';
 const code=error.cause?.code;
 if(code==='ENOTFOUND'||code==='EAI_AGAIN')return 'Servername nicht auflösbar. DNS prüfen oder die von der IT genannte IP-Adresse verwenden.';
 if(code==='ECONNREFUSED')return 'Verbindung abgelehnt. Läuft der Proalpha-Webservice auf diesem Port?';
 if(code?.includes('CERT')||code?.includes('SELF_SIGNED'))return 'TLS-Zertifikat wird nicht vertraut. Die IT muss eine gültige Zertifikatskette auf dem Linux-PC einrichten.';
 return error.message==='fetch failed'?'Server nicht erreichbar. Netzwerk, Port und Firewall prüfen.':error.message;
}
export async function readJson(url,headers={}) {
 let r;try {r=await fetch(url,{headers:{Accept:'application/json',...headers},signal:AbortSignal.timeout(8000),redirect:'error'});}catch(e){throw new Error(connectionError(e));}
 if(!r.ok){const hint={401:'Token fehlt oder ist abgelaufen.',403:'Leseberechtigung oder Mandantenfreigabe fehlt.',404:'API-Pfad oder Version ist auf diesem Server nicht verfügbar.',500:'Fehler im Proalpha-Webservice. Bitte die IT prüfen lassen.'}[r.status]||'API-Konfiguration prüfen.';throw new Error(`HTTP ${r.status}: ${hint}`);}
 try{return await r.json();}catch{throw new Error('Antwort ist kein JSON. Möglicherweise wurde eine Anmeldeseite oder ein falscher Webserver erreicht.');}
}
export async function probeProalpha(settings) {
 const base=serverAddress(settings.url);if(!settings.token)throw new Error('Bitte einen Bearer-Token Ihrer Proalpha-Installation eingeben.');
 const headers={Authorization:`Bearer ${settings.token}`,'x-caller-id':'sielaff-hallenmonitor',...(settings.company?{'x-pa-company':settings.company}:{})};
 const paths={...endpointDefaults,...settings.paths};
 const results=await Promise.all(Object.keys(endpointDefaults).map(async key=>{
  const result={key,path:paths[key],ok:false,fields:[],missing:[],count:0};
  try {
   const url=endpointUrl(base,paths[key]);url.searchParams.set('limit','5');url.searchParams.set('offset','0');
   const payload=await readJson(url,headers);
   if(!Array.isArray(payload.data))throw new Error('Unerwartetes Format: Die Read API muss eine Liste im Feld data zurückgeben.');
   result.count=payload.data.length;result.fields=[...new Set(payload.data.flatMap(row=>row&&typeof row==='object'?Object.keys(row):[]))];
   const metaUrl=endpointUrl(base,paths[key]);metaUrl.pathname=metaUrl.pathname.replace(/\/list\/?$/,'/metadata');metaUrl.search='';
   if(metaUrl.pathname!==url.pathname){try{const meta=await readJson(metaUrl,headers);if(!meta.fieldmetadata||typeof meta.fieldmetadata!=='object')throw new Error('Antwort enthält kein fieldmetadata.');result.metadataFields=Object.keys(meta.fieldmetadata);}catch(e){result.metadataWarning=e.message;}}
   result.missing=expected[key].filter(f=>!result.fields.includes(f));
   result.ok=result.count>0&&result.missing.length===0;
   result.message=result.count===0?'Abruf erfolgreich, aber keine Datensätze im gewählten Mandanten. Filter/Berechtigungen prüfen; Zahlen noch nicht überprüfbar.':result.missing.length?`Abruf erfolgreich; erwartete Felder fehlen: ${result.missing.join(', ')}`:`${result.count} Beispieldatensätze geladen. Erwartete Felder vorhanden.`;
  } catch(e){result.message=connectionError(e);}
  return result;
 }));
 return {ok:results.every(r=>r.ok),checkedAt:new Date().toISOString(),results,message:'Es wurden nur GET-Abfragen mit maximal 5 Datensätzen pro Endpunkt angefordert. Dieser Test prüft die Read API; die Kennzahlen-Zuordnung bleibt separat erforderlich.'};
}
