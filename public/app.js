const $=id=>document.getElementById(id);
const number=n=>new Intl.NumberFormat('de-DE',{maximumFractionDigits:1}).format(n);
const params=new URLSearchParams(location.search);
if(params.get('kiosk')==='1')document.body.classList.add('kiosk');
let config,currentHall,lastData,linePage=0,requestId=0;
const CONFIG_KEY='sipage.config.v2';
function stored(key){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}}
function remember(key,value){try{localStorage.setItem(key,JSON.stringify(value));}catch{}}
async function api(url){let response;try{response=await fetch(url,{signal:AbortSignal.timeout(12000),cache:'no-store'});}catch(e){throw new Error(e.name==='TimeoutError'?'Der App-Server antwortet nicht rechtzeitig.':'Der App-Server ist nicht erreichbar.');}const d=await response.json();if(!response.ok)throw new Error(d.error||'Anfrage fehlgeschlagen');return d;}
function el(tag,cls,text){const e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;}
function clock(){const d=new Date();const time=new Intl.DateTimeFormat('de-DE',{hour:'2-digit',minute:'2-digit',second:'2-digit'}).format(d);$('clock').replaceChildren(document.createTextNode(time.slice(0,5)),el('span','',time.slice(5)));$('date').textContent=new Intl.DateTimeFormat('de-DE',{weekday:'long',day:'2-digit',month:'long',year:'numeric'}).format(d);}
clock();setInterval(clock,1000);
function view(){return config?.views?.[currentHall]||config;}
function metric(id,value,unit){$(id).replaceChildren(document.createTextNode(number(value)),el('span','',unit));}
function percent(actual,target){return target>0?actual/target*100:0;}
function hideProduction(){for(const key of ['daily','weekly','lines'])$(key+'Widget').hidden=true;document.querySelector('.detail-grid').hidden=true;}
hideProduction();
function applyConfig(){const v=view();if(!v)return;for(const key of ['daily','weekly','lines','notice'])$(key+'Widget').hidden=!v.widgets[key];$('noticeTitle').textContent=v.notice;$('noticeDetail').textContent=v.noticeDetail;$('pageTitle').replaceChildren(document.createTextNode(v.title||'Unsere Produktion'),el('span','','.'));$('pageDescription').textContent=v.description||'';
const details=document.querySelector('.detail-grid');details.hidden=!v.widgets.weekly&&!v.widgets.lines;details.classList.toggle('single',!v.widgets.weekly||!v.widgets.lines);
const hall=config.halls.find(h=>h.id===currentHall);$('hallArea').textContent=hall?.area||'';$('kioskLink').href=`/?hall=${encodeURIComponent(currentHall)}&kiosk=1`;if(params.get('kiosk')==='1')$('kioskLink').hidden=true;
}
function configure(c){applyBranding(c.branding);
 const old=stored(CONFIG_KEY);for(const hall of old?.halls||[])if(!c.halls.some(h=>h.id===hall.id)){try{localStorage.removeItem('sipage.data.v2.'+hall.id);}catch{}}
 config=c;const fixed=params.get('hall');if(fixed&&(!currentHall||currentHall===fixed)&&!c.halls.some(h=>h.id===fixed)){lastData=null;hideProduction();$('noticeWidget').hidden=true;$('pageTitle').textContent='Halle nicht verfügbar';$('pageDescription').textContent='Diese Hallenansicht wurde entfernt. Bitte eine andere Halle auswählen.';$('hallSelect').replaceChildren(...c.halls.map(h=>{const o=el('option','',h.name);o.value=h.id;return o;}));$('hallSelect').selectedIndex=-1;remember(CONFIG_KEY,c);throw new Error('Die angeforderte Halle existiert nicht mehr.');}
if(!config.halls.some(h=>h.id===currentHall))currentHall=config.halls.some(h=>h.id===params.get('hall'))?params.get('hall'):config.hall;$('hallSelect').replaceChildren(...config.halls.map(h=>{const o=el('option','',h.name);o.value=h.id;return o;}));$('hallSelect').value=currentHall;applyConfig();$('versionLabel').textContent='Version '+(config.version||'1.1.0');}
function renderLines(){if(!lastData)return;const filters=view()?.lineFilter||[];const lines=lastData.lines.filter(l=>!filters.length||filters.includes(l.name));const pages=Math.max(1,Math.ceil(lines.length/3));linePage%=pages;const visible=lines.slice(linePage*3,linePage*3+3);const list=$('linesList');list.replaceChildren();if(!visible.length)list.append(el('p','field-help','Keine Linien für diese Auswahl verfügbar.'));
for(const line of visible){const item=el('div','line-item'),top=el('div','line-top');top.append(el('span','',line.name));const statuses={running:'In Produktion',changeover:'Umrüstung',stopped:'Stillstand'};top.append(el('span','line-status '+line.status,statuses[line.status]||'Unbekannt'));item.append(top,el('div','line-product',line.product));const bottom=el('div','line-bottom'),track=el('div','line-track'),fill=el('div','line-fill');fill.style.width=Math.max(0,Math.min(100,percent(line.actual,line.target)))+'%';track.append(fill);const count=el('span');count.append(el('strong','',number(line.actual)),document.createTextNode(` / ${number(line.target)}`));bottom.append(track,count);item.append(bottom);list.append(item);}
document.querySelector('.line-count').textContent=String(lines.length).padStart(2,'0');$('linesFooter').textContent=pages>1?`Seite ${linePage+1} von ${pages} · Wechsel alle 15 Sekunden`:'Gemeinsam im Takt.';}
setInterval(()=>{linePage++;renderLines();},15000);
function render(d){lastData=d;applyConfig();metric('dailyTarget',d.daily.target,'Geräte');metric('dailyActual',d.daily.actual,'Geräte');const p=percent(d.daily.actual,d.daily.target);metric('dailyPercent',p,'%');$('dailyProgress').style.width=Math.min(100,p)+'%';$('progressFraction').textContent=`${number(d.daily.actual)} / ${number(d.daily.target)}`;$('dailyRemaining').textContent=d.daily.target===0?'Kein Tagesziel hinterlegt':d.daily.actual>=d.daily.target?'Tagesziel erreicht ✓':`${number(d.daily.target-d.daily.actual)} bis zum Tagesziel`;
$('weeklyActual').textContent=number(d.weekly.actual);$('weeklyTarget').textContent=number(d.weekly.target);$('weeklyPercentage').replaceChildren(document.createTextNode(`${number(percent(d.weekly.actual,d.weekly.target))} %`),el('span','','des Wochenziels'));
$('modeBadge').textContent=d.demo?'DEMODATEN':'PROALPHA';$('footerSource').textContent=d.demo?'Beispieldaten · Keine Verbindung zu Proalpha':'Proalpha · Aktualisierung alle 30 Sekunden';$('weekLabel').textContent=d.demo?'DEMO · BEISPIELWOCHE':`KW ${weekNumber(new Date(d.updatedAt))}`;
const chart=$('weeklyChart');chart.replaceChildren();const max=Math.ceil(Math.max(1,...d.weekly.days.flatMap(x=>[x.actual,x.target]))/100)*100;const axis=el('div','chart-axis');[max,Math.round(max*2/3),Math.round(max/3),0].forEach(n=>axis.append(el('span','',number(n))));chart.append(axis);
for(const day of d.weekly.days){const group=el('div','bar-group');for(const key of ['actual','target']){const bar=el('div','bar '+(key==='actual'?'actual':'target'));bar.style.height=Math.max(0,day[key])/max*100+'%';bar.title=`${day.day}: ${key==='actual'?'Ist':'Soll'} ${day[key]} Geräte`;bar.append(el('span','bar-value',number(day[key])));group.append(bar);}group.append(el('span','bar-label',day.day));chart.append(group);}
layoutBarLabels();chart.setAttribute('aria-label',d.weekly.days.map(x=>`${x.day}: ${x.actual} von ${x.target} Geräten`).join(', '));renderLines();$('refreshStatus').textContent='Stand '+new Date(d.updatedAt).toLocaleString('de-DE',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});$('errorBanner').hidden=true;
}
function weekNumber(date){const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));return Math.ceil((((d-new Date(Date.UTC(d.getUTCFullYear(),0,1)))/86400000)+1)/7);}
function showOffline(text){$('errorBanner').hidden=false;const stamp=lastData?new Date(lastData.updatedAt).toLocaleString('de-DE'):null;$('errorBanner').textContent=stamp?`Verbindung unterbrochen · Letzter Datenstand: ${stamp}. ${text} Erneuter Abruf alle 30 Sekunden.`:`Keine Daten verfügbar. ${text} Erneuter Abruf alle 30 Sekunden.`;if(lastData)$('footerSource').textContent='GESPEICHERTER DATENSTAND · '+stamp;else hideProduction();}
async function refresh(){const id=++requestId;$('refreshBtn').disabled=true;let configError;
try{let fresh;try{fresh=await api('/api/config');}catch(e){configError=e;fresh=config||stored(CONFIG_KEY);if(!fresh)throw e;}if(id!==requestId)return;configure(fresh);if(!configError)remember(CONFIG_KEY,fresh);
const hall=currentHall,revision=view().source.revision;if(lastData?._revision!==revision)lastData=null;if(!lastData)hideProduction();
try{const d=await api('/api/production?hall='+encodeURIComponent(hall));if(id!==requestId||hall!==currentHall)return;render({...d,_revision:revision});remember('sipage.data.v2.'+hall,{revision,data:d});if(d.stale||configError)showOffline(d.lastError||'Einstellungen konnten nicht aktualisiert werden.');}
catch(e){if(id!==requestId)return;const entry=stored('sipage.data.v2.'+hall);if(!lastData&&entry?.revision===revision)render({...entry.data,_revision:revision});showOffline(e.message);}
}catch(e){if(id===requestId)showOffline(e.message);}finally{if(id===requestId)$('refreshBtn').disabled=false;}}
$('hallSelect').onchange=()=>{requestId++;currentHall=$('hallSelect').value;lastData=null;linePage=0;hideProduction();const url=new URL(location);url.searchParams.set('hall',currentHall);history.replaceState(null,'',url);refresh();};$('refreshBtn').onclick=refresh;$('overviewBtn').onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
$('fullscreenBtn').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{$('toast').textContent='Vollbild ist hier nicht verfügbar.';$('toast').hidden=false;setTimeout(()=>$('toast').hidden=true,3500);}};
window.addEventListener('online',refresh);
const cachedConfig=stored(CONFIG_KEY);if(cachedConfig){configure(cachedConfig);const entry=stored('sipage.data.v2.'+currentHall);if(entry?.revision===view().source.revision){render({...entry.data,_revision:entry.revision});showOffline('Gespeicherte Daten werden geprüft.');}}
refresh();setInterval(refresh,30000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});

function layoutBarLabels(){for(const bar of document.querySelectorAll('.bar')){const label=bar.querySelector('.bar-value');if(!label)continue;bar.classList.toggle('label-inside',bar.clientHeight>=label.offsetHeight+18);}}
const chartResize=new ResizeObserver(layoutBarLabels);chartResize.observe($('weeklyChart'));
