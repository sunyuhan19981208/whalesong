import {DoubleSide} from './three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

export async function loadPort(){
 const loader=new GLTFLoader();
 const names=['effigy','arch','market','cutter'];
 return Object.fromEntries(await Promise.all(names.map(async name=>{
  const {scene}=await loader.loadAsync(new URL('../models/tide-'+name+'.glb',import.meta.url).href);
  scene.traverse(part=>{
   if(!part.isMesh)return;
   part.castShadow=true;part.receiveShadow=true;part.material.side=DoubleSide;
  });
  return [name,scene];
 })));
}

export function addPort(scene,models,ground,obstacles){
 const boats=[];
 function place(kind,x,z,heading,size=1){
  const item=models[kind].clone(true);
  const y=kind==='cutter'?0:ground(x,z);
  item.position.set(x,y,z);item.rotation.y=heading;item.scale.setScalar(size);
  scene.add(item);
  function solid(offset,r,height){
   obstacles.push({x:x+offset*Math.cos(heading)*size,z:z-offset*Math.sin(heading)*size,y:y-.7,r:r*size,height:height*size+.7});
  }
  if(kind==='arch'){solid(-3.45,.85,4.3);solid(3.45,.85,4.3)}
  if(kind==='effigy')solid(0,1.85,3.2);
  if(kind==='market'){solid(-1.22,1.13,1.52);solid(1.22,1.13,1.52)}
  if(kind==='cutter'){boats.push(item);solid(-1.5,1.05,1);solid(1.5,1.05,1)}
 }
 // Frame the approach from the spawn ridge; keep the central trail and shard clear.
 place('effigy',-12,65,.45,.84);
 place('arch',-9.3,59,.38,.76);
 place('market',15,69,-.68,.88);
 place('market',12,61,-.90,.9);
 place('cutter',17,20,.54,1.2);
 place('cutter',32,10,-.49,.86);
 place('cutter',-23,-20,.27,.94);
 // The same coastal craft and carved stone recur at the far settlements.
 place('arch',33,-61,1.13,.87);
 place('effigy',28,-64,1.02,1.35);
 place('market',-25,-87,.22,.98);
 return time=>boats.forEach((boat,i)=>{
  boat.position.y=.08+.085*Math.sin(time*.85+i*2.1);
  boat.rotation.x=.015*Math.sin(time*.74+i);boat.rotation.z=.026*Math.cos(time*.67+i);
 });
}
