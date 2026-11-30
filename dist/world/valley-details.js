import * as T from './three.module.min.js';

function patchGeometry(triangles,colors){
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(triangles,3));
 if(colors)g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.computeVertexNormals();
 return g;
}
// A slightly concave pointed leaf with a brighter vein. It reads as a painted
// canopy at a distance and separates into actual leaf clusters at close range.
export function crownGeometry(base){
 const pts=Array.from(base.attributes.position.array),colors=[];
 const put=(r,g,b)=>colors.push(r,g,b);
 for(let i=0;i<pts.length;i+=3){
  const v=.80+.13*Math.sin(pts[i]*7+pts[i+1]*5)+.09*Math.cos(pts[i+2]*9+pts[i]*4);
  put(v*.98,v,v*.92);
 }
 const count=47;
 for(let i=0;i<count;i++){
  const ny=1-2*(i+.5)/count,angle=i*2.39996,rad=Math.sqrt(1-ny*ny);
  const n=new T.Vector3(Math.cos(angle)*rad,ny,Math.sin(angle)*rad);
  const tangent=new T.Vector3(-Math.sin(angle),0,Math.cos(angle));
  const side=new T.Vector3().crossVectors(n,tangent).normalize();
  const center=n.clone().multiplyScalar(.986+.055*Math.sin(i*87.15));
  const spread=.16+.12*(.5+.5*Math.sin(i*4.99));
  for(let j=0;j<3;j++){
   const a=j*2.23+i*.68;
   const axis=tangent.clone().multiplyScalar(Math.cos(a)).addScaledVector(side,Math.sin(a));
   const off=new T.Vector3().crossVectors(n,axis).multiplyScalar(spread*.30);
   const mid=center.clone().addScaledVector(axis,spread*.47).addScaledVector(n,.055);
   const tip=center.clone().addScaledVector(axis,spread).addScaledVector(n,.035);
   const l=mid.clone().add(off),r=mid.clone().sub(off);
   const v=Math.min(1.70,1.04+(ny+1)*.25+.10*Math.sin(i*3+j));
   for(const [verts,k] of [[[center,l,tip],v],[[center,tip,r],v*.86]]){
    for(const [idx,p] of verts.entries()){pts.push(p.x,p.y,p.z);const f=k*(idx===0?.84:1);put(f*1.04,f,f*.83)}
   }
  }
 }
 base.dispose();return patchGeometry(pts,colors);
}
function halfTimberedRoof(){
 const a=[-1,0,-1],b=[1,0,-1],c=[1,0,1],d=[-1,0,1],e=[0,1,-1],f=[0,1,1];
 return patchGeometry([a,b,e,d,f,c,a,e,f,a,f,d,b,c,f,b,f,e].flat());
}
function fernGeometry(){
 const vertices=[],colors=[];
 function triangle(a,b,c,value){vertices.push(...a,...b,...c);for(const v of [value*.8,value,value*1.12])colors.push(.45*v,.69*v,.28*v)}
 for(let j=0;j<9;j++){
  const a=j*2.399,q=.45+.48*(.5+.5*Math.sin(j*41)),dx=Math.cos(a),dz=Math.sin(a);
  function stem(t){return [t*q*dx,Math.sin(t*2)*q*.93+.035,t*q*dz]}
  for(let k=1;k<=7;k++){
   const t=k/8,p=stem(t),end=stem(t+.12);
   for(const side of [-1,1]){
    const l=(.04+.11*Math.sin(Math.PI*t))*q;
    const middle=[p[0]+dx*.07-dz*l*.53*side,p[1]+.03,p[2]+dz*.07+dx*l*.53*side];
    const tip=[p[0]+dx*.12-dz*l*side,p[1]+.07,p[2]+dz*.12+dx*l*side];
    triangle(p,middle,tip,.64+.34*t);triangle(p,tip,end,.83+.24*t);
   }
  }
 }
 return patchGeometry(vertices,colors);
}
export function valleyDetails(root,heightAt,obstacles){
 const groups=new Map(),matrix=new T.Object3D(),color=new T.Color();
 const addGroup=(key,geo,vertexColors=false)=>groups.set(key,{geo,mat:new T.MeshLambertMaterial({vertexColors,side:T.DoubleSide}),m:[],c:[]});
 addGroup('block',new T.BoxGeometry(1,1,1));addGroup('roof',halfTimberedRoof());
 addGroup('round',new T.CylinderGeometry(.82,1,1,12));addGroup('cone',new T.ConeGeometry(1,1,12));addGroup('fern',fernGeometry(),true);
 const add=(id,x,y,z,w,h,d,tint,ry=0,rz=0,rx=0)=>{
  matrix.position.set(x,y,z);matrix.rotation.set(rx,ry,rz,'YXZ');matrix.scale.set(w,h,d);matrix.updateMatrix();
  const b=groups.get(id);b.m.push(matrix.matrix.clone());b.c.push(color.set(tint).clone());
 };
 const plaster=0xf2dda9,timber=0x5b4940,stone=0xbab3a1;
 function building(x,z,s,ry,roofColor){
  const y=heightAt(x,z),cs=Math.cos(ry),sn=Math.sin(ry);
  function part(key,dx,dy,dz,w,h,d,tint,roll=0){
   add(key,x+(dx*cs+dz*sn)*s,y+dy*s,z+(-dx*sn+dz*cs)*s,w*s,h*s,d*s,tint,ry,roll);
  }
  part('block',0,.25,0,4.8,1.2,4.12,stone);part('block',0,2.02,0,4.36,2.72,3.9,plaster);
  part('roof',0,3.38,0,2.63,2.60,2.37,roofColor);
  const tile=0x789795;
  for(let j=0;j<4;j++)for(const sign of [-1,1])part('block',sign*(.29+.59*j),5.72-j*.58,0,.14,.09,4.81,tile,sign*-.76);
  part('block',0,5.97,0,.22,.14,4.9,0x607f83);
  for(const k of [-1,1]){part('block',0,2.98,k*1.99,4.48,.18,.12,timber);part('block',0,.9,k*1.99,4.45,.17,.14,timber)}
  for(const dx of [-2.04,0,2.04])for(const dz of [-1.97,1.97])part('block',dx,1.97,dz,.16,2.83,.14,timber);
  part('block',-.45,1.39,2.02,.88,1.68,.12,0x63503f);
  for(const dx of [1.18,-1.42]){
   part('block',dx,2.14,2.02,.81,.95,.12,timber);
   part('block',dx,2.14,2.097,.57,.67,.037,0xffcd73);
   part('block',dx,2.14,2.129,.06,.72,.028,timber);
   part('block',dx,2.14,2.130,.62,.055,.028,timber);
  }
  part('block',1.08,4.83,-.92,.48,2.32,.58,0xa69079);part('block',1.08,5.98,-.92,.67,.18,.73,timber);
  obstacles.push({x,z,y,r:2.09*s,height:4.5*s});
 }
 [[-9,-85,1.32,-.31,0x507982],[3,-91,1.05,.19,0x688b91],[-19,-92,.87,.65,0x648089],[7,-102,1.3,-.67,0x527b86],[-6,-106,1.22,.47,0x557f83],[-26,-103,1.02,-.55,0x9a7364]].forEach(k=>building(...k));
 const wx=10,wz=-83,wy=heightAt(wx,wz);
 add('round',wx,wy+5.15,wz,3.25,10.6,3.25,plaster);add('round',wx,wy+.5,wz,3.34,1.6,3.34,stone);
 for(const y of [2.5,6.2,9.35])add('round',wx,wy+y,wz,3.25-(y/30),.18,3.25-y/30,timber);
 add('cone',wx,wy+12.05,wz,3.80,4.0,3.80,0x577a82);
 obstacles.push({x:wx,z:wz,y:wy,r:2.65,height:11});
 const wheel=new T.Group();wheel.position.set(wx,wy+8.9,wz+2.83);root.add(wheel);
 const mast=new T.MeshLambertMaterial({color:0x74583b}),sail=new T.MeshLambertMaterial({color:0xf8eac5,side:T.DoubleSide});
 for(let i=0;i<4;i++){
  const blade=new T.Group();blade.rotation.z=i*Math.PI/2;wheel.add(blade);
  const shaft=new T.Mesh(new T.BoxGeometry(.16,7.0,.17),mast);shaft.position.y=3.48;blade.add(shaft);
  const linen=new T.Mesh(patchGeometry([0,1.4,.09,1.4,2,.09,1.0,6.9,.13,0,1.4,.09,1.0,6.9,.13,0,6.9,.09]),sail);blade.add(linen);
  for(let j=0;j<4;j++){const slat=new T.Mesh(new T.BoxGeometry(1.21,.08,.15),mast);slat.position.set(.5,2.5+j*1.12,.14);blade.add(slat)}
 }
 // Vegetation along streams, trails and the overlook is world-space and walkable.
 let seed=22371;function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
 const patches=[[-4,79],[7,71],[-10,62],[-29,54],[-49,47],[30,62],[-37,21],[36,24],[48,1],[-22,-65],[38,-61],[-83,-69],[-117,-125],[92,-35],[122,-59]];
 for(const [px,pz] of patches)for(let j=0;j<13;j++){
  const x=px+(random()-.5)*11,z=pz+(random()-.5)*10,y=heightAt(x,z);if(y<.55)continue;
  const s=.32+random()*.54;add('fern',x,y+.015,z,s,s,s,random()>.5?0x8ab05f:0x78aa68,random()*6.283);
 }
 groups.forEach(({geo,mat,m,c})=>{
  const mesh=new T.InstancedMesh(geo,mat,m.length);for(let i=0;i<m.length;i++){mesh.setMatrixAt(i,m[i]);mesh.setColorAt(i,c[i])}mesh.computeBoundingSphere();root.add(mesh);
 });
 return time=>{wheel.rotation.z=.26+time*.19};
}
