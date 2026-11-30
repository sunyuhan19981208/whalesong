import * as T from './three.module.min.js';
import {heightAt,WATER_Y,createLandscape,loadLandscapeTextures} from './landscape.js';
import {loadPort,addPort} from './tide-port.js';
import {loadGameAvatar} from './game-avatar.js';
import {createEnemy,createRelic} from './relics.js';
import {REGIONS,BEACONS,EDGE,miniMap,fullMap,prepareMap} from './atlas.js';
import {loadWorld,saveWorld,reaction} from './state.js';
import {createControls} from './controls.js';
import {createEffects} from './effects.js';
import {makeGlider} from './glider.js';

const game=document.getElementById('game'),overlay=document.getElementById('world-overlay');
let field=document.getElementById('field');
const state=loadWorld(save),p=state.p;
const clamp=T.MathUtils.clamp,TAU=Math.PI*2;
const gap=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const cameraFocus=new T.Vector3(),vect=new T.Vector3(),camTarget=new T.Vector3(),camEye=new T.Vector3(),projection=new T.Vector3();
const units=[],relics=[],anchors=[],seals=[],chests=[],shards=[],obstacles=[],avatars=new Map();
let updatePort,worldReady,renderer,scene,camera,land,effects,controls,avatar,glider,playerShadow,shadowMat;
let compassHeading=NaN, mapX=Infinity, mapZ=Infinity, mapYaw=Infinity, mapPins='';
let mode='off',frame=0,stamp=0,time=0,uiClock=1,storeClock=0,region=-9,activeId='',mapSelect=0,context=null;
let toastUntil=0,arrivalUntil=0,burstUntil=0,hitStop=0,swimming=false,climbing=false,lastGround=0,cameraSnap=true,pausedByDialog=false;
let wingOpen=0,orbitYaw=0,orbitPitch=0,boomLength=0;
let quality=1,maxQuality=1,constrained=false,frameMean=1/60,adaptClock=0;
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
const reducedEffects=()=>save.lowFX||motionPreference.matches;
const confirmWorld=()=>saveWorld(state);
function toastWorld(text,sec=1.8){$('#world-toast').textContent=text;toastUntil=time+sec}
function arrival(name){const el=$('#arrival');el.hidden=false;el.querySelector('b').textContent=name;el.style.animation='none';void el.offsetWidth;el.style.animation='';arrivalUntil=time+3.0}
function selectedHero(){return byId(save.party[p.slot])||HEROES[0]}
function makeShadowTexture(){
 const c=document.createElement('canvas');c.width=c.height=64;const a=c.getContext('2d'),g=a.createRadialGradient(32,32,4,32,32,32);g.addColorStop(0,'rgba(24,40,48,.63)');g.addColorStop(.51,'rgba(28,40,43,.34)');g.addColorStop(1,'rgba(28,40,43,0)');a.fillStyle=g;a.fillRect(0,0,64,64);
 return new T.CanvasTexture(c);
}
function shadow(size){
 const mesh=new T.Mesh(new T.PlaneGeometry(size,size),shadowMat);mesh.rotation.x=-Math.PI/2;mesh.renderOrder=1;scene.add(mesh);return mesh;
}
function addRelic(kind,i,x,z){
 const model=createRelic(kind,i),ground=Math.max(heightAt(x,z),WATER_Y);
 model.root.position.set(x,ground,z);scene.add(model.root);
 const thing={...model,kind,i,x,z,y:ground,active:false};relics.push(thing);
 if(kind==='landmark')for(const o of model.obstacles||[])obstacles.push({...o,x:x+o.x,z:z+o.z,y:ground+(o.y||0)});
 return thing;
}
function spawnEnemies(){
 REGIONS.forEach((r,i)=>r.foes.forEach(([x,z],j)=>{
  const boss=j===2,model=createEnemy(i,boss),max=boss?180+95*i:48+19*i,y=Math.max(WATER_Y,heightAt(x,z));
  const e={...model,x,z,y,homeX:x,homeZ:z,i,j,boss,hp:state.regions[i].killed[j]?0:max,max,dir:0,cd:1.2,wind:0,mark:'',markTime:0,stun:0,flash:0,move:0,slow:0,poison:0,nextPoison:0,engaged:false,special:false};
  e.shadow=shadow(boss?3.7:1.8);e.root.position.set(x,y,z);e.root.visible=e.hp>0;e.shadow.visible=e.root.visible;scene.add(e.root);units.push(e);
 }));
}
async function setup(){
 const [textures,port]=await Promise.all([loadLandscapeTextures(),loadPort(),prepareMap()]);
 const settings={antialias:true,alpha:false,powerPreference:'high-performance'};
 let context;
 try{
  context=field.getContext('webgl2',settings)||field.getContext('webgl',settings);
  if(context)renderer=new T.WebGLRenderer({canvas:field,context,...settings});
 }catch{
  // A canvas bound to an incomplete GL context cannot be rebound to Canvas2D.
  const replacement=field.cloneNode(false);
  field.replaceWith(replacement);field=replacement;context=null;
 }
 if(!renderer){
  const {createSoftwareRenderer}=await import('./software.js');
  renderer=await createSoftwareRenderer(field);
 }
 renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
 scene=new T.Scene();camera=new T.PerspectiveCamera(55,1,.12,1450);
 const gl=context,softExt=gl?.getExtension('WEBGL_debug_renderer_info'),driver=softExt?String(gl.getParameter(softExt.UNMASKED_RENDERER_WEBGL)):'';
 constrained=renderer.software||/swiftshader|llvmpipe|software/i.test(driver);
 if(renderer.shadowMap)renderer.shadowMap.type=T.PCFSoftShadowMap;
 applyGraphics();land=createLandscape(scene,constrained,!renderer.software,textures);obstacles.push(...(land.obstacles||[]));
 updatePort=addPort(scene,port,heightAt,obstacles);
 shadowMat=new T.MeshBasicMaterial({map:makeShadowTexture(),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
 BEACONS.forEach((b,k)=>{const a=addRelic('anchor',Math.max(0,k-1),b.x,b.z);a.active=state.anchors[k];a.k=k;anchors.push(a)});
 REGIONS.forEach((r,i)=>{
  const q=state.regions[i];const stamp=addRelic('landmark',i,...r.center);stamp.active=q.sealed;seals.push(stamp);
  const box=addRelic('chest',i,...r.chest);box.active=q.chest;chests.push(box);
  r.shards.forEach(([x,z],j)=>{const s=addRelic('shard',i,x,z);s.j=j;s.root.visible=!q.stars[j];shards.push(s)});
 });
 spawnEnemies();effects=createEffects(scene,{
  reduced:reducedEffects,
  constrained:()=>constrained||save.graphics==='fast',
  groundHeight:heightAt
 });glider=makeGlider();scene.add(glider);playerShadow=shadow(2.1);
 p.y=Math.max(WATER_Y-1.14,heightAt(p.x,p.z));
 controls=createControls({active:()=>mode==='play',visible:()=>!game.hidden,action,
  look:(dx,dy)=>{state.yaw-=dx*.006;state.pitch=clamp(state.pitch+dy*.0046,-.22,1.10)},
  zoom:d=>{state.zoom=clamp(state.zoom+d,3.3,11)}});
 bindUI();
}
async function prepareParty(report){
 const party=save.party.slice();
 for(const [id,model] of avatars){
  if(party.includes(id))continue;
  model.root.removeFromParent();model.dispose();avatars.delete(id);
  if(model===avatar)avatar=null;
 }
 let count=0;
 report(count,party.length);
 const results=await Promise.allSettled(party.map(async id=>{
  let model=avatars.get(id);
  if(!model){
   model=await loadGameAvatar(id);
   if(id==='deepseek')model.root.scale.setScalar(.84);
   model.root.visible=false;
   avatars.set(id,model);
  }
  if(!model.portrait){
   const portrait=new Image();
   portrait.alt='';
   portrait.src=new URL('../art/'+id+'-face.webp',import.meta.url).href;
   await portrait.decode();
   model.portrait=portrait;
  }
  report(++count,party.length);
 }));
 const failed=results.findIndex(result=>result.status==='rejected');
 if(failed>=0){
  const name=byId(party[failed]).name;
  const error=new Error('「'+name+'」的角色资源未能载入，请检查网络后重试。',{cause:results[failed].reason});
  error.userMessage=error.message;
  throw error;
 }
}
function syncAvatar(){
 const id=selectedHero().id;
 if(avatar&&activeId===id)return;
 if(avatar)avatar.root.visible=false;
 activeId=id;avatar=avatars.get(id);avatar.root.visible=true;avatar.root.position.set(p.x,p.y,p.z);avatar.root.rotation.y=p.yaw;
 const el=ELEMENTS[selectedHero().element];
 $('[data-act="skill"]').innerHTML=icon(el.icon);$('[data-act="burst"]').innerHTML=icon('star');
}
function applyGraphics(){
 if(!renderer)return;
 const preset=save.graphics||'auto',touch=matchMedia('(pointer:coarse)').matches;
 maxQuality=preset==='fast'?1:preset==='high'?(touch?2:2.25):(constrained?1.1:touch?1.6:1.9);
 quality=maxQuality;adaptClock=0;frameMean=1/60;
 if(renderer.shadowMap)renderer.shadowMap.enabled=preset!=='fast'&&!constrained;
 renderer.setBudget?.(preset);
 resize();
}
function resize(){
 if(!renderer||!camera||game.hidden)return;
 const w=game.clientWidth,h=game.clientHeight;if(!w||!h)return;
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,quality));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();
 if(mode==='map')renderMapCanvas();
}
function focusField(){field.focus({preventScroll:true})}
function continueGame(){
 mode='play';overlay.hidden=true;$('#world-hud').hidden=false;controls.reset();stamp=performance.now();focusField();syncAvatar();refreshParty();hud();
}
function renderEntryFrame(){
 resize();
 const fresh=Array.from(avatars.values()).filter(model=>model.root.parent!==scene);
 for(const model of fresh)scene.add(model.root);
 syncAvatar();updateCamera(0,true);appearance(0);
 if(fresh.some(model=>model!==avatar)){
  // Draw every new party member once behind the cover to upload its textures and geometry.
  for(const model of fresh){
   model.root.position.copy(avatar.root.position);
   model.root.rotation.copy(avatar.root.rotation);
   model.root.visible=true;
  }
  try{renderer.render(scene,camera)}
  finally{for(const model of fresh)model.root.visible=model===avatar}
 }
 land.mirror?.render(renderer,camera,time,!constrained&&save.graphics!=='fast');
 renderer.render(scene,camera);
}
export async function openWorld(track,heroId,report){
 if(heroId&&byId(heroId)){
  const slot=save.party.indexOf(heroId);
  if(slot<0){save.party[p.slot]=heroId;persist()}else p.slot=slot;
 }
 mode='loading';game.hidden=false;$('#lobby').hidden=true;document.body.classList.add('playing');closeModal();
 await new Promise(resolve=>requestAnimationFrame(resolve));
 worldReady??=setup().catch(error=>{
  if(renderer){error.reloadPage=true}else{worldReady=null}
  throw error;
 });
 const [world,party]=await Promise.allSettled([worldReady,prepareParty(report)]);
 if(world.status==='rejected')throw world.reason;
 if(party.status==='rejected')throw party.reason;
 if(Number.isInteger(track))state.tracked=clamp(track,0,2);
 try{renderEntryFrame()}catch(error){error.reloadPage=true;throw error}
 continueGame();if(!frame){stamp=performance.now();frame=requestAnimationFrame(loop)}
 if(Number.isInteger(track))openMap(track+1);
 else if(region===-9)arrival('望潮坡');
}
function exitToLobby(view='home'){
 confirmWorld();mode='off';controls.reset();cancelAnimationFrame(frame);frame=0;game.hidden=true;$('#lobby').hidden=false;document.body.classList.remove('playing');setView(view);selectResonator(selectedHero().id,false);
}
function panel(label,title,copy,buttons){
 controls.reset();overlay.hidden=false;
 overlay.innerHTML='<section class="world-card" role="dialog" aria-modal="true"><small></small><h2></h2><p></p><div class="panel-buttons"></div></section>';
 overlay.querySelector('small').textContent=label;overlay.querySelector('h2').textContent=title;overlay.querySelector('p').textContent=copy;
 for(const [name,fn] of buttons){const b=document.createElement('button');b.textContent=name;b.onclick=fn;overlay.querySelector('.panel-buttons').append(b)}
}
function pause(){
 if(mode==='map'||mode==='pause'){continueGame();return}
 if(mode!=='play')return;
 mode='pause';confirmWorld();panel('WHALESONG','旅行菜单','当前探索位置和队伍进度已保存。',[
  ['继续探索',continueGame],['世界地图',()=>openMap()],['角色与编队',()=>exitToLobby('archive')],['操作指南',showHelp],['显示设置',showDisplay],['声音 · '+(save.sound?'开':'关'),()=>{toggleSound();mode='play';pause()}],['返回大厅',()=>exitToLobby()]]);
}
function showHelp(){if(mode==='play'){mode='guide';controls.reset();pausedByDialog=true}showGuide()}
function bindUI(){
 $('#pause').onclick=pause;$('#mini-map').onclick=()=>openMap();$('#quest').onclick=()=>openMap(state.tracked+1);$('#guide-world').onclick=showHelp;$('#controls-hint').onclick=showHelp;
 $('#controls-hint').textContent='WASD 移动　·　拖动环视　·　M 地图';
 $('#interact').onclick=interact;
 $('#modal').addEventListener('close',()=>{if(pausedByDialog&&mode==='guide'){pausedByDialog=false;continueGame()}});
 const labels={jump:'␣',dash:'⇧',attack:'J',skill:'E',burst:'Q'};$$('.world-actions button').forEach(b=>b.dataset.key=labels[b.dataset.act]);
 window.addEventListener('rift-quality',applyGraphics);window.addEventListener('resize',resize);new ResizeObserver(resize).observe(game);
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='play')pause()});window.addEventListener('pagehide',confirmWorld);
 field.addEventListener('webglcontextlost',e=>{e.preventDefault();confirmWorld();mode='lost';panel('GRAPHICS','三维画面已暂停','浏览器释放了图形资源。恢复后可从当前位置继续。',[['重新载入',()=>location.reload()],['角色大厅',()=>exitToLobby()]])});
 field.addEventListener('webglcontextrestored',()=>location.reload());
}
function openMap(index=state.tracked+1){
 if(game.hidden)return;mode='map';controls.reset();mapSelect=index;
 overlay.hidden=false;overlay.innerHTML='<section class="world-map" role="dialog" aria-label="星屿世界地图"><header class="map-heading"><div><h2>星屿地图</h2><small>WORLD MAP</small></div><button aria-label="收起地图">×</button></header><div class="map-center"><div class="map-drawing"><canvas aria-label="连续地形和传送锚点"></canvas></div><aside class="map-side"></aside></div></section>';
 overlay.querySelector('.map-heading button').onclick=continueGame;renderMapCanvas();mapDetails();
}
function renderMapCanvas(){
 if(mode!=='map')return;const box=overlay.querySelector('.map-drawing'),canvas=box.querySelector('canvas');
 const nodes=fullMap(canvas,state,goal());box.querySelectorAll('button').forEach(b=>b.remove());
 BEACONS.forEach((a,i)=>{const b=document.createElement('button');b.setAttribute('aria-label',a.name+(state.anchors[i]?'，锚点已点亮':'，未点亮'));b.title=a.name;b.classList.toggle('selected',mapSelect===i);b.textContent=state.anchors[i]?'✦':'◇';b.style.left=nodes[i][0]+'%';b.style.top=nodes[i][1]+'%';b.onclick=()=>{mapSelect=i;renderMapCanvas();mapDetails()};box.append(b)});
}
function mapDetails(){
 const i=mapSelect-1,r=REGIONS[i],a=BEACONS[mapSelect],q=state.regions[i];const side=overlay.querySelector('.map-side');side.innerHTML='';
 const sm=document.createElement('small');sm.textContent=i<0?'TRAILHEAD':r.en;
 const title=document.createElement('h3');title.textContent=a.name;
 const txt=document.createElement('p');txt.textContent=i<0?'望潮坡俯瞰中央湖泊，从这里可以沿两岸小径进入三片遗迹。':CHAPTERS[i].line;
 const prog=document.createElement('p');prog.textContent=i<0?'起始锚点':('星屑 '+q.stars.filter(Boolean).length+'/3 · '+(q.sealed?'遗迹已唤醒':'遗迹待唤醒'));
 side.append(sm,title,txt,prog);
 if(i>=0){const track=document.createElement('button');track.className='primary';track.textContent='追踪该区域';track.onclick=()=>{state.tracked=i;confirmWorld();continueGame();toastWorld('正在追踪 · '+r.name)};side.append(track)}
 const warp=document.createElement('button');warp.disabled=!state.anchors[mapSelect];warp.textContent=warp.disabled?'抵达后可点亮锚点':'传送至此';warp.onclick=()=>{if(!state.anchors[mapSelect])return;teleport(mapSelect);continueGame();arrival(a.name)};side.append(warp);
}
function teleport(i){
 const a=BEACONS[i];p.x=a.x;p.z=a.z+3.2;p.y=heightAt(p.x,p.z);p.vy=0;p.ground=true;p.glide=false;p.stamina=100;p.hp=180;p.invul=2.5;state.lastAnchor=i;climbing=false;cameraSnap=true;confirmWorld();
}
function refreshParty(){
 const box=$('#battle-party');box.innerHTML='';
 save.party.forEach((id,i)=>{const h=byId(id);const b=document.createElement('button');b.classList.toggle('active',i===p.slot);b.setAttribute('aria-label','切换至'+h.name);b.style.setProperty('--hero-col',h.color);
  b.innerHTML='<small>'+(i+1)+'</small><b>'+h.name+'</b>';b.append(avatars.get(id).portrait);b.onclick=()=>action('slot',i);box.append(b)});
}
function goal(){
 const i=state.tracked,q=state.regions[i];if(q.sealed)return null;
 const missing=shards.filter(s=>s.i===i&&!q.stars[s.j]).sort((a,b)=>gap(a,p)-gap(b,p))[0];
 if(missing)return {x:missing.x,y:missing.y+2.6,z:missing.z,task:'收集星屑',count:q.stars.filter(Boolean).length+'/3'};
 const boss=units.find(e=>e.i===i&&e.boss&&e.hp>0);if(boss)return {x:boss.x,y:boss.y+4,z:boss.z,task:'击败'+CHAPTERS[i].boss,count:''};
 return {x:seals[i].x,y:seals[i].y+2.8,z:seals[i].z,task:'在遗迹中心唤醒星核',count:''};
}
function nearestRegion(){
 let i=-1,near=Infinity;REGIONS.forEach((r,k)=>{const d=Math.hypot(p.x-r.center[0],p.z-r.center[1]);if(d<near){near=d;i=k}});
 return near<54?i:-1;
}
function activeContext(){
 let best=null,nearest=Infinity;const pick=(obj,text,type,max)=>{const d=gap(p,obj);
  if(d<max&&Math.abs(p.y-obj.y)<5&&d<nearest){best={obj,text,type};nearest=d}};
 anchors.forEach(a=>pick(a,a.active?'与锚点共鸣':'点亮传送锚点','anchor',4.2));
 chests.forEach(c=>{if(!c.active)pick(c,'查看元素宝箱','chest',4.3)});
 seals.forEach(s=>{if(!s.active)pick(s,'调查'+REGIONS[s.i].place,'seal',5.2)});return best;
}
function interact(){
 if(mode!=='play')return;const a=activeContext();if(!a)return;const obj=a.obj,i=obj.i,q=state.regions[i];
 if(a.type==='anchor'){state.anchors[obj.k]=true;state.lastAnchor=obj.k;const fresh=!obj.active;obj.active=true;p.hp=180;p.stamina=100;
  if(obj.k>0&&!q.sealed)state.tracked=i;
  effects.wave(obj.x,obj.y+.3,obj.z,0xa8fbe8,4);toastWorld(fresh?'锚点已点亮 · 可从地图传送':'共鸣恢复 · 生命与体力已充满');tone(660,.38,'sine',.06);confirmWorld();hud();return}
 if(a.type==='chest'){toastWorld('以'+ELEMENTS[REGIONS[i].element].name+'元素战技解除封印');return}
 if(q.stars.some(s=>!s)||!q.killed[2]){state.tracked=i;mode='dialog';panel(REGIONS[i].en,CHAPTERS[i].name,CHAPTERS[i].intro,[['追踪星核',continueGame]]);confirmWorld();return}
 q.sealed=true;obj.active=true;state.anchors[i+1]=true;anchors[i+1].active=true;const next=state.regions.findIndex(r=>!r.sealed);if(next>=0)state.tracked=next;
 save.cleared=state.regions.filter(r=>r.sealed).length;persist();confirmWorld();mode='dialog';panel(next<0?'STORY COMPLETE':'REGION RESTORED',next<0?'三域共鸣 · 一起回家':REGIONS[i].place+'已唤醒',CHAPTERS[i].outro,[[next<0?'继续自由探索':'继续旅程',continueGame],['查看世界地图',()=>openMap()]]);tone(523,.5,'sine',.08);tone(784,.65,'sine',.06,.2);
}
const strength={deepseek:1,claude:1.13,gpt:1.09,gemini:.98,qwen:.96,grok:1.33,glm:1.02,kimi:1.07,minimax:.94,doubao:1.04};
function attack(kind){
 if(mode!=='play')return;const h=selectedHero(),el=ELEMENTS[h.element],slot=p.slot;
 const skill=kind==='skill',burst=kind==='burst',magic=skill||burst;
 if(p.attackCD>0||climbing)return;
 if(skill&&p.cool[slot]>0){toastWorld('战技冷却 · '+Math.ceil(p.cool[slot])+' 秒',.7);return}
 if(burst&&p.energy[slot]<99.5){toastWorld('爆发能量 '+Math.floor(p.energy[slot])+' / 100',.75);return}
 const melee=['gpt','grok','qwen'].includes(h.id),range=burst?12:skill?12.5:melee?3.6:7.8;
 const nearby=units.filter(e=>e.hp>0&&gap(e,p)<range+(e.boss?1.3:.3)&&Math.abs(p.y-e.y)<(burst?12:6)).sort((a,b)=>gap(a,p)-gap(b,p));
 const target=nearby[0];
 if(target)p.yaw=Math.atan2(target.x-p.x,target.z-p.z);
 p.cast=magic;p.attack=burst?.72:skill?.53:.38;p.attackCD=burst?.55:skill?.43:.33;p.combo++;
 const dirX=Math.sin(p.yaw),dirZ=Math.cos(p.yaw),sx=p.x+dirX*.55,sz=p.z+dirZ*.55;
 if(burst){
  p.energy[slot]=0;p.invul=1.1;effects.burst(p.x,p.y+.1,p.z,el.color,h.element,11);effects.stars(p.x,p.y+1,p.z,el.color,32,2.6);
  const cut=$('#burst-cut');if(!reducedEffects()){cut.hidden=false;cut.style.setProperty('--el',el.color);cut.querySelector('img').src='art/'+h.id+'-face.webp';cut.querySelector('b').textContent=h.burst;burstUntil=time+.95}
  tone(196,.55,'triangle',.07,0,700);
 }else if(skill){
  p.cool[slot]=4.2;effects.wave(p.x,p.y+.1,p.z,el.color,2.1,.45);
  const tx=target?.x??sx+dirX*6.5,tz=target?.z??sz+dirZ*6.5,ty=(target?.y??p.y)+1;
  effects.shot(sx,p.y+1.4,sz,tx,ty,tz,el.color,h.element,true);
  toastWorld(h.skill,1);tone(415,.25,'triangle',.05,0,820);
 }else{
  if(melee)effects.strike(sx,p.y,sz,p.yaw,el.color,p.combo);
  else effects.shot(sx,p.y+1.3,sz,target?.x??sx+dirX*5,(target?.y??p.y)+1,target?.z??sz+dirZ*5,el.color,h.element);
  tone(280,.12,'triangle',.035,0,115);
 }
 if(magic){
  if(h.element==='water')p.hp=Math.min(180,p.hp+(burst?42:10));
  if(h.element==='rock')p.shield=burst?9:5;
  if(h.element==='wind')p.invul=burst?1.3:.6;
  for(const c of chests)if(!c.active&&gap(c,p)<8){
   if(REGIONS[c.i].element===h.element){c.active=true;state.regions[c.i].chest=true;awardDiscovery(c.i,'chest');p.hp=Math.min(180,p.hp+35);p.energy=p.energy.map(n=>Math.min(100,n+25));effects.stars(c.x,c.y+1,c.z,0xffd88a,24,2);toastWorld('宝箱开启 · 全队能量 +25',2);confirmWorld()}
  }
 }
 let hits=0;for(const e of nearby){
  if(!burst&&e!==target&&(!skill||gap(e,target)>3.7))continue;
  let dmg=Math.round((burst?75:skill?35:15)*strength[h.id]*(1+.055*(teamLevel()-1)));
  let tag='';if(magic){tag=reaction(e.mark,h.element);if(tag){dmg=Math.round(dmg*1.6);if(tag==='冻结')e.stun=2;if(tag==='结晶')p.shield=4}e.mark=h.element;e.markTime=7;if(h.element==='ice')e.slow=3;if(h.element==='grass'){e.poison=4;e.nextPoison=.8}}
  e.hp=Math.max(0,e.hp-dmg);e.flash=.22;e.stun=Math.max(e.stun,e.boss?.10:.28);e.engaged=true;hits++;
  effects.label(e.x,e.y+(e.boss?3.8:2.0),e.z,(tag?tag+' ':'')+dmg,tag?'#ffe08c':magic?el.color:'#fff9df');
  effects.stars(e.x,e.y+1.0,e.z,el.color,magic?12:6,1.2);
  if(e.hp===0)defeat(e);
 }
 if(hits&&!burst){p.energy[slot]=Math.min(100,p.energy[slot]+(skill?18:10));for(let i=0;i<4;i++)if(i!==slot)p.energy[i]=Math.min(100,p.energy[i]+(skill?8:3))}
 if(hits&&melee&&!reducedEffects())hitStop=.035;hud();
}
function defeat(e){
 e.root.visible=e.shadow.visible=false;state.regions[e.i].killed[e.j]=true;awardDiscovery(e.i,e.boss?4:e.j);p.hp=Math.min(180,p.hp+8);
 effects.wave(e.x,e.y+.15,e.z,CHAPTERS[e.i].color,2.5);if(e.boss)toastWorld(CHAPTERS[e.i].boss+'已被击退',2);
 confirmWorld();
}
function hurt(dmg){
 if(p.invul>0||mode!=='play')return;
 if(p.shield>0){p.shield=0;p.invul=.75;effects.label(p.x,p.y+2.2,p.z,'结晶护盾','#ffe5ac');return}
 p.hp=Math.max(0,p.hp-dmg);p.invul=.85;effects.label(p.x,p.y+2.1,p.z,'−'+dmg,'#ffbca3');tone(150,.18,'triangle',.04,0,70);
 if(!p.hp)rescue('小队失去战斗力');
}
function rescue(reason){
 mode='revive';p.hp=180;teleport(state.lastAnchor);confirmWorld();
 panel('WAYPOINT',reason,'锚点的光把队伍带回了安全处，已获得的星屑与探索进度均已保存。',[['重整出发',continueGame]]);
}
function switchMember(slot){
 if(slot===p.slot||slot<0||slot>3||mode!=='play')return;p.slot=slot;p.attack=0;p.invul=Math.max(p.invul,.3);syncAvatar();refreshParty();hud();
 const c=ELEMENTS[selectedHero().element].color;effects.wave(p.x,p.y+.2,p.z,c,1.8,.37);effects.stars(p.x,p.y+1,p.z,c,10,1);tone(523,.16,'sine',.045);confirmWorld();
}
function jump(){
 if(swimming){if(p.stamina>=9){p.stamina-=8;p.vy=6.7;p.y=WATER_Y-.72;swimming=false;p.ground=false}return}
 if(p.ground||climbing){p.vy=7.3;p.ground=false;climbing=false;p.y+=.08;p.glide=false;lastGround=-1;tone(300,.12,'sine',.03,0,480)}
 else if(p.y>heightAt(p.x,p.z)+.7&&p.stamina>1){p.glide=!p.glide;if(p.glide)p.vy=Math.min(.5,p.vy);tone(540,.20,'sine',.035,0,730)}
}
function action(a,val){
 if(a==='pause'){pause();return}if(a==='map'){if(mode==='map')continueGame();else if(mode==='play')openMap();return}
 if(mode!=='play')return;
 enableAudio();if(a==='slot')switchMember(val);else if(a==='party')exitToLobby('archive');else if(a==='interact')interact();else if(a==='jump')jump();
 else if(a==='dash'&&p.dashCD<=0&&p.stamina>=10&&!climbing){const ax=controls.axes();if(Math.hypot(ax.x,ax.y)<.1)p.yaw=Math.PI+state.yaw;p.dash=.30;p.invul=.35;p.dashCD=.85;p.stamina-=10;tone(260,.14,'triangle',.035,0,75)}
 else if(['attack','skill','burst'].includes(a))attack(a);
}
function terrainGradient(x,z){const e=.38;return [(heightAt(x+e,z)-heightAt(x-e,z))/(2*e),(heightAt(x,z+e)-heightAt(x,z-e))/(2*e)]}
function playerStep(dt){
 const ax=controls.axes(),len=Math.hypot(ax.x,ax.y),a=state.yaw;
 let dx=(Math.cos(a)*ax.x-Math.sin(a)*ax.y)/Math.max(1,len),dz=(-Math.sin(a)*ax.x-Math.cos(a)*ax.y)/Math.max(1,len);
 const h=heightAt(p.x,p.z),deep=h<WATER_Y-1.05;
 swimming=deep&&p.y<=WATER_Y-.78&&p.vy<=0;
 const grad=len>.03&&p.ground?terrainGradient(p.x,p.z):[0,0],uphill=grad[0]*dx+grad[1]*dz;
 const steep=p.ground&&uphill>.83&&p.stamina>.5&&!swimming;
 let running=controls.held('dash')&&len>.12&&p.stamina>1&&!swimming&&!steep;
 let speed=swimming?3.6:steep?2.5:p.glide?6.8:running?10.5:6.55;
 if(p.attack>.24&&!p.glide)speed*=.45;
 if(p.dash>0){dx=Math.sin(p.yaw);dz=Math.cos(p.yaw);speed=swimming?8.4:16}
 else if(len>.05&&p.attack<=.18){const want=Math.atan2(dx,dz),d=Math.atan2(Math.sin(want-p.yaw),Math.cos(want-p.yaw));p.yaw+=d*(1-Math.exp(-16*dt))}
 if(uphill>1.2&&p.stamina<1){dx-=grad[0]*.55;dz-=grad[1]*.55;speed=2.3}
 let nx=clamp(p.x+dx*speed*dt,-EDGE+2,EDGE-2),nz=clamp(p.z+dz*speed*dt,-EDGE+2,EDGE-2);
 let floor=heightAt(nx,nz),wall=false;
 for(const o of obstacles){
  const ox=nx-o.x,oz=nz-o.z;if(Math.abs(ox)>o.r+1||Math.abs(oz)>o.r+1)continue;
  const dist=Math.hypot(ox,oz),base=o.y??heightAt(o.x,o.z),top=base+(o.height||3),radius=o.r+.27;
  if(dist>radius||p.y+1.6<base)continue;
  if(p.y>=top-.12){floor=Math.max(floor,top);continue}
  if(p.y>top+.2||dist<.0001)continue;
  const push=radius-dist;nx+=ox/dist*push;nz+=oz/dist*push;
  const toward=(dx*ox+dz*oz)/dist<-.27;
  if(toward&&len>.35&&o.r>.75&&o.height>1.4&&p.stamina>1&&p.y<top&&!swimming){
   wall=true;p.ground=false;p.glide=false;p.vy=0;p.y+=dt*2.85;
   if(p.y>=top-.12){p.y=top+.02;nx-=ox/dist*.21;nz-=oz/dist*.21;floor=top;wall=false;p.ground=true}
  }
 }
 p.x=nx;p.z=nz;floor=Math.max(floor,heightAt(nx,nz));climbing=steep||wall;
 if(swimming&&floor<WATER_Y-1.05){p.ground=false;p.glide=false;p.vy=0;p.y=WATER_Y-1.14+Math.sin(time*3)*.045}
 else if(!wall){
  if(p.ground&&p.vy<=0){if(floor<p.y-.42){p.ground=false}else p.y=floor}
  if(!p.ground){p.vy=p.glide?Math.max(-1.8,p.vy-3.5*dt):p.vy-18.8*dt;p.y+=p.vy*dt;
   if(p.y<=floor){p.y=floor;p.vy=0;p.ground=true;p.glide=false}}
 }
 if(p.ground)lastGround=time;
 const moving=len>.08||p.dash>0;
 const cost=swimming&&moving?5:climbing&&moving?9:p.glide?6:running&&moving?6.5:0;
 p.stamina=clamp(p.stamina+(cost?-cost:swimming?2.5:p.ground?14:1)*dt,0,100);
 if(p.stamina<.1){p.glide=false;if(swimming&&moving){rescue('水中体力耗尽');return}}
 p.motion=p.attack>0?(p.cast?'cast':'attack'):swimming?'swim':climbing?'climb':p.glide?'glide':!p.ground?'jump':moving?(running||p.dash>0?'run':'walk'):'idle';
 p.speed=moving?Math.min(1,len||1):0;
 if(controls.held('attack'))attack('attack');
 for(const k of ['attack','attackCD','dash','dashCD','invul','shield'])p[k]=Math.max(0,p[k]-dt);
 for(let i=0;i<4;i++)p.cool[i]=Math.max(0,p.cool[i]-dt);
}
function animateUnits(dt){
 for(const e of units){
  if(!e.hp)continue;const d=gap(p,e);if(d>90){e.root.visible=e.shadow.visible=false;continue}e.root.visible=e.shadow.visible=true;
  e.flash=Math.max(0,e.flash-dt);e.stun=Math.max(0,e.stun-dt);e.slow=Math.max(0,e.slow-dt);e.cd-=dt;e.markTime-=dt;if(e.markTime<0)e.mark='';
  if(e.poison>0){e.poison-=dt;e.nextPoison-=dt;if(e.nextPoison<=0){e.hp=Math.max(0,e.hp-5);e.nextPoison=.85;if(!e.hp){defeat(e);continue}}}
  const reach=e.i===0?(e.boss?3.5:2.25):e.i===1?8:6.7;
  if(d<(e.boss?14:10))e.engaged=true;if(d>24)e.engaged=false;
  let vx=0,vz=0,moving=false;
  if(!e.stun){
   if(e.wind>0){e.wind-=dt;if(e.wind<=0){
    const burst=e.special,spread=burst?2.4:0,hit=d<reach+spread+.8&&Math.abs(p.y-e.y)<(burst?2.6:2.3);
    if(e.i===0||burst)effects.wave(e.x,e.y+.16,e.z,CHAPTERS[e.i].color,reach+spread,.55);
    else effects.shot(e.x,e.y+1.75,e.z,p.x,p.y+1,p.z,CHAPTERS[e.i].color,'');
    if(hit)hurt(e.boss?(burst?32:20):12);e.cd=e.boss?1.65:2.5;e.special=false;if(mode!=='play')return;
   }}else if(e.engaged&&d<reach&&e.cd<=0){
    e.wind=e.boss?.88:.68;e.special=e.boss&&e.hp<e.max*.55;if(e.special)toastWorld('守卫蓄力 · 拉开距离或冲刺',.9);
    const windup=e.wind;
    effects.warning(e.x,e.y+.06,e.z,reach+(e.special?2.4:0)+.8,
     ()=>e.hp>0&&e.wind>0?1-e.wind/windup:null);
   }else if(e.engaged&&d>reach*.85&&d>0){
    vx=(p.x-e.x)/d;vz=(p.z-e.z)/d;moving=true;
   }else if(!e.engaged){
    const tx=e.homeX+Math.sin(time*.21+e.j*2.1)*1.8,tz=e.homeZ+Math.cos(time*.19+e.i*2.7)*1.5,de=Math.hypot(tx-e.x,tz-e.z);
    if(de>.64){vx=(tx-e.x)/de*.37;vz=(tz-e.z)/de*.37;moving=true}
   }
  }
  if(moving){const rate=(e.boss?2.6:2.15)*(e.slow>0?.46:1);e.x+=vx*rate*dt;e.z+=vz*rate*dt}
  const desired=e.engaged?Math.atan2(p.x-e.x,p.z-e.z):moving?Math.atan2(vx,vz):e.dir;
  e.dir+=Math.atan2(Math.sin(desired-e.dir),Math.cos(desired-e.dir))*(1-Math.exp(-6*dt));
  e.y=Math.max(heightAt(e.x,e.z),WATER_Y-.28);e.root.position.set(e.x,e.y,e.z);e.root.rotation.y=e.dir;
  e.shadow.position.set(e.x,e.y+.035,e.z);e.animate(time,e.stun?0:moving?1:0,e.wind>0?1-e.wind:0,e.flash>0?e.flash/.22:0);
 }
}
function explore(){
 for(const s of shards){
  if(!s.root.visible||state.regions[s.i].stars[s.j]||gap(p,s)>2.15||Math.abs(s.y-p.y)>4)continue;
  state.regions[s.i].stars[s.j]=true;s.root.visible=false;p.energy=p.energy.map(n=>Math.min(100,n+11));p.hp=Math.min(180,p.hp+7);
  effects.stars(s.x,s.y+1.2,s.z,0xffe08a,18,1.8);tone(640,.25,'sine',.08);tone(950,.4,'sine',.05,.13);
  toastWorld(REGIONS[s.i].name+' · 星屑 '+state.regions[s.i].stars.filter(Boolean).length+' / 3',1.7);confirmWorld();uiClock=1;
 }
 const loc=nearestRegion();if(loc!==region){region=loc;$('#area-name').textContent=loc>=0?REGIONS[loc].name:p.z>50?'望潮坡':'月潮原野';
  if(loc>=0&&!state.visited[loc]){state.visited[loc]=true;arrival(REGIONS[loc].name);confirmWorld()}
 }
}
function updateCamera(dt,instant=false){
 const targetHeight=(p.motion==='swim'?1.36:1.84)*(avatar?.root.scale.y??1),focus=cameraFocus.set(p.x,p.y+targetHeight,p.z);
 const cut=instant||cameraSnap;
 if(cut){
  camTarget.copy(focus);orbitYaw=state.yaw;orbitPitch=state.pitch;
 }else{
  camTarget.lerp(focus,1-Math.exp(-16*dt));
  const yawError=Math.atan2(Math.sin(state.yaw-orbitYaw),Math.cos(state.yaw-orbitYaw));
  orbitYaw+=yawError*(1-Math.exp(-26*dt));
  orbitPitch=T.MathUtils.damp(orbitPitch,state.pitch,26,dt);
 }
 const d=state.zoom;
 const offset=vect.set(Math.sin(orbitYaw)*Math.cos(orbitPitch),Math.sin(orbitPitch),Math.cos(orbitYaw)*Math.cos(orbitPitch));
 let allowed=d,terrainLift=0;
 for(let a=.55;a<d;a+=.42){
  const x=camTarget.x+offset.x*a,z=camTarget.z+offset.z*a,y=camTarget.y+offset.y*a;
  const clearance=Math.max(heightAt(x,z),WATER_Y)+.36-y;
  if(clearance*d/a>3.4){allowed=Math.max(.82,a-.3);break}
  if(clearance>0)terrainLift=Math.max(terrainLift,clearance*d/a);
 }
 for(const o of obstacles){
  const rx=o.x-camTarget.x,rz=o.z-camTarget.z;if(Math.abs(rx)>d+o.r||Math.abs(rz)>d+o.r)continue;
  const dot=(rx*offset.x+rz*offset.z)/(offset.x**2+offset.z**2);
  if(dot<=.65||dot>allowed+o.r)continue;
  const perp=Math.hypot(rx-dot*offset.x,rz-dot*offset.z),y=camTarget.y+(offset.y+terrainLift/d)*dot;
  if(perp<o.r+.18&&y>o.y-.1&&y<o.y+o.height+.2)allowed=Math.max(.85,Math.min(allowed,dot-Math.sqrt(Math.max(0,(o.r+.18)**2-perp**2))));
 }
 // Retract as soon as a wall intersects the arm, then ease back out along the safe ray.
 boomLength=cut?allowed:Math.min(allowed,T.MathUtils.damp(boomLength,allowed,9,dt));
 camEye.copy(offset).multiplyScalar(boomLength).add(camTarget);
 camera.position.copy(camEye);camera.position.y+=terrainLift*boomLength/d;
 camera.position.y=Math.max(camera.position.y,heightAt(camera.position.x,camera.position.z)+.26,WATER_Y+.3);camera.lookAt(camTarget);camera.updateMatrixWorld();cameraSnap=false;
}
function setCaption(element,caption){
 if(element.textContent!==caption)element.textContent=caption;
}
function worldToHUD(el,x,y,z){
 projection.set(x,y,z).project(camera);
 const visible=projection.z<1&&projection.z> -1&&Math.abs(projection.x)<.93&&Math.abs(projection.y)<.88;el.hidden=!visible;
 if(visible){el.style.left=(projection.x*.5+.5)*game.clientWidth+'px';el.style.top=(.5-projection.y*.5)*game.clientHeight+'px'}
}
function updateMarkers(){
 const g=goal(),el=$('#marker');if(!g)el.hidden=true;else{worldToHUD(el,g.x,g.y+.55,g.z);setCaption(el.querySelector('span'),Math.round(gap(p,g))+' m')}
 let closest=null,min=16;for(const e of units){if(!e.hp)continue;const d=gap(p,e);if(d<min){min=d;closest=e}}
 const tag=$('#enemy-label');if(!closest)tag.hidden=true;else{
  worldToHUD(tag,closest.x,closest.y+(closest.boss?4.8:2.55),closest.z);
  setCaption(tag.querySelector('b'),(closest.boss?CHAPTERS[closest.i].boss:CHAPTERS[closest.i].foe)+(closest.mark?' · '+ELEMENTS[closest.mark].name:''));tag.querySelector('s').style.width=closest.hp/closest.max*100+'%';
 }
}
function hud(){
 const h=selectedHero(),g=goal(),i=state.tracked;
 $('#battle-name').textContent=h.name;$('#level').textContent='Lv. '+teamLevel();$('#health-text').textContent=Math.ceil(p.hp)+' / 180';
 $('.health i').style.width=(p.hp/180*100)+'%';$('.stamina i').style.width=p.stamina+'%';
 $('#travel-mode').textContent=({swim:'游泳',climb:'攀爬',glide:'滑翔',run:'疾跑'})[p.motion]||'';
 $('#quest-title').textContent=g?CHAPTERS[i].name:'自由探索';$('#quest-type').textContent=g?'世界任务 · '+REGIONS[i].name:'星屿旅行';
 $('#quest-desc').textContent=g?g.task+' '+g.count+'　'+Math.round(gap(g,p))+' m':'寻找锚点与元素宝箱';
 for(const [a,t] of [['skill',p.cool[p.slot]>0?Math.ceil(p.cool[p.slot])+'s':''],['burst',p.energy[p.slot]<99.5?Math.floor(p.energy[p.slot])+'%':'']]){
  const b=$('[data-act="'+a+'"]');if(t)b.dataset.state=t;else delete b.dataset.state;
 }
 context=activeContext();const inter=$('#interact');inter.hidden=!context;if(context)inter.querySelector('b').textContent=context.text;
 const pins=state.anchors.join(',')+'|'+(g?Math.round(g.x)+','+Math.round(g.z):'');
 if(Math.abs(mapX-p.x)+Math.abs(mapZ-p.z)>.10||Math.abs(mapYaw-p.yaw)>.012||pins!==mapPins){
  miniMap($('#radar'),state,g);
  mapX=p.x;mapZ=p.z;mapYaw=p.yaw;mapPins=pins;
 }
 const heading=Math.round(-state.yaw*180/Math.PI*2)/2;
 if(heading!==compassHeading){
  const dirs=['北','东北','东','东南','南','西南','西','西北'];
  let compass='';
  for(let a=0;a<360;a+=15){
   const d=T.MathUtils.euclideanModulo(a-heading+180,360)-180;
   if(Math.abs(d)>56)continue;
   const pos=(50+d*.91)+'%';
   compass+=a%45===0?'<span style="left:'+pos+'">'+dirs[a/45]+'</span>':'<i style="left:'+pos+'"></i>';
  }
  $('#compass').innerHTML=compass;compassHeading=heading;
 }
 updateMarkers();
}
function appearance(dt){
 avatar.root.position.set(p.x,p.y,p.z);avatar.root.rotation.y=p.yaw;avatar.animate(p.motion,time,p.speed||1);
 wingOpen=T.MathUtils.damp(wingOpen,p.glide?1:0,15,dt);
 glider.visible=wingOpen>.065;
 if(glider.visible)glider.userData.pose(time,wingOpen);
 glider.position.set(p.x,p.y+1.55*avatar.root.scale.y,p.z);glider.rotation.set(-.08,p.yaw,0,'YXZ');
 playerShadow.position.set(p.x,heightAt(p.x,p.z)+.042,p.z);playerShadow.visible=!swimming;playerShadow.scale.setScalar(clamp(1-(p.y-playerShadow.position.y)*.035,.45,1));
 for(const a of relics){if(a.root.visible&&gap(p,a)<(a.kind==='landmark'?360:65))a.animate(time,a.active)}
 updatePort(time);land.update(time,p.x,p.z);updateCamera(dt);effects.advance(dt,camera,game.clientWidth,game.clientHeight);
 if(time>toastUntil&&toastUntil>0){$('#world-toast').textContent='';toastUntil=0}
 if(time>arrivalUntil&&arrivalUntil>0){$('#arrival').hidden=true;arrivalUntil=0}
 if(time>burstUntil&&burstUntil>0){$('#burst-cut').hidden=true;burstUntil=0}
}
function tick(dt){
 time+=dt;playerStep(dt);if(mode!=='play')return;animateUnits(dt);if(mode!=='play')return;explore();
 storeClock+=dt;if(storeClock>2){storeClock=0;confirmWorld()}
}
function loop(t){
 if(mode==='off'){frame=0;return}
 const elapsed=clamp((t-stamp)/1000,.001,.21);stamp=t;
 if(mode==='play'){
  if(hitStop>0)hitStop-=elapsed;
  else{const steps=Math.max(1,Math.ceil(elapsed/.028));for(let j=0;j<steps&&mode==='play';j++)tick(elapsed/steps)}
  appearance(elapsed);uiClock+=elapsed;if(uiClock>.12){uiClock=0;hud()}else updateMarkers();
  land.mirror?.render(renderer,camera,time,!constrained&&save.graphics!=='fast');
  renderer.render(scene,camera);
  frameMean=frameMean*.95+elapsed*.05;adaptClock+=elapsed;
  if(adaptClock>3&&save.graphics!=='high'){
   const floor=save.graphics==='fast'?.76:.95;
   const next=frameMean>.041?Math.max(floor,quality-.14):frameMean<.021?Math.min(maxQuality,quality+.12):quality;
   if(next!==quality){quality=next;resize()}adaptClock=0;
  }
 }
 frame=requestAnimationFrame(loop);
}
