// Grafo de calles y rutas. Coordenadas en grados * 1e5.
const CLS=['motorway','trunk','primary','secondary','tertiary','unclassified','residential','living_street','service','pedestrian','cycleway','track','footway'];
const SPEED={car:[80,70,45,40,35,25,25,10,12,0,0,15,0],bike:[0,15,15,15,15,14,14,8,10,6,16,9,0],foot:[0,4.5,4.5,4.5,4.5,4.5,4.5,4.5,4.5,5,4.5,4,5]};
const R=Math.PI/180;
function dist(y1,x1,y2,x2){const dx=(x2-x1)*Math.cos((y1+y2)/2e5*R),dy=y2-y1;return Math.hypot(dx,dy)*1.11195}// metros

// way: {id,c:clase,o:sentido(0,1,-1),n:nombre,p:Int32Array[lat,lon,...]}
function fromTile(t){
  return t.w.map(r=>{const p=new Int32Array(r.length-4);p[0]=r[4];p[1]=r[5];
    for(let i=2;i<p.length;i++)p[i]=p[i-2]+r[i+4];
    return {id:r[0],c:r[1],o:r[2],n:t.n[r[3]],p}});
}

function buildGraph(ways){
  let total=0;for(const w of ways)total+=w.p.length/2;
  const ids=new Map(),lat=new Int32Array(total),lon=new Int32Array(total),head=new Int32Array(total).fill(-1);
  const to=new Int32Array(total*2),next=new Int32Array(total*2),info=new Uint8Array(total*2),way=new Int32Array(total*2);
  let n=0,e=0,wi=-1;
  const node=(y,x)=>{const k=(y+9000000)*36000001+(x+18000000);let i=ids.get(k);if(i===undefined){i=n++;ids.set(k,i);lat[i]=y;lon[i]=x}return i};
  // info: clase (4 bits) + 16 si va contra el sentido
  const edge=(u,v,f)=>{to[e]=v;way[e]=wi;info[e]=f;next[e]=head[u];head[u]=e++};
  for(const w of ways){wi++;let prev=-1;
    for(let i=0;i<w.p.length;i+=2){const v=node(w.p[i],w.p[i+1]);
      if(prev>=0&&prev!==v){edge(prev,v,w.c|(w.o===-1?16:0));edge(v,prev,w.c|(w.o===1?16:0))}
      prev=v}}
  return {n,lat,lon,head,to,next,info,way};
}

function usable(f,mode){return SPEED[mode][f&15]>0&&!((f&16)&&mode!=='foot')}
function nearest(g,y,x,mode){
  let best=-1,bd=Infinity;
  for(let i=0;i<g.n;i++){
    const d=dist(y,x,g.lat[i],g.lon[i]);if(d>=bd)continue;
    for(let e=g.head[i];e>=0;e=g.next[e])if(usable(g.info[e],mode)){best=i;bd=d;break}
  }
  return {node:best,d:bd};
}

// avoid: nodos ya usados por otra ruta; se encarecen para encontrar una alterna
function route(g,s,t,mode,avoid){
  const cost=new Float64Array(g.n).fill(Infinity),from=new Int32Array(g.n).fill(-1),via=new Int32Array(g.n).fill(-1),done=new Uint8Array(g.n);
  const vmax=Math.max(...SPEED[mode])/3.6,heap=[];
  const h=i=>dist(g.lat[i],g.lon[i],g.lat[t],g.lon[t])/vmax;
  const push=(f,i)=>{let k=heap.length;heap.push(null);while(k){const p=(k-1)>>1;if(heap[p][0]<=f)break;heap[k]=heap[p];k=p}heap[k]=[f,i]};
  const pop=()=>{const top=heap[0],last=heap.pop();if(heap.length){let k=0;for(;;){let c=2*k+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1][0]<heap[c][0])c++;if(heap[c][0]>=last[0])break;heap[k]=heap[c];k=c}heap[k]=last}return top[1]};
  cost[s]=0;push(h(s),s);
  while(heap.length){
    const u=pop();if(u===t)break;if(done[u])continue;done[u]=1;
    for(let e=g.head[u];e>=0;e=g.next[e]){
      const f=g.info[e];if(!usable(f,mode))continue;
      const v=g.to[e],c=cost[u]+dist(g.lat[u],g.lon[u],g.lat[v],g.lon[v])/(SPEED[mode][f&15]/3.6)*(avoid&&avoid[u]&&avoid[v]?1.7:1);
      if(c<cost[v]){cost[v]=c;from[v]=u;via[v]=e;push(c+h(v),v)}
    }
  }
  if(cost[t]===Infinity)return null;
  // path: puntos; cross: 1 si es un cruce real; way: vía por la que se llega a cada punto
  const path=[],cross=[],way=[];let m=0;
  for(let i=t;i>=0;i=from[i]){
    path.push([g.lat[i],g.lon[i]]);way.push(via[i]<0?-1:g.way[via[i]]);
    const nb=new Set();for(let e=g.head[i];e>=0;e=g.next[e])if(usable(g.info[e]&15,mode))nb.add(g.to[e]);
    cross.push(nb.size>2?1:0);
    if(i===s)break;
    m+=dist(g.lat[i],g.lon[i],g.lat[from[i]],g.lon[from[i]]);
  }
  return {path:path.reverse(),cross:cross.reverse(),way:way.reverse(),meters:m,seconds:cost[t]};
}
if(typeof module!=='undefined')module.exports={fromTile,buildGraph,nearest,route,dist};
