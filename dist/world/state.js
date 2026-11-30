import {REGIONS,SPAWN} from './atlas.js';
export const KEY='riftEcho.openworld.1';
export function newRegion(){return {stars:[false,false,false],killed:[false,false,false],chest:false,sealed:false}}
const bools=(raw,n)=>Array.from({length:n},(_,i)=>raw?.[i]===true);
const number=(v,lo,hi,value)=>Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):value;
export function loadWorld(legacy){
 let raw=null;try{raw=JSON.parse(localStorage.getItem(KEY))}catch{}
 const zone=number(raw?.tracked,0,2,number(legacy.run?.stage,0,2,Math.min(legacy.cleared,2)))|0;
 const regions=REGIONS.map((_,i)=>{
  const data=raw?.regions?.[i],r=newRegion();
  if(data){r.stars=bools(data.stars,3);r.killed=bools(data.killed,3);r.sealed=data.sealed===true;r.chest=data.chest===true}
  else if(!raw){if(i<legacy.cleared){r.stars.fill(true);r.killed.fill(true);r.sealed=true}
   if(legacy.run?.stage===i){r.stars=bools(legacy.run.taken,3)}
   r.chest=legacy.discoveries.includes(i+'-chest');
  }return r;
 });
 const base=(!raw&&zone>0)?{x:REGIONS[zone].anchor[0],z:REGIONS[zone].anchor[1]+4}:SPAWN;
 const p={x:number(raw?.p?.x,-208,208,base.x),z:number(raw?.p?.z,-208,208,base.z),y:0,vy:0,yaw:number(raw?.p?.yaw,-100,100,Math.PI),hp:number(raw?.p?.hp,1,180,180),stamina:100,
 slot:number(raw?.p?.slot,0,3,0)|0,energy:Array.from({length:4},(_,i)=>number(raw?.p?.energy?.[i],0,100,65)),cool:[0,0,0,0],ground:true,glide:false,motion:'idle',speed:0,invul:0,attack:0,attackCD:0,cast:false,dash:0,dashCD:0,shield:0,combo:0};
 const anchors=bools(raw?.anchors,4);anchors[0]=true;regions.forEach((r,i)=>{if(r.sealed)anchors[i+1]=true});
 return {p,regions,anchors,tracked:zone,yaw:number(raw?.yaw,-100,100,.13),pitch:number(raw?.pitch===.105?undefined:raw?.pitch,-.25,1,.23),zoom:number(raw?.zoom===6.8?undefined:raw?.zoom,3.3,11,9.8),visited:bools(raw?.visited,3),lastAnchor:number(raw?.lastAnchor,0,3,0)|0};
}
export function saveWorld(state){const {p,regions,anchors,tracked,yaw,pitch,zoom,visited,lastAnchor}=state;
 const player={x:p.x,z:p.z,hp:p.hp,slot:p.slot,energy:p.energy,yaw:p.yaw};
 try{localStorage.setItem(KEY,JSON.stringify({p:player,regions,anchors,tracked,yaw,pitch,zoom,visited,lastAnchor}))}catch{}
}
export function reaction(a,b){
 if(!a||a===b)return '';
 const pair=[a,b].sort().join('/');
 const names={'fire/water':'蒸发','fire/ice':'融化','ice/water':'冻结','electric/water':'感电','electric/fire':'超载','electric/ice':'超导','fire/grass':'燃烧','grass/water':'绽放','electric/grass':'激化'};
 return names[pair]||(a==='wind'||b==='wind'?'扩散':a==='rock'||b==='rock'?'结晶':'共鸣');
}
