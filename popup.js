function player(id,action,data){
 const states=globalThis.__subLayerStates ||= new WeakMap();
 const videos=[],surfaces=[];
 let embedded=false;
 const manual=globalThis.__subManual ||= {
   manual:true,paused:true,base:0,stamp:0,isConnected:true,
   get currentTime(){return this.base+(this.paused?0:(performance.now()-this.stamp)/1000)},
   seek(seconds,paused=false){this.base=seconds;this.stamp=performance.now();this.paused=paused},
   getBoundingClientRect(){
     const r=this.surface?.isConnected&&this.surface.getBoundingClientRect();
     return r&&r.width>120&&r.height>80?r:new DOMRect(0,0,innerWidth,innerHeight);
   }
 };
 function visit(root){
   for(const e of root.querySelectorAll('*')){
     if(e instanceof HTMLVideoElement)videos.push(e);
     if(e.localName==='iframe'||e.localName==='canvas'||e.localName==='embed'||e.localName==='object'){
       if(e.localName==='iframe')embedded=true;
       surfaces.push(e);
     }
     let shadow=e.shadowRoot; if(!shadow&&e instanceof HTMLElement){try{shadow=chrome.dom?.openOrClosedShadowRoot?.(e)}catch{}}
     if(shadow)visit(shadow);
   }
 }
 visit(document);
 function info(v){
   if(!states.has(v))states.set(v,{id:Math.random().toString(36).slice(2),delay:0,fontScale:1});
   const s=states.get(v),r=v.getBoundingClientRect();
   const area=v.checkVisibility?.({checkOpacity:true,checkVisibilityCSS:true})===false?0:Math.max(0,Math.min(innerWidth,r.right)-Math.max(0,r.left))*Math.max(0,Math.min(innerHeight,r.bottom)-Math.max(0,r.top));
   return {manual:v===manual,id:s.id,playing:!v.paused,area,width:Math.round(r.width),height:Math.round(r.height),host:location.hostname,name:s.name,delay:s.delay,fontScale:s.fontScale??1,visible:!!s.on,count:s.cues?.length,time:v.currentTime,next:s.cues?.find(c=>c[1]+s.delay>v.currentTime)?.[0]};
 }
 if(window===window.top&&(states.has(manual)||id==='manual')){
   videos.unshift(manual);
   if(!states.has(manual))states.set(manual,{id:'manual',delay:0,fontScale:1});
 }
 if(!id)return {items:videos.map(info),embedded};
 let curV=videos.find(x=>states.get(x)?.id===id);
 if(!curV)return null;
 const s=states.get(curV);
 function fillTrack(track,cues,delay){
   if(!track)return;
   for(const [a,b,t] of cues){
     const st=Math.max(0,a+delay),en=b+delay;
     if(en>st){try{track.addCue(new VTTCue(st,en,t))}catch{}}
   }
 }
 function syncCueStyle(){
   let st=document.querySelector('style[data-sublayer-cue]');
   const scale=Math.max(0.5,Math.min(2.5,Number(s.fontScale)||1));
   if(scale===1){st?.remove();return}
   if(!st){st=document.createElement('style');st.setAttribute('data-sublayer-cue','');(document.head||document.documentElement).append(st)}
   st.textContent=`video::cue{font-size:${Math.round(scale*100)}% !important;}`;
 }
 function cleanup(){
   s.stop?.();
   document.querySelector('style[data-sublayer-cue]')?.remove();
   if(s.track){
     s.track.mode='hidden';
     const list=s.track.cues;
     while(list?.length)s.track.removeCue(list[list.length-1]);
     s.track.mode='disabled';
   }
 }
 if(action==='clear'){
   cleanup();states.delete(curV);if(curV===manual)return {removed:true};return {...info(curV),name:null,count:0};
 }
 if(action==='load'||action==='delay'){
   cleanup();
   if(action==='load'){
     s.name=data.name;s.cues=data.cues.sort((a,b)=>a[0]-b[0]);s.delay=0;s.on=true;
     if(data.fontScale!=null)s.fontScale=Math.max(0.5,Math.min(2.5,Number(data.fontScale)||1));
   }else s.delay=data;
   if(curV===manual){
     if(action==='load'){
       let best=0;manual.surface=null;
       for(const el of surfaces){
         const r=el.getBoundingClientRect();
         const score=Math.max(0,Math.min(innerWidth,r.right)-Math.max(0,r.left))*Math.max(0,Math.min(innerHeight,r.bottom)-Math.max(0,r.top));
         if(score>best){manual.surface=el;best=score}
       }
       manual.seek(data.start||0);
     }
   }else{
     s.track ||= curV.addTextTrack('subtitles','SubLayer');
     s.track.mode='hidden';
   }
   let maxEnd=0;
   const ends=s.cues.map(([a,b])=>maxEnd=Math.max(maxEnd,b));
   fillTrack(s.track,s.cues,s.delay);
   syncCueStyle();
   const box=document.createElement('div');
   box.setAttribute('data-sublayer','');
   const label=box.attachShadow({mode:'open'}).appendChild(document.createElement('span'));
   label.style.cssText='white-space:pre-line;box-decoration-break:clone;-webkit-box-decoration-break:clone;background:rgba(0,0,0,.82);color:white;padding:.07em .32em;border-radius:.16em;text-shadow:0 1px 3px black;overflow-wrap:anywhere';
   let timer,preview=0;
   function findReplacementVideo(){
     const cands=[];
     (function scanDom(root){
       for(const e of root.querySelectorAll('*')){
         if(e instanceof HTMLVideoElement&&e.isConnected)cands.push(e);
         let sh=e.shadowRoot;if(!sh&&e instanceof HTMLElement){try{sh=chrome.dom?.openOrClosedShadowRoot?.(e)}catch{}}
         if(sh)scanDom(sh);
       }
     })(document);
     let best=null,bestScore=-1;
     for(const el of cands){
       const r=el.getBoundingClientRect();
       const area=Math.max(0,Math.min(innerWidth,r.right)-Math.max(0,r.left))*Math.max(0,Math.min(innerHeight,r.bottom)-Math.max(0,r.top));
       const score=(!el.paused?1e9:0)+area;
       if(score>bestScore){bestScore=score;best=el}
     }
     return best;
   }
   function bindVideoEvents(el){
     if(el===manual)return;
     el.addEventListener('timeupdate',draw);
     el.addEventListener('seeked',draw);
   }
   function unbindVideoEvents(el){
     if(el===manual)return;
     el.removeEventListener('timeupdate',draw);
     el.removeEventListener('seeked',draw);
   }
   function draw(){
     if(curV!==manual&&!curV.isConnected){
       const nextV=findReplacementVideo();
       if(nextV&&nextV!==curV){
         unbindVideoEvents(curV);
         states.delete(curV);
         curV=nextV;
         states.set(curV,s);
         s.track=curV.addTextTrack('subtitles','SubLayer');
         s.track.mode='hidden';
         fillTrack(s.track,s.cues,s.delay);
         bindVideoEvents(curV);
       }else{box.remove();return}
     }
     const fs=document.fullscreenElement;
     const native=fs===curV||document.pictureInPictureElement===curV;
     const mode=native&&s.on?'showing':'hidden';
     if(s.track){
       if(s.track.mode!==mode)s.track.mode=mode;
       if(native&&s.track.cues&&s.track.cues.length===0&&s.cues.length>0)fillTrack(s.track,s.cues,s.delay);
     }
     const t=curV.currentTime-s.delay;
     if(!Number.isFinite(t)){box.remove();return}
     let lo=0,hi=ends.length;
     while(lo<hi){const m=(lo+hi)>>1;if(ends[m]<=t)lo=m+1;else hi=m}
     const lines=[];
     for(let i=lo;i<s.cues.length&&s.cues[i][0]<=t;i++)if(s.cues[i][1]>t)lines.push(s.cues[i][2]);
     const text=(lines.join('\n')||(Date.now()<preview?'SubLayer ✓':'')).replace(/<\/?(?:b|i|u|c|v|lang|ruby|rt)(?:[ .][^>]*)?>/gi,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');
     const r=curV.getBoundingClientRect();
     if(native||!s.on||!text||!r.width||!r.height){box.remove();return}
     const target=(fs&&!/^(IFRAME|VIDEO|CANVAS)$/.test(fs.tagName))?fs:document.documentElement;
     if(box.parentNode!==target)target.append(box);
     if(label.textContent!==text)label.textContent=text;
     const scale=Math.max(0.5,Math.min(2.5,Number(s.fontScale)||1));
     const base=Math.max(15,Math.min(54,r.width*.04,r.height*.068));
     const size=Math.max(12,Math.min(120,base*scale));
     const left=Math.max(0,r.left+r.width*.05);
     const top=Math.max(16,Math.min(innerHeight-8,r.top+r.height*.87));
     box.style.cssText='all:initial!important;display:block!important;position:fixed!important;pointer-events:none!important;z-index:2147483647!important;text-align:center!important;left:'+left+'px!important;top:'+top+'px!important;transform:translateY(-100%)!important;width:'+r.width*.9+'px!important;font:600 '+size+'px/1.42 "Segoe UI",sans-serif!important;';
   }
   s.draw=draw;s.preview=()=>{preview=Date.now()+2400;draw()};
   bindVideoEvents(curV);
   timer=setInterval(draw,80);
   document.addEventListener('fullscreenchange',draw);
   s.stop=()=>{clearInterval(timer);unbindVideoEvents(curV);document.removeEventListener('fullscreenchange',draw);box.remove()};
   if(action==='load')s.preview();else draw();
 }else if(action==='toggle'){s.on=!s.on;s.draw()}
 else if(action==='preview'){s.on=true;s.preview()}
 else if(action==='size'){s.fontScale=Math.max(0.5,Math.min(2.5,Number(data)||1));syncCueStyle();s.draw()}
 else if(action==='seek'){manual.seek(data);s.on=true;s.preview()}
 else if(action==='pause'){manual.seek(manual.currentTime,!manual.paused);s.draw()}
 return info(curV);
}

const $=id=>document.getElementById(id);
const origins=['http://*/*','https://*/*'];
let allowed=false,embedded=false;
let tabId,list=[],busy=false,pending=null,key;
let apiKeys={wyzie:'',opensubtitles:''};
let fontScale=1;
const current=()=>list[+$('videos').value];
function paint(){
 const s=current();
 $('videos').hidden=!list.length;
 $('drop').disabled=busy;
 $('searchQuery').disabled=$('searchBtn').disabled=$('provider').disabled=$('lang').disabled=$('apiKey').disabled=busy;
 $('apiKeyRow').hidden=$('provider').value==='subtitlecat';
 $('pending').hidden=!pending;
 $('apply').disabled=busy;
 $('preview').hidden=!s?.name;
 $('preview').disabled=busy;
 $('apply').textContent=!s&&embedded&&!allowed?'Allow all sites & apply':s?'Apply to video':'Find video & apply';
 $('fallback').hidden=!pending&&!s?.manual;
 $('pause').hidden=!s?.manual||!!pending;
 $('pause').textContent=s?.playing?'Pause':'Resume';
 $('start').textContent=s?.manual&&!pending?'Sync now':'Start overlay';
 $('start').disabled=$('pause').disabled=busy;
 $('help').open=!s&&!!pending&&!allowed;
 $('discard').disabled=busy;
 for(const id of ['minus','plus','offset','toggle','clear'])$(id).disabled=busy||!s?.name;
 $('videos').disabled=$('refresh').disabled=$('access').disabled=busy;
 $('name').textContent=pending?.name||s?.name||'Choose subtitle file';
 $('offset').value=s?.delay||0;
 $('sizeInput').value=Math.round((s?.fontScale??fontScale)*100);
 $('sizeDown').disabled=$('sizeUp').disabled=$('sizeInput').disabled=busy;
 $('toggle').textContent=s?.visible?'Hide':'Show';
 $('status').textContent=pending?(s?'File ready. Select the video and click Apply.':'File ready. Use automatic detection or start the manual overlay below.'):!s?'No video found. Search online or choose a file.':s.name?(s.visible?'Applied':'Hidden')+' · '+s.count+' cues'+(s.next==null?' · No cues left':s.next+s.delay>s.time?' · Next in '+Math.ceil(s.next+s.delay-s.time)+'s':' · Caption at current time'):'Video found. Search online or choose a matching subtitle file.';
}
async function scan(){
 if(busy)return;
 busy=true;paint();
 const old=current();
 list=[];$('videos').replaceChildren();
 let error;
 try{
 const [tab]=await chrome.tabs.query({active:true,currentWindow:true});tabId=tab.id;
 key='queued-'+tabId;
 pending=pending||(await chrome.storage.session.get(key))[key]||null;
 const access=allowed=await chrome.permissions.contains({origins});
 $('access').textContent=access?'Revoke extra access':'Enable embedded players';
 const inject=target=>chrome.scripting.executeScript({target,func:player,args:[null]});
 let results=await inject({tabId,allFrames:true}).catch(()=>inject({tabId}));
 embedded=results.some(r=>r.result?.embedded);
 if(!results.some(r=>r.result?.items?.length)&&allowed){
   for(const ms of [250,500,850]){
     await new Promise(resolve=>setTimeout(resolve,ms));
     results=await inject({tabId,allFrames:true}).catch(()=>inject({tabId}));
     if(results.some(r=>r.result?.items?.length))break;
   }
 }
 
 for(const {frameId,result} of results)for(const s of result?.items||[])list.push({...s,frameId});
 list.sort((a,b)=>Number(b.manual)-Number(a.manual)||Number(b.area>0)-Number(a.area>0)||Number(b.playing)-Number(a.playing)||b.area-a.area);
 list.forEach((s,i)=>$('videos').add(new Option((i+1)+'. '+(s.manual?'Manual · ':'')+(s.playing?'Playing':'Paused')+' · '+s.width+'×'+s.height+' · '+s.host,i)));
 const index=list.findIndex(v=>v.id===old?.id);
 if(index>=0)$('videos').selectedIndex=index;
 }catch(e){error='Page unavailable. Open a normal video page in this tab, then rescan.'}
 busy=false;paint();
 if(error)$('status').textContent=(pending?'File ready. ':'')+error;
}
async function forget(){
 pending=null;
 if(key)await chrome.storage.session.remove(key);
}
async function loadSubtitleText(name,rawText){
 if(rawText.length>10*1024*1024)throw Error('Subtitle exceeds 10 MB.');
 const data={name,cues:parseSubs(rawText),fontScale};
 pending=data;
 let saved=false;
 if(key){
 await chrome.storage.session.remove(key);
 try{await chrome.storage.session.set({[key]:data});saved=true}catch{}
 }
 busy=false;paint();
 if(current()&&list.length===1&&!current().manual&&(!embedded||allowed||current().area>40000))await run('load',data);
 else{
 await scan();
 if(!saved)$('status').textContent='Subtitle ready for this popup only. Keep it open and rescan.';
 }
}
async function choose(file){
 if(!file||busy)return;
 busy=true;paint();
 try{
 if(file.size>10*1024*1024)throw Error('Choose a file under 10 MB.');
 await loadSubtitleText(file.name,await file.text());
 }catch(e){busy=false;paint();$('status').textContent=e.message}
}
async function fetchAndLoad(name,loader){
 if(busy)return;
 busy=true;paint();
 $('status').textContent='Loading subtitle…';
 try{
 const raw=await loader();
 $('results').hidden=true;
 await loadSubtitleText(name,raw);
 }catch(e){busy=false;paint();$('status').textContent=e.message}
}
function saveSettings(){
 chrome.storage?.local?.set?.({
  subProvider:$('provider').value,
  subLang:$('lang').value,
  subApiKeys:apiKeys,
  subFontScale:fontScale
 }).catch?.(()=>{});
}
async function loadSettings(){
 try{
  const saved=await chrome.storage?.local?.get?.(['subProvider','subLang','subApiKeys','subFontScale']);
  if(saved?.subProvider)$('provider').value=saved.subProvider;
  if(saved?.subLang)$('lang').value=saved.subLang;
  if(saved?.subApiKeys)apiKeys={...apiKeys,...saved.subApiKeys};
  if(saved?.subFontScale!=null)fontScale=Math.max(0.5,Math.min(2.5,Number(saved.subFontScale)||1));
  $('apiKey').value=apiKeys[$('provider').value]||'';
  paint();
 }catch{}
}
function renderResults(items){
 const box=$('results');
 box.replaceChildren();
 if(!items.length){box.hidden=true;$('status').textContent='No matching subtitles found.';return}
 box.hidden=false;
 for(const item of items){
  const card=document.createElement('button');
  card.type='button';
  card.className='sub-item';
  const t=document.createElement('span');t.className='sub-title';t.textContent=item.title;
  const m=document.createElement('span');m.className='sub-meta';m.textContent=item.meta||'';
  card.append(t,m);
  card.onclick=()=>selectResult(item,card);
  box.append(card);
 }
 $('status').textContent=`Found ${items.length} subtitle${items.length===1?'':'s'}. Click one to load.`;
}
async function selectResult(item,card){
 if(busy)return;
 if(item.provider==='wyzie'){
  return fetchAndLoad(item.fileName||item.title,()=>SubProviders.fetchText(item.srtUrl));
 }
 if(item.provider==='opensubtitles'){
  return fetchAndLoad(item.fileName||item.title,()=>SubProviders.downloadOpenSubtitle(item.fileId,apiKeys.opensubtitles));
 }
 busy=true;paint();
 $('status').textContent='Checking available languages…';
 try{
  const options=await SubProviders.inspectSubtitleCat(item.detailUrl);
  if(!options.length)throw Error('No downloadable SRT found on this SubtitleCat entry.');
  const wanted=$('lang').value;
  let pick=null;
  if(wanted==='all')pick=options.find(o=>o.lang==='en')||options.find(o=>o.lang==='orig')||options[0];
  else if(wanted==='orig')pick=options.find(o=>o.lang==='orig')||options[0];
  else pick=options.find(o=>o.lang.toLowerCase()===wanted.toLowerCase())||null;
  if(pick){
   busy=false;
   return fetchAndLoad(`${item.title} (${pick.label})`,()=>SubProviders.fetchText(pick.srtUrl));
  }
  busy=false;paint();
  let pills=card.querySelector('.lang-pills');
  if(!pills){
   pills=document.createElement('div');
   pills.className='lang-pills';
   for(const opt of options.slice(0,12)){
    const b=document.createElement('button');
    b.type='button';b.className='lang-pill';b.textContent=opt.label;
    b.onclick=e=>{e.stopPropagation();fetchAndLoad(`${item.title} (${opt.label})`,()=>SubProviders.fetchText(opt.srtUrl))};
    pills.append(b);
   }
   card.append(pills);
  }
  $('status').textContent=`"${$('lang').selectedOptions[0].textContent}" isn't pre-ready here. Pick an available language below.`;
 }catch(e){busy=false;paint();$('status').textContent=e.message}
}
async function runSearch(){
 if(busy)return;
 const provider=$('provider').value;
 const query=$('searchQuery').value;
 const lang=$('lang').value;
 const keyVal=apiKeys[provider]||'';
 busy=true;paint();
 $('status').textContent='Searching subtitles…';
 try{
  const items=await SubProviders.search(provider,query,lang,keyVal);
  busy=false;paint();
  renderResults(items);
 }catch(e){busy=false;paint();$('status').textContent=e.message}
}
async function run(action,data){
 if(busy||!current())return;
 const s=current();busy=true;paint();
 try{
 const [{result}]=await chrome.scripting.executeScript({target:{tabId,frameIds:[s.frameId]},func:player,args:[s.id,action,data??null]});
 if(!result)throw Error('Video changed. Click Rescan and Apply again.');
 if(result.removed){busy=false;await scan();return}
 if(action==='load')await forget();Object.assign(s,result);busy=false;paint();
 }catch(e){busy=false;paint();$('status').textContent=e.message}
}
$('videos').onchange=paint;
$('refresh').onclick=scan;
$('drop').onclick=()=>$('file').click();
$('preview').onclick=()=>run('preview');
$('apply').onclick=async()=>{
 if(!pending||busy)return;
 const old=current();
 if(!old&&embedded&&!allowed){
   try{
     if(!await chrome.permissions.request({origins})){
       $('status').textContent='Access declined. Enter video time and use Start overlay.';return;
     }
   }catch(e){$('status').textContent='Access unavailable. Use Start overlay below.';return}
 }
 await scan();
 if(!current()){
   $('help').open=true;
   $('status').textContent=allowed?'No automatic clock available. Enter the video time and click Start overlay.':'No video found. Use Start overlay below or enable embedded players.';
   return;
 }
 if(list.length>1&&(!old||old.id!==current().id)){
   $('status').textContent='Multiple players found. Choose the video above and click Apply.';
   return;
 }
 await run('load',{...pending,fontScale});
};
$('start').onclick=async()=>{
 if(busy)return;
 const a=$('clock').value.trim().split(':');
 if(a.length>3||a.some((v,i)=>!/^\d+$/.test(v)||(i&&+v>=60))){
   $('status').textContent='Enter mm:ss or hh:mm:ss, for example 12:35.';return;
 }
 const seconds=a.reduce((total,n)=>total*60+Number(n),0);
 if(!pending&&current()?.manual)return run('seek',seconds);
 if(!pending)return;
 let i=list.findIndex(s=>s.manual);
 if(i<0)i=list.push({id:'manual',manual:true,frameId:0,delay:0})-1;
 if(!$('videos').options[i])$('videos').add(new Option('Manual overlay',i));
 $('videos').selectedIndex=i;
 await run('load',{...pending,start:seconds,fontScale});
 if(pending){const msg=$('status').textContent;await scan();$('status').textContent=msg}
};
$('pause').onclick=()=>run('pause');
$('discard').onclick=async()=>{await forget();paint()};
$('file').onchange=e=>{const f=e.target.files[0];if(f)choose(f);e.target.value=''};
$('drop').ondragover=e=>e.preventDefault();
$('drop').ondrop=e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f)choose(f)};
$('toggle').onclick=()=>run('toggle');
$('clear').onclick=()=>run('clear');
$('minus').onclick=()=>run('delay',+(current().delay-.5).toFixed(3));
$('plus').onclick=()=>run('delay',+(current().delay+.5).toFixed(3));
$('offset').onchange=e=>run('delay',Number(e.target.value)||0);
async function setSizePercent(pct){
 const clamped=Math.max(50,Math.min(250,Math.round(Number(pct)||100)));
 fontScale=+(clamped/100).toFixed(2);
 $('sizeInput').value=clamped;
 if(pending)pending.fontScale=fontScale;
 saveSettings();
 if(current()?.name)await run('size',fontScale);
}
$('sizeDown').onclick=()=>setSizePercent((Number($('sizeInput').value)||100)-10);
$('sizeUp').onclick=()=>setSizePercent((Number($('sizeInput').value)||100)+10);
$('sizeInput').onchange=e=>setSizePercent(e.target.value);
$('access').onclick=async()=>{
 if($('access').textContent.startsWith('Revoke'))await chrome.permissions.remove({origins});
 else {
 const granted=await chrome.permissions.request({origins});
 if(!granted){$('status').textContent='Embedded player access was not granted. Your file is still selected.';return}
 }
 await scan();
 if(allowed&&pending&&list.length===1&&!current().manual)await run('load',pending);
};
$('searchBtn').onclick=runSearch;
$('searchQuery').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();runSearch()}};
$('provider').onchange=()=>{
 $('apiKey').value=apiKeys[$('provider').value]||'';
 $('results').hidden=true;
 $('results').replaceChildren();
 saveSettings();paint();
};
$('lang').onchange=()=>{saveSettings();paint()};
$('apiKey').oninput=e=>{
 apiKeys[$('provider').value]=e.target.value.trim();
 saveSettings();
};
paint();loadSettings();scan();
