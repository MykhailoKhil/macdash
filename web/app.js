(function(){
"use strict";
var wtext="",T=(location.search.match(/[?&]t=([^&]+)/)||[])[1]||"", S=null, busy=false, dim=false, cur=0, vol=0, hist=[], NS="http://www.w3.org/2000/svg";
var pager=document.getElementById("pager"),pages=[],names=["p-clock","p-stats","p-claude","p-controls","p-procs"];
names.forEach(function(n){pages.push(document.getElementById(n))});
var tabs=document.getElementById("tabs").getElementsByTagName("button"),dots=document.getElementById("dots").getElementsByTagName("i");
function $(i){return document.getElementById(i)}
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function sv(tag,attrs){var e=document.createElementNS(NS,tag);for(var k in attrs)e.setAttribute(k,attrs[k]);return e}
function clear(n){while(n.firstChild)n.removeChild(n.firstChild)}
function api(method,path,body,cb){
 var x=new XMLHttpRequest();x.open(method,path);x.timeout=8000;
 x.setRequestHeader("X-Token",T);x.setRequestHeader("X-Client","panel");
 if(method==="POST"){x.setRequestHeader("Content-Type","application/json");x.setRequestHeader("X-Requested-With","macdash")}
 x.onload=function(){var j=null;try{j=JSON.parse(x.responseText)}catch(e){}cb&&cb(x.status,j)};
 x.onerror=x.ontimeout=function(){cb&&cb(0,null)};x.send(body?JSON.stringify(body):null)}
function col(v){return v>85?"#ff453a":v>60?"#ffd60a":"#30d158"}
function fmtB(b){return b>1048576?(b/1048576).toFixed(1)+" MB/s":(b/1024).toFixed(0)+" KB/s"}
function up(s){var d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);return d?d+"d "+h+"h":h+"h "+m+"m"}
function ago(t){var s=Math.max(0,Math.floor(Date.now()/1000-t));return s<60?s+"s ago":s<3600?Math.floor(s/60)+"m ago":Math.floor(s/3600)+"h ago"}
function btn(label,cls,fn){var b=el("button","btn "+(cls||""),label);b.onclick=fn;return b}
function card(title){var c=el("div","card");if(title)c.appendChild(el("div","t",title));return c}

function ring(pct,label,sub){
 var c=el("div","card ringbox"),r=46,C=2*Math.PI*r,s=sv("svg",{viewBox:"0 0 120 120"});
 s.appendChild(sv("circle",{cx:60,cy:60,r:r,fill:"none",stroke:"#2c2c2e","stroke-width":11}));
 s.appendChild(sv("circle",{cx:60,cy:60,r:r,fill:"none",stroke:col(pct),"stroke-width":11,"stroke-linecap":"round",
  "stroke-dasharray":(C*Math.min(pct,100)/100).toFixed(1)+" "+C.toFixed(1),transform:"rotate(-90 60 60)"}));
 var t=sv("text",{x:60,y:68,"text-anchor":"middle","class":"n","font-size":26});t.textContent=Math.round(pct)+"%";s.appendChild(t);
 c.appendChild(s);c.appendChild(el("div","t",label));c.appendChild(el("div","small",sub));return c}
function spark(){
 var s=sv("svg",{viewBox:"0 0 200 50","class":"spark",preserveAspectRatio:"none"});
 var pts=hist.map(function(v,i){return (i*(200/59)).toFixed(1)+","+(48-v*0.46).toFixed(1)}).join(" ");
 s.appendChild(sv("polyline",{points:"0,49 "+pts+" 200,49",fill:"rgba(10,132,255,.18)",stroke:"none"}));
 s.appendChild(sv("polyline",{points:pts,fill:"none",stroke:"#0a84ff","stroke-width":1.6,"stroke-linejoin":"round"}));return s}

function renderStats(v){
 var g=el("div","grid2");g.appendChild(ring(S.cpu,"CPU",S.cores.length+" cores"));
 g.appendChild(ring(S.mem,"Memory",S.mem_used+" / "+S.mem_total+" GB"));v.appendChild(g);
 var c=card("CPU history · 1 min");c.appendChild(spark());var cores=el("div","cores");cores.style.marginTop="8px";
 S.cores.forEach(function(x){var b=el("b");b.style.height=Math.max(x,3)+"%";cores.appendChild(b)});c.appendChild(cores);v.appendChild(c);
 var n=el("div","grid2"),d=card("Download");d.appendChild(el("div","val",fmtB(S.down)));
 var u=card("Upload");u.appendChild(el("div","val",fmtB(S.up)));n.appendChild(d);n.appendChild(u);v.appendChild(n);
 var m=el("div","grid2"),a=card("Disk");a.appendChild(el("div","val",S.disk+"%"));a.appendChild(el("div","small","Load "+S.load[0]+" · up "+up(S.uptime)));
 var b=card(S.battery?"Battery":"Power");b.appendChild(el("div","val",S.battery?S.battery.pct+"%"+(S.battery.plugged?" ⚡":""):"AC"));
 b.appendChild(el("div","small",S.battery?(S.battery.plugged?"Charging / plugged in":"On battery"):"Desktop Mac"));m.appendChild(a);m.appendChild(b);v.appendChild(m)}

function renderClaude(v){
 var c=S.claude,a=card("Sessions");
 if(!c.sessions.length)a.appendChild(el("div","muted","No Claude Code activity yet. Install the hooks (README)."));
 c.sessions.forEach(function(s){var it=el("div","item"),l=el("div","l");l.appendChild(el("div","",s.dir));
  l.appendChild(el("div","small",(s.state==="waiting"?"⏳ waiting for you":s.state==="done"?"✓ finished":"• needs input")+" · "+ago(s.t)));it.appendChild(l);a.appendChild(it)});v.appendChild(a);
 var e=card("Notices");if(!c.events.length)e.appendChild(el("div","muted","Nothing new."));
 c.events.slice().reverse().forEach(function(x){var it=el("div","item"),l=el("div","l");l.appendChild(el("div","",x.title));l.appendChild(el("div","small",x.msg));
  it.appendChild(l);it.appendChild(btn("Clear","sm",function(){api("POST","/api/dismiss",{id:x.id},poll)}));e.appendChild(it)});
 if(c.events.length>1)e.appendChild(btn("Clear all","sm",function(){api("POST","/api/dismiss",{id:"all"},poll)}));v.appendChild(e)}

function renderControls(v){
 if(!S.mac){v.appendChild(el("div","muted","Controls need macOS."));return}
 var c=card("Volume"+(S.volume&&S.volume.muted?" · muted":""));
 var r=document.createElement("input");r.type="range";r.min=0;r.max=100;r.value=S.volume?S.volume.level:50;
 r.onchange=function(){vol=Date.now();api("POST","/api/control",{action:"volume",value:+r.value})};r.oninput=function(){vol=Date.now()};
 c.appendChild(r);c.appendChild(btn(S.volume&&S.volume.muted?"Unmute":"Mute","",function(){api("POST","/api/control",{action:"mute"},poll)}));v.appendChild(c);
 var y=card("Now playing · YouTube, Chrome, any app"),yr=el("div","btnrow");
 [["⏮","key_previous"],["▶ / ⏸","key_playpause"],["⏭","key_next"]].forEach(function(p){yr.appendChild(btn(p[0],p[1]==="key_playpause"?"blue":"",function(){api("POST","/api/control",{action:p[1]},function(st,j){if(!j||!j.ok)alert("Media key failed: "+(j&&j.msg||st)+"\nIf nothing happens, allow Accessibility for MacDash's Python (see README).")})}))});y.appendChild(yr);v.appendChild(y);
 var m=card("Spotify / Music app only"),row=el("div","btnrow");
 [["⏮","previous"],["⏯","playpause"],["⏭","next"]].forEach(function(p){row.appendChild(btn(p[0],"",function(){api("POST","/api/control",{action:p[1]})}))});m.appendChild(row);v.appendChild(m);
 var d=card("Display"),dr=el("div","btnrow");
 dr.appendChild(btn("Sleep Mac display","",function(){if(confirm("Sleep the Mac display?"))api("POST","/api/control",{action:"sleep_display"})}));
 dr.appendChild(btn(dim?"Undim phone":"Dim phone","",function(){dim=!dim;$("dim").style.opacity=dim?0.9:0;renderAll()}));d.appendChild(dr);v.appendChild(d);
 var s=card("Shortcuts");if(!S.shortcuts.length)s.appendChild(el("div","muted","None. Add some in ~/.config/macdash/config.json on the Mac."));
 S.shortcuts.forEach(function(x){s.appendChild(btn(x.label,"",function(){api("POST","/api/shortcut",{id:x.id},function(st,j){alert(j&&j.ok?"Done":"Failed: "+(j&&j.msg||st))})}))});v.appendChild(s);
 var w=card("Home Screen widget");w.appendChild(el("div","small","Needs the free Scriptable app. Tap Show, then Copy, then in Scriptable: + > paste > name it MacDash."));
 var row=el("div","btnrow");row.style.marginTop="10px";
 row.appendChild(btn(wtext?"Hide script":"Show widget script","blue",function(){
  if(wtext){wtext="";renderAll();return}
  api("GET","/api/widget",null,function(st,j){
   if(!j||!j.script){alert("Could not load the script (status "+st+"). Restart MacDash on the Mac to get the latest version.");return}
   wtext=j.script.replace("__BASE__",location.protocol+"//"+location.host).replace("__TOKEN__",T);renderAll()})}));
 if(wtext)row.appendChild(btn("Copy","",function(){var ta=document.getElementById("wta");ta.focus();ta.select();ta.setSelectionRange(0,99999);var ok=false;try{ok=document.execCommand("copy")}catch(e){}alert(ok?"Copied. Open Scriptable and paste.":"Select all text in the box, then tap Copy in the iOS menu.")}));
 w.appendChild(row);
 if(wtext){var ta=document.createElement("textarea");ta.id="wta";ta.readOnly=true;ta.value=wtext;ta.style.marginTop="8px";w.appendChild(ta)}
 v.appendChild(w)}

function renderProcs(v){
 var c=card("Top processes");if(!S.procs)c.appendChild(el("div","muted","Loading…"));
 (S.procs||[]).forEach(function(p){var it=el("div","item"),l=el("div","l");l.appendChild(el("div","",p.name));
  l.appendChild(el("div","small",p.cpu+"% CPU · "+p.mem+"% RAM · pid "+p.pid));it.appendChild(l);
  it.appendChild(btn("Quit","red sm",function(){if(confirm("Quit "+p.name+"?"))api("POST","/api/kill",{pid:p.pid},function(st,j){if(!j||!j.ok)alert("Could not quit: "+(j&&j.error||st));poll()})}));c.appendChild(it)});v.appendChild(c)}

function renderApprovals(){
 var box=$("approvals");clear(box);var a=S.claude.approvals;
 a.forEach(function(x){
  var d=el("div","ap"+(x.risky?" risky":""));d.appendChild(el("h3","","Claude wants to use "+x.tool+(x.risky?"  ⚠ risky":"")+" · "+x.dir));
  d.appendChild(el("pre","",x.detail));var b=el("div","btns");
  [["Allow","b-allow","allow"],["Deny","b-deny","deny"],["On Mac","b-local","local"]].forEach(function(o){
   var bt=el("button",o[1],o[0]);bt.onclick=function(){bt.disabled=true;api("POST","/api/answer",{id:x.id,decision:o[2]},poll)};b.appendChild(bt)});
  d.appendChild(b);box.appendChild(d)});
 var n=a.length,bd=$("badge");bd.style.display=n?"block":"none";bd.textContent=n;
 document.title=n?"("+n+") MacDash":"MacDash"}

function fill(i,fn){var p=pages[i],top=p.scrollTop;clear(p);fn(p);p.scrollTop=top}
function renderAll(){
 if(!S)return;$("host").textContent=S.host;renderApprovals();
 clockMeta();fill(1,renderStats);fill(2,renderClaude);
 var ae=document.activeElement;if(!(Date.now()-vol<3500)&&!(ae&&ae.id==="wta"))fill(3,renderControls);
 fill(4,renderProcs)}
function poll(){
 if(busy||document.hidden)return;busy=true;
 api("GET","/api/state"+(cur===4?"?procs=1":""),null,function(st,j){busy=false;var c=$("conn");
  if(st===200&&j){S=j;hist.push(j.cpu);if(hist.length>60)hist.shift();while(hist.length<60)hist.unshift(0);
   c.textContent="● live";c.className="ok";renderAll()}
  else{c.textContent=st===401?"● bad token":st===403?"● blocked":"● offline";c.className="bad"}})}


var ck={};
function buildClock(){
 var p=pages[0],w=el("div","clockwrap");ck.time=el("div","ck-time");ck.date=el("div","ck-date");
 var sec=el("div","ck-sec");ck.sec=el("i");sec.appendChild(ck.sec);
 ck.meta=el("div","ck-meta");w.appendChild(ck.time);w.appendChild(ck.date);w.appendChild(sec);w.appendChild(ck.meta);
 w.onclick=function(){dim=!dim;$("dim").style.opacity=dim?0.9:0};p.appendChild(w);tickClock()}
function tickClock(){
 var d=new Date(),h=d.getHours(),m=d.getMinutes(),s=d.getSeconds(),h12=false;
 try{h12=!!Intl.DateTimeFormat([], {hour:"numeric"}).resolvedOptions().hour12}catch(e){}
 var suffix=h12?(h>=12?"PM":"AM"):"";if(h12)h=h%12||12;
 clear(ck.time);ck.time.appendChild(document.createTextNode((h12?String(h):("0"+h).slice(-2))));
 var c=el("span","ck-colon"+(s%2?" off":""),":");ck.time.appendChild(c);ck.time.appendChild(document.createTextNode(("0"+m).slice(-2)));
 if(suffix)ck.time.appendChild(el("small","",suffix));
 var ds="";try{ds=d.toLocaleDateString([], {weekday:"long",day:"numeric",month:"long"})}catch(e){ds=d.toDateString()}
 if(ck.date.textContent!==ds)ck.date.textContent=ds;ck.sec.style.width=((s+1)/60*100)+"%"}
function pill(html,cls){var p=el("div","ck-pill"+(cls?" "+cls:""));html.forEach(function(x){p.appendChild(typeof x==="string"?document.createTextNode(x):x)});return p}
function clockMeta(){
 if(!S||!ck.meta)return;clear(ck.meta);
 ck.meta.appendChild(pill(["CPU ",el("b","",Math.round(S.cpu)+"%")]));
 ck.meta.appendChild(pill(["RAM ",el("b","",Math.round(S.mem)+"%")]));
 var n=S.claude.approvals.length;
 if(n)ck.meta.appendChild(pill(["⏳ "+n+" waiting"],"warn"));
 else if(S.battery)ck.meta.appendChild(pill([S.battery.plugged?"⚡ ":"",el("b","",S.battery.pct+"%")]))}
function setCur(i){if(i===cur)return;cur=i;for(var k=0;k<5;k++){tabs[k].className=k===i?"on":"";dots[k].className=k===i?"on":""}if(i===4)poll()}
var raf=0;pager.addEventListener("scroll",function(){if(raf)return;raf=requestAnimationFrame(function(){raf=0;setCur(Math.round(pager.scrollLeft/pager.clientWidth))})});
for(var i=0;i<5;i++)(function(k){tabs[k].onclick=function(){var x=k*pager.clientWidth;
 if(pager.scrollTo)try{pager.scrollTo({left:x,behavior:"smooth"})}catch(e){pager.scrollLeft=x}else pager.scrollLeft=x;setCur(k)}})(i);
window.addEventListener("resize",function(){pager.scrollLeft=cur*pager.clientWidth});
function tick(){$("clock").textContent=new Date().toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"})}
var lock=null;function wake(){try{if(navigator.wakeLock&&!document.hidden)navigator.wakeLock.request("screen").then(function(l){lock=l}).catch(function(){})}catch(e){}}
document.addEventListener("visibilitychange",function(){if(!document.hidden){wake();poll()}});
tick();buildClock();setInterval(tickClock,1000);setInterval(tick,10000);wake();poll();setInterval(poll,1500);
})();
