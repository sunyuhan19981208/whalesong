import * as T from './three.module.min.js';

const TAU = Math.PI * 2;
const clamp = T.MathUtils.clamp;
const smooth = (a,b,v) => T.MathUtils.smoothstep(v,a,b);
const pigment = value => new T.Color(value);
const ink = {
  back: pigment(0x3b639f), side: pigment(0x55a5bc), light: pigment(0xa6dbed),
  pearl: pigment(0xecece3), pleat: pigment(0xa8c8d1), gold: pigment(0xffe4ad),
  pale: pigment(0xcaf7f1), navy: pigment(0x182f4a)
};

// Nose to caudal peduncle. Each station gives the centre height, body depth and half-width.
const stations = [
  [-14,.52,.08,.08],[-13.4,.48,.76,1.35],[-12.3,.43,1.42,2.24],
  [-10.5,.33,2,2.83],[-8,.23,2.73,3.23],[-5,.15,3.22,3.44],
  [-2,.04,3.38,3.38],[1.3,-.04,3.06,2.98],[4.4,-.12,2.63,2.29],
  [7.5,-.05,2.05,1.62],[10,.08,1.37,1.05],[11.3,.18,1.08,.83],[12.7,.22,.48,.33]
];
function profile(x) {
  let i=0;
  while(i<stations.length-2 && stations[i+1][0]<x)i++;
  const a=stations[i], b=stations[i+1], before=stations[Math.max(0,i-1)], after=stations[Math.min(stations.length-1,i+2)];
  const dx=b[0]-a[0], t=clamp((x-a[0])/dx,0,1), tt=t*t, ttt=tt*t;
  return [1,2,3].map(k=>(2*ttt-3*tt+1)*a[k]+(ttt-2*tt+t)*dx*(b[k]-before[k])/(b[0]-before[0])
    +(-2*ttt+3*tt)*b[k]+(ttt-tt)*dx*(after[k]-a[k])/(after[0]-a[0]));
}
function skinPoint(x,angle,extra=0) {
  const [yc,h,w]=profile(x), ny=Math.sin(angle), nz=Math.cos(angle);
  const throat=smooth(-.01,.86,-ny)*(1-smooth(-2.5,4,x));
  const grooves=throat*(.028+.045*Math.cos(angle*43+.024*x));
  return [x,yc+ny*(h+extra+grooves),nz*(w+extra+grooves)];
}
function hide(x,angle) {
  const ny=Math.sin(angle), flank=Math.cos(angle), edge=-.17+.10*Math.sin(x*.39+1)+.085*smooth(-13,-4,x);
  const c=ink.side.clone().lerp(ink.back,smooth(.0,.84,ny));
  const cloud=.5+.5*Math.sin(x*.65+angle*4+Math.sin(angle*7+x*.22)*1.1);
  c.lerp(ink.light,.22*cloud*smooth(-.12,.39,ny));
  c.lerp(ink.pearl,1-smooth(edge-.05,edge+.08,ny));
  const pleat=smooth(.13,.68,-ny)*(1-smooth(-2,5,x))*(.5+.5*Math.cos(angle*43+x*.024));
  c.lerp(ink.pleat,pleat*.66);
  // Tide marks follow the narrowing flank in two unequal sweeps.
  const sweep=.30+.22*Math.sin(x*.27+.8)+.10*Math.sin(x*.59+1.3);
  const wake=(1-smooth(.015,.066,Math.abs(ny-sweep)))*smooth(-10,-5,x)*(1-smooth(7,12,x));
  const stripe=(1-smooth(.009,.045,Math.abs(ny-sweep-.14)))*smooth(-5,1,x)*(1-smooth(7,9,x));
  c.lerp(ink.pale,wake*.81).lerp(ink.gold,stripe*.75);
  c.multiplyScalar(.965+.035*Math.sin(flank*9+x*.9)*Math.sin(x*1.3-angle*4));
  // Painted lighting keeps the whale luminous when seen against the sky from below.
  c.multiplyScalar(.79+.23*smooth(-1,.30,ny)+.13*smooth(.35,.98,ny));
  return c;
}

// Batches surface ornaments into the same draw as their supporting part.
class PaintedMesh {
  constructor(){this.pos=[];this.col=[];this.indices=[];}
  vertex(p,c){this.pos.push(...p);this.col.push(c.r,c.g,c.b);return this.pos.length/3-1;}
  patch(rows,ring=false){
    for(let j=1;j<rows.length;j++)for(let k=0;k<(ring?rows[j].length:rows[j].length-1);k++){
      const n=(k+1)%rows[j].length;
      this.indices.push(rows[j-1][k],rows[j][k],rows[j-1][n],rows[j-1][n],rows[j][k],rows[j][n]);
    }
  }
  ball(p,r,c){
    const rows=[];
    for(let j=0;j<=6;j++){
      const theta=-Math.PI/2+Math.PI*j/6,row=[];
      for(let k=0;k<12;k++){
        const v=k*TAU/12;
        row.push(this.vertex([p[0]+r[0]*Math.cos(theta)*Math.cos(v),p[1]+r[1]*Math.sin(theta),p[2]+r[2]*Math.cos(theta)*Math.sin(v)],c));
      } rows.push(row);
    } this.patch(rows,true);
  }
  finish(material,name){
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(this.pos,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(this.col,3));geometry.setIndex(this.indices);
    geometry.computeVertexNormals();geometry.computeBoundingSphere();
    const mesh=new T.Mesh(geometry,material);mesh.name=name;return mesh;
  }
}
function bodyGeometry(detail) {
  const body=new PaintedMesh(), rings=[];
  for(let i=0;i<=detail;i++){
    const x=-14+26.7*i/detail,row=[];
    for(let j=0;j<64;j++){
      const angle=j*TAU/64;
      row.push(body.vertex(skinPoint(x,angle),hide(x,angle)));
    }rings.push(row);
  }
  body.patch(rings,true);
  function ribbon(side,x0,x1,angleAt,widthAt,color){
    const contour=[];
    for(let j=0;j<=42;j++){
      const t=j/42,x=x0+(x1-x0)*t,angle=angleAt(t,x);
      const half=widthAt*Math.sin(Math.PI*t)**.55;
      contour.push([-half,half].map(w=>body.vertex(skinPoint(x,side>0?angle+w:Math.PI-angle-w,.053),color)));
    }
    body.patch(contour);
  }
  // Converging throat pleats, long pearl streaks and tide markings remain legible from below.
  for(const s of [-1,1]){
    for(let j=0;j<12;j++){
      const f=j/11;
      ribbon(s,-13.55+.42*f,2.68+1.3*Math.cos(j*.43),
        t=>-.18-(.20+1.15*f)*(.31+.69*Math.sin(t*Math.PI*.88))-.25*t,.017,ink.pleat);
    }
    for(let j=0;j<3;j++){
      const x0=-10+j*1.26, x1=10-j*1.04;
      ribbon(s,x0,x1,t=>.37+j*.16+.24*Math.sin(t*6.2+j*.48)+.09*Math.sin(t*10.5),j===1?.044:.028,j===1?ink.gold:ink.pale);
    }
    for(const [x,a,r] of [[-8.7,.81,.21],[-7.1,.96,.07],[-5.91,.88,.09],[-4.5,.73,.13],[1.9,.86,.20],[3.4,.81,.08],[5.2,.75,.06]]){
      const anchor=skinPoint(x,s>0?a:Math.PI-a,.075);
      const vectors=[[0,r,0],[r*.22,r*.20,0],[r*.88,0,0],[r*.22,-r*.20,0],[0,-r,0],[-r*.22,-r*.2,0],[-r*.88,0,0],[-r*.22,r*.2,0]];
      const mid=body.vertex(anchor,ink.pale),idx=vectors.map(d=>body.vertex([anchor[0]+d[0],anchor[1]+d[1],anchor[2]],ink.gold));
      for(let j=0;j<idx.length;j++)body.indices.push(mid,idx[j],idx[(j+1)%idx.length]);
    }
  }
  // A lower lip describes the rostrum in silhouette, especially at three-quarter view.
  for(const side of [-1,1]){
    const angle=y=>side>0?y:Math.PI-y;
    const mouth=[];
    for(let i=0;i<=26;i++){
      const t=i/26,x=-13.82+8.7*t,theta=-.035-.14*Math.sin(t*Math.PI)+.06*t;
      mouth.push([-.032,.032].map(k=>body.vertex(skinPoint(x,angle(theta+k),.036),ink.navy)));
    } body.patch(mouth);
    let p=skinPoint(-5.30,angle(.12),.015);
    body.ball(p,[.52,.36,.17],ink.navy);
    body.ball([p[0]-.02,p[1]+.005,p[2]+side*.14],[.21,.205,.053],ink.gold);
    body.ball([p[0]-.03,p[1]+.01,p[2]+side*.183],[.083,.14,.034],ink.navy);
    body.ball([p[0]-.104,p[1]+.092,p[2]+side*.21],[.05,.052,.025],ink.pale);
    for(let i=0;i<5;i++){
      const x=-12.8+i*.82,a=.58+.13*Math.sin(i*1.7);
      p=skinPoint(x,angle(a),0);body.ball(p,[.16,.13,.12],ink.light);
    }
  }
  return body;
}
// Cambered cross-sections give the flippers and flukes an airfoil edge and a light underside.
function foil(sections,side,fluke=false){
  const part=new PaintedMesh(),rows=[];
  for(let i=0;i<sections.length;i++){
    const [x,y,z,chord,thickness]=sections[i], t=i/(sections.length-1),row=[];
    for(let j=0;j<20;j++){
      const a=j*TAU/20,across=(1-Math.cos(a))*.5,bend=Math.sin(a);
      const p=[x+(across-.40)*chord,y+bend*thickness+(.06-.16*across)*chord,z*side];
      const c=ink.side.clone().lerp(ink.back,.40+across*.40);
      c.lerp(ink.pearl,bend<-.03?.86:0);
      c.lerp(ink.pale,(1-smooth(.03,.19,across))*.86);
      if((i===sections.length-3||i===sections.length-4)&&across>.45)c.lerp(ink.gold,fluke?.38:.72);
      row.push(part.vertex(p,c));
    } rows.push(row);
  }
  if(side<0)rows.reverse();
  part.patch(rows,true);return part;
}
function makeWhale(material){
  const root=new T.Group(),main=bodyGeometry(70).finish(material,'鲸背、眼眸与腹褶');
  root.add(main);
  const fins=[];
  const pectoral=[
    [0,0,0,2,.53],[-.2,-.22,.8,2.9,.60],[-.63,-.94,2.14,3.16,.53],
    [-.82,-1.82,3.22,3.07,.44],[-.53,-2.75,4.25,2.78,.36],[.66,-3.4,5.48,2.44,.27],
    [1.80,-4.01,6.75,1.92,.18],[3.46,-4.48,7.92,1.27,.13],[5.13,-4.57,8.95,.70,.08],[6.38,-4.40,9.52,.055,.018]];
  for(const s of [-1,1]){
    const mesh=foil(pectoral,s).finish(material,'长胸鳍');mesh.position.set(-3.72,-.51,s*2.87);
    if(s>0)mesh.rotation.y=.24;else mesh.rotation.y=-.30;
    mesh.name=s<0?'左胸鳍':'右胸鳍';root.add(mesh);fins.push(mesh);
  }
  const tail=new T.Group();tail.name='尾柄关节';tail.position.set(11.68,.18,0);root.add(tail);
  const stem=new PaintedMesh(),rows=[];
  for(const [x,y,h,w] of [[-.86,0,.96,.74],[.34,.06,.87,.60],[1.8,.21,.64,.56],[3.14,.39,.42,.69],[4.4,.57,.32,.94],[5,.62,.13,.48]]){
    const row=[];
    for(let i=0;i<28;i++){const a=TAU*i/28;row.push(stem.vertex([x,y+h*Math.sin(a),w*Math.cos(a)],hide(12,a)))}
    rows.push(row);
  } stem.patch(rows,true);tail.add(stem.finish(material,'尾柄'));
  const flukes=new T.Group();flukes.name='尾鳍关节';flukes.position.set(4.12,.55,0);tail.add(flukes);
  const fluke=[
    [.02,.01,0,1.12,.24],[.23,.09,.78,2.08,.30],[.67,.15,1.8,2.65,.32],[1.21,.20,2.98,2.84,.27],
    [1.77,.14,4.10,2.61,.23],[2.56,.07,5.31,2.08,.18],[3.36,-.07,6.37,1.30,.13],[4.08,-.33,7.10,.62,.08],[4.43,-.55,7.42,.04,.01]];
  for(const s of [-1,1])flukes.add(foil(fluke,s,true).finish(material,'双叶尾鳍'));
  // The low, swept dorsal grows out of the rear body.
  const dorsal=new PaintedMesh(),curves=[];
  for(const [x,y,w,h] of [[2.3,2.56,.28,.18],[3.7,2.47,.38,.43],[5.0,2.25,.44,1.17],
      [6.13,2.01,.38,2.15],[6.52,1.85,.24,2.27],[6.76,1.77,.25,.83],[7.27,1.62,.18,.28],[8.12,1.43,.10,.12]]){
    curves.push([dorsal.vertex([x,y,-w],ink.side),dorsal.vertex([x,y+h,0],ink.light),dorsal.vertex([x,y,w],ink.side)]);
  }
  dorsal.patch(curves);root.add(dorsal.finish(material,'弯月背鳍'));
  return {root,fins,tail,flukes};
}
function animate(whale,phase){
  whale.fins.forEach((fin,i)=>{const s=i===0?-1:1;fin.rotation.x=s*(.09+.18*Math.sin(phase-.65));fin.rotation.z=.04*Math.cos(phase);});
  whale.tail.rotation.z=.18*Math.sin(phase+.27);
  whale.flukes.rotation.z=.19*Math.sin(phase-.65);whale.flukes.rotation.x=.22+.10*Math.sin(phase);
}
export function addSkyWhales(group){
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const elder=makeWhale(material);elder.root.name='巡游的星鲸';group.add(elder.root);
  const calfRoot=elder.root.clone(true);calfRoot.name='伴游的幼鲸';group.add(calfRoot);
  const calf={root:calfRoot,fins:['左胸鳍','右胸鳍'].map(n=>calfRoot.getObjectByName(n)),
    tail:calfRoot.getObjectByName('尾柄关节'),flukes:calfRoot.getObjectByName('尾鳍关节')};
  elder.root.scale.setScalar(1.60);calf.root.scale.setScalar(.58);
  const update=time=>{
    const orbit=time*.015;
    elder.root.position.set(-33-20*Math.sin(orbit),51+1.95*Math.sin(time*.12+.5),-51+15*(Math.cos(orbit)-1));
    elder.root.rotation.set(.13+.06*Math.sin(time*.13),-.38-.27*Math.sin(orbit),-.095+.052*Math.sin(time*.21),'YXZ');
    animate(elder,time*.72);
    calf.root.position.set(elder.root.position.x+27+2.2*Math.sin(time*.24),elder.root.position.y+8.7+1.7*Math.sin(time*.32+1),elder.root.position.z-10);
    calf.root.rotation.set(-.15+.13*Math.cos(time*.35),-.48+.13*Math.sin(time*.19),.03+.09*Math.sin(time*.39),'YXZ');
    animate(calf,time*1.02+.68);
  };
  update(0);return update;
}
