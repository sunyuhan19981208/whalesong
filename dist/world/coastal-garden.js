import * as T from './three.module.min.js';

// Slender, wind-shaped cypresses keep the bay visible between tree groups.
function cypress(variant){
 const points=[],colors=[],indices=[];
 const shade=new T.Color(0x31584f),sun=new T.Color(0x92a97b),tint=new T.Color();
 const sides=14,rows=17;
 for(let j=0;j<=rows;j++){
  const t=j/rows,angleShift=.17*Math.sin(j*.81+variant);
  for(let i=0;i<sides;i++){
   const a=i/sides*2*Math.PI+angleShift;
   const ridges=.76+.13*Math.sin(a*5+variant+t*2)+.11*Math.sin(a*3-t*6)+.09*Math.cos(j*2.1+a);
   const r=.97*Math.pow(Math.sin(Math.PI*t),.56)*(1.25-.65*t)*ridges+.018;
   points.push(Math.cos(a)*r+.40*t*t,t*6.8,Math.sin(a)*r*.83);
   tint.copy(shade).lerp(sun,Math.max(0,.18+.25*t+.19*Math.cos(a+1)+.12*Math.sin(j*1.7+a*3)));
   colors.push(tint.r,tint.g,tint.b);
   if(j<rows){const n=j*sides+i,k=j*sides+(i+1)%sides;indices.push(n,n+sides,k,k,n+sides,k+sides)}
  }
 }
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
export function plantCoast(root,ground,obstacles){
 const groups=[[],[],[]];
 const groves=[[-14,69,4],[19,62,5],[-31,42,4],[46,32,6],[-43,4,6],[48,-60,5],[6,-94,7],[-99,-97,5],[87,-60,5]];
 for(const [gx,gz,count] of groves){
  for(let i=0;i<count;i++){
   const a=i*2.399+gx*.12,r=.68+1.16*i;
   const x=gx+Math.cos(a)*r,z=gz+Math.sin(a)*r,y=ground(x,z);
   if(y<.9)continue;
   const scale=.68+.55*(.5+.5*Math.sin(i*13+gx));
   const node=new T.Object3D();node.position.set(x,y-.12,z);node.rotation.y=a;node.scale.set(scale,scale*(1+.10*Math.cos(a)),scale);
   node.updateMatrix();groups[i%3].push(node.matrix);obstacles.push({x,z,r:.23*scale,y,height:5.5*scale});
  }
 }
 const mat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
 groups.forEach((data,i)=>{const batch=new T.InstancedMesh(cypress(i),mat,data.length);data.forEach((m,j)=>batch.setMatrixAt(j,m));batch.computeBoundingSphere();batch.castShadow=true;batch.receiveShadow=true;root.add(batch)});
}
