'use strict';
const $=s=>document.querySelector(s);
const $$=s=>Array.from(document.querySelectorAll(s));
const DEFAULT_PARTY=['deepseek','claude','gpt','gemini'];
const SAVEKEY='riftEcho.v1';
function readSave(){
  let old={};
  try{old=JSON.parse(localStorage.getItem(SAVEKEY))||{}}catch{}
  const validParty=Array.isArray(old.party)&&old.party.length===4&&new Set(old.party).size===4&&old.party.every(id=>byId(id));
  return {party:validParty?old.party:DEFAULT_PARTY.slice(),cleared:Math.min(3,Math.max(0,parseInt(old.cleared,10)||0)),
    discoveries:Array.isArray(old.discoveries)?[...new Set(old.discoveries.filter(v=>typeof v==='string'&&/^[0-2]-(?:[0-4]|chest)$/.test(v)))]:[],sound:old.sound===true,graphics:["auto","high","fast"].includes(old.graphics)?old.graphics:"auto",lowFX:old.lowFX===true,run:old.run&&[0,1,2].includes(old.run.stage)?old.run:null};
}
const save=readSave();
function teamLevel(){return 1+Math.floor(save.discoveries.length/3)}
function awardDiscovery(stage,key){
  const id=stage+'-'+key;if(save.discoveries.includes(id))return false;
  save.discoveries.push(id);persist();return true;
}
function persist(){try{localStorage.setItem(SAVEKEY,JSON.stringify(save))}catch{}}
let currentView='home',chosen=null,original=false,ambientTimer=0,audioCtx=null,noticeTimer=0;
function toast(message){clearTimeout(noticeTimer);$('#notice').textContent=message;$('#notice').classList.add('visible');noticeTimer=setTimeout(()=>$('#notice').classList.remove('visible'),1900)}
function tone(freq,duration=.17,type='sine',gain=.06,delay=0,endFreq=freq){
  if(!save.sound||!audioCtx||audioCtx.state!=='running')return;
  const at=audioCtx.currentTime+delay,osc=audioCtx.createOscillator(),vol=audioCtx.createGain();
  osc.type=type;osc.frequency.setValueAtTime(freq,at);osc.frequency.exponentialRampToValueAtTime(Math.max(12,endFreq),at+duration);
  vol.gain.setValueAtTime(.0001,at);vol.gain.exponentialRampToValueAtTime(gain,at+Math.min(.03,duration/3));vol.gain.exponentialRampToValueAtTime(.0001,at+duration);
  osc.connect(vol);vol.connect(audioCtx.destination);osc.start(at);osc.stop(at+duration+.03);
}
async function enableAudio(){
  if(!save.sound)return;
  try{
    if(!audioCtx)audioCtx=new (window.AudioContext||window.webkitAudioContext)();
    if(audioCtx.state==='suspended')await audioCtx.resume();
    if(!ambientTimer){
      let step=0;const melody=[220,329.63,392,293.66,261.63,329.63,246.94,293.66];
      const music=()=>{if(!document.hidden){const f=melody[step%melody.length];tone(f,1.55,'sine',.03);tone(f/2,1.85,'sine',.022,.15);if(step%2===0)tone(f*1.5,.9,'triangle',.009,.46);step++}};
      music();ambientTimer=setInterval(music,1550);
    }
  }catch{}
}
function toggleSound(){save.sound=!save.sound;persist();if(save.sound)enableAudio();else{clearInterval(ambientTimer);ambientTimer=0;audioCtx?.suspend()}updateSound()}
function updateSound(){const s=$('#sound');s.innerHTML=icon(save.sound?'sound':'mute');s.title=s.ariaLabel=save.sound?'关闭声音':'开启声音';s.setAttribute('aria-pressed',String(save.sound))}
document.addEventListener('pointerdown',()=>enableAudio(),{once:true});
function setView(view){
  currentView=view;$('#lobby').dataset.view=view;$('#home').classList.remove('admiring');updateArtView();['home','map','archive'].forEach(v=>$('#'+v).hidden=v!==view);
  $$('.nav-item').forEach(el=>{el.classList.toggle('active',el.dataset.view===view);el.setAttribute('aria-current',el.dataset.view===view?'page':'false')});
  if(view==='map')renderMap();if(view==='archive')renderArchive();if(view==='home')refreshVoyage();
  window.scrollTo({top:0,behavior:'instant'});
}
function card(h,i){
  const el=ELEMENTS[h.element];return '<button class="char-card" style="--tone:'+h.color+';--el:'+el.color+'" data-hero="'+h.id+'" aria-label="查看'+h.name+'档案"><img class="card-art" loading="lazy" src="art/'+h.id+'-face.webp" alt=""><span class="card-serial">NO. '+num(i+1)+'</span><span class="element-stamp" title="'+el.name+'元素">'+icon(el.icon)+'</span><span class="card-cap"><b>'+h.name+'</b><span class="card-model">'+h.model+'</span></span><span class="card-corner"></span></button>';
}
function renderArchive(){ $('#party-strip').innerHTML='<b>当前小队 · Lv.'+teamLevel()+'</b>'+save.party.map((id,i)=>'<button class="party-badge" data-hero="'+id+'">'+(i+1)+' · '+byId(id).name+'</button>').join('');$('#archive-grid').innerHTML=HEROES.map(card).join('')}
function renderMap(){
  $('#map-grid').innerHTML=CHAPTERS.map((c,i)=>'<article class="map-card"><img src="art/stage'+i+'.webp" alt="'+c.area+'"><div><span class="chapter-label">REGION '+num(i+1)+' / '+c.en+'</span><h3>'+c.area+'</h3><p>'+c.line+'</p><button data-stage="'+i+'">在世界地图中追踪</button></div></article>').join('');
}
let featured=save.party[0];
function refreshVoyage(){
  let savedWorld;
  try { savedWorld=JSON.parse(localStorage.getItem('riftEcho.openworld.1')); } catch {}
  const fallback = Number.isInteger(save.run?.stage) ? save.run.stage : Math.min(2,save.cleared);
  const index = [0,1,2].includes(savedWorld?.tracked) ? savedWorld.tracked : fallback;
  const chapter = CHAPTERS[index];
  const synopses = [
    '鲸尾拍出第一朵浪花，送来一封来自明天的信。',
    '随克劳德登上沉日天文台，让停转的星盘再走一格。',
    '跟着白龙娘潜入海底，在群星之间寻找最后一封信。'
  ];
  $('#story-chapter').textContent = ['第一章','第二章','第三章'][index];
  $('#story-area').textContent = chapter.name;
  $('#story-synopsis').textContent = synopses[index];
  $('#play b').textContent = savedWorld || save.run ? '继续冒险' : '进入大世界';
}
function renderHallRoster(){
  $('#hall-rail').innerHTML=HEROES.map(h=>{
    const element = ELEMENTS[h.element];
    return '<button class="resonator" data-feature="'+h.id+'" aria-label="选择'+h.name+'" style="--character:'+h.color+';--el:'+element.color+'"><img src="art/'+h.id+'-face.webp" alt=""><span>'+h.name+'</span><i aria-hidden="true">'+icon(element.icon)+'</i><em aria-hidden="true"></em></button>';
  }).join('');
}
function selectResonator(id,scroll=true){
  const h=byId(id);
  if(!h)return;
  featured=id;
  const element=ELEMENTS[h.element],index=HEROES.indexOf(h);
  const stage=$('#hall-stage'),art=$('#hall-art');
  stage.style.setProperty('--element',element.color);
  if(art.dataset.hero!==id){
    art.dataset.hero=id;art.src='art/'+id+'-action.webp';art.alt=h.name+'的冒险立绘';
    if(scroll&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      art.animate([{opacity:.30,transform:'translateX(9px)'},{opacity:1,transform:'translateX(0)'}],{duration:320,easing:'ease-out'});
  }
  $('#hall-element').innerHTML=icon(element.icon)+'<span>'+element.name+'元素 · '+h.weapon+'</span>';
  $('#hall-model').textContent=h.model.toUpperCase();
  $('#hall-name').textContent=h.name;
  $('#hall-name').classList.toggle('long',h.name.length>4);
  $('#hall-title').textContent=h.title;
  $('#hall-index').textContent=num(index+1);
  $('#play').title='以'+h.name+'出战';
  $('#play').setAttribute('aria-label','以'+h.name+'进入大世界');
  $('#hall-model-view').setAttribute('aria-label','查看'+h.name+'的三维模型');
  for(const button of $$('#hall-rail button'))button.setAttribute('aria-pressed',String(button.dataset.feature===id));
  if(scroll){
    const rail=$('#hall-rail'),button=rail.children[index];
    rail.scrollTo({left:button.offsetLeft-(rail.clientWidth-button.offsetWidth)/2,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
  }
}
function cycleResonator(dir){selectResonator(HEROES[(HEROES.indexOf(byId(featured))+dir+HEROES.length)%HEROES.length].id)}
function updateArtView(){
 const on=$('#home').classList.contains('admiring'),b=$('#art-view');
 b.setAttribute('aria-pressed',String(on));b.ariaLabel=on?'退出立绘欣赏':'欣赏完整立绘';b.lastElementChild.textContent=on?'返回大厅':'欣赏立绘';
}
const modal=$('#modal');
const closeButton='<button class="close" aria-label="关闭窗口" data-close>'+icon('cross')+'</button>';
function showModal(html){$('#modal-in').innerHTML=closeButton+html;if(!modal.open)modal.showModal();$('#modal-in').parentElement.scrollTop=0}
function closeModal(){if(modal.open)modal.close()}
function showHero(id,edit=false){
  chosen=id;const h=byId(id),e=ELEMENTS[h.element],s=SOURCES[id],slot=save.party.indexOf(id);
  const editor=edit?'<div class="party-editor">'+save.party.map((v,i)=>'<button data-slot="'+i+'">替换 '+(i+1)+' · '+byId(v).name+'</button>').join('')+'</div>':'';
  showModal('<article class="detail" style="--tone:'+h.color+';--el:'+e.color+'"><div class="detail-art"><img src="art/'+id+(original?'-archive':'-action')+'.webp" alt="'+h.name+(original?'原设':'冒险')+'立绘"><button class="art-toggle" id="toggle-art">'+(original?'查看冒险立绘':'查看 B 站原设')+' ⇄</button></div><div class="detail-copy"><div class="micro"><i></i>'+h.model.toUpperCase()+' / '+num(HEROES.indexOf(h)+1)+'</div><h2>'+h.name+'</h2><h3>'+icon(e.icon)+' '+e.name+'元素　/　'+h.weapon+'</h3><p>'+h.bio+'</p><blockquote>“'+h.quote+'”</blockquote><div class="kit"><span><small>元素战技 · E</small>'+h.skill+'</span><span><small>元素爆发 · Q</small>'+h.burst+'</span></div><button id="equip" class="launch detail-cta" '+(slot===0?'disabled':'')+'>'+icon(slot===0?'check':'users')+(slot===0?'当前领队':slot>0?'设为领队':'编入小队')+'</button>'+editor+'<button class="detail-model" id="detail-model">查看实机模型 '+icon('right')+'</button><p class="source-line">形象设计 · '+s.creator+'<br><a href="'+s.source+'" target="_blank" rel="noopener">B 站形象出处 ↗</a>　<a href="'+s.termsSource+'" target="_blank" rel="noopener">二创说明 ↗</a></p></div></article>');
  $('#detail-model').onclick=()=>{closeModal();window.showWhaleModel(id)};
  $('#toggle-art').onclick=()=>{original=!original;showHero(id,edit)};
  $('#equip').onclick=()=>{if(slot<0){showHero(id,true);return}if(slot>0){[save.party[0],save.party[slot]]=[save.party[slot],save.party[0]];persist();renderArchive();showHero(id)}};
}
function showGuide(){
 const rows=[['自由移动','W A S D 或方向键'],['环视与拉近镜头','按住画面拖动 / 滚轮'],['跳跃、展开与收起风翼','空格'],['疾跑 · 攀爬陡坡','Shift / 朝坡顶移动'],['普通攻击 · 元素战技 · 元素爆发','J / E / Q'],['交互 · 地图 · 切换队员','F / M / 1–4']];
 showModal('<div class="modal-box"><div class="micro"><i></i>FIELD MANUAL</div><h2>探索指南</h2>'+rows.map(r=>'<div class="guide-row"><span>'+r[0]+'</span><kbd>'+r[1]+'</kbd></div>').join('')+'<p class="footnote">手机横屏时，左手推动摇杆，右手拖动空白处转动镜头。进入深水会自动游泳。在空中再点跳跃展开风翼。找到锚点后点亮，就能从地图传送回来。</p></div>');
}
function showSources(){
  showModal('<div class="modal-box source"><div class="micro"><i></i>ART CREDITS</div><h2>二创署名与素材出处</h2><p>鲸鱼娘原型「溟月」由上善无形创作。DeepSeek 女仆版和其余九位 AI 娘的视觉设定取自 ZipZipPipe 公开的角色系列。图鉴可切换查看原作立绘，原图做了透明化和裁切。</p><p><a href="https://www.bilibili.com/opus/1231977657712771073" target="_blank" rel="noopener">上善无形 · 原型说明 ↗</a><br><a href="https://www.bilibili.com/video/BV1tE9XBbErS/" target="_blank" rel="noopener">ZipZipPipe · 大 AI 和小 AI 们 ↗</a><br><a href="https://www.bilibili.com/opus/1236803362705375305" target="_blank" rel="noopener">ZipZipPipe · Seed（豆包）原设 ↗</a></p><p>本作为非商业同人游戏。鲸鱼娘的改编立绘、三维模型及主视觉遵循 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hans" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>。其他角色按作者的署名、非商用二创说明使用。</p><p>Q 版大肥鱼的模型由不想待在银河系制作。克劳德大小姐、Gemini 猫娘和白龙娘的模型源自 Manny / ningfangtianwai-pixel 的 <a href="https://github.com/ningfangtianwai-pixel/ai-girls-3d" target="_blank" rel="noopener">AI Girls 3D</a>，原模型使用 <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>。本作针对网页精简网格、压缩贴图，并适配角色动作。<a href="models/credits.html" target="_blank" rel="noopener">各模型出处与改编说明 ↗</a></p><p>三章场景、冒险立绘、敌人插画及剧情为本作制作，插画使用 AI 辅助生成。元素属性、战斗招式与人物经历属于本作设定。</p></div>');
}
function showDisplay(){
 const modes=[['auto','自动'],['high','高清'],['fast','流畅']];
 showModal('<div class="modal-box"><div class="micro"><i></i>DISPLAY</div><h2>显示设置</h2><fieldset class="quality-field"><legend>三维画质</legend>'+modes.map(([key,label])=>'<button data-quality="'+key+'" aria-pressed="'+(save.graphics===key)+'">'+label+'</button>').join('')+'</fieldset><button class="display-option" id="fx">战斗特效<span>'+(save.lowFX?'精简':'完整')+' ⇄</span></button>'+(document.fullscreenEnabled?'<button class="display-option" id="fullscreen">浏览器全屏<span>'+(document.fullscreenElement?'退出':'进入')+' ↗</span></button>':'<p class="footnote">将手机横过来，可以使用更宽的战斗视野。</p>')+'</div>');
 for(const b of $$('#modal [data-quality]'))b.onclick=()=>{save.graphics=b.dataset.quality;persist();window.dispatchEvent(new Event('rift-quality'));showDisplay()};
 $('#fx').onclick=()=>{save.lowFX=!save.lowFX;persist();showDisplay()};if($('#fullscreen'))$('#fullscreen').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();closeModal()}catch{toast('浏览器未能切换全屏')}};
}
$$('[data-icon]').forEach(n=>{n.innerHTML=icon(n.dataset.icon)});
refreshVoyage();renderHallRoster();selectResonator(featured,false);
$('#prev-resonator').onclick=()=>cycleResonator(-1);$('#next-resonator').onclick=()=>cycleResonator(1);
$('#hall-rail').addEventListener('click',e=>{const b=e.target.closest('[data-feature]');if(b)selectResonator(b.dataset.feature)});
$('#hall-rail').addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();cycleResonator(e.key==='ArrowLeft'?-1:1);$('#hall-rail [aria-pressed="true"]').focus({preventScroll:true})}});
$('#hall-file').onclick=()=>{original=false;showHero(featured)};
$('#hall-model-view').onclick=()=>window.showWhaleModel(featured);
$('#art-exit').onclick=()=>{$('#home').classList.remove('admiring');updateArtView();$('#art-view').focus()};
$('#art-view').onclick=()=>{$('#home').classList.toggle('admiring');updateArtView();if($('#home').classList.contains('admiring'))$('#art-exit').focus()};
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#home').classList.contains('admiring')){$('#home').classList.remove('admiring');updateArtView();$('#art-view').focus()}});
$('#guide').onclick=showGuide;$('#sound').onclick=toggleSound;$('#display').onclick=showDisplay;$('#attribution').onclick=showSources;
$('#play').onclick=()=>window.startGame?.(undefined,featured);
document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.hasAttribute('data-view'))setView(b.dataset.view);
 if(b.hasAttribute('data-hero')){original=false;showHero(b.dataset.hero)}
 if(b.hasAttribute('data-close'))closeModal();
 if(b.hasAttribute('data-slot')){const slot=Number(b.dataset.slot);if(!save.party.includes(chosen))save.party[slot]=chosen;persist();renderArchive();showHero(chosen)}
 if(b.hasAttribute('data-stage')&&!b.disabled)window.startGame?.(Number(b.dataset.stage));
});
modal.addEventListener('click',e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal()}});
updateSound();
