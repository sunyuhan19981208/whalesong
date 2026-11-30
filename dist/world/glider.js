import * as T from './three.module.min.js';

const mix=T.MathUtils.lerp;
const silk=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
const binding=new T.MeshLambertMaterial({color:0xe9d598,emissive:0x302519});
const light=new T.MeshBasicMaterial({color:0xc2fff5});

function sailPoint(u,v){
 const arc=Math.sin(Math.PI*u);
 const x=.20+u*1.96;
 const leading=.21+.14*arc-.61*u**2;
 const width=(.55+arc*.46)*(1-u**2.35);
 const scallop=.115*arc*Math.sin(u*Math.PI*4)**2;
 return new T.Vector3(x,.10+.41*u+.21*arc+.11*Math.sin(v*Math.PI)*arc-.18*v,
  leading-width*v+scallop*v**3);
}

function makeWing(sign){
 const wing=new T.Group();
 wing.scale.x=sign;
 const palette=['#1c557b','#2f8a9d','#72cdc3','#d4efce'].map(c=>new T.Color(c));
 const pts=[],tints=[],indices=[];
 const across=32,rows=7,c=new T.Color();
 for(let i=0;i<=across;i++){
  const u=i/across;
  for(let j=0;j<=rows;j++){
   const v=j/rows,p=sailPoint(u,v);
   pts.push(p.x,p.y,p.z);
   c.copy(palette[0]).lerp(palette[1],.40+.55*Math.sin(Math.PI*u)).lerp(palette[2],.66*v);
   if(j===rows||j===0)c.lerp(palette[3],.67);
   tints.push(c.r,c.g,c.b);
   if(i===across||j===rows)continue;
   const a=i*(rows+1)+j,b=a+rows+1;
   indices.push(a,b,b+1,a,b+1,a+1);
  }
 }
 const mesh=new T.BufferGeometry();
 mesh.setAttribute('position',new T.Float32BufferAttribute(pts,3));
 mesh.setAttribute('color',new T.Float32BufferAttribute(tints,3));
 mesh.setIndex(indices);mesh.computeVertexNormals();wing.add(new T.Mesh(mesh,silk));
 function seam(points,radius,material){
  const curve=new T.CatmullRomCurve3(points);
  wing.add(new T.Mesh(new T.TubeGeometry(curve,18,radius,5,false),material));
 }
 seam(Array.from({length:12},(_,i)=>sailPoint(i/11,0)),.018,binding);
 for(const end of [.25,.5,.75,.98]){
  const rib=Array.from({length:8},(_,i)=>{
   const t=i/7,p=sailPoint(mix(.025,end,t),t*.95);
   p.y+=.012;return p;
  });
  seam(rib,.010,binding);
 }
 const pearl=sailPoint(.63,.61);
 const emblem=new T.Mesh(new T.OctahedronGeometry(.070),light);
 emblem.position.copy(pearl);emblem.scale.set(.65,.24,1.5);emblem.position.y+=.026;wing.add(emblem);
 return wing;
}

export function makeGlider(){
 const root=new T.Group(),left=makeWing(-1),right=makeWing(1);
 root.add(left,right);
 const clasp=new T.Mesh(new T.OctahedronGeometry(.15),binding);
 clasp.scale.set(1,.6,1.5);clasp.position.set(0,.09,.05);root.add(clasp);
 root.visible=false;
 root.userData.pose=(t,opened)=>{
  const fold=(1-opened)*.99,flutter=Math.sin(t*2.7)*.040;
  right.rotation.z=fold+flutter;left.rotation.z=-fold-flutter;
  right.rotation.y=-fold*.42;left.rotation.y=fold*.42;
 };
 return root;
}
