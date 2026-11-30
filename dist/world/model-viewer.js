import * as T from './three.module.min.js';
import {loadGameAvatar} from './game-avatar.js';

const css = document.createElement('link');
css.rel = 'stylesheet';
css.href = new URL('./model-viewer.css', import.meta.url);
document.head.append(css);

const clamp = T.MathUtils.clamp;
const motions = {idle:'待机', run:'奔跑', cast:'施法'};
let opened = null;

function makePlinth(scene) {
  const group = new T.Group();
  const slabs = [
    [0.98, 1.02, .065, -.095, '#334e57'],
    [0.99, .99, .010, -.058, '#a68d66'],
    [.976, .985, .050, -.029, '#57747a']
  ];
  slabs.forEach(([top,bottom,depth,y,color])=>{
    const piece = new T.Mesh(new T.CylinderGeometry(top,bottom,depth,96), new T.MeshLambertMaterial({color}));
    piece.position.y = y;
    group.add(piece);
  });
  for (const [inner,outer,color] of [[.91,.918,'#c1ad85'],[.937,.940,'#c1ad85'],[.61,.614,'#758e8c']]) {
    const rim = new T.Mesh(new T.RingGeometry(inner,outer,100), new T.MeshBasicMaterial({color,side:T.DoubleSide}));
    rim.rotation.x = -Math.PI/2;
    rim.position.y = -.003;
    group.add(rim);
  }
  scene.add(group);
  return group;
}

function buttonState(container, data, value) {
  for(const el of container.querySelectorAll('[data-'+data+']')) {
    el.setAttribute('aria-pressed', String(el.dataset[data] === value));
  }
}

function layout() {
  const dialog = document.createElement('dialog');
  dialog.className = 'whale-atelier';
  dialog.setAttribute('aria-labelledby','whale-view-title');
  dialog.innerHTML = `
    <div class="atelier-layout">
      <header class="atelier-header">
        <h2 id="whale-view-title"><i aria-hidden="true">✧</i> 角色模型</h2>
        <button type="button" class="atelier-exit" data-close-model aria-label="关闭模型展示">关闭 <span aria-hidden="true">×</span></button>
      </header>
      <div class="atelier-stage" data-stage>
        <div class="atelier-halo" aria-hidden="true"></div>
        <canvas tabindex="0" aria-label="三维角色模型，可用方向键旋转，加减键缩放"></canvas>
        <div class="atelier-loading" role="status">正在载入模型…</div>
      </div>
      <aside class="atelier-tools">
        <div class="atelier-identity" aria-live="polite">
          <small class="atelier-model"></small>
          <h3 class="atelier-name"></h3>
          <p class="atelier-title"></p>
          <p class="atelier-attribution" aria-live="polite" hidden></p>
        </div>
        <div class="atelier-options">
          <div class="atelier-group" role="group" aria-label="镜头距离"><small>景别</small><div>
            <button type="button" data-shot="full" aria-pressed="true">全身</button>
            <button type="button" data-shot="portrait" aria-pressed="false">近景</button>
          </div></div>
          <div class="atelier-group" role="group" aria-label="动作预览"><small>动作</small><div>
            ${Object.entries(motions).map(([id,label])=>'<button type="button" data-motion="'+id+'" aria-pressed="'+(id==='idle')+'">'+label+'</button>').join('')}
          </div></div>
        </div>
        <p class="atelier-instructions">拖动旋转 · 双指或滚轮缩放</p>
        <div class="atelier-switch" role="group" aria-label="更换展示角色">
          <button type="button" data-step="-1" aria-label="上一位角色">‹</button>
          <span class="atelier-count"></span>
          <button type="button" data-step="1" aria-label="下一位角色">›</button>
        </div>
      </aside>
    </div>`;
  return dialog;
}

async function studioRenderer(stage) {
  let canvas = stage.querySelector('canvas');
  try {
    const options = {canvas,alpha:true,antialias:true,powerPreference:'low-power'};
    const context = canvas.getContext('webgl2',options) || canvas.getContext('webgl',options);
    if (context) {
      const renderer = new T.WebGLRenderer({...options,context});
      renderer.setClearColor(0x000000,0);
      renderer.outputColorSpace = T.SRGBColorSpace;
      return {canvas,renderer};
    }
  } catch {
    // A partially initialized WebGL canvas cannot later obtain a 2D context.
    const replacement = canvas.cloneNode(false);
    canvas.replaceWith(replacement);
    canvas = replacement;
  }
  const {createSoftwareRenderer} = await import('./software.js');
  const renderer = await createSoftwareRenderer(canvas,{studio:true});
  const quality=typeof save==='undefined'?'auto':save.graphics;
  renderer.setBudget(quality==='auto' && !matchMedia('(pointer:coarse)').matches ? 'high' : quality);
  return {canvas,renderer};
}

function releaseRenderer(renderer) {
  if (!renderer) return;
  renderer.dispose?.();
  renderer.forceContextLoss?.();
}

export async function showModel(requested) {
  if (opened) { opened.select(requested); return; }

  const opener = document.activeElement;
  const dialog = layout(), stage = dialog.querySelector('[data-stage]');
  const status = dialog.querySelector('.atelier-loading');
  const signalController = new AbortController(), events = {signal:signalController.signal};
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(29,1,.025,20);
  const key = new T.DirectionalLight(0xffefd9,2.05), rim = new T.DirectionalLight(0xb8eeff,1.15);
  key.position.set(-3.4,5,3.8);rim.position.set(2.5,3.3,-3);
  scene.add(new T.HemisphereLight(0xe3f4ff,0xb9a69c,1.38),key,rim);
  const plinth = makePlinth(scene);
  const headPoint = new T.Vector3(), bounds = new T.Box3();
  let renderer, canvas, avatar, modelRequest, observer, frame = 0, previous = 0, clock = 0;
  let id, index, height = 2.3, face = 1.92, motion = 'idle', yaw = .1, tilt = .04;
  let zoom = 0, targetZoom = 0, closed = false;
  const selection = {select};
  const pointers = new Map();

  function select(nextId) {
    const hero = byId(nextId) || HEROES[0];
    if (closed || id === hero.id) return;
    id = hero.id;
    index = HEROES.indexOf(hero);
    dialog.querySelector('.atelier-model').textContent = hero.model;
    dialog.querySelector('.atelier-name').textContent = hero.name;
    dialog.querySelector('.atelier-title').textContent = hero.title;
    dialog.querySelector('.atelier-count').textContent = String(index+1).padStart(2,'0')+' / '+HEROES.length;
    dialog.style.setProperty('--atelier-accent',hero.color);
    if (!renderer) return;
    installAvatar();
  }

  async function installAvatar() {
    modelRequest?.abort();
    const request = new AbortController();
    modelRequest = request;
    if (avatar) { scene.remove(avatar.root); avatar.dispose(); avatar=null; }
    canvas.style.visibility='hidden';
    status.textContent='正在载入模型…';
    status.hidden=false;
    const credit=dialog.querySelector('.atelier-attribution');
    credit.hidden=true;
    try {
      const next=await loadGameAvatar(id,request.signal);
      if (closed || request.signal.aborted) {next.dispose();return;}
      avatar=next;
      scene.add(avatar.root);
      clock=0;
      rootMetrics();
      if (avatar.source) {
        const link=document.createElement('a');
        link.href=avatar.source;
        link.target='_blank';
        link.rel='noopener';
        link.textContent='模型 · '+avatar.author+' ↗';
        credit.replaceChildren(link);
        credit.hidden=false;
      }
      frameView();
      renderer.render(scene,camera);
      canvas.style.visibility='';
      status.hidden=true;
      requestDraw();
    } catch(error) {
      if(!closed && !request.signal.aborted)fail(error);
    }
  }

  function rootMetrics() {
    avatar.animate('idle',0,1);
    bounds.setFromObject(avatar.root,true);
    height = Math.max(1.9,bounds.max.y-bounds.min.y);
    const joint = avatar.root.getObjectByName('head');
    face = avatar.faceHeight ?? (joint ? joint.getWorldPosition(headPoint).y : bounds.max.y-.3);
    if (id==='deepseek' && avatar.source) face = height*.72;
    plinth.position.y = bounds.min.y;
  }

  function close() {
    if (closed) return;
    closed = true;
    if (opened === selection) opened = null;
    modelRequest?.abort();
    signalController.abort();
    cancelAnimationFrame(frame);
    observer?.disconnect();
    avatar?.dispose();
    plinth.traverse(o=>{ if(o.isMesh){o.geometry.dispose();o.material.dispose();} });
    releaseRenderer(renderer);
    scene.clear();
    if(dialog.open)dialog.close();
    dialog.remove();
    const url = new URL(location.href);
    if (url.searchParams.has('model')) {
      url.searchParams.delete('model');
      history.replaceState(history.state,'',url);
    }
    if(opener?.isConnected)opener.focus({preventScroll:true});
  }

  function fail(error) {
    if(closed)return;
    console.error('3D character studio', error);
    cancelAnimationFrame(frame);
    status.textContent = '模型未能载入';
    const retry = document.createElement('button');
    retry.type = 'button';retry.textContent = '重试';
    retry.addEventListener('click',()=>{const retryId=id;close();showModel(retryId);},{once:true});
    status.append(retry);status.hidden = false;
  }

  function setZoom(amount) {
    targetZoom = clamp(amount,0,1);
    buttonState(dialog,'shot', targetZoom < .02 ? 'full' : targetZoom > .98 ? 'portrait' : '');
    if (reduced) zoom = targetZoom;
    requestDraw();
  }
  function frameView() {
    const t=zoom*zoom*(3-2*zoom);
    const centre=T.MathUtils.lerp((height-.12)/2,face-.09,t);
    const chibi = id==='deepseek' && avatar?.source;
    const span=T.MathUtils.lerp((height+.18)*1.10,chibi ? 1.47 : .86,t);
    // Preserve headroom and horizontal space for weapons on narrow phone screens.
    const neededWidth=T.MathUtils.lerp(1.8,chibi ? 1.33 : .74,t);
    const halfSpan=Math.max(span,neededWidth/camera.aspect)*.5;
    const distance=halfSpan/Math.tan(camera.fov*Math.PI/360)+.12;
    const pitch=T.MathUtils.lerp(.13,.005,t)+tilt;
    const xz=distance*Math.cos(pitch);
    camera.position.set(Math.sin(yaw)*xz,centre+Math.sin(pitch)*distance,Math.cos(yaw)*xz);
    camera.lookAt(0,centre,0);
  }
  function requestDraw() {
    if(!frame && !closed && !document.hidden && renderer && avatar) frame=requestAnimationFrame(tick);
  }
  function tick(stamp) {
    frame=0;
    if(closed||document.hidden||!avatar)return;
    const limit = renderer.software ? 1000/28 : 1000/60;
    if(previous && stamp-previous < limit-.8){requestDraw();return;}
    const dt = previous ? clamp((stamp-previous)/1000,.001,.085) : 1/60;
    previous=stamp;
    if (!reduced || motion!=='idle')clock+=dt;
    zoom += (targetZoom-zoom)*(1-Math.exp(-12*dt));
    avatar.animate(motion,clock,1);
    frameView();
    try { renderer.render(scene,camera); } catch(error) { fail(error);return; }
    if(!reduced || motion!=='idle' || Math.abs(targetZoom-zoom)>.001)requestDraw();
  }
  function resize() {
    const w=stage.clientWidth,h=stage.clientHeight;
    if (!w || !h || !renderer || closed)return;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.8,Math.sqrt(1900000/(w*h))));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    frameView();
    requestDraw();
  }
  const point = event=>({x:event.clientX,y:event.clientY});
  const separation = ()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y);};
  function bindCanvas() {
    canvas.addEventListener('pointerdown',event=>{
      if(event.button!==0||pointers.size>=2)return;
      pointers.set(event.pointerId,point(event));
      canvas.setPointerCapture(event.pointerId);
      canvas.focus({preventScroll:true});
      canvas.classList.add('dragging');
    },events);
    canvas.addEventListener('pointermove',event=>{
      const from=pointers.get(event.pointerId);
      if(!from)return;
      const before=pointers.size===2 ? separation() : 0;
      const pos=point(event);
      pointers.set(event.pointerId,pos);
      if(before>1) {setZoom(targetZoom+Math.log(Math.max(1,separation())/before)*.9);return;}
      yaw-=(pos.x-from.x)*.009;
      tilt=clamp(tilt+(pos.y-from.y)*.004,-.23,.42);
      requestDraw();
    },events);
    const release = event=>{
      pointers.delete(event.pointerId);
      if(!pointers.size)canvas.classList.remove('dragging');
    };
    canvas.addEventListener('lostpointercapture',release,events);
    canvas.addEventListener('pointerup',release,events);
    canvas.addEventListener('pointercancel',release,events);
    canvas.addEventListener('wheel',event=>{
      event.preventDefault();setZoom(targetZoom-event.deltaY*(event.deltaMode===1?.035:.0016));
    },{...events,passive:false});
    canvas.addEventListener('keydown',event=>{
      switch(event.key){
        case 'ArrowLeft':yaw-=.12;break;
        case 'ArrowRight':yaw+=.12;break;
        case 'ArrowUp':tilt=clamp(tilt+.07,-.23,.42);break;
        case 'ArrowDown':tilt=clamp(tilt-.07,-.23,.42);break;
        case '+':case '=':setZoom(targetZoom+.13);break;
        case '-':setZoom(targetZoom-.13);break;
        case 'Home':yaw=.1;tilt=.04;setZoom(0);break;
        default:return;
      }
      requestDraw();event.preventDefault();event.stopPropagation();
    },events);
  }

  document.body.append(dialog);
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();},events);
  dialog.addEventListener('close',close,events);
  dialog.addEventListener('click',event=>{
    if(event.target===dialog){close();return;}
    const button=event.target.closest('button');
    if(!button)return;
    if(button.hasAttribute('data-close-model')){close();return;}
    if(button.dataset.shot) setZoom(button.dataset.shot==='portrait'?1:0);
    if(button.dataset.motion){motion=button.dataset.motion;clock=0;buttonState(dialog,'motion',motion);requestDraw();}
    if(button.dataset.step)select(HEROES[(index+Number(button.dataset.step)+HEROES.length)%HEROES.length].id);
  },events);
  opened=selection;
  try {
    dialog.showModal();
    select(requested);
    const result=await studioRenderer(stage);
    if(closed){releaseRenderer(result.renderer);return;}
    renderer=result.renderer;canvas=result.canvas;
    installAvatar();
    bindCanvas();
    observer=new ResizeObserver(resize);observer.observe(stage);
    document.addEventListener('visibilitychange',()=>{
      cancelAnimationFrame(frame);frame=0;previous=0;
      if(!document.hidden)requestDraw();
    },events);
    resize();
  } catch(error){if(!dialog.open){close();throw error;}fail(error);}
}
