export const projectUrl='https://github.com/Schello805/sipage';
export function compareVersions(a,b){const parse=v=>{const m=/^v?(\d+)\.(\d+)\.(\d+)$/.exec(v||'');if(!m)throw new Error('Versionsnummer muss dem Format 1.2.3 entsprechen.');return m.slice(1).map(Number);};const aa=parse(a),bb=parse(b);for(let i=0;i<3;i++){if(aa[i]!==bb[i])return aa[i]>bb[i]?1:-1;}return 0;}
export function createUpdateChecker(currentVersion,{fetcher=fetch,now=()=>Date.now()}={}){
 let cached,pending;
 return async function check(force=false){if(!force&&cached&&now()-cached.at<3600000)return cached.value;if(pending)return pending;
 pending=(async()=>{try{const headers={Accept:'application/vnd.github+json','User-Agent':'sipage-hallenmonitor',...(process.env.GITHUB_TOKEN?{Authorization:`Bearer ${process.env.GITHUB_TOKEN}`}:{})};let r=await fetcher('https://api.github.com/repos/Schello805/sipage/releases/latest',{headers,signal:AbortSignal.timeout(6000)});let latestVersion,url;
 if(r.status===404){r=await fetcher('https://api.github.com/repos/Schello805/sipage/contents/package.json',{headers:{...headers,Accept:'application/vnd.github.raw+json'},signal:AbortSignal.timeout(6000)});if(!r.ok)throw new Error(`GitHub HTTP ${r.status}`);latestVersion=(await r.json()).version;url=projectUrl;}
 else{if(!r.ok)throw new Error(`GitHub HTTP ${r.status}`);const release=await r.json();latestVersion=release.tag_name;url=typeof release.html_url==='string'&&release.html_url.startsWith(projectUrl+'/releases/')?release.html_url:projectUrl;}
 const available=compareVersions(latestVersion,currentVersion)>0;const value={status:available?'available':'current',currentVersion,latestVersion,available,url,checkedAt:new Date(now()).toISOString()};cached={at:now(),value};return value;
 }catch(e){const value={status:'unavailable',currentVersion,available:null,url:projectUrl,checkedAt:new Date(now()).toISOString(),message:'Updateprüfung nicht möglich. Internetverbindung oder GitHub-Zugriff prüfen.',lastKnown:cached?.value.status!=='unavailable'?cached?.value:cached?.value.lastKnown};cached={at:now(),value};return value;}finally{pending=null;}})();return pending;};
}
