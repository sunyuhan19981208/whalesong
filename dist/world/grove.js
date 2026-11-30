import * as T from './three.module.min.js';

const TAU = Math.PI * 2;
const mix = (a,b,t) => a+(b-a)*t;
const color = h => new T.Color(h);
const v = (x,y,z) => new T.Vector3(x,y,z);
function randomStream(seed){
  return () => {seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}
const groves={
  alder: [0x214f47,0x538054,0x92b863,0xc2d77e],
  birch: [0x2d6552,0x74a953,0xb3cf68,0xe0ed9d],
  gold: [0x765d40,0xc08e46,0xeeb456,0xffde89],
  lilac: [0x665772,0xb78ba7,0xe7b6ce,0xffdae1],
  fir: [0x29494b,0x427665,0x70a184,0xa5c49b],
};

// Position, continuous normals and painted vertex colors are shared by WebGL and the CPU renderer.
class PaintedGeometry {
  constructor(){this.points=[];this.colors=[];this.normals=[];this.indices=[];this.sprays=[];}
  point(p,c,n){const i=this.points.length/3;this.points.push(p.x,p.y,p.z);this.colors.push(c.r,c.g,c.b);this.normals.push(n.x,n.y,n.z);return i;}
  tri(a,b,c){this.indices.push(a,b,c);}
  quad(a,b,c,d){this.indices.push(a,b,d,b,c,d);}
  finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));g.setIndex(this.indices);g.computeBoundingSphere();return g;
  }
}
const up=v(0,1,0);
function bark(mesh,points,radii,rng,birch,segments=8){
  const light=color(birch?0xd0c9a2:0x9c8165),shade=color(birch?0x69776e:0x4f4a43);
  const depth=Array.from({length:segments},()=>.80+.27*rng());
  let prev=[];
  for(let j=0;j<points.length;j++){
    const axis=points[Math.min(j+1,points.length-1)].clone().sub(points[Math.max(j-1,0)]).normalize();
    const first=v(0,0,1).cross(axis).normalize(),second=axis.clone().cross(first).normalize();
    const ring=[];
    for(let i=0;i<segments;i++){
      const angle=TAU*i/segments,dir=first.clone().multiplyScalar(Math.cos(angle)).addScaledVector(second,Math.sin(angle));
      const p=points[j].clone().addScaledVector(dir,radii[j]*depth[i]);
      const t=(Math.sin(angle+1.12)*.18+.36+j/(points.length-1)*.28+.10*rng());
      ring.push(mesh.point(p,shade.clone().lerp(light,t),dir));
    }
    if(j) for(let i=0;i<segments;i++){const a=(i+1)%segments;mesh.quad(prev[i],prev[a],ring[a],ring[i]);}
    prev=ring;
  }
}
function lance(mesh,base,tip,wing,n,rootColor,tipColor){
  const center=base.clone().lerp(tip,.47),ridge=center.clone().addScaledVector(n,wing.length()*.40);
  const mid=rootColor.clone().lerp(tipColor,.57);
  const a=mesh.point(base,rootColor,n),b=mesh.point(center.clone().add(wing),mid,n),c=mesh.point(tip,tipColor,n);
  const d=mesh.point(center.clone().sub(wing),mid.clone().multiplyScalar(.80),n),e=mesh.point(ridge,mid.clone().multiplyScalar(1.08),n);
  mesh.tri(a,e,b);mesh.tri(b,e,c);mesh.tri(c,e,d);mesh.tri(d,e,a);
}
function crown(mesh,center,radii,palette,rng,detail,flowering){
  mesh.sprays.push({center:center.clone(),radii:radii.clone()});
  const segments=detail?13:8,phase=rng()*TAU;
  const knots=Array.from({length:segments},()=>.77+.27*rng());
  const jitter=Array.from({length:segments},()=>rng()-.5);
  const underside=mesh.point(center.clone().add(v(0,-.46*radii.y,0)),palette[0],v(0,-1,0));
  const top=mesh.point(center.clone().add(v(-radii.x*.13,radii.y*.89,0)),palette[3],up);
  let previous=[];
  for(let j=0;j<4;j++){
    const ring=[];const bands=[.57,.99,.85,.48],levels=[-.36,-.07,.42,.69];
    for(let i=0;i<segments;i++){
      const a=TAU*i/segments+phase+(j%2)*.10,dx=Math.cos(a),dz=Math.sin(a);
      const r=bands[j]*knots[i]*(1+(j===1?.065:0)*Math.sin(i*3.15+phase));
      const y=levels[j]+jitter[i]*(j===1?.31:.18);
      const p=center.clone().add(v(dx*r*radii.x, y*radii.y, dz*r*radii.z));
      const n=v(dx*(1-j*.13),[-.3,.12,.64,1.5][j],dz*(1-j*.13)).normalize();
      const c=palette[j].clone().lerp(palette[Math.min(j+1,3)],.10+.30*rng());
      ring.push(mesh.point(p,c,n));
    }
    for(let i=0;i<segments;i++){const next=(i+1)%segments;if(j===0)mesh.tri(underside,ring[i],ring[next]);else mesh.quad(previous[i],ring[i],ring[next],previous[next]);}
    previous=ring;
  }
  for(let i=0;i<segments;i++)mesh.tri(previous[i],top,previous[(i+1)%segments]);
  if(!detail)return;
  // Fans of pointed leaves break the contour, catch rim light and reveal open air along each branch.
  for(let j=0;j<8;j++){
    const a=j*2.39996+phase,ca=Math.cos(a),sa=Math.sin(a),h=rng()*.86-.16;
    const edge=Math.sqrt(Math.max(.1,1-(h+.13)**2))*(.80+.16*rng());
    const base=center.clone().add(v(ca*edge*radii.x,h*radii.y,sa*edge*radii.z));
    const n=v(ca,.62+h,sa).normalize();
    for(let k=0;k<3;k++){
      const dir=a+(k-1)*.60+.16*rng(),length=(.24+.15*rng())*radii.x;
      const tip=base.clone().add(v(Math.cos(dir)*length,(h*.15-.44*rng())*length,Math.sin(dir)*length));
      const wing=v(-Math.sin(dir),.38*Math.sin(dir*2),Math.cos(dir)).multiplyScalar(length*(flowering?.27:.25));
      const shade=palette[h>.24?2:1].clone().lerp(palette[2],rng()*.67);
      lance(mesh,base,tip,wing,n,shade,palette[h>.27?3:2]);
    }
  }
}
function deciduous(mesh,kind,rng,detail){
  const palette=groves[kind].map(color),birch=kind==='birch',blossom=kind==='lilac';
  const bent=birch?.35:blossom?1.1:.78,phase=rng()*TAU;
  const hip=v(-bent*.28,2.0,0),fork=v(bent*.40,3.85,bent*.24),crest=v(bent*.18,6.85,-bent*.48);
  bark(mesh,[v(0,-.28,0),v(.06,.47,.03),hip,fork,crest],[birch?.49:.74,birch?.29:.44,birch?.23:.38,.29,.12],rng,birch,detail?10:7);
  if(detail)for(let j=0;j<5;j++){
    const a=j*TAU/5+phase,dx=Math.cos(a),dz=Math.sin(a);
    bark(mesh,[v(dx*.16,.60,dz*.16),v(dx*.49,.12,dz*.49),v(dx*1.12,-.06,dz*.96)],[.26,.22,.055],rng,birch,5);
  }
  for(let j=0;j<6;j++){
    const a=phase+j*2.399,dx=Math.cos(a),dz=Math.sin(a),l=(birch?2.1:2.7)*(.83+.34*rng());
    const base=hip.clone().lerp(fork,.39+Math.min(.6,j*.11));
    const inner=base.clone().add(v(dx*l*.52,.70+.24*rng(),dz*l*.54));
    const reach=base.clone().add(v(dx*l,1.26+j*.23+.46*rng(),dz*l));
    const tip=reach.clone().add(v(dx*.40,.64,dz*.26));
    bark(mesh,[base,inner,reach,tip],[.23-j*.016,.18,.10,.035],rng,birch,detail?7:5);
    if(detail){
      const twig=reach.clone().add(v(-dz*.65,.67,dx*.65));bark(mesh,[inner,reach.clone().lerp(twig,.58),twig],[.11,.068,.025],rng,birch,5);
    }
    const radius=(birch?1.5:1.77)*(.84+.26*rng());
    crown(mesh,tip,v(radius,radius*(birch?.97:.72),radius*.94),palette,rng,detail,blossom);
  }
  crown(mesh,crest.clone().add(v(0,.58,0)),v(birch?1.70:2.23,birch?1.85:1.47,1.82),palette,rng,detail,blossom);
}
function conifer(mesh,rng,detail){
  const palette=groves.fir.map(color);
  bark(mesh,[v(0,-.2,0),v(.04,1.1,0),v(-.09,5.9,.09),v(.18,9.14,0)],[.52,.32,.21,.055],rng,false,8);
  // Separate feathery boughs slope outward in overlapping whorls with uneven tips and visible gaps.
  for(let tier=0;tier<8;tier++){
    const h=1.92+tier*.92,radius=2.85*(1-tier*.103),phase=tier*1.87;
    const count=Math.max(5,10-(tier>>1));
    for(let k=0;k<count;k++){
      const a=k*TAU/count+phase+.11*rng(),dx=Math.cos(a),dz=Math.sin(a),length=radius*(.79+.29*rng());
      const side=v(-dz,0,dx),dir=v(dx,0,dz),base=v(0,h+.56,0);
      const arched=t=>base.clone().addScaledVector(dir,length*t).addScaledVector(up,-length*(.32*Math.sin(t*Math.PI*.8)+.12*t));
      const normal=v(dx*.42,1,dz*.42).normalize();
      const rootCol=palette[0].clone().lerp(palette[1],.3+tier*.035),tipCol=palette[2].clone().lerp(palette[3],tier*.045);
      let prev=null,prevL=0,prevR=0;
      for(let j=0;j<=(detail?6:3);j++){
        const t=j/(detail?6:3),p=arched(t),w=(.015+Math.sin(Math.PI*t)**.65*(j%2?.25:.39))*length;
        const c=rootCol.clone().lerp(tipCol,.18+.70*t+.08*rng());
        const mid=mesh.point(p.clone().addScaledVector(up,w*.22),c,normal),l=mesh.point(p.clone().addScaledVector(side,w),c.clone().multiplyScalar(.93),normal),r=mesh.point(p.clone().addScaledVector(side,-w),c.clone().multiplyScalar(.77),normal);
        if(prev!==null){mesh.quad(prevL,l,mid,prev);mesh.quad(prev,mid,r,prevR);}prev=mid;prevL=l;prevR=r;
      }
    }
  }
}
export function groveGeometry(kind,variant,detail=true){
  const rng=randomStream(181982+variant*937+Object.keys(groves).indexOf(kind)*8329),mesh=new PaintedGeometry();
  if(kind==='fir')conifer(mesh,rng,detail);else deciduous(mesh,kind,rng,detail);
  const geometry=mesh.finish();geometry.userData.sprays=mesh.sprays;return geometry;
}

// Leaves grow on intersecting, angled branch planes over the crown volume.
export function leafSprays(treeGeometry,kind,variant,detailed){
  const pos=[],uv=[],normals=[],colors=[],indices=[],rng=randomStream(32948+variant*21);
  const pine=kind==='fir',u0=pine?.505:.006,u1=pine?.994:.494;
  function quad(center,side,axis,tint){
    const i=pos.length/3;
    for(const [x,y,s,t] of [[-1,-1,u0,.49],[1,-1,u1,.49],[-1,1,u0,.007],[1,1,u1,.007]]){
      pos.push(...center.clone().addScaledVector(side,x).addScaledVector(axis,y).toArray());
      normals.push(0,.96,.27);uv.push(s,t);colors.push(tint.r,tint.g,tint.b);
    }indices.push(i,i+1,i+2,i+2,i+1,i+3);
  }
  const tint=color(kind==='gold'?0xffc67b:kind==='lilac'?0xd2bafa:kind==='birch'?0xebf6c7:0xc9e4bd);
  if(pine){
    for(let layer=0;layer<8;layer++)for(let j=0;j<(detailed?9:5);j++){
      const a=j*TAU/(detailed?9:5)+layer*.98,dx=Math.cos(a),dz=Math.sin(a),r=(1-layer*.105)*2.77;
      quad(v(dx*r*.70,2.1+layer*.94,dz*r*.70),v(dx*r*.68,-r*.18,dz*r*.68),v(-dz*r*.25,r*.23,dx*r*.25),tint);
    }
  }else for(const {center,radii} of treeGeometry.userData.sprays){
    const count=detailed?17:6;
    for(let j=0;j<count;j++){
      const a=j*2.399+rng()*.42,dx=Math.cos(a),dz=Math.sin(a),h=(j%3)*.31-.16;
      const p=center.clone().add(v(dx*radii.x*(.71-h*.16),radii.y*h,dz*radii.z*(.71-h*.16)));
      const halfWidth=radii.x*(.63+rng()*.18);
      const side=v(-dz*halfWidth,.11*radii.y*(rng()-.5),dx*halfWidth);
      const axis=v(dx*radii.x*.29,radii.y*(.49+.21*rng()),dz*radii.z*.29);
      quad(p,side,axis,tint.clone().multiplyScalar(.83+h*.22+rng()*.22));
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setAttribute('normal',new T.Float32BufferAttribute(normals,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(indices);g.computeBoundingSphere();return g;
}
export function mossyStone(){
  const mesh=new PaintedGeometry(),rng=randomStream(823666),count=12;
  const outline=Array.from({length:count},()=>.79+.24*rng()),offset=Array.from({length:count},()=>rng()-.5);
  const palette=[0x556764,0x7f8b88,0xabb3a1,0xb5bda3,0x9aaa80].map(color);
  const bands=[[-.69,.68],[-.43,1],[.13,.96],[.37,.84],[.50,.66]],top=mesh.point(v(-.1,.55,.07),palette[4],up);
  let prev=[];
  for(let j=0;j<bands.length;j++){
    const [h,r]=bands[j],ring=[];
    for(let i=0;i<count;i++){
      const a=i*TAU/count+.11*j,dx=Math.cos(a),dz=Math.sin(a),dy=offset[i]*.29;
      const p=v(dx*r*outline[i]-.085*j,h+dy,dz*r*outline[i]+.024*j);
      const n=v(dx,.08+j*.22,dz).normalize(),c=palette[j].clone().multiplyScalar(.88+.18*rng());
      ring.push(mesh.point(p,c,n));
    }
    for(let i=0;j&&i<count;i++)mesh.quad(prev[i],ring[i],ring[(i+1)%count],prev[(i+1)%count]);prev=ring;
  }
  for(let i=0;i<count;i++)mesh.tri(prev[i],top,prev[(i+1)%count]);return mesh.finish();
}

export function flowerSpire(){
  const mesh=new PaintedGeometry(),rng=randomStream(6098);
  const bottom=color(0x355d54),green=color(0x72975c),white=color(0xfff6ec),lilac=color(0xa1a2ed),purple=color(0x6865b3);
  for(let s=0;s<3;s++){
    const a=s*2.399,dx=Math.cos(a),dz=Math.sin(a),h=.73+rng()*.49,offset=.20+s*.06;
    const base=v(dx*offset,0,dz*offset),tip=base.clone().add(v(dx*.14,h,dz*.14));
    const n=v(dx,.52,dz).normalize();
    lance(mesh,base,tip,v(-dz*.018,0,dx*.018),n,bottom,green);
    for(let i=0;i<4;i++){
      const dir=a+i*2.39,x=Math.cos(dir),z=Math.sin(dir),l=.21+.06*rng(),start=base.clone().lerp(tip,.11+.07*i);
      lance(mesh,start,start.clone().add(v(x*l,l*.50,z*l)),v(-z*l*.22,.02,x*l*.22),up,bottom,green);
    }
    // Nodding bell-shaped florets taper along the stalk, each with an open light rim.
    for(let i=0;i<8;i++){
      const t=.43+.068*i,start=base.clone().lerp(tip,t),dir=a+i*2.39,xx=Math.cos(dir),zz=Math.sin(dir),sz=(1-t*.68)*.14;
      const root=start.clone().add(v(xx*sz*.48,.03,zz*sz*.48)),d=v(xx*.72,-.70,zz*.72),tang=v(-zz,0,xx),vert=d.clone().cross(tang).normalize();
      const outer=root.clone().addScaledVector(d,sz*.95);const core=mesh.point(root,purple,n),cup=mesh.point(outer,lilac,n),ring=[];
      for(let k=0;k<5;k++){
        const f=TAU*k/5,rad=tang.clone().multiplyScalar(Math.cos(f)).addScaledVector(vert,Math.sin(f));
        ring.push(mesh.point(outer.clone().addScaledVector(rad,sz*.70).addScaledVector(d,.013),white.clone().lerp(lilac,.23+.27*rng()),rad.clone().add(n).normalize()));
      }
      for(let k=0;k<5;k++){const j=(k+1)%5;mesh.tri(core,ring[k],ring[j]);mesh.tri(cup,ring[j],ring[k]);}
    }
  }
  return mesh.finish();
}
