import {heightAt,WATER_Y} from './landscape.js';
export const EDGE=210;
export const MAP_EDGE=330;
export const SPAWN={x:0,z:86};
export const REGIONS=[
 {name:'月潮谷',place:'月门遗迹',en:'MOONTIDE VALE',center:[-48,12],anchor:[-33,29],chest:[-67,25],element:'water',shards:[[1,71],[-29,52],[-63,13]],foes:[[-16,57],[-53,34],[-44,19]]},
 {name:'沉日高原',place:'沉日天文台',en:'AMBER HIGHLANDS',center:[100,-55],anchor:[80,-39],chest:[120,-46],element:'fire',shards:[[57,12],[76,-67],[120,-60]],foes:[[65,-8],[99,-32],[95,-38]]},
 {name:'紫晶谷',place:'星海龙殿',en:'AMETHYST VALE',center:[-108,-115],anchor:[-93,-93],chest:[-121,-131],element:'ice',shards:[[-67,-59],[-130,-92],[-119,-137]],foes:[[-77,-81],[-136,-111],[-102,-98]]}
];
export const BEACONS=[{name:'望潮坡',x:5,z:82},...REGIONS.map(r=>({name:r.name,x:r.anchor[0],z:r.anchor[1]}))];
const size=256;
let sheet, mapLoading, sheetEdge=EDGE;
export function prepareMap(){
 if(!mapLoading){
  const art=new Image();
  art.src=new URL('./field-map.webp',import.meta.url).href;
  mapLoading=art.decode().then(()=>{sheet=art;sheetEdge=MAP_EDGE}).catch(()=>{});
 }
 return mapLoading;
}
function terrainMap(){
 if(sheet)return sheet;
 sheet=document.createElement('canvas');sheet.width=sheet.height=size;const ctx=sheet.getContext('2d'),image=ctx.createImageData(size,size);
 const samples=new Float32Array((size+1)*(size+1));
 for(let y=0;y<=size;y++)for(let x=0;x<=size;x++)samples[y*(size+1)+x]=heightAt((x/size-.5)*2*EDGE,(y/size-.5)*2*EDGE);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const at=y*(size+1)+x,h=samples[at],dx=samples[at+1]-h,dz=samples[at+size+1]-h;
  const z=(y/size-.5)*EDGE*2,wx=(x/size-.5)*EDGE*2;
  let rgb=h<WATER_Y?[67,145,159]:h<2?[191,190,136]:h>43?[168,158,139]:[134,165,117];
  if(h>2&&wx>41&&z<20)rgb=[188,166,111];
  if(h>2&&wx<-58&&z<-58)rgb=[152,143,168];
  const contour=h>2&&Math.floor(h/5)!==Math.floor(samples[at+size+1]/5)?-15:0;
  const shade=Math.max(-36,Math.min(31,dx*9+dz*8+(h<0?h*1.65:h*.13)+contour+Math.sin(x*9+y*3)*1.4));
  const i=(y*size+x)*4;for(let c=0;c<3;c++)image.data[i+c]=rgb[c]+shade;image.data[i+3]=255;
 }
 ctx.putImageData(image,0,0);return sheet;
}
function drawArea(canvas,cx,cz,span,ratio=1){
 const w=canvas.width,h=canvas.height,s=Math.min(w,h)/span,ctx=canvas.getContext('2d');
 const clip=(x,z)=>[w*.5+(x-cx)*s,h*.5+(z-cz)*s];
 const image=terrainMap();ctx.fillStyle='#d8d1b9';ctx.fillRect(0,0,w,h);
 ctx.drawImage(image,w*.5+(-sheetEdge-cx)*s,h*.5+(-sheetEdge-cz)*s,sheetEdge*2*s,sheetEdge*2*s);
 function point(x,z,color,r,diamond=false){
  const [px,py]=clip(x,z);ctx.save();ctx.translate(px,py);ctx.fillStyle=color;ctx.strokeStyle='#394b42';ctx.lineWidth=1.25*ratio;ctx.beginPath();
  if(diamond){ctx.moveTo(0,-r);ctx.lineTo(r,0);ctx.lineTo(0,r);ctx.lineTo(-r,0);ctx.closePath()}
  else ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.restore();
 }
 return {ctx,clip,point};
}
function arrow(ctx,pt,yaw,r){
 ctx.save();ctx.translate(...pt);ctx.rotate(yaw);ctx.strokeStyle='#375466';ctx.lineWidth=1.7;ctx.fillStyle='#fff5d0';ctx.beginPath();ctx.moveTo(0,-r);ctx.lineTo(r*.74,r*.7);ctx.lineTo(0,r*.39);ctx.lineTo(-r*.74,r*.7);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
}
export function miniMap(canvas,state,target){
 const {p}=state;const {ctx,point,clip}=drawArea(canvas,p.x,p.z,98);
 BEACONS.forEach((a,i)=>point(a.x,a.z,state.anchors[i]?'#9af5e4':'#e0ded0',4.7,true));
 if(target)point(target.x,target.z,'#ffdc7b',5.8,true);
 arrow(ctx,clip(p.x,p.z),Math.PI-p.yaw,10);
}
function mapLettering(ctx,clip,dpr,unit){
 const labels=[
  [-68,-132,'紫晶谷'],[112,-76,'沉日高原'],[-74,1,'月潮谷'],[10,104,'望潮坡']
 ];
 // The available map width determines type size on both a phone and a desktop.
 const size=Math.max(8*dpr,Math.min(15*dpr,unit*11.5));
 ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.font='600 '+size+'px "Songti SC","Noto Serif CJK SC",serif';
 ctx.lineWidth=2.8*dpr;ctx.lineJoin='round';ctx.strokeStyle='rgba(238,232,208,.86)';ctx.fillStyle='#354e50';
 for(const [x,z,label] of labels){
  const pt=clip(x,z);ctx.strokeText(label,...pt);ctx.fillText(label,...pt);
 }
 const lake=clip(9,-18);
 ctx.font='italic '+(size*.82)+'px "Songti SC","Noto Serif CJK SC",serif';
 ctx.strokeStyle='rgba(142,189,183,.88)';ctx.fillStyle='#264e60';
 ctx.strokeText('中央湖',...lake);ctx.fillText('中央湖',...lake);
 ctx.restore();
}
export function fullMap(canvas,state,target){
 const dpr=Math.min(2,devicePixelRatio||1);
 const width=Math.round(canvas.clientWidth*dpr),height=Math.round(canvas.clientHeight*dpr);
 if(width!==canvas.width||height!==canvas.height){canvas.width=width;canvas.height=height}
 if(!width||!height)return BEACONS.map(()=>[50,50]);
 const centreZ=-14;
 // Frame the routes and active traveller, using the painted outer terrain to fill wide screens.
 const mapHeight=Math.max(286,2*Math.abs(state.p.z-centreZ)+34);
 const mapWidth=Math.max(318,2*Math.abs(state.p.x)+34);
 const unit=Math.min(width/mapWidth,height/mapHeight);
 const span=Math.min(width,height)/unit;
 const {ctx,clip,point}=drawArea(canvas,0,centreZ,span,dpr);
 const border=clip(-EDGE,-EDGE);
 ctx.save();ctx.lineWidth=dpr;ctx.strokeStyle='rgba(87,80,67,.33)';ctx.setLineDash([3*dpr,4*dpr]);
 ctx.strokeRect(border[0],border[1],EDGE*2*unit,EDGE*2*unit);ctx.restore();
 mapLettering(ctx,clip,dpr,unit);
 const ruler=50*unit,x=19*dpr,y=height-17*dpr;
 ctx.save();ctx.strokeStyle='#3a5557';ctx.fillStyle='#2b4549';ctx.lineWidth=1.4*dpr;
 ctx.beginPath();ctx.moveTo(x,y-3*dpr);ctx.lineTo(x,y);ctx.lineTo(x+ruler,y);ctx.lineTo(x+ruler,y-3*dpr);ctx.stroke();
 ctx.font='600 '+9*dpr+'px system-ui';ctx.fillText('50 m',x,y-7*dpr);ctx.restore();
 if(target)point(target.x,target.z,'#ffdc78',7*dpr,true);
 arrow(ctx,clip(state.p.x,state.p.z),Math.PI-state.p.yaw,9*dpr);
 return BEACONS.map(a=>{const p=clip(a.x,a.z);return [100*p[0]/width,100*p[1]/height]});
}
