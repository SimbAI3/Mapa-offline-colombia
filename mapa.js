// Dibujo del mapa: cámara, capa base, nombres, íconos y ruta.
const $=id=>document.getElementById(id),cv=$('c'),ctx=cv.getContext('2d'),bc=$('base'),bctx=bc.getContext('2d'),buf=document.createElement('canvas');
const NIGHT={bg:'#0d1328',sea:'#070c1c',land:'#151e40',vec:'#0f1530',vecL:'#27315c',vecT:'#5a679c',edge:'#4fd8ff',dep:'#3d4d8c',road:['#35426e','#5566a0','#8d9fe0','#ffc35c'],casing:'#070b18',halo:'#0b1022',city:'#ffffff',town:'#cfd8ff',depT:'#93a4e6',barrio:'#a9b8f5',st:'#dfe5ff',top:'#ffd98f',site:'#9fe8cf',other:'#b8c0da',sky:['#060a1a','#1b2a63'],old:'#5a6590'};
const DAY={bg:'#e9edf5',sea:'#b5d6ef',land:'#f7f9fd',vec:'#d9dfea',vecL:'#b4bed3',vecT:'#8793b3',edge:'#4a8fd0',dep:'#b9c3db',road:['#ffffff','#ffffff','#fdf0c4','#ffc24d'],casing:'#b9c3d6',halo:'#ffffff',city:'#101a38',town:'#35416a',depT:'#6d7bb0',barrio:'#5363a5',st:'#3a4566',top:'#b4560b',site:'#0d7f57',other:'#69738f',sky:['#7fb8ea','#dcebf8'],old:'#a5aec6'};
let T=NIGHT;
let ways=[],grid=new Map(),wide=[],places=[],siteGrid=new Map(),land=null;
let view={y:6.2442,x:-75.5812,z:14};
const PERS=700,cam={b:0,t:0,ax:innerWidth/2,ay:innerHeight/2};
const CELL=2000,SC=1000,MARGIN=.3,NAVSIZE=1800,AHEAD=500;
const isFlat=()=>cam.t===0&&cam.b===0;
const scaleOf=z=>256*2**z/360,scale=()=>scaleOf(view.z);
const merc=lat=>Math.log(Math.tan(Math.PI/4+lat*R/2))/R,unmerc=m=>(2*Math.atan(Math.exp(m*R))-Math.PI/2)/R;
const wrap=a=>((a%360)+540)%360-180;
const bearing=(y1,x1,y2,x2)=>Math.atan2((x2-x1)*Math.cos(y1/1e5*R),y2-y1)/R;

// ---------- cámara: posición -> pantalla, y al revés ----------
function px(lat,lon,mm){
  const S=scale(),gx=(lon-view.x)*S,gy=(merc(view.y)-(mm??merc(lat)))*S;
  if(isFlat())return[cam.ax+gx,cam.ay+gy,1];
  const b=cam.b*R,t=cam.t*R,rx=gx*Math.cos(b)+gy*Math.sin(b),ry=-gx*Math.sin(b)+gy*Math.cos(b),den=PERS-ry*Math.sin(t);
  if(den<PERS*.25)return null; // detrás de la cámara
  const k=PERS/den;return[cam.ax+rx*k,cam.ay+ry*Math.cos(t)*k,k];
}
function geo(sx,sy){
  const S=scale(),b=cam.b*R,t=cam.t*R,u=sx-cam.ax,v=sy-cam.ay,ry=v*PERS/(Math.cos(t)*PERS+v*Math.sin(t)),k=PERS/(PERS-ry*Math.sin(t)),rx=u/k;
  return[unmerc(merc(view.y)-(rx*Math.sin(b)+ry*Math.cos(b))/S),view.x+(rx*Math.cos(b)-ry*Math.sin(b))/S];
}

// ---------- límites: Colombia y hasta la mitad de los vecinos ----------
const EDGE={s:-9,n:16.5,w:-84.5,e:-62.5};
const minZoom=()=>Math.max(5,Math.log2(Math.max(innerWidth/46,innerHeight/52)*360/256));
function clampView(){
  view.z=Math.min(18.5,Math.max(minZoom(),view.z));
  const S=scale(),hw=innerWidth/2/S,hh=innerHeight/2/S,a=merc(EDGE.s),b=merc(EDGE.n),m=merc(view.y);
  view.x=hw*2>=EDGE.e-EDGE.w?(EDGE.e+EDGE.w)/2:Math.max(EDGE.w+hw,Math.min(EDGE.e-hw,view.x));
  view.y=unmerc(hh*2>=b-a?(a+b)/2:Math.max(a+hh,Math.min(b-hh,m)));
}

// ---------- índices ----------
function index(){
  grid=new Map();wide=[];
  for(const w of ways){
    let a=1e9,b=1e9,c=-1e9,d=-1e9;
    for(let i=0;i<w.p.length;i+=2){a=Math.min(a,w.p[i]);c=Math.max(c,w.p[i]);b=Math.min(b,w.p[i+1]);d=Math.max(d,w.p[i+1])}
    w.box=[a,b,c,d];
    if(!w.m){w.m=new Int32Array(w.p.length/2);for(let i=0;i<w.m.length;i++)w.m[i]=Math.round(merc(w.p[2*i]/1e5)*1e5)}
    if(w.c<=3)wide.push(w);
    for(let y=Math.floor(a/CELL);y<=Math.floor(c/CELL);y++)for(let x=Math.floor(b/CELL);x<=Math.floor(d/CELL);x++){const k=y+','+x;(grid.get(k)||grid.set(k,[]).get(k)).push(w)}
  }
  siteGrid=new Map();
  for(const q of places){if(/^(Ciudad|Pueblo)$/.test(q[1]))continue;const k=Math.floor(q[2]/SC)+','+Math.floor(q[3]/SC);(siteGrid.get(k)||siteGrid.set(k,[]).get(k)).push(q)}
}
function streetNear(lat,lon){
  const y=lat*1e5,x=lon*1e5;let best='',bd=120;
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const w of grid.get((Math.floor(y/CELL)+a)+','+(Math.floor(x/CELL)+b))||[])if(w.n)
    for(let i=0;i<w.p.length;i+=2){const d=dist(y,x,w.p[i],w.p[i+1]);if(d<bd){bd=d;best=w.n}}
  return best;
}
const dec=f=>{const n=f.length/2,p=new Int32Array(f.length),m=new Int32Array(n);p[0]=f[0];p[1]=f[1];for(let i=2;i<f.length;i++)p[i]=p[i-2]+f[i];
  let a=1e9,b=1e9,c=-1e9,d=-1e9;for(let i=0;i<n;i++){m[i]=Math.round(merc(p[2*i]/1e5)*1e5);a=Math.min(a,p[2*i]);c=Math.max(c,p[2*i]);b=Math.min(b,p[2*i+1]);d=Math.max(d,p[2*i+1])}
  return{p,m,box:[a,b,c,d]}};
async function loadLand(){
  try{const j=await(await fetch('vista.json')).json();
    land={pai:(j.pai||[]).map(p=>({n:p[0],y:p[1],x:p[2],rings:p[3].map(dec)})),dep:j.dep.map(d=>({n:d[0],y:d[1],x:d[2],size:d[3],rings:d[4].map(dec)})),via:j.via.map(v=>({c:v[0],...dec(v.slice(1))})),cid:j.cid};invalidate();
  }catch{}
}

// ---------- capa base: se dibuja por tandas y luego solo se mueve ----------
const TOP={'Centro comercial':1,'Hospital':1,'Universidad':1,'Estadio':1,'Aeropuerto':1,'Terminal':1,'Parque':2,'Clínica':2,'Colegio':2,'Conjunto residencial':2,'Edificio residencial':2,'Supermercado':2,'Hotel':2,'Estación':2,'Templo':2};
let shownView=null,job=0,busy=false,timer=0,live=[],onBase=()=>{};
function goal(){ // centro ideal de la capa base; en 3D va adelantado
  if(isFlat())return{y:view.y,x:view.x};
  const S=scale(),b=cam.b*R;return{y:unmerc(merc(view.y)+Math.cos(b)*AHEAD/S),x:view.x+Math.sin(b)*AHEAD/S};
}
function place(){
  if(!shownView)return;
  const S=scale(),dx=(shownView.x-view.x)*S,dy=(merc(view.y)-merc(shownView.y))*S,s=2**(view.z-shownView.z);
  bc.style.transform=`translate(${cam.ax}px,${cam.ay}px)`+(isFlat()?'':` perspective(${PERS}px) rotateX(${cam.t}deg) rotateZ(${-cam.b}deg)`)+` translate(${dx}px,${dy}px) scale(${s})`;
}
function stale(){
  const v=shownView,flat=isFlat();
  if(!v||v.w!==innerWidth||v.h!==innerHeight)return 2;
  const S=scale(),g=goal(),dx=Math.abs(g.x-v.x)*S,dy=Math.abs(merc(g.y)-merc(v.y))*S,dz=Math.abs(view.z-v.z);
  if(!flat)return v.flat||dz>.5||Math.hypot(dx,dy)>170||v.dirty?2:0;
  if(!v.flat||dz>1||dx>innerWidth*MARGIN||dy>innerHeight*MARGIN)return 2;
  return dz>.01||dx>40||dy>40||v.dirty?1:0;
}
function refresh(){
  place();const n=stale();if(!n||busy&&n===2)return;
  if(n===2){clearTimeout(timer);timer=0;renderBase();return}
  if(pts.size){clearTimeout(timer);timer=0}
  if(!timer)timer=setTimeout(()=>{timer=0;renderBase()},pts.size?250:80);
}
function invalidate(){shownView=null;job++;busy=false;draw()}
function dirty(){if(shownView)shownView.dirty=true}
function renderBase(){
  const id=++job,flat=isFlat(),g0=goal();busy=true;
  const d=flat?Math.min(devicePixelRatio||1,2):1.4,W=flat?Math.round(innerWidth*(1+2*MARGIN)):NAVSIZE,H=flat?Math.round(innerHeight*(1+2*MARGIN)):NAVSIZE;
  const v={...g0,z:view.z,w:innerWidth,h:innerHeight,flat},S=scale(),cm=merc(v.y)*1e5;
  buf.width=Math.round(W*d);buf.height=Math.round(H*d);
  const g=buf.getContext('2d');g.setTransform(d,0,0,d,0,0);g.fillStyle=T.bg;g.fillRect(0,0,W,H);g.lineCap=g.lineJoin='round';
  const ox=W/2-v.x*S,oy=H/2+cm*S/1e5,f=S/1e5;
  const box=[unmerc(cm/1e5-H/2/S)*1e5,(v.x-W/2/S)*1e5,unmerc(cm/1e5+H/2/S)*1e5,(v.x+W/2/S)*1e5];
  const z=v.z,max=z<8?1:z<10?2:z<11.5?3:z<13.5?4:z<14.5?8:z<15.5?10:12;
  const far=z<10.5&&land,ring=q=>{for(let j=0;j<q.m.length;j++){const x=q.p[2*j+1]*f+ox,y=oy-q.m[j]*f;j?g.lineTo(x,y):g.moveTo(x,y)}g.closePath()};
  if(far){
    g.fillStyle=T.sea;g.fillRect(0,0,W,H);
    // países vecinos: solo silueta, para ubicarse
    g.beginPath();for(const D of land.pai)for(const q of D.rings)if(q.box[2]>=box[0]&&q.box[0]<=box[2]&&q.box[3]>=box[1]&&q.box[1]<=box[3])ring(q);
    g.fillStyle=T.vec;g.fill();g.strokeStyle=T.vecL;g.lineWidth=1.2;g.stroke();
    g.beginPath();for(const D of land.dep)D.rings.forEach(ring);
    g.strokeStyle=T.edge+'55';g.lineWidth=7;g.stroke();g.strokeStyle=T.edge;g.lineWidth=2.5;g.stroke();g.fillStyle=T.land;g.fill();g.strokeStyle=T.dep;g.lineWidth=1;g.stroke();
  }
  let list=far?land.via.filter(q=>q.c<=(z<7?0:z<8.5?1:2)):wide;
  if(!far&&z>=10){const set=new Set();
    for(let y=Math.floor(box[0]/CELL);y<=Math.floor(box[2]/CELL);y++)for(let x=Math.floor(box[1]/CELL);x<=Math.floor(box[3]/CELL);x++)for(const q of grid.get(y+','+x)||[])set.add(q);
    list=set}
  const layers=[[],[],[],[]],tiny=2.5/f;
  for(const q of list){const b=q.box;if(q.c<=max&&b[2]>=box[0]&&b[0]<=box[2]&&b[3]>=box[1]&&b[1]<=box[3]&&(far||q.c<=4||b[2]-b[0]>tiny||b[3]-b[1]>tiny))layers[far?(q.c?3-q.c:3):q.c<=1?3:q.c<=3?2:q.c===4?1:0].push(q)}
  const k=(z<7?.3:z<9?.42:z<12?.6:z<15?1:z<16.5?1.7:2.4)*(flat?1:1.6),lw=[2.2,3.5,4,5],todo=[],thin=z<14&&T===NIGHT||far;
  for(const pass of thin?[1]:[0,1])layers.forEach((l,i)=>{for(let a=0;a<l.length;a+=400)todo.push([pass,i,l,a])});
  let t=0;
  (function batch(){
    if(id!==job)return;
    const until=performance.now()+10;
    while(t<todo.length&&performance.now()<until){
      const[pass,i,l,a]=todo[t++];
      g.strokeStyle=pass?(far&&T===DAY&&i<3?'#c9a14a':T.road[i]):T.casing;g.lineWidth=lw[i]*k+(pass?0:z<14?1.5:3);g.beginPath();
      for(let n=a;n<Math.min(a+400,l.length);n++){
        const q=l[n],p=q.p,m=q.m,last=m.length-1;let X=p[1]*f+ox,Y=oy-m[0]*f;g.moveTo(X,Y);
        for(let j=1;j<=last;j++){const x=p[2*j+1]*f+ox,y=oy-m[j]*f;if(j===last||Math.abs(x-X)+Math.abs(y-Y)>2){g.lineTo(x,y);X=x;Y=y}}
      }
      g.stroke();
    }
    if(t<todo.length){requestAnimationFrame(batch);return}
    if(flat){labels(g,z,W,H,x=>x*f+ox,y=>oy-merc(y/1e5)*1e5*f,box,list);live=[]}
    else{groundRoute(g,x=>x*f+ox,m=>oy-m*f);live=liveLabels(list,box)}
    bc.width=buf.width;bc.height=buf.height;bc.style.width=W+'px';bc.style.height=H+'px';bc.style.left=-W/2+'px';bc.style.top=-H/2+'px';
    bctx.drawImage(buf,0,0);shownView=v;busy=false;place();onBase();
  })();
}
function sitesIn(box){const o=[];if((box[2]-box[0])*(box[3]-box[1])/SC/SC<4000)for(let y=Math.floor(box[0]/SC);y<=Math.floor(box[2]/SC);y++)for(let x=Math.floor(box[1]/SC);x<=Math.floor(box[3]/SC);x++)for(const q of siteGrid.get(y+','+x)||[])o.push(q);return o}
function writer(g,W,H,used){
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  return(t,x,y,size,color,o={})=>{ // escribe solo si no choca con un nombre más importante
    if(x<0||y<0||x>W||y>H)return false;
    g.font=`${o.w||600} ${size}px system-ui`;const w=g.measureText(t).width/2+4,h=size/2+3,dy=o.dot?-(h+3):0,b=[x-w,y+dy-h,x+w,y+dy+h+(o.dot?6:0)];
    if(used.some(u=>b[0]<u[2]&&b[2]>u[0]&&b[1]<u[3]&&b[3]>u[1]))return false;
    used.push(b);
    if(o.dot){g.fillStyle=o.dot;g.strokeStyle=T.halo;g.lineWidth=2;g.beginPath();g.arc(x,y,o.r||3,0,7);g.fill();g.stroke()}
    g.strokeStyle=T.halo;g.lineWidth=3.5;g.strokeText(t,x,y+dy);g.fillStyle=color;g.fillText(t,x,y+dy);return true};
}
function labels(g,z,W,H,X,Y,box,list){
  const put=writer(g,W,H,[]),inside=(y,x)=>y>box[0]&&y<box[2]&&x>box[1]&&x<box[3];
  if(land){
    if(z>=5.8&&z<13.5)for(const c of land.cid)if(c[3]===0&&(z>=6.6||c[4]>=700000)&&inside(c[1],c[2]))put(c[0].replace(' de Indias',''),X(c[2]),Y(c[1]),z<8?12:15,T.city,{w:700,dot:'#ff9f2e',r:4});
    if(z<9.5)for(const p of land.pai)if(p.n&&inside(p.y*1e5,p.x*1e5))put(p.n.toUpperCase(),X(p.x*1e5),Y(p.y*1e5),z<6.5?11:14,T.vecT,{w:800});
    if(z<9)for(const d of land.dep)if(d.size*scaleOf(z)/100>34&&inside(d.y,d.x))put(d.n.replace(', Distrito Capital','').toUpperCase(),X(d.x),Y(d.y),z<6.5?9:z<7.5?11:13,T.depT,{w:700});
    if(z>=7.6&&z<14)for(const c of land.cid)if(c[3]===1&&inside(c[1],c[2]))put(c[0],X(c[2]),Y(c[1]),z<9?11:14,T.city,{w:700,dot:'#ff9f2e',r:3});
    if(z>=8.8&&z<14.5)for(const c of land.cid)if(c[3]===2&&inside(c[1],c[2]))put(c[0],X(c[2]),Y(c[1]),z<10.5?11:13,T.town,{dot:'#8d9fe0',r:2.5});
  }
  if(z<12.3)return;
  const near=sitesIn(box),some=(from,lim,test,size,col,o)=>{let n=0;if(z>=from)for(const q of near){if(n>=lim)break;if(test(q)&&put(q[0],X(q[3]),Y(q[2]),size,col,o))n++}};
  if(z<17)some(0,70,q=>q[1]==='Barrio',z<14?11:13,T.barrio,{w:700});
  some(14.3,40,q=>TOP[q[1]]===1,12,T.top,{dot:'#ff8a3d',r:4});
  if(z>=15.3){let n=0;const seen=new Set();for(const q of list){if(n>=50)break;if(!q.n||seen.has(q.n))continue;const h=q.m.length>>1;if(put(q.n,X(q.p[2*h+1]),Y(q.p[2*h]),11,T.st)){seen.add(q.n);n++}}}
  some(16,40,q=>TOP[q[1]]===2,11,T.site,{dot:'#22c585',r:3});
  some(17,40,q=>!TOP[q[1]]&&!/^(Barrio|Caserío|Vereda)/.test(q[1]),10,T.other,{dot:'#7c88b5',r:2.5});
}
// nombres que se quedan derechos en la vista 3D
function liveLabels(list,box){
  const cy=view.y*1e5,cx=view.x*1e5,best=new Map(),o=[];
  for(const q of list){if(!q.n||q.c>9)continue;for(let h=q.m.length>>1,i=0;i<1;i++){const d=Math.hypot(q.p[2*h]-cy,q.p[2*h+1]-cx);const b=best.get(q.n);if(!b||d<b[0])best.set(q.n,[d,q.p[2*h],q.p[2*h+1],q.c])}}
  for(const[n,b]of[...best].sort((a,b)=>a[1][0]-b[1][0]).slice(0,55))o.push([n,b[1]/1e5,b[2]/1e5,0]);
  for(const q of sitesIn(box).filter(q=>TOP[q[1]]===1).slice(0,30))o.unshift([q[0],q[2]/1e5,q[3]/1e5,1]);
  for(const l of o)l.push(merc(l[1]));
  return o;
}

// ---------- ruta ----------
function groundRoute(g,X,Y){ // en 3D la ruta va pintada sobre el suelo
  if(!trip)return;
  const P=trip.path,M=trip.m,s=Math.max(0,trip.at.i),line=(a,b)=>{g.beginPath();for(let i=a;i<=b;i++)i===a?g.moveTo(X(P[i][1]),Y(M[i])):g.lineTo(X(P[i][1]),Y(M[i]));g.stroke()};
  if(s>0){g.strokeStyle=T.old;g.lineWidth=9;line(0,s)}
  g.strokeStyle='#0b3fae';g.lineWidth=20;line(s,P.length-1);g.strokeStyle='#29a8ff';g.lineWidth=14;line(s,P.length-1);
  const st=nav.on&&trip.steps[trip.next];
  if(st&&st.type!=='fin'){ // flecha blanca en el próximo giro
    const at=m=>{const q=along(m);return[X(q.x),Y(merc(q.y/1e5)*1e5)]},L=26/ (scale()/1e5)/1.11;
    const c=trip.cum[st.i],pt=[];for(let i=-10;i<=10;i++)pt.push(at(c+i/10*L*1.4));
    g.strokeStyle='#fff';g.lineWidth=7;g.beginPath();pt.forEach((q,i)=>i?g.lineTo(...q):g.moveTo(...q));g.stroke();
    const e=pt[20],a=Math.atan2(e[1]-pt[17][1],e[0]-pt[17][0]);g.fillStyle='#fff';g.beginPath();g.moveTo(e[0]+16*Math.cos(a),e[1]+16*Math.sin(a));g.lineTo(e[0]+12*Math.cos(a+2.2),e[1]+12*Math.sin(a+2.2));g.lineTo(e[0]+12*Math.cos(a-2.2),e[1]+12*Math.sin(a-2.2));g.fill();
  }
}
function flatRoute(){
  const P=trip.path,s=nav.on?trip.at.i:0,line=(a,b)=>{ctx.beginPath();let X0,Y0;for(let i=a;i<=b;i++){const[X,Y]=px(0,P[i][1]/1e5,trip.m[i]/1e5);if(i===a||i===b||Math.abs(X-X0)+Math.abs(Y-Y0)>3){i===a?ctx.moveTo(X,Y):ctx.lineTo(X,Y);X0=X;Y0=Y}}};
  if(s>0){line(0,s);ctx.strokeStyle=T.old;ctx.lineWidth=6;ctx.stroke()}
  line(s,P.length-1);
  for(const[c,w]of[['#1d7dff44',17],['#0f4fc4',10],['#38b6ff',6]]){ctx.strokeStyle=c;ctx.lineWidth=w;ctx.stroke()}
  ctx.setLineDash([1,18]);ctx.lineDashOffset=-(Date.now()/35)%19;ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.stroke();ctx.setLineDash([]);
}

// ---------- íconos 3D ----------
const ICONS={flecha:'Flecha',punto:'Punto',carro:'Carro',taxi:'Taxi',moto:'Moto',bici:'Bici',camion:'Camión',nave:'Nave'};
const COLORS=['#2b9dff','#ff4f81','#22c585','#ffb02e','#8f6bff','#eef2ff'];
const shade=(h,k)=>'#'+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(h.slice(i,i+2),16)*k)).toString(16).padStart(2,'0')).join('');
function solid(g,P,z,h,top,side,a,q){
  const c=Math.cos(a),s=Math.sin(a),at=(p,u)=>[p[0]*c-p[1]*s,(p[0]*s+p[1]*c)*q-u],poly=(l,col)=>{g.fillStyle=col;g.beginPath();l.forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p));g.fill()};
  P.forEach((p,i)=>{const n=P[(i+1)%P.length];poly([at(p,z),at(n,z),at(n,z+h),at(p,z+h)],side)});poly(P.map(p=>at(p,z+h)),top);
}
const bx=(w,a,b,x=0,y=0)=>[[x-w,y+a],[x+w,y+a],[x+w,y+b],[x-w,y+b]];
function drawIcon(g,kind,col,deg,q=.75){
  const a=deg*R,D=shade(col,.62),L=shade(col,1.25),s=(...r)=>solid(g,...r,a,q);
  g.fillStyle='#0005';g.beginPath();g.ellipse(2,4,19,19*q,0,0,7);g.fill();
  if(kind==='punto'){g.fillStyle='#fff';g.beginPath();g.arc(0,0,13,0,7);g.fill();g.fillStyle=col;g.beginPath();g.arc(0,0,9.5,0,7);g.fill();return}
  if(kind==='flecha'){s([[0,-24],[18,17],[0,8],[-18,17]],3,5,'#ffffff','#b9c6e6');s([[0,-19],[13,12],[0,5],[-13,12]],8,3,col,D);return}
  if(kind==='carro'||kind==='taxi'){
    if(kind==='taxi'){col='#ffd21f'}const d=shade(col,.65);
    for(const y of[-11,11])for(const x of[-10,10])s(bx(3,-5,5,x,y),0,5,'#333a4d','#14182a');
    s([[-10,-16],[-6,-21],[6,-21],[10,-16],[11,18],[-11,18]],3,7,col,d);s(bx(8.5,-7,12),10,7,'#dff3ff','#4f9fcc');s(bx(7,-3,9),17,1.5,L,d);
    if(kind==='taxi')s(bx(4,1,5),18,4,'#fff','#c9c9c9');return}
  if(kind==='camion'){for(const y of[-14,6,15])s(bx(12,y-3,y+3),0,5,'#333a4d','#14182a');s(bx(10,-22,-9),3,13,col,D);s(bx(8,-21.5,-17),10,4,'#dff3ff','#4f9fcc');s(bx(11,-7,20),4,18,'#f3f5fb','#b3bbd0');return}
  if(kind==='nave'){s([[0,-6],[21,14],[8,12],[-8,12],[-21,14]],5,3,D,shade(col,.4));s([[0,-25],[7,-6],[6,14],[-6,14],[-7,-6]],5,8,col,D);s([[0,-12],[3.5,-3],[0,4],[-3.5,-3]],13,3,'#dff3ff','#4f9fcc');g.fillStyle='#ffb02ecc';const c=Math.cos(a),n=Math.sin(a),r=5+Math.random()*3;g.beginPath();g.arc(-n*18,c*18*q-6,r,0,7);g.fill();return}
  const M=kind==='moto',w=M?3.4:2;for(const y of[-15,15])s(bx(w,-8,8,0,y),0,8,'#4a5370','#171b2c');
  if(M){s([[-4,-15],[4,-15],[6.5,-6],[6,6],[4,17],[-4,17],[-6.5,6],[-6.5,-6]],5,6,col,D);s(bx(4.5,3,15),11,2,'#1d2338','#0e1220')}else s(bx(1.6,-13,13),6,3,col,D);
  s([[-11,-9],[-9,-12],[9,-12],[11,-9],[9,-8],[-9,-8]],11,2,'#dfe4f2','#8a93b0');
  s([[-7,-4],[7,-4],[6,7],[-6,7]],M?12:10,6,M?'#33406b':L,M?'#1a2342':D);
  const n=Math.sin(a),c=Math.cos(a),hx=n*0,hy=-20;g.fillStyle=M?D:'#c99a70';g.beginPath();g.arc(hx,hy+1.5,6.2,0,7);g.fill();g.fillStyle=M?L:'#ffe0bd';g.beginPath();g.arc(hx,hy,6,0,7);g.fill();
  if(M&&c>-.2){g.fillStyle='#ffffff55';g.beginPath();g.arc(-2,hy-2,2,0,7);g.fill()}
}
function pin(p,color,t){
  const q=px(p[0],p[1]);if(!q||q[2]<.3)return;const[X,Y,k]=q,s=Math.min(1.3,Math.max(.6,k));
  ctx.save();ctx.translate(X,Y);ctx.scale(s,s);ctx.fillStyle='#0006';ctx.beginPath();ctx.ellipse(0,0,9,4,0,0,7);ctx.fill();
  ctx.fillStyle=color;ctx.strokeStyle='#fff';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(0,0);ctx.bezierCurveTo(-22,-22,-13,-42,0,-42);ctx.bezierCurveTo(13,-42,22,-22,0,0);ctx.fill();ctx.stroke();
  ctx.fillStyle='#fff';ctx.font='bold 14px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(t,0,-27);ctx.restore();
}

// ---------- capa de encima ----------
let pending=false;
function draw(){if(!pending){pending=true;requestAnimationFrame(paint)}}
function paint(){
  pending=false;if(isFlat())clampView();refresh();
  const d=Math.min(devicePixelRatio||1,2),W=innerWidth,H=innerHeight;
  if(cv.width!==Math.round(W*d)||cv.height!==Math.round(H*d)){cv.width=Math.round(W*d);cv.height=Math.round(H*d)}
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,W,H);ctx.lineCap=ctx.lineJoin='round';
  const flat=isFlat(),pos=shownPos;
  if(trip&&flat)flatRoute();
  let fog=0;
  if(!flat){
    if(trip&&nav.on){ // puntos que avanzan por la ruta
      ctx.fillStyle='#fff';const m0=trip.cum[trip.at.i]+trip.at.f;
      for(let m=m0+(Date.now()/60)%28;m<Math.min(trip.meters,m0+520);m+=28){const a=along(m),q=px(a.y/1e5,a.x/1e5);if(q&&q[2]>.4){ctx.globalAlpha=Math.min(1,q[2]);ctx.beginPath();ctx.ellipse(q[0],q[1],3*q[2],2.2*q[2],0,0,7);ctx.fill()}}ctx.globalAlpha=1;
    }
    const t=cam.t*R,r=1250;fog=cam.ay-r*Math.cos(t)*PERS/(PERS+r*Math.sin(t));
    if(cam.t>25){const g=ctx.createLinearGradient(0,0,0,fog+70);g.addColorStop(0,T.sky[0]);g.addColorStop(Math.max(0,Math.min(1,fog/(fog+70))),T.sky[1]);g.addColorStop(1,T.sky[1]+'00');ctx.fillStyle=g;ctx.fillRect(0,0,W,fog+70)}
    const used=pos?(()=>{const q=px(pos.y,pos.x);return q?[[q[0]-45,q[1]-50,q[0]+45,q[1]+45]]:[]})():[],put=writer(ctx,W,H,used);
    for(const[n,la,lo,k,m]of live){const q=px(la,lo,m);if(!q||q[1]<fog+45||q[2]<.45)continue;const s=Math.round(8+6*Math.min(1.15,q[2]));put(n,q[0],q[1],s,k?T.top:T.st,k?{dot:'#ff8a3d',r:4}:{w:700})}
  }
  if(A&&!nav.on)pin(A,'#22c585','A');
  if(B)pin(B.p,'#ff4f81','B');
  if(pos){
    const q=px(pos.y,pos.x);if(!q)return;const[X,Y]=q,hd=pos.h-cam.b;
    ctx.save();ctx.translate(X,Y);
    if(flat){
      const rad=Math.min(160,acc*scale()/111195/Math.cos(pos.y*R));if(rad>24){ctx.fillStyle='#2b9dff22';ctx.beginPath();ctx.arc(0,0,rad,0,7);ctx.fill()}
      if(compass!==null){ctx.save();ctx.rotate(compass*R);const g=ctx.createRadialGradient(0,0,10,0,0,78);g.addColorStop(0,'#3fb4ffcc');g.addColorStop(1,'#3fb4ff00');ctx.fillStyle=g;ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,78,-Math.PI/2-.5,-Math.PI/2+.5);ctx.fill();ctx.restore()}
    }
    const r=20+(Date.now()%1600)/1600*26;ctx.strokeStyle=`rgba(80,190,255,${1-(r-20)/26})`;ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(0,0,r*1.2,r*(flat?1.2:.8),0,0,7);ctx.stroke();
    const s=flat?1.25:1.7;ctx.scale(s,s);drawIcon(ctx,CFG.icono,CFG.color,hd,flat?.78:.66);ctx.restore();
  }
}
