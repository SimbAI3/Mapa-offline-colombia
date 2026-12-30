// Descargas verificadas, buscador, gestos, tarjetas y ajustes.
let toastT=0;
function toast(t){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(toastT);toastT=setTimeout(()=>$('toast').classList.remove('show'),3800)}
const el=(tag,o={},...k)=>{const e=Object.assign(document.createElement(tag),o);e.append(...k);return e};
const pts=new Map();

// ---------- datos guardados y verificación ----------
const MAIN=['lugares','main','24_-303','24_-302','25_-303','25_-302'];
let db,PARTES={},have=new Set(),loaded=false,downloading=false;
const openDB=()=>new Promise((ok,no)=>{const r=indexedDB.open('mapa-co2',1);r.onupgradeneeded=()=>r.result.createObjectStore('p');r.onsuccess=()=>ok(db=r.result);r.onerror=()=>no(r.error)});
const tx=(m,fn)=>new Promise((ok,no)=>{const t=db.transaction('p',m),r=fn(t.objectStore('p'));t.oncomplete=()=>ok(r?.result);t.onerror=t.onabort=()=>no(t.error)});
// una parte vale solo si tiene exactamente las vías, puntos y sitios que debe tener
function valid(key,p){
  const w=PARTES[key];if(!w||!p)return false;
  if(p.l)return p.l.length===w[0];
  if(!Array.isArray(p)||p.length!==w[0])return false;
  let n=0;for(const q of p)n+=q.p.length/2;return n===w[1];
}
async function load(){
  const[keys,parts]=await Promise.all([tx('readonly',s=>s.getAllKeys()),tx('readonly',s=>s.getAll())]),seen=new Set(),bad=[];
  ways=[];places=[];have=new Set();
  keys.forEach((k,i)=>{const p=parts[i];if(!valid(k,p)){bad.push(k);return}
    have.add(k);if(p.l){places=p.l;for(const r of places)r.s??=norm(r[0]+' '+r[4])}else for(const w of p)if(!seen.has(w.id)){seen.add(w.id);ways.push(w)}});
  if(bad.length)await tx('readwrite',s=>bad.forEach(k=>s.delete(k)));
  graph=null;index();loaded=true;invalidate();checkMain();checkZone();
  if(!$('res').hidden)runSearch();
  if(B&&!trip&&!nav.on)compute();
  return bad;
}
async function getPart(key){
  for(let i=0;;i++)try{
    const r=await fetch(`d/${key}.json`,{signal:AbortSignal.timeout(120000)});if(!r.ok)throw Error('error '+r.status);
    const j=await r.json(),p=key==='lugares'?{l:j.l}:fromTile(j);if(!valid(key,p))throw Error('llegó incompleto');return p;
  }catch(e){if(i>=2)throw e;await new Promise(s=>setTimeout(s,2000))}
}
async function download(keys,id,title){
  if(downloading)return;downloading=true;navigator.storage?.persist?.();
  const tot=keys.reduce((s,k)=>s+PARTES[k][2],0);let sum=0;
  const n=notice(id,{title,text:'Deja la app abierta y con wifi.',bar:0});
  try{
    for(let i=0;i<keys.length;i++){
      n.querySelector('span').textContent=`Parte ${i+1} de ${keys.length} · ${Math.round(100*sum/tot)} %. Deja la app abierta.`;
      const p=await getPart(keys[i]);await tx('readwrite',s=>s.put(p,keys[i]));
      sum+=PARTES[keys[i]][2];n.querySelector('i').style.width=100*sum/tot+'%';
    }
    n.querySelector('span').textContent='Verificando que todo esté completo…';
    downloading=false;await load();
    if(id==='ruta'&&B&&!nav.on)compute();
    if(keys.every(k=>have.has(k)))success(id,id==='ruta'?'Calles de la ruta guardadas':id==='main'?'Mapa completo y verificado':'Zona completa y verificada');
    else throw Error('faltaron datos');
  }catch(e){
    downloading=false;
    const full=/quota/i.test(e.name+e.message);
    notice(id,{title:full?'No hay espacio en el celular':'Se cortó la descarga',text:full?'Libera espacio o borra zonas en Ajustes.':'Lo que ya bajó quedó guardado.',btn:'Seguir',go:()=>id==='main'?getMain():id==='ruta'?download(keys.filter(k=>!have.has(k)),id,title):getZone()});
  }
}

// ---------- avisos de arriba ----------
function notice(id,{title,text,btn,go,close,bar,more}){
  let n=document.getElementById('av-'+id);const fresh=!n;
  n??=el('div',{id:'av-'+id,className:'p aviso'});if(!fresh)n.style.animation='none';n.classList.remove('ok');n.textContent='';
  const row=el('div',{className:'row'},el('div',{className:'grow'},el('b',{textContent:title}),el('span',{textContent:text||''})));
  if(btn)row.append(el('button',{textContent:btn,onclick:go}));
  if(close)row.append(el('button',{className:'ic',textContent:'✕',ariaLabel:'Cerrar aviso',onclick:()=>{remove(id);close()}}));
  n.append(row);if(more){const r=el('div',{className:'row more'});for(const[t,f]of more)r.append(el('button',{textContent:t,onclick:f}));n.append(r)}
  if(bar!=null){const i=el('i');i.style.width=bar+'%';n.append(i)}
  if(fresh)$('avisos').append(n);return n;
}
function remove(id){const n=document.getElementById('av-'+id);if(!n||n.classList.contains('out'))return;n.removeAttribute('id');n.style.animation='';n.classList.add('out');setTimeout(()=>n.remove(),400)}
function success(id,t){const n=notice(id,{title:'✓ '+t,text:'Ya funciona sin internet.'});n.classList.add('ok');setTimeout(()=>{remove(id);checkRoute();checkZone()},2600)}
const missing=()=>MAIN.filter(k=>!have.has(k)),size=l=>{const k=l.reduce((s,k)=>s+PARTES[k][2],0);return k<1000?k+' KB':(k/1024).toFixed(1).replace('.',',')+' MB'};
const getMain=()=>download(missing(),'main','Descargando el mapa');
function checkMain(){
  if(downloading||!loaded||!PARTES.main)return;const m=missing();
  if(!m.length){const n=document.getElementById('av-main');if(n&&!n.classList.contains('ok'))remove('main');return}
  notice('main',{title:m.length===MAIN.length?'Descarga el mapa':'Al mapa le faltan partes',text:`${size(m)}, una sola vez y con wifi. Después funciona sin internet.`,btn:'Descargar',go:getMain});
}
let zone=[];const hush=new Set();
function zoneKeys(){
  const o=[];if(!isFlat()||view.z<12.5)return o;
  const[n,w]=geo(innerWidth*.2,innerHeight*.25),[s,e]=geo(innerWidth*.8,innerHeight*.75),q=v=>Math.floor(v*4);
  for(let y=q(s);y<=q(n);y++)for(let x=q(w);x<=q(e);x++){const k=y+'_'+x;if(PARTES[k]&&!have.has(k)&&!hush.has(k))o.push(k)}
  return o;
}
const getZone=()=>download(zone.filter(k=>!have.has(k)),'zone','Bajando las calles de esta zona');
function checkZone(){
  if(downloading||!loaded||nav.on||document.getElementById('av-ruta'))return;
  const ok=document.querySelector('#av-zone.ok');if(ok)return;
  const z=missing().length?[]:zoneKeys();
  if(!z.length){remove('zone');return}
  if(document.getElementById('av-zone')&&z.join()===zone.join())return;
  zone=z;if(CFG.auto&&navigator.onLine){getZone();return}
  notice('zone',{title:'Faltan las calles de esta zona',text:`${size(z)}. Bájalas con wifi para verlas y trazar rutas aquí.`,btn:'Bajar',go:getZone,close:()=>z.forEach(k=>hush.add(k))});
}
onBase=checkZone;

// ---------- calles a lo largo de una ruta ----------
function tilesOf(path){ // cuadros por los que pasa la ruta y que aún no están guardados
  const o=new Set();
  for(let i=1;i<path.length;i++){const[a,b]=path[i-1],[c,d]=path[i],n=Math.ceil(Math.max(Math.abs(c-a),Math.abs(d-b))/4000)||1;
    for(let j=0;j<=n;j++){const k=Math.floor((a+(c-a)*j/n)/25000)+'_'+Math.floor((b+(d-b)*j/n)/25000);if(PARTES[k]&&!have.has(k))o.add(k)}}
  return[...o];
}
function otherRoutes(){ // hasta dos rutas alternas razonables
  const y0=trip.path[0],y1=trip.path[trip.path.length-1],s=nearest(graph,y0[0],y0[1],mode).node,t=nearest(graph,y1[0],y1[1],mode).node,used=new Uint8Array(graph.n),at=new Map(),out=[];
  for(let i=0;i<graph.n;i++)at.set(graph.lat[i]*36000001+graph.lon[i],i);
  const mark=p=>p.forEach(q=>{const i=at.get(q[0]*36000001+q[1]);if(i!==undefined)used[i]=1});mark(trip.path);
  for(let i=0;i<2;i++){const r=route(graph,s,t,mode,used);if(!r)break;if(r.meters<trip.meters*1.6)out.push(r.path);mark(r.path)}
  return out;
}
const hushR=new Set();
function checkRoute(){
  if(downloading||!trip||nav.on||!B||document.querySelector('#av-ruta.ok'))return;
  const id=B.r[0]+B.r[2],z=tilesOf(trip.path);
  if(!z.length||hushR.has(id)){remove('ruta');return}
  remove('zone');
  const get=l=>download(l,'ruta','Bajando las calles de la ruta');
  notice('ruta',{title:'Faltan calles de esta ruta',text:'Bájalas con wifi para tener salidas y desvíos sin internet.',close:()=>hushR.add(id),more:[
    [`Solo la ruta · ${size(z)}`,()=>get(z)],
    ['Con rutas alternas',e=>{const b=e.target;b.textContent='Buscando alternas…';b.disabled=true;setTimeout(()=>{
      const l=[...new Set([z,...otherRoutes().map(tilesOf)].flat())];
      if(l.length===z.length){b.textContent='No hay alternas nuevas';return}
      b.disabled=false;b.textContent=`Bajar con alternas · ${size(l)}`;b.onclick=()=>get(l)},60)}]]});
}

// ---------- buscador ----------
function norm(t){return t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim()}
const VIA={cl:'calle',cll:'calle',calle:'calle',cra:'carrera',cr:'carrera',kr:'carrera',carrera:'carrera',tv:'transversal',transversal:'transversal',dg:'diagonal',diagonal:'diagonal',circular:'circular'};
function corner(q){ // "calle 7 # 80-20": busca la esquina en las calles guardadas
  const m=q.match(/^([a-z]+)\.? ?(\d+(?:[a-z]{1,2}\b| [a-z]\b)?(?: sur\b)?) ?(?:#|no\.? |n |con ) ?(?:([a-z]+)\.? )?(\d+(?:[a-z]{1,2}\b| [a-z]\b)?(?: sur\b)?)(?: ?- ?\d+)?$/);
  if(!m||!VIA[m[1]])return[];
  const main=VIA[m[1]],other=m[3]?VIA[m[3]]:(main==='carrera'||main==='transversal'?'calle':'carrera');
  const rx=k=>new RegExp('(^|[^a-z])'+k+'(?![0-9a-z])'),r1=rx(main+' '+m[2]),r2=rx(other+' '+m[4]),near=new Map(),out=[];
  for(const w of ways)if(w.n&&r1.test(norm(w.n)))for(let i=0;i<w.p.length;i+=2){const k=Math.floor(w.p[i]/90)+','+Math.floor(w.p[i+1]/90);(near.get(k)||near.set(k,[]).get(k)).push(w.p[i],w.p[i+1])}
  for(const w of ways)if(w.n&&r2.test(norm(w.n)))for(let i=0;i<w.p.length;i+=2){
    const y=w.p[i],x=w.p[i+1],gy=Math.floor(y/90),gx=Math.floor(x/90);let hit=false;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){const l=near.get((gy+a)+','+(gx+b))||[];for(let j=0;j<l.length;j+=2)if(dist(l[j],l[j+1],y,x)<90)hit=true}
    if(hit&&!out.some(r=>dist(r[2],r[3],y,x)<300))out.push([`${main} ${m[2]} con ${other} ${m[4]}`.replace(/^./,c=>c.toUpperCase()),'Esquina aproximada',y,x,''])}
  return out;
}
function search(text){
  const q=norm(text),here=me||[view.y,view.x],far=r=>dist(here[0]*1e5,here[1]*1e5,r[2],r[3]);
  let out=corner(q);if(!out.length){const t=q.split(' ');out=places.filter(r=>t.every(w=>r.s.includes(w)))}
  const rank=r=>{const n=norm(r[0]);return(r[1]==='Ciudad'&&(n+' ').startsWith(q+' ')?-2e9:r[1]==='Pueblo'&&n===q?-1e9:0)+(n===q?0:n.startsWith(q)?1:2)*30000+(r[1]==='Ciudad'?-60000:r[1]==='Pueblo'?-25000:0)+far(r)};
  return out.map(r=>[rank(r),r]).sort((a,b)=>a[0]-b[0]).slice(0,12).map(v=>[v[1],far(v[1])]);
}
const store=k=>{try{return JSON.parse(localStorage.getItem(k))||[]}catch{return[]}},keep=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
let typing=0;
function runSearch(){
  const v=$('q').value.trim(),b=$('res');b.textContent='';
  const add=(ic,r,sub)=>b.append(el('button',{onclick:()=>choose(r)},ic+r[0],el('small',{textContent:sub})));
  if(v.length<3){ // sin texto: guardados y recientes
    const f=store('favoritos'),h=store('recientes').filter(r=>!f.some(x=>x[0]===r[0]));
    f.forEach(r=>add('⭐ ',r,r[1]));h.slice(0,5).forEach(r=>add('🕘 ',r,[r[1],r[4]].filter(Boolean).join(' · ')));b.hidden=!f.length&&!h.length;return}
  b.hidden=false;
  if(!places.length){b.append(el('p',{textContent:loaded?'Descarga el mapa con el aviso de abajo para activar el buscador.':'Abriendo el mapa…'}));return}
  const found=search(v);
  if(!found.length){b.append(el('p',{textContent:'No lo encontré. Las direcciones solo aparecen en zonas ya bajadas. También puedes dejar el dedo sobre el mapa para marcar el punto.'}));return}
  for(const[r,d]of found)add('',r,[r[1],r[4],km(d)].filter(Boolean).join(' · '));
}
$('q').oninput=()=>{clearTimeout(typing);typing=setTimeout(runSearch,250)};$('q').onfocus=runSearch;
$('q').onkeydown=e=>{if(e.key==='Enter'){clearTimeout(typing);runSearch();$('q').blur()}};
function choose(r){
  $('res').hidden=true;$('q').value='';$('q').blur();keep('recientes',[r.slice(0,5),...store('recientes').filter(x=>x[0]!==r[0])].slice(0,8));
  setDest([r[2]/1e5,r[3]/1e5],r[0],r[1]==='Ciudad'?12.5:16,r);
}

// ---------- destino ----------
let picking=false;
function setDest(p,name,z,r){
  if(!downloading)remove('ruta');
  B={p,n:name,r:r||[name,'Punto en el mapa',Math.round(p[0]*1e5),Math.round(p[1]*1e5),'']};trip=null;follow=0;view={y:p[0],x:p[1],z:Math.max(z||0,Math.min(view.z,17))};
  if(!me&&!A)startGPS();showCard();compute();ui();draw();
}
function showCard(err){
  const c=$('card');c.hidden=!B||nav.on;
  if(!c.hidden){
    $('dname').textContent=B.n;$('fav').textContent=store('favoritos').some(f=>f[0]===B.r[0]&&f[2]===B.r[2])?'⭐':'☆';
    $('dinfo').textContent=err||(trip?`${km(trip.meters)} · ${mins(trip.seconds)} · llegas ${clock(trip.seconds)}, sin contar tráfico${trip.far>300?`. La ruta llega hasta ${km(trip.far)} del punto`:''}`:me||A?(ways.length?'Calculando la mejor ruta…':'Descarga el mapa para trazar la ruta.'):'Buscando tu ubicación…');
    for(const b of $('mode').children)b.classList.toggle('on',b.dataset.m===mode);
    $('lock').classList.toggle('on',nav.lock);$('origin').textContent=A?'Salir desde mí':'Cambiar salida';$('go').disabled=$('demo').disabled=!trip;$('go').textContent=A&&me?'Iniciar desde donde estoy':'Iniciar';
  }
  ui();
}
function fit(){ // muestra la ruta completa entre los paneles
  let a=1e9,b=1e9,c=-1e9,d=-1e9;for(const[y,x]of trip.path){a=Math.min(a,y);c=Math.max(c,y);b=Math.min(b,x);d=Math.max(d,x)}
  const top=140,bot=nav.on?150:290,m0=merc(a/1e5),m1=merc(c/1e5),z=Math.log2(Math.min((innerWidth-90)/((d-b)/1e5||1e-4),(innerHeight-top-bot-60)/((m1-m0)||1e-4))*360/256);
  view.z=Math.max(minZoom(),Math.min(16.5,z));view.x=(b+d)/2e5;view.y=unmerc((m0+m1)/2-(bot-top)/2/scale());draw();
}
$('mode').onclick=e=>{const m=e.target.dataset.m;if(m&&m!==mode){mode=m;compute()}};
$('close').onclick=()=>{if(!downloading)remove('ruta');B=A=trip=null;nav.lock=false;showCard();draw()};
$('fav').onclick=()=>{const f=store('favoritos'),i=f.findIndex(x=>x[0]===B.r[0]&&x[2]===B.r[2]);if(i>=0){f.splice(i,1);toast('Quitado de tus sitios')}else{const n=prompt('¿Con qué nombre lo guardo? Por ejemplo: Casa',B.n);if(!n)return;B.n=B.r[0]=n.slice(0,40);f.push(B.r);toast('Guardado. Aparece al tocar el buscador')}keep('favoritos',f);showCard()};
$('lock').onclick=()=>{nav.lock=!nav.lock;toast(nav.lock?'Ruta fija: no cambia aunque te desvíes':'La ruta se recalcula si te desvías');showCard()};
$('origin').onclick=()=>{if(A){A=null;compute();showCard();return}picking=true;$('card').hidden=true;ui();toast('Toca el mapa donde empieza la ruta')};
$('go').onclick=()=>{
  if(!A)return startNav();
  if(!me){startGPS();toast('Espera a que el GPS te encuentre');return}
  A=null;compute();const w=setInterval(()=>{if(trip){clearInterval(w);startNav()}else if(!B)clearInterval(w)},100);
};
$('demo').onclick=()=>startNav(true);
$('stop').onclick=stopNav;
$('rec').onclick=()=>{nav.free=false;follow=2;ui();loop()};
$('all').onclick=()=>{nav.free=true;follow=0;cam.t=cam.b=0;cam.ay=innerHeight/2;fit();ui()};
// pantalla negra: gasta poca batería y evita toques accidentales
$('moon').onclick=()=>{$('dark').hidden=false;awake();guide();toast('Baja el brillo para gastar menos. Mantén el dedo para salir')};
let out=0;
$('dark').onpointerdown=()=>{$('dkexit').classList.add('go');clearTimeout(out);out=setTimeout(()=>{$('dark').hidden=true;$('dkexit').classList.remove('go');draw()},900)};
$('dark').onpointerup=$('dark').onpointercancel=()=>{clearTimeout(out);$('dkexit').classList.remove('go')};
// se mueve un poco cada rato para no marcar la pantalla
setInterval(()=>{if(!$('dark').hidden)$('dkbox').style.transform=`translate(${Math.random()*24-12}px,${Math.random()*70-35}px)`},30000);
$('mute').onclick=()=>{CFG.voz=!CFG.voz;saveCfg();if(!CFG.voz)window.speechSynthesis?.cancel();else say('Voz activada');ui()};
$('co').onclick=()=>{follow=0;view={y:4.2,x:-73,z:Math.max(minZoom(),Math.log2(Math.min(innerWidth/13.4,(innerHeight-160)/18)*360/256))};ui();loop();draw()};
$('gps').onclick=()=>{
  startCompass();startGPS();
  follow=follow===1&&me?2:follow===2?0:1;
  if(follow===1&&me){view.y=me[0];view.x=me[1];view.z=Math.max(view.z,16)}
  if(follow===2){awake();toast('Mapa en 3D: gira contigo')}
  ui();loop();draw();
};
function ui(){
  const n=nav.on;$('top').hidden=n;$('turnbox').hidden=!n;$('navbar').hidden=!n;$('co').hidden=n;$('gps').hidden=n;$('mute').hidden=!n;$('all').hidden=!n||nav.free;$('moon').hidden=!n;$('rec').hidden=!n||!nav.free;
  $('mute').textContent=CFG.voz?'🔊':'🔇';$('speed').hidden=!n&&follow!==2;$('street').hidden=!n||nav.free||!$('street').textContent;
  $('gps').classList.toggle('f1',follow===1);$('gps').classList.toggle('f2',follow===2);
  const s=n?$('navbar'):$('card').hidden?null:$('card');document.body.style.setProperty('--sheet',s?s.offsetHeight+'px':'0px');
}

// ---------- gestos ----------
let moved=0,hold=0;
cv.onpointerdown=e=>{
  cv.setPointerCapture(e.pointerId);if(!pts.size)moved=0;pts.set(e.pointerId,[e.clientX,e.clientY]);$('q').blur();$('res').hidden=true;clearTimeout(hold);
  if(pts.size===1&&!nav.on&&!picking)hold=setTimeout(()=>{if(pts.size===1&&moved<8){moved=99;navigator.vibrate?.(15);const p=geo(e.clientX,e.clientY);setDest(p,streetNear(...p)||'Punto en el mapa',view.z)}},550);
};
cv.onpointermove=e=>{
  const o=pts.get(e.pointerId);if(!o)return;
  const w=[e.clientX,e.clientY],dx=w[0]-o[0],dy=w[1]-o[1];moved+=Math.abs(dx)+Math.abs(dy);if(moved<8){pts.set(e.pointerId,w);return}
  if(follow||!isFlat()){ // al mover el mapa se suelta la cámara
    if(follow){follow=0;if(nav.on)nav.free=true;ui()}
    cam.t=cam.b=0;cam.ay=innerHeight/2;
  }
  if(pts.size===1){view.x-=dx/scale();view.y=unmerc(merc(view.y)+dy/scale())}
  else if(pts.size===2){
    const q=[...pts].find(p=>p[0]!==e.pointerId)[1],cx=(w[0]+q[0])/2,cy=(w[1]+q[1])/2,g=geo((o[0]+q[0])/2,(o[1]+q[1])/2);
    zoom(Math.log2(Math.max(1,Math.hypot(w[0]-q[0],w[1]-q[1]))/Math.max(1,Math.hypot(o[0]-q[0],o[1]-q[1]))));
    const n=geo(cx,cy);view.x+=g[1]-n[1];view.y=unmerc(merc(view.y)+merc(g[0])-merc(n[0]));moved+=99}
  pts.set(e.pointerId,w);draw();
};
cv.onpointerup=e=>{
  clearTimeout(hold);pts.delete(e.pointerId);
  if(!pts.size&&moved<8&&picking){picking=false;A=geo(e.clientX,e.clientY);compute();showCard()}
  draw();
};
cv.onpointercancel=e=>{clearTimeout(hold);pts.delete(e.pointerId)};
const zoom=d=>view.z=Math.min(18.5,Math.max(minZoom(),view.z+d));
cv.onwheel=e=>{zoom(-e.deltaY/400);draw()};
onresize=()=>{cam.ax=innerWidth/2;if(isFlat())cam.ay=innerHeight/2;ui();draw()};

// ---------- ajustes ----------
function theme(){const h=new Date().getHours(),day=CFG.tema==='dia'||CFG.tema==='auto'&&h>=6&&h<18;document.body.classList.toggle('dia',day);const n=day?DAY:NIGHT;if(n!==T){T=n;invalidate()}}
setInterval(theme,60000);
let spin=0;
function openSet(){
  const s=$('set');s.textContent='';
  const check=(k,t,sub,f)=>{const i=el('input',{type:'checkbox',checked:CFG[k],onchange:()=>{CFG[k]=i.checked;saveCfg();f?.()}});return el('label',{},el('div',{},t,el('small',{textContent:sub})),i)};
  const pick=(k,t,ops,f)=>{const i=el('select',{onchange:()=>{CFG[k]=typeof CFG[k]==='number'?+i.value:i.value;saveCfg();f?.()}});for(const[v,n]of ops)i.add(new Option(n,v,false,String(CFG[k])===String(v)));return el('label',{},t,i)};
  const icons=el('div',{id:'icons'}),cols=el('div',{id:'cols'}),mark=()=>{for(const b of icons.children)b.classList.toggle('sel',b.dataset.k===CFG.icono);for(const b of cols.children)b.classList.toggle('sel',b.dataset.k===CFG.color)};
  for(const k in ICONS){const b=el('button',{onclick:()=>{CFG.icono=k;saveCfg();mark();draw()}},el('canvas',{width:192,height:180}),ICONS[k]);b.dataset.k=k;icons.append(b)}
  for(const k of COLORS){const b=el('button',{ariaLabel:'Color '+k,onclick:()=>{CFG.color=k;saveCfg();mark();draw()}});b.style.background=k;b.dataset.k=k;cols.append(b)}
  mark();loadVoices();
  const info=el('small',{textContent:'Calculando espacio…'}),extra=[...have].filter(k=>!MAIN.includes(k));
  const test=el('button',{textContent:'▶ Probar la voz',onclick:()=>{say(ph().giro(spoken(300),'gira a la derecha por Calle 10'),true);if(!voices.length)toast('Este celular no tiene voces en español instaladas')}});
  const verify=el('button',{textContent:'Verificar descargas',onclick:async()=>{verify.disabled=true;verify.textContent='Verificando…';const bad=await load();verify.disabled=false;verify.textContent='Verificar descargas';toast(missing().length||bad.length?'Faltan partes. Mira el aviso de arriba':`Todo completo: ${have.size} partes verificadas`)}});
  const wipe=el('button',{textContent:extra.length?`Borrar ${extra.length} zonas extra (${size(extra)} de descarga)`:'No hay zonas extra guardadas',disabled:!extra.length,onclick:async()=>{if(!confirm('¿Borrar las calles de las zonas extra? Quedan el mapa principal y el Valle de Aburrá.'))return;await tx('readwrite',s=>extra.forEach(k=>s.delete(k)));await load();toast('Zonas borradas');openSet()}});
  s.append(el('h2',{},'Ajustes',el('button',{className:'ic',textContent:'✕',ariaLabel:'Cerrar ajustes',onclick:closeSet})),
    el('h3',{textContent:'TU ÍCONO'}),icons,cols,
    el('h3',{textContent:'VOZ'}),check('voz','Indicaciones por voz','Funciona sin internet',ui),pick('estilo','Personalidad',[['clasica','Clásica'],['paisa','Paisa']]),
    pick('vozNombre','Voz',[['','Automática'],...voices.map(v=>[v.name,`${v.name} (${v.lang})`])]),test,
    el('h3',{textContent:'NAVEGACIÓN'}),check('tres','Cámara 3D','Vista inclinada como en Waze',loop),check('brujula','Brújula','Muestra hacia dónde miras con el celular',()=>{if(CFG.brujula)startCompass();else compass=null;draw()}),
    check('km','Avisos de avance','Uno por kilómetro y un resumen al bloquear el celular'),pick('limite','Alerta de velocidad',[[0,'Apagada'],...[30,40,50,60,80,100,120].map(v=>[v,v+' km/h'])]),
    el('h3',{textContent:'MAPA'}),pick('tema','Colores',[['auto','Automático'],['noche','Noche'],['dia','Día']],theme),check('auto','Bajar calles solas','Al mirar una zona nueva. Puede gastar datos móviles',()=>CFG.auto&&checkZone()),verify,wipe,info);
  navigator.storage?.estimate?.().then(e=>info.textContent=`La app usa cerca de ${Math.round(e.usage/1048576)} MB en este celular.`).catch(()=>info.textContent='');
  $('shade').hidden=s.hidden=false;s.scrollTop=0;
  clearInterval(spin);const t0=Date.now(),turn=()=>{for(const b of icons.children){const c=b.firstChild,g=c.getContext('2d');g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,192,180);g.setTransform(3,0,0,3,96,100);drawIcon(g,b.dataset.k,CFG.color,-28+(Date.now()-t0)/40%360,.7)}};turn();spin=setInterval(turn,60);
}
function closeSet(){clearInterval(spin);$('shade').hidden=$('set').hidden=true}
$('gear').onclick=openSet;$('shade').onclick=closeSet;

// ---------- arranque ----------
function restore(){
  let r;try{r=JSON.parse(localStorage.getItem('recorrido'))}catch{}
  if(!r)return;if(r.v!==2){localStorage.removeItem('recorrido');return}
  const s=JSON.parse(localStorage.getItem('avance')||'{}');
  notice('viaje',{title:`Recorrido a ${r.B.n}`,text:`Llevas ${km(s.done||0)}. ¿Seguimos?`,btn:'Continuar',go:()=>{remove('viaje');B=r.B;mode=r.mode;nav.lock=r.lock;nav.done=s.done||0;nav.notice=s.notice||1000;nav.last=s.last||null;nav.ini=s.ini||Date.now();setTrip(r);startNav(false,true)},close:clearSaved});
}
// el distintivo de Netlify flota abajo: subimos los paneles para que no los tape
const lift=()=>document.body.style.setProperty('--lift',[...document.querySelectorAll('body>iframe,body>div>iframe')].some(f=>f.offsetHeight>0)?'46px':'0px');
new MutationObserver(lift).observe(document.body,{childList:true,subtree:false});setTimeout(lift,1500);setTimeout(lift,5000);
theme();loadLand();ui();
openDB().then(async()=>{PARTES=await(await fetch('partes.json')).json();await load();restore()}).catch(()=>toast('El navegador no dejó guardar datos. Ábrela fuera del modo privado.'));
if('serviceWorker'in navigator){
  const had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had)notice('nueva',{title:'Hay una versión nueva',text:'Tus mapas y ajustes se conservan.',btn:'Actualizar',go:()=>location.reload(),close(){}})});
  navigator.serviceWorker.register('sw.js',{updateViaCache:'none'});
}
