// GPS, brújula, ruta, voz y modo de navegación.
const CFG=Object.assign({icono:'flecha',color:'#2b9dff',voz:true,estilo:'clasica',vozNombre:'',km:true,limite:0,tema:'auto',brujula:true,tres:true,auto:false},JSON.parse(localStorage.getItem('ajustes')||'{}'));
const saveCfg=()=>{try{localStorage.setItem('ajustes',JSON.stringify(CFG))}catch{}};
let graph=null,mode='car',me=null,acc=0,A=null,B=null,trip=null,shownPos=null;
let speed=0,course=0,compass=null,last=null,ref=null,off=0,follow=0,watch=null; // follow: 0 libre, 1 centrado, 2 cámara 3D
const nav={on:false,sim:false,free:false,lock:false,done:0,notice:1000,t0:0,d0:0,arrived:false,said:{}};
const km=m=>m<1000?Math.max(0,Math.round(m/10)*10)+' m':(m/1000).toFixed(m<1e5?1:0).replace('.',',')+' km';
const mins=s=>{const m=Math.max(1,Math.round(s/60));return m<60?m+' min':Math.floor(m/60)+' h '+(m%60?m%60+' min':'')};
const clock=s=>new Date(Date.now()+s*1000).toLocaleTimeString('es-CO',{hour:'numeric',minute:'2-digit'});

// ---------- voz ----------
let voices=[];
const loadVoices=()=>{voices=(window.speechSynthesis?.getVoices()||[]).filter(v=>/^es/i.test(v.lang))};
loadVoices();if(window.speechSynthesis)speechSynthesis.onvoiceschanged=loadVoices;
function voice(){const r=v=>['es-CO','es-MX','es-US','es-419'].indexOf(v.lang.replace('_','-'));return voices.find(v=>v.name===CFG.vozNombre)||[...voices].sort((a,b)=>(r(b)>=0)-(r(a)>=0)||b.localService-a.localService)[0]}
function say(t,now){
  window.__said?.push(t);
  if(!CFG.voz||!window.speechSynthesis)return;
  if(now)speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(t),v=voice();if(v){u.voice=v;u.lang=v.lang}else u.lang='es-MX';u.rate=1.02;speechSynthesis.speak(u);
}
const PH={
  clasica:{ini:d=>`Iniciando recorrido. Son ${d}.`,giro:(d,g)=>d?`En ${d}, ${g}.`:`${g[0].toUpperCase()+g.slice(1)}.`,luego:g=>` Y luego, ${g}.`,recto:d=>`Continúa derecho por ${d}.`,rec:'Recalculando la ruta.',fin:'Has llegado a tu destino.',cerca:d=>`En ${d}, llegarás a tu destino.`,vel:'Cuidado con la velocidad.',km:(a,b)=>`Llevas ${a}. Faltan ${b}.`},
  paisa:{ini:d=>`¡Listo, parce, arranquemos! Son ${d}.`,giro:(d,g)=>d?`Ojo pues, en ${d}, ${g}.`:`Ahora sí, ${g}.`,luego:g=>` Y ahí mismito, ${g}.`,recto:d=>`Siga derechito por ${d}, sin afán.`,rec:'¡Eh, avemaría! Se nos pasó. Ya busco por dónde.',fin:'¡Llegamos, mi rey! Quedó en la puerta.',cerca:d=>`Ya casi, parce. En ${d} llegamos.`,vel:'Bájele al acelerador, parce, que nos esperan en la casa.',km:(a,b)=>`Ya llevamos ${a}. Nos faltan ${b}.`}
};
const ph=()=>PH[CFG.estilo]||PH.clasica;
const spoken=m=>{if(m>=950){const k=Math.round(m/100)/10;return k===1?'un kilómetro':String(k).replace('.',' coma ')+' kilómetros'}return Math.max(50,Math.round(m/50)*50)+' metros'};
const VERB={der:'gira a la derecha',izq:'gira a la izquierda',sder:'mantente a la derecha',sizq:'mantente a la izquierda',ret:'haz un retorno',fin:'llegas a tu destino'};
const verb=s=>VERB[s.type]+(s.name&&s.type!=='fin'?` por ${s.name}`:'');
const ARROW={der:'M7 21v-8a4 4 0 0 1 4-4h8M15 4.5 19.5 9 15 13.5',izq:'M17 21v-8a4 4 0 0 0-4-4H5M9 4.5 4.5 9 9 13.5',sder:'M8 21v-7l8-8M9.5 5H17v7.5',sizq:'M16 21v-7L8 6M14.5 5H7v7.5',ret:'M17 21V9a5 5 0 0 0-10 0v7M3.5 12.5 7 16l3.5-3.5',fin:'M6 21V4h11l-2.5 4L17 12H6',recto:'M12 21V4M6 10l6-6 6 6'};
const arrow=t=>`<svg viewBox="0 0 24 24"><path d="${ARROW[t]}"/></svg>`;

// ---------- ruta ----------
function setTrip(r){
  const P=r.path,n=P.length,cum=new Float64Array(n),m=new Float64Array(n);
  for(let i=0;i<n;i++){m[i]=Math.round(merc(P[i][0]/1e5)*1e5);if(i)cum[i]=cum[i-1]+dist(P[i-1][0],P[i-1][1],P[i][0],P[i][1])}
  trip={...r,cum,m,meters:cum[n-1],next:0,at:{i:0,f:0,d:0,y:P[0][0],x:P[0][1],b:0,left:cum[n-1]}};
  trip.steps=makeSteps();trip.at.b=n>1?bearing(...P[0],...P[1]):0;dirty();
}
function along(d){
  const c=trip.cum,P=trip.path;let a=0,b=c.length-1;d=Math.max(0,Math.min(d,c[b]));
  while(b-a>1){const k=a+b>>1;c[k]<=d?a=k:b=k}
  const f=c[b]>c[a]?(d-c[a])/(c[b]-c[a]):0;return{y:P[a][0]+(P[b][0]-P[a][0])*f,x:P[a][1]+(P[b][1]-P[a][1])*f,i:a};
}
function makeSteps(){
  const P=trip.path,N=trip.names,c=trip.cum,o=[],at=along,end=c[c.length-1];
  for(let i=1;i<P.length-1;i++){
    if(!trip.cross[i])continue;
    const p=at(c[i]-18),q=at(c[i]+18),turn=wrap(bearing(P[i][0],P[i][1],q.y,q.x)-bearing(p.y,p.x,P[i][0],P[i][1])),s=Math.abs(turn),same=N[i]&&N[i]===N[i+1];
    if(s<28||s<50&&same)continue;
    const nm=trip.names[Math.min(P.length-1,at(c[i]+30).i+1)]||'',type=s>150?'ret':s<50?(turn>0?'sder':'sizq'):turn>0?'der':'izq',prev=o[o.length-1];
    if(prev&&c[i]-c[prev.i]<22){ // dos cruces pegados son un solo giro
      const t=prev.turn+turn;if(Math.abs(t)<28){o.pop();continue}
      prev.turn=t;prev.type=Math.abs(t)>150?'ret':Math.abs(t)<50?(t>0?'sder':'sizq'):t>0?'der':'izq';prev.name=nm;continue}
    o.push({i,type,turn,name:nm});
  }
  o.push({i:P.length-1,type:'fin',name:''});return o;
}
// punto de la ruta más cercano a donde estás (prefiere el tramo que sigue)
function locate(){
  const y=me[0]*1e5,x=me[1]*1e5,k=Math.cos(me[0]*R),P=trip.path;
  const scan=(a,b)=>{let o={d:1e9,i:0,t:0};for(let i=Math.max(0,a);i<Math.min(P.length-1,b);i++){
    const ax=(P[i][1]-x)*k,ay=P[i][0]-y,dx=(P[i+1][1]-P[i][1])*k,dy=P[i+1][0]-P[i][0],t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1))),d=Math.hypot(ax+t*dx,ay+t*dy)*1.11195;if(d<o.d)o={d,i,t}}return o};
  let r=scan(trip.at.i-3,trip.at.i+60);if(r.d>40)r=scan(0,P.length);
  const f=(trip.cum[r.i+1]-trip.cum[r.i])*r.t,a=P[r.i],b=P[r.i+1];
  trip.at={i:r.i,f,d:r.d,y:a[0]+(b[0]-a[0])*r.t,x:a[1]+(b[1]-a[1])*r.t,b:bearing(...a,...b),left:trip.cum[P.length-1]-trip.cum[r.i]-f};
}
function timeLeft(){
  let s=trip.seconds*trip.at.left/(trip.meters||1);
  if(nav.on&&!nav.sim&&nav.d0-trip.at.left>1500){const real=(Date.now()-nav.t0)/1000,plan=trip.seconds*(nav.d0-trip.at.left)/trip.meters;s*=Math.max(.75,Math.min(2.2,real/plan))}
  return s;
}
function compute(re){
  const from=re||!A?me:A;
  if(!B||!from||!ways.length){showCard();return}
  if(!re){trip=null;$('dinfo').textContent='Calculando la mejor ruta…'}
  setTimeout(()=>{
    if(!B)return;
    graph??=buildGraph(ways);
    const s=nearest(graph,from[0]*1e5,from[1]*1e5,mode),t=nearest(graph,B.p[0]*1e5,B.p[1]*1e5,mode),ok=s.d<5000&&t.d<5000,r=ok?route(graph,s.node,t.node,mode):null;
    if(!r||r.path.length<2){if(!re){trip=null;showCard(ok?(r?'Ya estás ahí.':'No hay camino por carretera entre esos puntos.'):'No hay calles guardadas cerca. Baja las de esa zona.')}return}
    r.names=r.way.map(i=>i<0?'':ways[i].n);r.names[0]=r.names[1];r.far=t.d;delete r.way;
    setTrip(r);
    if(re){if(nav.last)nav.last.m=null;nav.said={};nav.d0=trip.meters;nav.t0=Date.now();locate();saveTrip();guide()}
    else{showCard();if(!nav.on)fit();checkRoute()}
    draw();
  },40);
}

// ---------- GPS y brújula ----------
function startGPS(){
  if(watch!==null)return;
  if(!navigator.geolocation){toast('Este navegador no da ubicación.');return}
  if(!me)toast('Buscando el GPS…');
  watch=navigator.geolocation.watchPosition(p=>{if(!nav.sim){const c=p.coords;onFix(c.latitude,c.longitude,c.accuracy,c.speed,c.heading,p.timestamp)}},
    e=>{if(e.code!==1&&me&&last&&Date.now()-last.t<30000)return;toast(e.code===1?'Activa la ubicación para esta app en Ajustes del iPhone.':'Todavía no hay señal GPS. Prueba al aire libre.');if(e.code===1){navigator.geolocation.clearWatch(watch);watch=null}},{enableHighAccuracy:true,maximumAge:1000});
}
let compassOn=false;
function startCompass(){ // iPhone exige pedir el permiso desde un toque
  if(compassOn||!CFG.brujula||!window.DeviceOrientationEvent)return;
  const listen=()=>{compassOn=true;const f=e=>{
    let h=e.webkitCompassHeading;if(h==null||h<0){if(!e.absolute||e.alpha==null)return;h=360-e.alpha}
    if(!CFG.brujula){compass=null;return}
    h+=screen.orientation?.angle??window.orientation??0;compass=compass===null?h:compass+wrap(h-compass)*.25;if(!loopOn&&me){if(shownPos)shownPos.h=heading();draw()}};
    addEventListener('deviceorientationabsolute',f);addEventListener('deviceorientation',f)};
  const q=DeviceOrientationEvent.requestPermission;
  if(q)q.call(DeviceOrientationEvent).then(r=>r==='granted'?listen():toast('Sin permiso de movimiento, la brújula queda apagada.')).catch(()=>{});else listen();
}
function onFix(lat,lon,ac,sp,hd,t){
  const first=!me,now={y:lat*1e5,x:lon*1e5,t};
  let v=sp;
  if(v==null||v<0){v=0;if(last){const dt=(now.t-last.t)/1000,m=dist(last.y,last.x,now.y,now.x);if(dt<.4)return;if(m>Math.min(ac*.5,8)&&dt<30)v=m/dt}}
  last=now;me=[lat,lon];acc=ac;speed=v<.5?0:speed?speed*.4+v*.6:v;
  if(speed>1&&hd>=0&&hd!=null)course=hd;else if(!ref)ref=now;else if(dist(ref.y,ref.x,now.y,now.x)>6){course=bearing(ref.y,ref.x,now.y,now.x);ref=now}
  if(first){shownPos={y:lat,x:lon,h:course};if(follow){view={y:lat,x:lon,z:Math.max(view.z,16)}}toast(`Te encontré (±${Math.round(ac)} m)`);if(B&&!trip)compute()}
  $('spd').textContent=Math.round(speed*3.6);
  const fast=CFG.limite&&speed*3.6>CFG.limite+3;$('speed').classList.toggle('fast',!!fast);
  if(fast&&Date.now()-(nav.warn||0)>45000){nav.warn=Date.now();say(ph().vel)}
  if(nav.on&&trip){
    locate();
    if(trip.at.d>50&&ac<40){off++}else off=0;
    if(off>=4&&!nav.lock&&!nav.sim&&!nav.arrived){off=0;say(ph().rec,true);toast('Recalculando…');compute(true);return}
    progress(now,ac);guide();
  }
  if(!loopOn){shownPos={y:lat,x:lon,h:heading()};if(follow===1){view.y=lat;view.x=lon}draw()}
}
function heading(){
  const snap=nav.on&&trip&&trip.at.d<30;
  if(snap&&(speed>1||mode!=='foot'))return trip.at.b;
  return speed>1.5||compass===null?course:compass;
}

// ---------- guía ----------
const dur=()=>mins((Date.now()-(nav.ini||Date.now()))/1000);
const resumen=()=>{const t=timeLeft();return`Llevas ${km(nav.done)} en ${dur()}. Faltan ${km(trip.at.left)}, unos ${mins(t)}. Llegas a las ${clock(t)}`};
function progress(now,ac){
  if(nav.sim||ac>60)return;
  const m=trip.cum[trip.at.i]+trip.at.f,on=trip.at.d<40,L=nav.last,set=()=>nav.last={y:now.y,x:now.x,t:now.t,m:on?m:null};
  if(!L){set();return}
  const gap=now.t-L.t,line=dist(L.y,L.x,now.y,now.x);
  if(line<8){L.t=now.t;return}
  let add=line;
  // tras un rato sin GPS (celular bloqueado) se recupera el tramo siguiendo la ruta
  if(gap>15000&&on&&L.m!=null&&m-L.m>line&&(m-L.m)/(gap/1000)<55)add=m-L.m;
  nav.done+=add;set();
  if(gap>20000&&add>100){
    nav.notice=(Math.floor(nav.done/1000)+1)*1000;
    if(!nav.arrived)notify(`Con la pantalla apagada avanzaste ${km(add)} en ${mins(gap/1000)}. ${resumen()}`);
  }else if(nav.done>=nav.notice&&!nav.arrived){nav.notice=(Math.floor(nav.done/1000)+1)*1000;if(CFG.km)notify(resumen())}
  saveProgress();
}
async function notify(body){toast(body);try{if(Notification.permission==='granted')(await navigator.serviceWorker.ready).showNotification('Tu recorrido',{body,tag:'recorrido',renotify:true,icon:'icono.png'})}catch{}}
function guide(){
  const pos=trip.cum[trip.at.i]+trip.at.f,S=trip.steps,old=trip.next;
  let n=0;while(n<S.length-1&&trip.cum[S[n].i]<pos+4)n++;
  trip.next=n;if(n!==old)dirty();
  const s=S[n],d=trip.cum[s.i]-pos,then=S[n+1],near=then&&trip.cum[then.i]-trip.cum[s.i]<130;
  if(s.type==='fin'&&d<30&&!nav.arrived){nav.arrived=true;say(ph().fin,true);if(!nav.sim){notify(`¡Llegaste! Recorriste ${km(nav.done)}.`);clearSaved()}}
  const street=trip.names[trip.at.i+1]||'';
  if(nav.arrived){$('arrow').innerHTML=arrow('fin');$('tdist').textContent='¡Llegaste!';$('tname').textContent=B?.n||'';$('tnext').textContent=''}
  else{
    const straight=d>2500&&s.type!=='fin';
    $('arrow').innerHTML=arrow(straight?'recto':s.type);$('tdist').textContent=km(d);
    $('tname').textContent=s.type==='fin'?`Destino: ${B?.n||''}`:straight?`Sigue por ${street||'esta vía'}`:s.name||({der:'Gira a la derecha',izq:'Gira a la izquierda',sder:'Mantente a la derecha',sizq:'Mantente a la izquierda',ret:'Haz un retorno'})[s.type];
    $('tnext').textContent=near?`Luego ${VERB[then.type]}`:'';
    // avisos: uno con tiempo y otro justo antes
    const farM=Math.max(180,Math.min(900,speed*24)),nearM=Math.max(35,speed*6.5),said=nav.said[s.i]||0,tail=near&&d<250&&then.type!=='fin'?ph().luego(VERB[then.type]):'';
    if(d<=nearM&&said<2){nav.said[s.i]=2;if(s.type!=='fin')say(ph().giro('',verb(s))+tail,true)}
    else if(d<=farM&&d>nearM*1.6&&said<1){nav.said[s.i]=1;say(s.type==='fin'?ph().cerca(spoken(d)):ph().giro(spoken(d),verb(s))+tail)}
    else if(d>1500&&n!==nav.recto&&street){nav.recto=n;say(ph().recto(street))}
  }
  const t=timeLeft();
  $('nmain').textContent=nav.arrived?'Fin del recorrido':`${clock(t)} · ${mins(t)}`;
  $('nsub').textContent=nav.sim?`Vista previa · faltan ${km(trip.at.left)}`:`Faltan ${km(trip.at.left)} · llevas ${km(nav.done)} en ${dur()}${nav.lock?' · 📌':''}`;
  const tot=nav.sim?trip.meters:nav.done+trip.at.left;$('pbar').style.width=Math.min(100,100*(1-trip.at.left/(tot||1)))+'%';
  $('street').textContent=street;$('street').hidden=!street||nav.free;
  if(!$('dark').hidden){
    $('dkturn').innerHTML=nav.arrived?'¡Llegaste!':$('arrow').innerHTML+`<div><b>${$('tdist').textContent}</b><span></span></div>`;const sp=$('dkturn').querySelector('span');if(sp)sp.textContent=$('tname').textContent;
    $('dkdone').textContent=km(nav.sim?trip.meters-trip.at.left:nav.done);$('dktime').textContent=dur();$('dkleft').textContent=km(trip.at.left);$('dkmin').textContent=mins(t);$('dketa').textContent=`Llegas a las ${clock(t)}`;
  }
  if(nav.lock&&trip.at.d>80&&!nav.arrived)$('tnext').textContent=`Estás a ${km(trip.at.d)} de tu ruta fija`;
}

// ---------- modo de navegación ----------
let wake=null;
async function awake(){try{wake=await navigator.wakeLock?.request('screen')}catch{}}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){ // queda en la pantalla bloqueada: es una foto del momento, no se actualiza sola
    if(nav.on&&!nav.sim&&!nav.arrived&&trip&&me&&CFG.km){saveProgress();const h=new Date().toLocaleTimeString('es-CO',{hour:'numeric',minute:'2-digit'});notify(`A las ${h}: ${resumen()} · Desbloquea para actualizar`)}
    return}
  if(nav.on||follow)awake();
  if(nav.on&&!nav.sim&&watch!==null){navigator.geolocation.clearWatch(watch);watch=null;startGPS()} // el iPhone puede dejar el GPS dormido
});
function startNav(sim,resume){
  if(!trip)return;
  Object.assign(nav,{on:true,sim:!!sim,free:false,arrived:false,said:{},recto:null,t0:Date.now(),d0:trip.meters});if(!resume)Object.assign(nav,{done:0,notice:1000,last:null,ini:Date.now()});
  off=0;trip.next=0;
  startCompass();awake();say(ph().ini(spoken(trip.meters)),true);
  if(sim){nav.back=me;nav.m=0;nav.v=Math.max(13,Math.min(38,trip.meters/80));clearInterval(nav.tick);
    let t=Date.now();const go=()=>{if(nav.m>=trip.meters){clearInterval(nav.tick)}nav.m=Math.min(trip.meters,nav.m+nav.v*.5);t+=500;const a=along(nav.m);onFix(a.y/1e5,a.x/1e5,5,nav.v,null,t)};go();nav.tick=setInterval(go,500)}
  else{startGPS();if(CFG.km)try{Notification.requestPermission?.()}catch{}saveTrip();saveProgress();if(me)locate()}
  follow=2;showCard();guide();loop();
}
function stopNav(){
  const sim=nav.sim,done=nav.done;clearInterval(nav.tick);nav.on=nav.sim=nav.free=false;window.speechSynthesis?.cancel();
  if(sim){me=nav.back;last=ref=null;speed=0;shownPos=me&&{y:me[0],x:me[1],h:course};if(trip)trip.at={...trip.at,i:0,f:0,left:trip.meters}}
  else{clearSaved();toast(`Recorrido terminado: ${km(done)}`);if(nav.arrived){B=null;trip=null}}
  $('dark').hidden=true;follow=0;ui();showCard();if(trip)fit();loop();
}
const saveTrip=()=>{if(nav.sim||!trip)return;try{localStorage.setItem('recorrido',JSON.stringify({v:2,path:trip.path,cross:trip.cross,names:trip.names,seconds:trip.seconds,B,mode,lock:nav.lock}))}catch{}};
const saveProgress=()=>{try{localStorage.setItem('avance',JSON.stringify({done:nav.done,notice:nav.notice,last:nav.last,ini:nav.ini}))}catch{}};
const clearSaved=()=>{localStorage.removeItem('recorrido');localStorage.removeItem('avance')};

// ---------- animación ----------
let loopOn=false,prev=0;
function loop(){if(loopOn)return;loopOn=true;prev=performance.now();requestAnimationFrame(step)}
function step(t){
  if(t-prev<26){requestAnimationFrame(step);return}
  const dt=Math.min(.2,(t-prev)/1000);prev=t;
  const ease=k=>1-Math.exp(-dt*k),deep=follow===2;
  if(me){
    let y=me[0],x=me[1];const h=heading();
    if(nav.on&&trip&&trip.at.d<30){const a=along(trip.cum[trip.at.i]+trip.at.f+speed*Math.min(1.2,nav.sim?.25:(Date.now()-last.t)/1000));y=a.y/1e5;x=a.x/1e5}
    if(!shownPos||dist(shownPos.y*1e5,shownPos.x*1e5,y*1e5,x*1e5)>600)shownPos={y,x,h};
    shownPos.y+=(y-shownPos.y)*ease(3.2);shownPos.x+=(x-shownPos.x)*ease(3.2);shownPos.h+=wrap(h-shownPos.h)*ease(4.5);
    if(follow){view.y+=(shownPos.y-view.y)*ease(9);view.x+=(shownPos.x-view.x)*ease(9)}
    if(deep){
      const v=speed*3.6;let z=v<25?17.3:v<50?17:v<80?16.5:16;const s=nav.on&&trip?.steps[trip.next];if(s&&trip.cum[s.i]-trip.cum[trip.at.i]-trip.at.f<150)z+=.3;
      view.z+=(z-view.z)*ease(1.3);
    }
  }
  const tilt=deep&&CFG.tres?47:0,b=deep&&shownPos?shownPos.h:0;
  cam.t+=(tilt-cam.t)*ease(4);cam.b=wrap(cam.b+wrap(b-cam.b)*ease(deep?5:7));
  cam.ax=innerWidth/2;const ay=innerHeight*(deep?.68:.5);cam.ay+=(ay-cam.ay)*ease(4);
  if(!deep&&cam.t<.4&&Math.abs(cam.b)<.4&&Math.abs(cam.ay-ay)<1){cam.t=0;cam.b=0;cam.ay=ay;if(!nav.on||!follow){loopOn=false;draw();return}}
  if(!document.hidden&&$('dark').hidden)paint();
  requestAnimationFrame(step);
}
// animación suave cuando la cámara está quieta
setInterval(()=>{if(!document.hidden&&!loopOn&&(me||trip)&&!pts.size)draw()},100);
