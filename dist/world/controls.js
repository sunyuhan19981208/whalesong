export function createControls(handlers){
 const field=document.querySelector('#field'),joy=document.querySelector('#joy');
 const down=new Set(),presses=new Map(),lookers=new Map();
 let sx=0,sy=0,joyId=null,pinchDistance=0;
 const axes=()=>({x:Math.max(-1,Math.min(1,sx+Number(down.has('right'))-Number(down.has('left')))),y:Math.max(-1,Math.min(1,sy+Number(down.has('up'))-Number(down.has('down'))))});
 function local(e){
  const rotated=matchMedia('(orientation:portrait) and (max-width:850px)').matches;
  return rotated?{x:e.clientY,y:window.innerWidth-e.clientX}:{x:e.clientX,y:e.clientY};
 }
 function reset(){down.clear();presses.clear();lookers.clear();sx=sy=0;joyId=null;pinchDistance=0;joy.querySelector('b').style.transform='';document.querySelectorAll('.world-actions .held').forEach(b=>b.classList.remove('held'))}
 const codes={KeyW:'up',KeyS:'down',KeyA:'left',KeyD:'right',ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',KeyJ:'attack',KeyE:'skill',KeyQ:'burst',KeyF:'interact',Space:'jump',ShiftLeft:'dash',ShiftRight:'dash',KeyM:'map',KeyC:'party',Escape:'pause'};
 window.addEventListener('keydown',e=>{
  if(!handlers.visible()||document.querySelector('dialog[open]')||e.metaKey||e.ctrlKey||e.altKey)return;
  const a=codes[e.code];if(!a&&!/^Digit[1-4]$/.test(e.code))return;
  if(!handlers.active()&&!['map','pause'].includes(a))return;
  e.preventDefault();if(e.repeat)return;
  if(!a){handlers.action('slot',Number(e.code.slice(-1))-1);return}
  down.add(a);if(!['up','down','left','right'].includes(a))handlers.action(a);
 });
 window.addEventListener('keyup',e=>{down.delete(codes[e.code])});
 field.addEventListener('contextmenu',e=>e.preventDefault());
 field.addEventListener('pointerdown',e=>{
  if(!handlers.active()||e.button>2)return;e.preventDefault();field.setPointerCapture(e.pointerId);
  const a=local(e);lookers.set(e.pointerId,{...a,ox:a.x,oy:a.y,at:performance.now(),mouse:e.pointerType==='mouse',button:e.button,dragged:false});
  if(lookers.size===2){const [a,b]=[...lookers.values()];pinchDistance=Math.hypot(a.x-b.x,a.y-b.y);a.dragged=b.dragged=true}
 });
 field.addEventListener('pointermove',e=>{
  const last=lookers.get(e.pointerId);if(!last||!handlers.active())return;
  const here=local(e),dx=here.x-last.x,dy=here.y-last.y;last.x=here.x;last.y=here.y;
  if(Math.hypot(last.x-last.ox,last.y-last.oy)>4)last.dragged=true;
  if(lookers.size===2){const [a,b]=[...lookers.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(pinchDistance)handlers.zoom((pinchDistance-d)*.025);pinchDistance=d}
  else handlers.look(dx,dy);
 });
 function endLook(e){const v=lookers.get(e.pointerId);if(!v)return;lookers.delete(e.pointerId);pinchDistance=0;if(e.type==='pointerup'&&v.mouse&&v.button===0&&!v.dragged&&performance.now()-v.at<260&&handlers.active())handlers.action('attack')}
 field.addEventListener('pointerup',endLook);field.addEventListener('pointercancel',endLook);field.addEventListener('lostpointercapture',endLook);
 field.addEventListener('wheel',e=>{if(handlers.active()){e.preventDefault();handlers.zoom(Math.sign(e.deltaY)*.65)}},{passive:false});
 let center={x:0,y:0};
 function moveJoy(e){
  const p=local(e),dx=p.x-center.x,dy=p.y-center.y,max=joy.clientWidth*.36,len=Math.hypot(dx,dy)||1;
  const size=Math.min(1,len/max);sx=dx/len*size;sy=-dy/len*size;
  joy.querySelector('b').style.transform='translate('+sx*max+'px,'+(-sy*max)+'px)';
 }
 joy.addEventListener('pointerdown',e=>{if(!handlers.active()||joyId!==null)return;e.preventDefault();joyId=e.pointerId;joy.setPointerCapture(joyId);
  const box=joy.getBoundingClientRect();center=local({clientX:box.left+box.width/2,clientY:box.top+box.height/2});moveJoy(e)});
 joy.addEventListener('pointermove',e=>{if(e.pointerId===joyId)moveJoy(e)});
 function endJoy(e){if(e.pointerId===joyId){joyId=null;sx=sy=0;joy.querySelector('b').style.transform=''}}
 for(const type of ['pointerup','pointercancel','lostpointercapture'])joy.addEventListener(type,endJoy);
 for(const b of document.querySelectorAll('.world-actions button')){
  b.addEventListener('pointerdown',e=>{if(!handlers.active())return;e.preventDefault();b.setPointerCapture(e.pointerId);const a=b.dataset.act;presses.set(e.pointerId,a);b.classList.add('held');handlers.action(a)});
  const end=e=>{presses.delete(e.pointerId);b.classList.remove('held')};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,end);
  b.addEventListener('click',e=>{if(e.detail===0&&handlers.active())handlers.action(b.dataset.act)});
 }
 return {axes,reset,held:k=>down.has(k)||[...presses.values()].includes(k)};
}
