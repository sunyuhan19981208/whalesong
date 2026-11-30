import * as T from './three.module.min.js';

const cast = ['deepseek','claude','gpt','gemini','grok','glm','kimi','qwen','minimax','doubao'];
const eyes = [[1,1,126,62],[129,1,126,62]];
const mouth = [2,65,90,33], brocade = [2,130,251,251];
let atlas, preparation;

export function prepareAtelier() {
  if (!preparation) {
    const loader=new T.TextureLoader();
    preparation=loader.loadAsync(new URL('./character-atelier.webp',import.meta.url).href).then(texture=>{
      texture.colorSpace=T.SRGBColorSpace;
      texture.anisotropy=2;
      atlas=texture;
    }).catch(error=>{preparation=null;throw error;});
  }
  return preparation;
}

export function dressShader(material){
  if(typeof document==='undefined')return;
  const lightShader=material.onBeforeCompile;
  material.onBeforeCompile=function(shader,renderer){
    lightShader.call(this,shader,renderer);
    shader.uniforms.atelierMap={value:atlas};
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nattribute vec3 atelier;\nvarying vec3 vAtelier;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvAtelier=atelier;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',
      '#include <common>\nuniform sampler2D atelierMap;\nvarying vec3 vAtelier;')
      .replace('#include <color_fragment>',`#include <color_fragment>
        if(vAtelier.z>.001){
          diffuseColor.rgb=mix(diffuseColor.rgb,texture2D(atelierMap,vAtelier.xy).rgb,vAtelier.z);
        }`);
  };
}

export function applyPaint(g,id,type,columns,rows){
  const block=type==='leftEye'?eyes[0]:type==='rightEye'?eyes[1]:type==='mouth'?mouth:brocade;
  const slot=Math.max(0,cast.indexOf(id)),width=1280,height=768;
  const [sx,sy,w,h]=block,x=(slot%5)*256+sx,y=Math.floor(slot/5)*384+sy;
  const attrib=new Float32Array((rows+1)*(columns+1)*3);
  for(let r=0,i=0;r<=rows;r++)for(let c=0;c<=columns;c++,i+=3){
    const u=c/columns,v=r/rows;
    attrib[i]=(x+.5+u*(w-1))/width;
    attrib[i+1]=1-(y+.5+(1-v)*(h-1))/height;
    if(type==='cloth')attrib[i+2]=.89;
    else{
      const dx=(u-.51)/(type==='mouth'?.49:.5),dy=(v-.48)/(type==='mouth'?.46:.51);
      const rim=Math.sqrt(dx*dx+dy*dy);
      attrib[i+2]=1-T.MathUtils.smoothstep(rim,.72,1.02);
    }
  }
  g.setAttribute('atelier',new T.BufferAttribute(attrib,3));
  return g;
}

// Pattern pieces follow the surface of the skirt. The side slits, open fronts and
// bias-cut points are geometry, so the silhouette holds at a three-quarter view.
const cuts={
  // draped length, hem width, open front, tail drop, collar length, hair cascade
  deepseek:[.84,.61,.78,.12,.205,.80], claude:[1.07,.59,.95,.16,.27,.88],
  gpt:[.99,.57,.96,.19,.22,1.02], gemini:[.66,.45,1.04,.17,.18,.91],
  grok:[.92,.62,.88,.13,.26,.54], glm:[.96,.62,.83,.10,.24,.81],
  kimi:[.95,.56,.95,.22,.29,.96], qwen:[1.01,.59,.92,.15,.25,.83],
  minimax:[.48,.41,.97,.12,.16,.18], doubao:[.62,.43,.99,.16,.18,.40]
};
const TAU=Math.PI*2;
const mix=(a,b,t)=>new T.Color(a).lerp(new T.Color(b),t);

export function tailorAvatar(ctx){
  const {id,torso,hips,mane,head,hands,ankles,skirtLen,colors,part,joint,surface,add}=ctx;
  const {hair,tip,dress,light,accent}=colors;
  const {lock,stroke,oval,gem}=part;
  const [drop,hem,opening,point,collarLen,cascade]=cuts[id]||cuts.deepseek;
  const rear=[],locks=[],earrings=[];
  const trim=mix(accent,'#f7e4c9',.49), silkLight=mix(light,tip,.24);
  const lining=mix(dress,'#1e2040',.32), muted=mix(dress,tip,.35);
  const curves=id==='deepseek'||id==='gpt'||id==='gemini';
  // Two wrap panels and a center-back train. Split hems physically open around the legs.
  for(const side of [-1,1,0]){
    const isBack=side===0,sign=side||1;
    const panel=joint(hips,(isBack?'center train':'wrap panel '+sign),0,.085,0);
    rear.push(panel);
    const rows=17,cols=19;
    function pointAt(v,u){
      const fall=1-v, eased=fall**.82;
      const a=isBack?Math.PI+(u-.5)*1.34:
        sign*(opening+(2.72-opening)*u+.105*Math.sin(Math.PI*v)*Math.sin(u*Math.PI));
      const fan=isBack?.7+.3*Math.sin(Math.PI*u):.73+.25*Math.sin(Math.PI*u);
      const pointY=point*(1-Math.cos(TAU*u))*.5;
      const cut=drop*(isBack?1:.89)*(isBack?.86+.14*Math.sin(Math.PI*u):.84+.16*u);
      const folds=Math.cos((isBack?u*14.0:u*13.0)+v*.75+side*.24);
      const r=(.011+.035*eased)*folds;
      const rx=.221+(hem-.221)*eased+r;
      const rz=.157+((isBack?.415:.375)-.157)*eased+r*.56;
      const flare=isBack?.115*fall**2:.035*fall**2;
      return [
        Math.sin(a)*rx,
        -Math.min(1.09,cut+pointY*fan)*fall+.032*Math.sin(Math.PI*v),
        Math.cos(a)*rz-flare-.011*eased
      ];
    }
    const g=surface(rows,cols,pointAt);
    applyPaint(g,id,'cloth',cols,rows);
    add(panel,g,(x,y,z,i)=>{
      const u=i%(cols+1)/cols,v=Math.floor(i/(cols+1))/rows;
      if(u<.045||u>.955||v<.05)return trim;
      const folds=.5+.5*Math.cos(u*14+v*.75+side*.24);
      return lining.clone().lerp(muted,.24+.59*folds+.09*v);
    });
    // Piped silhouettes and a gilt drop catch the light even in the vertex-color renderer.
    for(const u of [0,1]){
      const seam=Array.from({length:9},(_,i)=>pointAt(i/8,u));
      stroke(panel,seam,.0046,trim);
    }
    const tassel=pointAt(0,.53);
    gem(panel,[tassel[0],tassel[1]-.010,tassel[2]],[.013,.022,.010],trim);
    const frontID=['minimax','doubao','gemini'].includes(id);
    if(isBack&&frontID)panel.scale.x=.89;
  }
  // Scalloped shoulder mantle. The neckline, outer shell and hem piping are actual surfaces.
  const rows=8,cols=52;
  function capePoint(v,u){
    const a=(u-.5)*5.40,z=-Math.cos(a),fall=1-v;
    const back=(Math.cos(a)+1)*.5,sn=Math.sin(a);
    const lobes=.58+.42*Math.cos(a*5.75)**2;
    const y=.501-(.075+collarLen*(.28+.72*back)*lobes)*fall;
    return [( .117+(.180-.035*back)*fall)*sn,y,
      (.088+(.110+.013*back)*fall)*z-.012+.006*Math.cos(a*10)*fall];
  }
  const cape=surface(rows,cols,capePoint);
  add(torso,cape,(x,y,z,i)=>{
    const u=i%(cols+1)/cols,v=Math.floor(i/(cols+1))/rows;
    if(v<.09||u<.02||u>.98)return trim;
    return mix(id==='deepseek'?light:dress,silkLight,.20+.28*Math.cos(u*27)**2+.18*v);
  });
  stroke(torso,Array.from({length:43},(_,i)=>capePoint(0,i/42)),.0058,trim);
  // Clasp and two chain drapes across the back; readable near the shoulder silhouette.
  for(const side of [-1,1]){
    for(let j=0;j<2;j++){
      const chain=[];
      for(let i=0;i<=7;i++){
        const u=i/7,a=side*(.2+u*1.17);
        chain.push([.24*Math.sin(a),.40-.055*Math.sin(Math.PI*u)-j*.023,-.174*Math.cos(a)-.02]);
      }
      stroke(torso,chain,.0035,trim);
    }
  }
  gem(torso,[0,.381,-.196],[.024,.04,.012],accent);
  // The front of each bodice is patterned to the same individual as the train.
  // Its curved edge sits over the chest; a separate underlay follows the collar.
  const bustSections=[
    [.045,.212,.150],[.10,.193,.127],[.18,.190,.127],[.24,.211,.148],
    [.31,.245,.170],[.35,.251,.181],[.398,.246,.161],[.441,.231,.127],[.485,.154,.105]
  ];
  function bustPos(x,y,offset=.004){
    let j=0;while(j<bustSections.length-2&&bustSections[j+1][0]<y)j++;
    const a=bustSections[j],b=bustSections[j+1],u=T.MathUtils.clamp((y-a[0])/(b[0]-a[0]),0,1);
    const w=T.MathUtils.lerp(a[1],b[1],u),z=T.MathUtils.lerp(a[2],b[2],u);
    return [x,y,z*Math.sqrt(Math.max(.016,1-(x/w)**2))+.018+offset];
  }
  const bibLight=['deepseek','glm','claude','qwen','kimi','minimax'].includes(id);
  for(const d of [-1,1]){
    const lapel=surface(13,10,(v,u)=>{
      const width=.037+.045*Math.sin(Math.PI*v*.80),inner=.007+.095*v*v;
      const x=d*(inner+width*u);
      const y=.229+.248*v+.008*Math.sin(Math.PI*u);
      const pos=bustPos(x,y,.007);
      pos[2]+=.012*Math.sin(Math.PI*u);
      return pos;
    });
    add(torso,lapel,(x,y,z,i)=>{
      const u=i%11/10,v=Math.floor(i/11)/13;
      if(u>.92)return trim;
      return bibLight?mix(silkLight,light,.47+.35*Math.sin(Math.PI*u)+v*.15):mix(dress,tip,.19+.27*Math.sin(Math.PI*u));
    });
    // Pearl scallops on the maid's bib, stroke-work and buckles on the other uniforms.
    const stitch=[];
    for(let i=0;i<=17;i++){
      const v=i/17,x=d*(.007+.095*v*v+.037+.045*Math.sin(Math.PI*v*.8));
      stitch.push(bustPos(x,.229+.248*v,.012));
    }
    stroke(torso,stitch,.005,trim);
    if(id==='deepseek'||id==='glm'){
      for(let i=0;i<9;i++){
        const q=stitch[i*2];
        oval(torso,[q[0]+d*.006,q[1],q[2]],[.009,.012,.005],light,[0,0,-d*.43],8);
      }
    }
    // Fine relief on the satin waist seam.
    const line=[];
    for(let i=0;i<10;i++){
      const u=i/9;
      line.push(bustPos(d*(.058+.054*Math.sin(Math.PI*u)),.066+.180*u,.008));
    }
    stroke(torso,line,.0038,trim);
  }
  const brooch=bustPos(0,.342,.014);
  oval(torso,brooch,[.023,.030,.008],trim,[0,0,-.15],14);
  gem(torso,[brooch[0],brooch[1],brooch[2]+.007],[.013,.021,.006],accent);
  // A tailored shoe has a heel, a welt and a raised toe cap. The joints preserve foot roll.
  for(let k=0;k<2;k++){
    const ankle=ankles[k],d=k?1:-1;
    oval(ankle,[0,-.089,-.034],[.044,.032,.037],lining,[.04,0,0],12);
    const pts=[[-.051,-.067,.109],[-.034,-.051,.146],[0,-.048,.167],[.033,-.051,.146],[.052,-.066,.109]];
    stroke(ankle,pts,.0048,trim);
    if(id==='deepseek'||id==='gpt'||id==='qwen'){
      stroke(ankle,[[-.042,-.021,.042],[0,.023,.017],[.039,.034,-.012]],.006,muted);
      gem(ankle,[d*.039,.025,.008],[.008,.012,.006],trim);
    }
    // Wrist cuff and stones give the hand a clear break from the forearm.
    if(id!=='minimax')gem(hands[k],[d*.037,-.007,.024],[.009,.015,.006],accent);
  }
  // Larger, moving spiral clumps frame the back view. Hair tips use separate pivots.
  if(cascade>.45){
    for(const side of [-1,1]){
      const long=side===1?cascade:cascade*.82;
      const bone=joint(mane,'loose hair '+side,side*.208,.027,-.152);
      locks.push(bone);
      const outward=(curves?.192:.131)*(side===1?1:.78);
      const wave=(curves?.127:.071);
      const track=[
        [0,0,0],[side*.015,-long*.12,-.029],[side*outward*.62,-long*.31,-.067],
        [side*(outward+wave*.25),-long*.48,-.112],[side*(outward+wave*.42),-long*.64,-.167],
        [side*(outward-.039),-long*.77,-.192],[side*(outward-.135),-long*.82,-.177],
        [side*(outward-.159),-long*.77,-.155]
      ];
      const w=[.028,.048,.060,.069,.059,.047,.029,.003],depth=[.025,.038,.035,.028,.026,.020,.010,.002];
      lock(bone,track,w,depth,mix(hair,tip,.20),mix(tip,light,.18),[1,0,.32],18);
      const glint=track.map(([x,y,z],n)=>[x-side*(.006+.014*Math.sin(Math.PI*n/7)),y,z-.030*(1-n/8)]);
      lock(bone,glint,w.map(x=>x*.22),depth.map(x=>x*.17),mix(hair,tip,.44),mix(tip,light,.39),[1,0,.32],18);
    }
  }
  // Asymmetric, articulated earrings identified by each character's metal and gem colors.
  for(const d of [-1,1]){
    const pin=joint(head,'ear pendant '+d,d*.237,-.048,.029),end=d<0?.103:.072;
    earrings.push(pin);
    stroke(pin,[[0,0,0],[d*.006,-.029,.003],[d*.006,-end*.76,.007]],.0035,trim);
    gem(pin,[d*.006,-end,.008],[.012,.024,.01],accent);
  }
  return function updateGarments(t,stride,gait,flight,action){
    for(let i=0;i<rear.length;i++){
      const side=[-1,1,0][i],panel=rear[i],sway=Math.sin(stride+side*1.3);
      // Positive local pitch sweeps the hanging hem away from the feet.
      panel.rotation.x=(.016+.18*gait+.25*flight)+gait*.055*sway+.018*Math.sin(t*1.78+i);
      panel.rotation.z=side*(.018+.045*gait+.065*action)+.022*Math.sin(t*2.0+i);
      panel.rotation.y=side*.023*Math.sin(t*1.7)+.035*gait*sway;
    }
    for(let i=0;i<locks.length;i++){
      const side=i?1:-1,lock=locks[i];
      lock.rotation.x=.038+.15*gait+.23*flight+.042*Math.sin(t*2.3+i);
      lock.rotation.z=side*(.035+.053*Math.sin(t*2.1+i*.79)+.037*gait*Math.sin(stride-.55));
      lock.rotation.y=.025*Math.sin(t*1.95+i);
    }
    for(let i=0;i<earrings.length;i++){
      earrings[i].rotation.z=.045*Math.sin(t*2.1+i)+gait*.15*Math.sin(stride+i);
      earrings[i].rotation.x=.025*Math.sin(t*1.65)+gait*.09*Math.cos(stride);
    }
  };
}
