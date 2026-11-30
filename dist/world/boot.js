const panel=document.querySelector('#world-overlay'),game=document.querySelector('#game'),lobby=document.querySelector('#lobby');
let loading=false;
window.startGame=async(track,hero)=>{
 if(loading)return;
 loading=true;
 game.dataset.entering='';game.hidden=false;lobby.hidden=true;document.body.classList.add('playing');
 document.querySelector('#world-hud').hidden=true;
 panel.hidden=false;
 panel.innerHTML='<div class="world-card load-world" role="status"><small>WHALESONG</small><h2>正在进入星屿</h2><p>正在准备场景与出战角色…</p><i></i></div>';
 const status=panel.querySelector('p');
 try{
  const {openWorld}=await import('./world.js');
  await openWorld(track,hero,(count,total)=>{
   status.textContent=count===total?'出战角色已就绪，正在绘制场景…':'出战角色已就绪 '+count+' / '+total;
  });
  delete game.dataset.entering;
 }catch(error){
  console.error('World initialization failed',error);panel.hidden=false;
  panel.innerHTML='<div class="world-card" role="alert"><h2>未能进入星屿</h2><p></p><div class="panel-buttons"><button data-retry>重新载入</button><button data-return>返回大厅</button></div></div>';
  panel.querySelector('p').textContent=error.userMessage||'场景未能载入，请检查网络后重试。';
  panel.querySelector('[data-retry]').onclick=()=>error.reloadPage?location.reload():window.startGame(track,hero);
  panel.querySelector('[data-return]').onclick=()=>{game.hidden=true;delete game.dataset.entering;lobby.hidden=false;document.body.classList.remove('playing')};
 }finally{loading=false}
};


let openingModel=false;
window.showWhaleModel=async id=>{
 if(openingModel||loading||!game.hidden)return;
 openingModel=true;
 try{
  const {showModel}=await import('./model-viewer.js');
  await showModel(id);
 }catch(error){
  console.error('Character studio failed to open',error);
  toast('模型未能载入，请稍后再试');
 }finally{openingModel=false}
};

const previewHero = new URLSearchParams(location.search).get('model');
if (previewHero && HEROES.some(hero => hero.id===previewHero)) {
  selectResonator(previewHero,false);
  window.showWhaleModel(previewHero);
}
