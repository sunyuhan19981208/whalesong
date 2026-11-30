import * as T from './three.module.min.js';
import {portraits,fitHeadwear} from './portrait-designs.js';
import {facialPaint} from './avatar-colors.js';
import {applyPaint,dressShader,tailorAvatar} from './character-atelier.js';

// Hues refer to the ten Bilibili fan designs in the character archive.
const wardrobe = {
  deepseek:['#202653','#628dd8','#263567','#fff6ef','#7aaacb','#5a83c5',.75],
  claude:['#af492a','#ed9149','#a7472b','#fff0d8','#dcac5c','#be642f',.72],
  gpt:['#cdc8e1','#f7f4ff','#ddd8ed','#fff8fa','#a59acb','#ac88c1',.62],
  gemini:['#5c46ad','#ce7ad7','#403c90','#a58bdc','#72cceb','#b581d2',.33],
  grok:['#c18449','#f1c36c','#332938','#753448','#d8a758','#ad596b',.56],
  glm:['#27283b','#57586d','#292b3c','#e9e8f0','#a3a5b6','#696587',.68],
  kimi:['#c6c7e0','#f1edf8','#393b63','#eeebfa','#bfb8e3','#9d9bc5',.61],
  qwen:['#5757a4','#9891d2','#535590','#d1cbe9','#eddbb4','#8884bc',.65],
  minimax:['#ce6841','#f0a070','#edb5b3','#fff0dd','#ba805b','#ad754d',.39],
  doubao:['#6459bc','#63bfda','#4c6fd5','#f1f6ff','#5cd7dc','#6c76bb',.29]
};
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const TAU=Math.PI*2;
const silk='#f9f1f0', skin='#f7d7c7', shadowSkin='#dfa894', outline='#322b3d', gold='#d4ab65';
const mix=(a,b,t)=>new T.Color(a).lerp(new T.Color(b),t);
function joint(parent,name,x=0,y=0,z=0){
  const group=new T.Group();
  group.name=name;group.position.set(x,y,z);parent.add(group);return group;
}
// Parts on the same articulated joint share a single indexed mesh and material.
function batcher(){
  const bones=new Map();
  function add(bone,geom,color,pos=[0,0,0],rot=[0,0,0],size=[1,1,1]){
    geom.applyMatrix4(new T.Matrix4().compose(V(...pos),new T.Quaternion().setFromEuler(new T.Euler(...rot)),V(...size)));
    let set=bones.get(bone);
    if(!set){set={p:[],n:[],c:[],i:[],paint:[]};bones.set(bone,set);}
    const a=geom.getAttribute('position'),n=geom.getAttribute('normal');
    const paint=geom.getAttribute('atelier');
    const base=set.p.length/3, fixed=typeof color==='function'?null:new T.Color(color);
    for(let k=0;k<a.count;k++){
      const x=a.getX(k),y=a.getY(k),z=a.getZ(k);
      const c=fixed||color(x,y,z,k);
      set.paint.push(paint?Math.round(65535*paint.getX(k)):0,paint?Math.round(65535*paint.getY(k)):0,paint?Math.round(65535*paint.getZ(k)):0);
      set.p.push(x,y,z);set.n.push(n.getX(k),n.getY(k),n.getZ(k));set.c.push(c.r,c.g,c.b);
    }
    const idx=geom.index;
    if(idx)for(let k=0;k<idx.count;k++)set.i.push(base+idx.getX(k));
    else for(let k=0;k<a.count;k++)set.i.push(base+k);
    geom.dispose();
  }
  function finalize(){
    // Broad, feathered lighting bands keep the painted face and garment colors distinct.
    const material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
    material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>', `
        float edgeLight=pow(1.0-saturate(dot(normalize(normal),normalize(vViewPosition))),3.0);
        vec3 linearPaint=diffuseColor.rgb;
        vec3 wrappedLight=outgoingLight/max(linearPaint,vec3(.005));
        float value=dot(wrappedLight,vec3(.2126,.7152,.0722));
        float form=smoothstep(.43,.65,value);
        vec3 shaded=linearPaint*mix(vec3(.63,.64,.79),vec3(1.02,1.00,.98),form);
        outgoingLight=mix(outgoingLight,shaded,.63)+edgeLight*vec3(.10,.13,.16)*(.22+.78*linearPaint);
        #include <opaque_fragment>
      `);
    };
    dressShader(material);
    const geoms=[];
    for(const [group,part] of bones){
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(part.p,3));
      g.setAttribute('normal',new T.Float32BufferAttribute(part.n,3));
      g.setAttribute('atelier',new T.Uint16BufferAttribute(part.paint,3,true));
      g.setAttribute('color',new T.Float32BufferAttribute(part.c,3));g.setIndex(part.i);
      g.computeBoundingSphere();geoms.push(g);
      const mesh=new T.Mesh(g,material);mesh.name=group.name+' geometry';mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);
    }
    bones.clear();return ()=>{geoms.forEach(g=>g.dispose());material.dispose();};
  }
  return {add,finalize};
}
function surface(rows,cols,point){
  const p=[],i=[];
  for(let r=0;r<=rows;r++)for(let c=0;c<=cols;c++)p.push(...point(r/rows,c/cols,r,c));
  const stride=cols+1;
  for(let r=0;r<rows;r++)for(let c=0;c<cols;c++){
    const a=r*stride+c;i.push(a,a+1,a+stride,a+1,a+stride+1,a+stride);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setIndex(i);g.computeVertexNormals();return g;
}
function lineGeom(pts,width,rings=5){
  const curve=new T.CatmullRomCurve3(pts.map(p=>V(...p)));
  return new T.TubeGeometry(curve,Math.max(5,pts.length*2),width,rings,false);
}
function makeParts(add){
  const oval=(b,p,s,c,r=[0,0,0],seg=12)=>add(b,new T.SphereGeometry(1,seg,8),c,p,r,s);
  const stroke=(b,pts,w,c)=>add(b,lineGeom(pts,w),c);
  function lathe(b,profile,color,segments=20,pleat=0,waves=12,phase=0){
    const g=surface(profile.length-1,segments,(v,u,j)=>{
      const [y,rx,rz,z=0,fold=1]=profile[j],ang=TAU*u;
      const radial=1+pleat*fold*Math.cos(waves*ang+phase);
      return [Math.sin(ang)*rx*radial,y,z+Math.cos(ang)*rz*radial];
    });add(b,g,color);
  }
  // Solid swept strands have an oval cross section and a tapered point in space.
  function lock(b,pts,widths,depths,color,tip=null,side=[1,0,0],steps=9){
    const curve=new T.CatmullRomCurve3(pts.map(p=>V(...p))),axis=V(...side).normalize();
    const rings=Array.from({length:steps+1},(_,j)=>{
      const t=j/steps,p=curve.getPoint(t),tan=curve.getTangent(t).normalize();
      let wide=axis.clone().addScaledVector(tan,-axis.dot(tan));
      if(wide.lengthSq()<.012)wide=V(0,0,1).cross(tan);
      wide.normalize();const deep=tan.clone().cross(wide).normalize();
      const q=t*(widths.length-1),a=Math.floor(q),b=Math.min(widths.length-1,a+1),f=q-a;
      return {p,wide,deep,w:T.MathUtils.lerp(widths[a],widths[b],f),d:T.MathUtils.lerp(depths[a],depths[b],f)};
    });
    const around=b.name.includes("hair")?16:10,g=surface(steps,around,(v,u,j)=>{
      const r=rings[j],angle=u*TAU;
      return r.p.clone().addScaledVector(r.wide,Math.cos(angle)*r.w).addScaledVector(r.deep,Math.sin(angle)*r.d).toArray();
    });
    const base=new T.Color(color),end=new T.Color(tip||color),light=new T.Color('#fff1e5');
    add(b,g,(x,y,z,k)=>{const t=Math.floor(k/(around+1))/steps,angle=(k%(around+1))/around;
      const stripe=Math.max(0,Math.cos((angle-.22-.035*Math.sin(t*5))*TAU));
      const shine=Math.exp(-((t-.32-.06*Math.sin(angle*TAU))**2)/.009);
      const lit=b.name.includes('hair')?.085+.28*shine:.10;
      return base.clone().lerp(end,.04+Math.max(0,(t-.14)/.86)*.90).lerp(light,lit*stripe**5).multiplyScalar(.87+.17*stripe);});
  }
  function sheet(b,verts,index,c){
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(verts.flat(),3));g.setIndex(index);g.computeVertexNormals();add(b,g,c);
  }
  function gem(b,p,s,c){
    add(b,new T.OctahedronGeometry(1,0),c,p,[0,0,0],s);
  }
  function bow(b,p,accent,scale=1){
    const [x,y,z]=p;for(const d of [-1,1]){
      lock(b,[[x,y,z],[x+d*.065*scale,y+.022*scale,z+.012],[x+d*.115*scale,y+.044*scale,z]],
        [.012*scale,.043*scale,.012*scale],[.012*scale,.023*scale,.008*scale],accent,null,[0,1,0],5);
      lock(b,[[x+d*.015*scale,y,z],[x+d*.041*scale,y-.075*scale,z+.019],[x+d*.071*scale,y-.134*scale,z+.009]],
        [.018*scale,.024*scale,.007*scale],[.008,.008,.003],accent,null,[1,0,0],5);
    }oval(b,p,[.028*scale,.025*scale,.02*scale],accent);
  }
  return {oval,stroke,lathe,lock,sheet,gem,bow};
}

export function createAvatar(input='deepseek'){
  const key=String(input).toLowerCase(),id=({seed:'doubao',chatgpt:'gpt',zhipu:'glm'})[key]||key;
  const [hair,tip,dress,light,accent,iris,skirtLen]=wardrobe[id]||wardrobe.deepseek;
  const root=new T.Group();root.name='共鸣者 '+id;
  const hips=joint(root,'pelvis',0,1.07,0), torso=joint(hips,'ribcage',0,.07,0);
  const head=joint(torso,'head',0,.797,0),mane=joint(head,'back hair',0,.05,-.045);
  const design=portraits[id]||portraits.deepseek;
  const [faceWidth,faceHeight,jawWidth,noseDepth]=design.shape;
  const [eyeSpacing,eyeLine,eyeWidth,eyeHeight,eyeTilt,browLift,browTilt]=design.eyes;
  head.scale.set(faceWidth,faceHeight,faceWidth+.025);head.position.y-=.047;
  const skirt=joint(hips,'skirt',0,.08,0), tail=joint(hips,'tail',0,.0,-.205);
  const equipment=joint(torso,'back ornament',0,.22,-.14);
  const batches=batcher(),{oval,stroke,lathe,lock,sheet,gem,bow}=makeParts(batches.add);
  const characterIs=(...a)=>a.includes(id);
  // Main dress has an hourglass torso, layered petticoat, structured bodice and hem embroidery.
  lathe(torso,[[-.14,.185,.135],[-.065,.235,.154],[.04,.20,.136],[.15,.178,.113],[.23,.203,.135],[.32,.25,.168,.016],[.4,.245,.153],[.456,.224,.118],[.478,.14,.108]],dress,28);
  lathe(torso,[[.427,.16,.109],[.472,.143,.108],[.50,.092,.078],[.505,.077,.066]],light);
  lathe(torso,[[.46,.06,.064],[.50,.078,.075],[.607,.076,.065],[.635,.089,.077]],skin,18);
  const corsetRows=[[-.03,.219,.151],[.015,.217,.152],[.055,.20,.135],[.078,.2,.139]];
  lathe(torso,corsetRows,characterIs('deepseek','claude','glm','kimi')?'#363449':accent,24);
  for(const d of [-1,1]){
    stroke(torso,[[d*.20,.437,.094],[d*.131,.36,.155],[d*.074,.294,.178],[d*.025,.285,.183]],.0105,light);
    stroke(torso,[[d*.149,.08,.091],[d*.129,.16,.1],[d*.149,.236,.117],[d*.179,.31,.138]],.005,accent);
  }
  for(let k=0;k<3;k++)oval(torso,[0,.107+k*.047,.136+k*.008],[.011,.011,.006],gold);
  bow(torso,[0,.349,.179],characterIs('deepseek','glm','kimi')?'#34354d':accent,.78);
  gem(torso,[0,.303,.203],[.019,.029,.009],accent);
  const halfWidth=characterIs('doubao','minimax','gemini')?.35:id==='deepseek'?.48:.455;
  const bottom=-skirtLen;
  const hemColor=characterIs('claude','gpt','qwen','minimax')?dress:light;
  lathe(skirt,[[bottom-.015,halfWidth*.975,.27,0,1],[bottom+.014,halfWidth,.286,0,1],[bottom+.099,halfWidth*.90,.257,0,.8],[-.13,.265,.193,0,.45],[.012,.205,.15,0,.14]],
    light,60,.066,15);
  lathe(skirt,[[bottom+.024,halfWidth*1.012,.289,0,1],[bottom+.063,halfWidth*1.014,.292,0,1],[bottom+.185,halfWidth*.86,.257,0,1],[-.135,.274,.195,0,.62],[0,.207,.153,0,.11]],characterIs('claude','gpt','minimax')?light:dress,60,.066,15);
  lathe(skirt,[[bottom+.032,halfWidth*1.021,.298,0,1],[bottom+.048,halfWidth*1.021,.298,0,1]],hemColor,60,.064,15);
  // The petticoat hangs below the overskirt with actual flutes, alternating valleys and rolled edges.
  const formal=characterIs('deepseek','claude','gpt','kimi','qwen','glm');
  const skirtBase=new T.Color(characterIs('claude','gpt','minimax')?light:dress);
  const hemInk=mix(skirtBase,'#292a51',.28),embroidery=mix(accent,light,.37);
  function skirtPoint(a,h,extra=0){
    const u=h/skirtLen;
    const lobes=1+(.074-.050*u)*Math.cos(a*15+.15);
    return [Math.sin(a)*(halfWidth*(1-.63*u)+extra)*lobes,bottom+h,
      Math.cos(a)*(.303*(1-.54*u)+extra)*lobes];
  }
  const ruffle=surface(5,156,(v,u)=>{
    const a=u*TAU,r=Math.cos(31*a);
    const [x,,z]=skirtPoint(a,.03,.019+(1-v)*.013*r);
    return [x,bottom+.018+.036*v-(1-v)*(.030+.018*Math.cos(22*a+.5)),z];
  });
  batches.add(skirt,ruffle,(x,y,z,k)=>{
    const a=(k%157)/156*TAU;
    return mix('#b7b1cc',light,.34+.64*(.5+.5*Math.cos(a*31)));
  });
  const brocade=surface(6,120,(v,u)=>skirtPoint(u*TAU,.05+v*.104,.013));
  batches.add(skirt,brocade,(x,y,z,k)=>{
    const row=Math.floor(k/121),a=k%121/120*TAU;
    const fold=.5+.5*Math.cos(a*15+.15);
    return row===1||row===5?embroidery.clone().multiplyScalar(.68+.30*fold):
      hemInk.clone().lerp(skirtBase,.38+.58*fold);
  });
  if(formal){
    for(let j=0;j<12;j++){
      const a=j*TAU/12;
      const pts=[[0,.165],[-.037,.128],[-.065,.107],[-.032,.097],[0,.136],[.032,.097],[.065,.107],[.037,.128],[0,.165]];
      const edges=pts.map(([dx,h])=>skirtPoint(a+dx,h,.019));
      stroke(skirt,edges,.0038,embroidery);
      const point=skirtPoint(a,.152,.023);
      gem(skirt,point,[.006,.013,.006],light);
    }
  }
  const edgeFlare=(b,col,angle0,angle1,length,width,zBias=.0)=>{
    const shape=surface(10,18,(v,u)=>{
      const spread=width*(1-.51*v),a=T.MathUtils.lerp(angle0-spread,angle1+spread,u),r=1+.055*(1-v)*Math.cos(a*15);
      return [Math.sin(a)*T.MathUtils.lerp(halfWidth*.981,.223,v)*r,
        -length*(1-v)+.059*Math.cos((u-.5)*Math.PI*2)*(1-v),
        Math.cos(a)*T.MathUtils.lerp(.302,.165,v)*r+zBias];
    });batches.add(b,shape,col);
  };
  if(id==='claude'){
    for(const d of [-1,1]){edgeFlare(skirt,'#513a34',d*1.41-.34,d*1.41+.34,skirtLen-.048,.075);edgeFlare(skirt,'#bd592c',d*1.39-.23,d*1.39+.23,skirtLen-.105,.050,.004);}
  }
  if(id==='gpt'||id==='qwen'||id==='kimi'){
    for(const d of [-1,1])edgeFlare(skirt,mix(dress,accent,.32),d*1.37-.20,d*1.37+.20,skirtLen-.035,.06,.002);
  }
  const apron=characterIs('deepseek','claude','gpt','glm','kimi','qwen');
  if(apron){
    const panel=surface(9,18,(v,u)=>{const t=v,ang=(u-.5)*(1.82-.37*t);const rad=1+.027*Math.cos(15*ang);
      const rx=T.MathUtils.lerp(halfWidth*.948,.217,t),rz=T.MathUtils.lerp(.299,.161,t);
      return [rx*Math.sin(ang)*rad,bottom+.099+(.022*Math.cos((u-.5)*Math.PI*2))*(1-t)+(-bottom-.069)*t,rz*Math.cos(ang)*rad+.012];});
    batches.add(skirt,panel,(x,y,z,k)=>{
      const u=(k%19)/18,v=Math.floor(k/19)/9;
      const wav=.5+.5*Math.cos(u*22+v*.9),shade=.70+.26*wav+.045*v;
      return mix('#a5a4be',light,shade).multiplyScalar(.88+.10*wav);
    });
    for(const d of [-1,1]){
      stroke(skirt,[[d*.317*(halfWidth/.435),bottom+.12,.20],[d*.255,bottom+.24,.197],[d*.164,-.13,.167],[d*.124,.0,.150]],.007,characterIs('deepseek')?silk:accent);
    }
    bow(skirt,[0,.004,-.184],characterIs('deepseek')?light:accent,1.48);
    if(id==='deepseek'){
      const lace=surface(3,36,(v,u)=>{
        const a=(u-.5)*1.86,scallop=.023*Math.cos(11*Math.PI*2*u)**2;
        return [halfWidth*.974*Math.sin(a),
          bottom+.089+.020*Math.cos((u-.5)*TAU)+v*.029-(1-v)*scallop,
          .314*Math.cos(a)+.013+.007*Math.sin(Math.PI*v)];});batches.add(skirt,lace,'#faf6f2');
      for(let i=0;i<3;i++)gem(skirt,[.123-i*.024,bottom+.18+i*.022,.289],[.009,.015,.004],tip);
    }
  }
  for(let k=0;k<14;k++){
    const ang=k/14*TAU+.12,rx=halfWidth*.95,rz=.284;
    if(apron&&Math.cos(ang)>.5)continue;
    gem(skirt,[rx*Math.sin(ang),bottom+.094,rz*Math.cos(ang)],[.011,.019,.009],accent);
  }
  // Sculpted jaw/cheeks, iris layers, upper lashes and a tiny shaped nose.
  const faceRows=[[-.248,.019,.044,.04],[-.226,.085,.089,.051],[-.19,.143,.135,.039],[-.13,.192,.181,.019],[-.05,.226,.209,.012],[.041,.239,.216,.009],[.126,.224,.203,.0],[.207,.17,.167,-.005],[.254,.085,.091,-.006],[.265,.012,.014,0]];
  function faceSection(y){
    let j=0;while(j<faceRows.length-2&&faceRows[j+1][0]<y)j++;
    const prev=faceRows[Math.max(0,j-1)],a=faceRows[j],b=faceRows[j+1],next=faceRows[Math.min(faceRows.length-1,j+2)];
    const span=b[0]-a[0],t=T.MathUtils.clamp((y-a[0])/span,0,1),t2=t*t,t3=t2*t;
    return [1,2,3].map(k=>{
      const m0=span*(b[k]-prev[k])/(b[0]-prev[0]),m1=span*(next[k]-a[k])/(next[0]-a[0]);
      const section=(2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*m0+(-2*t3+3*t2)*b[k]+(t3-t2)*m1;
      return k===1?section*(1+(jawWidth-1)*T.MathUtils.smoothstep(-y,.025,.19)):section;
    });
  }
  const gauss=(n)=>Math.exp(-n*n);
  function faceRelief(x,y){
    const bridge=.031*gauss(x/.032)*gauss((y+.043)/.075);
    const tip=.026*gauss(x/.026)*gauss((y+.077)/.027);
    const cheeks=.011*gauss((Math.abs(x)-.123)/.081)*gauss((y+.081)/.047);
    const eyeSocket=-.005*gauss((Math.abs(x)-.100)/.07)*gauss((y+.015)/.044);
    return noseDepth*(bridge+tip)+cheeks+eyeSocket;
  }
  function faceZ(x,y,pad=0){
    const [width,depth,offset]=faceSection(y);
    return offset+depth*Math.sqrt(Math.max(.002,1-(x/width)**2))+faceRelief(x,y)+pad;
  }
  // The nose ridge, tip and cheeks are displaced on the head's continuous skin.
  const face=surface(52,84,(v,u)=>{
    const y=T.MathUtils.lerp(-.248,.265,v),[width,depth,offset]=faceSection(y),a=u*TAU;
    const x=width*Math.sin(a),front=Math.max(0,Math.cos(a));
    return [x,y,offset+depth*Math.cos(a)+faceRelief(x,y)*T.MathUtils.smoothstep(front,0,.45)];
  });
  function skinAt(x,y,z){
    const front=T.MathUtils.smoothstep(z,.06,.16);
    const under=T.MathUtils.clamp((-y-.11)*2.4,0,.32),temple=T.MathUtils.clamp((Math.abs(x)-.14)*2.7,0,.21);
    const blush=gauss((Math.abs(x)-.145)/.068)*gauss((y+.075)/.037)*front*.22;
    const sideOfNose=gauss((x+.020)/.012)*gauss((y+.055)/.029)*.21;
    const nostril=gauss((x-.004)/.018)*gauss((y+.095)/.0065)*.42;
    const noseLight=gauss((x-.003)/.016)*gauss((y+.070)/.018)*.20;
    return mix(skin,'#cf8c92',under+temple*.33+blush+front*(sideOfNose+nostril)).lerp(new T.Color('#fff0e1'),noseLight);
  }
  batches.add(head,face,skinAt);
  // Vertex paint preserves the facial expression while the full-resolution atlas loads.
  const [encodedPalette,encodedPixels]=facialPaint[id]||facialPaint.deepseek;
  const paletteBytes=atob(encodedPalette),indices=atob(encodedPixels);
  const palette=Array.from({length:paletteBytes.length/3},(_,i)=>new T.Color().setRGB(
    paletteBytes.charCodeAt(i*3)/255,paletteBytes.charCodeAt(i*3+1)/255,paletteBytes.charCodeAt(i*3+2)/255,T.SRGBColorSpace));
  const gaze=joint(head,'eyelids',0,eyeLine,0);
  function paintedFeature(cx,cy,width,height,tilt,columns,rows,start,type){
    const eyes=type!=='mouth',neutralY=eyes?eyeLine:0;
    const g=surface(rows-1,columns-1,(v,u)=>{
      const x=cx+(u-.5)*width,y=cy+(v-.5)*height+(u-.5)*tilt;
      return [x,y-neutralY,faceZ(x,y,.0032)+.0025*Math.sin(u*Math.PI)*Math.sin(v*Math.PI)];
    });
    applyPaint(g,id,type,columns-1,rows-1);
    batches.add(eyes?gaze:head,g,(x,y,z,k)=>{
      const r=Math.floor(k/columns),c=k%columns;
      const under=skinAt(x,y+neutralY,z),paint=palette[indices.charCodeAt(start+(rows-r-1)*columns+c)];
      const weight=g.getAttribute('atelier').getZ(k);
      return under.lerp(paint,weight);
    });
  }
  for(const d of [-1,1]){
    oval(head,[d*.223,-.026,.012],[.044,.067,.034],skin,[0,0,d*.17]);oval(head,[d*.245,-.028,.029],[.017,.038,.016],shadowSkin);
    const cx=d*eyeSpacing,cy=eyeLine;
    paintedFeature(cx,cy,eyeWidth,eyeHeight,d*eyeTilt,37,17,d===1?37*17:0,d===1?'rightEye':'leftEye');
    const brow=surface(3,18,(v,u)=>{
      const x=cx+d*(-.061+u*.125),edge=.0018+.0072*Math.sin(Math.PI*u)**.60;
      const y=eyeLine+.059+browLift+.011*Math.sin(Math.PI*u)+(browTilt+.005)*u+(v-.5)*edge;
      return [x,y,faceZ(x,y,.003)];
    });
    batches.add(head,brow,(x,y,z,i)=>mix(hair,'#806274',.28+.16*(Math.floor(i/19)/3)));
  }
  paintedFeature(...design.mouth,25,13,37*17*2,'mouth');
  // Cap volume, layered tapered fringe and independently articulated back locks.
  const cap=surface(26,86,(v,u)=>{
    const a=TAU*u,front=Math.max(0,Math.cos(a)),end=2.12-.97*front**1.6;
    const polar=.014+(1-v)*end;
    return [.255*Math.sin(polar)*Math.sin(a),.012+.276*Math.cos(polar),-.012+.239*Math.sin(polar)*Math.cos(a)];
  });batches.add(head,cap,(x,y,z)=>{
    const v=T.MathUtils.clamp((y+.07)/.35,0,1),angle=Math.atan2(x,z+.012);
    const part=.36*Math.sin(v*4.2)+.21*v;
    const fibers=.5+.5*Math.cos((angle+part)*15.0+Math.sin(angle*3)*.37);
    const softBand=gauss((v-.80-.052*Math.cos(angle*4))/.09);
    return mix(hair,tip,.07+.16*v+.13*fibers+.20*softBand*(.30+.70*fibers));
  });
  // Curved laminar bangs follow the scalp and thin continuously at the tip.
  // The curves overlap like a paper-cut fringe; their paint follows the fiber direction.
  const fringe=design.fringe;
  const fringeLight=mix(tip,'#fff1ee',.17);
  function scalpDepth(x,y){
    const ry=(y-.008)/.281,rx=x/.261;
    return -.010+.247*Math.sqrt(Math.max(.010,1-ry*ry-rx*rx));
  }
  for(let j=0;j<fringe.length;j++){
    const [ax,bx,ex,ey,width]=fringe[j],rows=19,cols=12;
    function fringePoint(t,u){
      const rootY=.257-.028*(Math.abs(ax)/.19)**1.3;
      const sweep=(j%2===0?1:-1)*design.wave*.50*Math.sin(Math.PI*2*t)*Math.sin(Math.PI*t);
      const center=(1-t)*(1-t)*ax+2*(1-t)*t*bx+t*t*ex+sweep;
      const spread=width*(.10+.90*T.MathUtils.smoothstep(t,0,.20))*(.80+.21*Math.sin(t*Math.PI))*(1-t**2.5)**.76+.0006;
      const x=center+(u-.5)*2*spread;
      const y=T.MathUtils.lerp(rootY,ey,t)+.027*Math.sin(Math.PI*t)*(u-.5)+.012*Math.sin(Math.PI*t);
      const layer=.010+.0052*(j%3)+.011*Math.sin(Math.PI*u)*Math.sin(Math.PI*t)-.038*(1-T.MathUtils.smoothstep(t,0,.24));
      return [x,y,scalpDepth(x,y)+layer];
    }
    const panels=surface(rows,cols,fringePoint);
    batches.add(head,panels,(x,y,z,k)=>{
      const u=k%(cols+1)/cols,t=Math.floor(k/(cols+1))/rows;
      const vein=.5+.5*Math.cos((u+.11*Math.sin(t*4.0))*Math.PI*2);
      const ribbon=gauss((t-.44-.08*Math.cos(u*Math.PI)-.04*(j%3))/.095);
      const darkEdge=gauss((u-.97)/.12)*.27;
      const base=mix(hair,tip,.11+.18*(1-u)+.25*vein*t).lerp(new T.Color('#392747'),darkEdge);
      return base.lerp(fringeLight,.38*ribbon*(.32+.68*(1-u)));
    });
    // Thin tapered cards follow the curved shell itself. Their light streaks
    // therefore turn around the forehead instead of floating as straight lines.
    for(let h=0;h<(j%2===0?2:1);h++){
      const soft=j%3===1,path=surface(10,3,(v,u)=>{
        const t=(h?.43:.20)+v*(h?.30:.47);
        const center=.32+h*.28+.053*Math.sin(t*7+j*.65);
        const w=(soft?.055:.026)*Math.sin(Math.PI*v)**.80+.001;
        const pos=fringePoint(t,center+(u-.5)*2*w);
        pos[2]+=.0018;return pos;
      });
      const aqua=id==='doubao'&&(j===1||j===6);
      batches.add(head,path,aqua?'#88e9ed':mix(tip,light,soft?.30:.48));
    }
  }
  for(const d of [-1,1]){
    const [start,bend,end,endY,span,curl]=design.sides[d===1?1:0],rows=19,cols=11;
    function cheekPoint(t,u){
      const side=(1-t)**2*start+2*t*(1-t)*bend+t*t*end+curl*Math.sin(t*Math.PI*2)*Math.sin(t*Math.PI);
      const width=span*(.83+.29*Math.sin(Math.PI*t))*(1-t*t)**.68+.001;
      return [d*side+(u-.5)*2*width,.144+(endY-.144)*t+.011*Math.sin(Math.PI*t),
        .113+.045*t+(.025*Math.sin(Math.PI*u)-.044*(u-.5)*d)*(1-t*t)**.87];
    }
    const cheekLock=surface(rows,cols,cheekPoint);
    batches.add(head,cheekLock,(x,y,z,k)=>{
      const u=k%(cols+1)/cols,t=Math.floor(k/(cols+1))/rows;
      return mix(hair,tip,.14+.48*t+.18*Math.sin(u*Math.PI)**2);
    });
    const stripe=surface(12,3,(v,u)=>{
      const t=.21+.65*v,center=.39+.10*Math.sin(t*4.2+d);
      const w=(id==='doubao'&&d===-1?.143:.045)*Math.sin(Math.PI*v)**.7;
      const pos=cheekPoint(t,center+(u-.5)*2*w);
      pos[2]+=.0018;return pos;
    });
    batches.add(head,stripe,id==='doubao'&&d===-1?'#7ededf':mix(tip,light,.36));
  }
  const short=characterIs('minimax','doubao'),upperTails=characterIs('grok','doubao');
  for(let k=0;k<11;k++){
    const a=(k/10-.5)*3.0,f=Math.sin(a),c=Math.cos(a),shortLength=short||upperTails;
    const len=shortLength?.23+.065*c:(id==='deepseek'?.59:.72)+.105*c+.08*Math.sin(k*3.65);
    const width=.070+.022*c;
    const p0=[f*.121,.135,-.089*c],p1=[f*.219,.021,-.157*c-.023],p2=[f*(.226+.065*c),-.18,-.189*c-.034],
      p3=[f*(.257+.103*c)+.033*Math.sin(k*.75),-len*.70,-(.180+.108*c)],p4=[f*(.25+.068*c)+.060*Math.sin(k*1.35),-len,-(.179+.108*c)+.051*Math.cos(k)];
    lock(mane,[p0,p1,p2,p3,p4],[.025,width*.83,width,width*.80,.001],[.015,.048,.067,.034,.001],
      mix(hair,tip,(k%3)*.062),mix(hair,tip,.56+(k%3)*.15),[Math.cos(a),0,Math.sin(a)],11);
  }
  if(!short&&!upperTails){
    // Fine locks over the main volume give long hair ribbon-like highlights in motion.
    for(let j=0;j<17;j++){
      const a=(j/16-.5)*2.9,sn=Math.sin(a),cs=Math.cos(a),w=.012+.008*(j%3);
      const len=(id==='deepseek'?.65:.77)+.065*Math.sin(j*1.87);
      const sway=.055*Math.sin(j*1.28);
      const pts=[[sn*.077,.128,-.100*cs],[sn*.239,.095,-.211*cs-.035],[sn*.258+.015,-.122,-.243*cs-.038],[sn*.306+sway,-.42,-.218*cs-.098],[sn*.34+sway,-len*.81,-.185*cs-.132],[sn*.27+sway*1.5,-len,-.193*cs-.07]];
      lock(mane,pts,[.004,w*.67,w,w*.84,w*.57,.001],[.003,.009,.011,.009,.005,.001],mix(hair,tip,.22+(j%3)*.06),mix(tip,light,.19),[cs,0,sn],15);
    }
    for(const d of [-1,1]){
      const flow=characterIs('deepseek','gpt','gemini')?1:.67;
      lock(mane,[[d*.151,.139,-.105],[d*.218,.003,-.143],[d*.238,-.227,-.139],[d*(.304+.025*flow),-.352,-.163],[d*(.332+.044*flow),-.473,-.227],[d*.264,-.544,-.236],[d*.224,-.499,-.238]],
        [.023,.059,.064,.054,.041,.019,.001],[.017,.041,.05,.034,.025,.012,.001],mix(hair,tip,.10),tip,[.90,0,.3],14);
      lock(mane,[[d*.082,.125,-.110],[d*.129,.055,-.219],[d*.182,-.191,-.23],[d*.25,-.415,-.18],[d*.32,-.52,-.192],[d*.349,-.481,-.15]],
        [.014,.035,.044,.040,.021,.001],[.011,.026,.033,.023,.012,.001],hair,tip,[1,0,.18],12);
    }
  }
  function pony(group,side,len){
    const d=side;
    oval(group,[d*.16,.18,-.132],[.056,.067,.054],accent);
    for(let i=-1;i<=1;i++)lock(group,[[d*.16,.18,-.13],[d*(.27+i*.016),.155,-.156],[d*(.33+i*.038),-.05,-.21],[d*(.29+i*.055),-len*.75,-.21+i*.044],[d*(.24+i*.09),-len,-.18+i*.038]],
      [.025,.057,.064,.053,.001],[.016,.042,.048,.030,.001],hair,tip);
  }
  if(upperTails){pony(mane,1,id==='grok'?.48:.44);if(id==='grok')pony(mane,-1,.48);}
  if(id==='qwen'){
    for(let i=0;i<7;i++){
      const t=i/6;oval(mane,[.19+.024*Math.sin(i*2),.085-t*.51,-.121-.035*t],[.050-.015*t,.057-.017*t,.045],i%2?tip:hair,[0,0,(i%2?.57:-.57)]);
    }bow(mane,[.18,-.46,-.145],gold,.47);
  }
  // DeepSeek's fin ears and scalloped white maid headpiece are visible from behind.
  const leaf=(b,pts,w,c,side=[1,0,0])=>lock(b,pts,[.016,w,.001],[.014,.020,.001],c,null,side,7);
  if(id==='deepseek'){
    for(const d of [-1,1]){
      leaf(head,[[d*.186,.065,-.02],[d*.285,.067,-.048],[d*.383,.08,-.089]],.046,hair,[0,1,0]);
      stroke(head,[[d*.212,.074,-.012],[d*.283,.081,-.039],[d*.348,.082,-.067]],.005,tip);
    }
    const band=surface(4,32,(v,u)=>{const a=(u-.5)*2.38,r=.270+.016*Math.sin(Math.PI*v)+.023*(.35+.65*Math.cos(7*TAU*u)**2)*v;
      return [Math.sin(a)*r,.008+Math.cos(a)*r,.002+(v-.5)*.118];});
    batches.add(head,band,silk);
    for(let j=-6;j<=6;j++){
      const center=j/6*1.10;
      const lace=surface(5,10,(v,u)=>{
        const angle=center+(u-.5)*.202;
        const scallop=.014+.023*Math.sin(u*Math.PI);
        const radius=.263+v*scallop;
        return [radius*Math.sin(angle),.014+radius*Math.cos(angle),
          .044+.013*Math.sin(u*TAU)+.021*v];
      });
      batches.add(head,lace,(x,y,z,k)=>{
        const u=k%11/10,v=Math.floor(k/11)/5;
        return mix('#a8abc7',silk,.48+.31*Math.sin(u*Math.PI)**2+.18*v);
      });
    }
    stroke(head,Array.from({length:15},(_,j)=>{const a=(j/14-.5)*2.32;return [.271*Math.sin(a),.012+.271*Math.cos(a),-.062];}),.009,'#dce2f1');
    lock(head,[[.030,.26,-.018],[.009,.334,-.03],[-.068,.354,-.008],[-.103,.321,.026]], [.013,.014,.008,.001],[.011,.012,.005,.001],hair,tip);
    // Rounded cetacean tail, white ventral stripe, and two wide horizontal flukes.
    const spine=[[0,.0,0],[.018,-.13,-.15],[.080,-.16,-.33],[.162,-.11,-.47],[.22,.007,-.58],[.253,.133,-.62]];
    lock(tail,spine,[.135,.14,.13,.097,.068,.042],[.121,.116,.092,.071,.05,.033],hair,tip,[1,0,0],14);
    lock(tail,[[0,-.083,-.038],[.029,-.229,-.179],[.087,-.227,-.338],[.16,-.156,-.465],[.225,-.024,-.582]],
      [.066,.08,.068,.04,.003],[.022,.017,.013,.010,.001],'#bcdaed','#edf6f7');
    for(const d of [-1,1]){
      lock(tail,[[.249,.118,-.614],[.25+d*.081,.149,-.655],[.25+d*.197,.20,-.69],[.25+d*.290,.263,-.624]],
        [.040,.088,.069,.001],[.037,.034,.021,.001],mix(hair,tip,.52),tip,[0,.65,.78]);
      lock(tail,[[.247,.116,-.636],[.25+d*.080,.155,-.68],[.25+d*.175,.190,-.70],[.25+d*.250,.236,-.66]],
        [.010,.025,.016,.001],[.007,.007,.005,.001],'#afcbe4','#e5eff8',[0,.7,.65]);
    }
  }
  const flower=(group,x,y,z,col)=>{
    for(let j=0;j<9;j++){const a=j/9*TAU;oval(group,[x+.046*Math.cos(a),y+.046*Math.sin(a),z],[.018,.036,.014],col,[0,0,a-Math.PI/2]);}
    oval(group,[x,y,z+.012],[.026,.026,.014],gold);
  };
  function critterEar(d,baseColor,inner){
    const x=d*.166,z=-.012;
    lock(head,[[x,.192,z],[x+d*.026,.257,z],[x+d*.047,.350,z-.008]],[.079,.047,.001],[.045,.033,.001],baseColor,tip);
    sheet(head,[[x-d*.042,.215,z+.043],[x+d*.044,.219,z+.033],[x+d*.043,.320,z+.012]],[0,1,2],inner);
  }
  if(characterIs('gemini','glm')){for(const d of [-1,1])critterEar(d,hair,id==='glm'?'#b5a5ae':'#d195b4');}
  if(id==='gemini'){
    const tailCurve=[[0,-.038,0],[.068,-.06,-.152],[.19,-.138,-.27],[.32,-.096,-.36],[.361,.046,-.34],[.326,.119,-.30]];
    lock(tail,tailCurve,[.031,.044,.057,.062,.057,.013],[.031,.044,.058,.06,.047,.012],hair,tip);
    for(const d of [-1,1])gem(head,[d*.200,.12,.112],[.028,.043,.011],accent);
  }
  if(id==='glm'){
    lock(tail,[[.015,-.02,0],[.080,-.116,-.10],[.224,-.162,-.25],[.321,-.066,-.33],[.348,.083,-.32],[.33,.158,-.29]], [.065,.105,.125,.12,.06,.002],[.060,.10,.111,.105,.052,.001],hair,'#f7eef1');
  }
  if(id==='claude'){flower(head,-.178,.133,.104,'#e58d49');bow(head,[-.191,.093,.084],'#51403d',.63);}
  if(id==='kimi'){
    oval(head,[.18,.147,.048],[.053,.053,.02],gold);oval(head,[.196,.16,.066],[.044,.045,.015],hair);bow(head,[.191,.102,.065],dress,.55);
    const cape=surface(9,22,(v,u)=>{const a=(u-.5)*3.42,rad=.225+.215*(1-v);
      return [Math.sin(a)*rad,.36-.85*(1-v),-.05-Math.cos(a)*(.09+.18*(1-v))];});batches.add(torso,cape,dress);
    for(const d of [-1,1])gem(torso,[d*.350,-.35,-.15],[.018,.033,.012],accent);
  }
  if(id==='qwen'){flower(head,-.171,.167,.056,light);for(let i=0;i<2;i++)stroke(head,[[-.199,.138,-.015+i*.023],[-.237,.072,-.02+i*.025],[-.235,-.058+i*.032,-.015]],.0045,gold);}
  if(id==='minimax'){
    oval(head,[0,.212,-.003],[.231,.104,.209],light,[0,0,-.15],22);
    lock(head,[[-.17,.203,.08],[0,.210,.186],[.176,.200,.08]],[.020,.028,.018],[.036,.050,.03],dress,null,[0,0,1]);
    flower(head,-.186,.204,.06,dress);
  }
  if(characterIs('gpt','grok')){
    for(const d of [-1,1]){
      if(id==='gpt')lock(head,[[d*.143,.181,-.03],[d*.168,.258,-.05],[d*.21,.291,-.034],[d*.215,.347,.005]], [.058,.044,.027,.001],[.05,.038,.025,.001],'#bdb6d4','#f7f2fd');
      const base=id==='gpt'?'#c2b5da':'#443448',mem=id==='gpt'?'#c7addd':'#714358';
      const a=[d*.124,.13,-.08],b=[d*.232,.332,-.114],c=[d*.427,.303,-.184],e=[d*.536,.176,-.252],f=[d*.415,.023,-.22],g=[d*.31,-.043,-.19],h=[d*.20,-.09,-.14];
      sheet(equipment,[a,b,c,e,[d*.44,.164,-.27],f,[d*.36,.087,-.237],g,[d*.252,.023,-.202],h],[0,1,2,0,2,4,2,3,4,0,4,5,0,5,6,0,6,7,0,7,8,0,8,9],mem);
      stroke(equipment,[a,b,c,e],.013,base);stroke(equipment,[b,[d*.35,.196,-.18],f],.009,base);stroke(equipment,[b,[d*.28,.107,-.17],g],.008,base);
    }
    if(id==='gpt'){
      lock(tail,[[0,.02,0],[-.055,-.12,-.15],[-.16,-.20,-.27],[-.28,-.16,-.33],[-.36,-.04,-.32],[-.37,.048,-.27]],
        [.094,.093,.079,.063,.042,.001],[.087,.083,.075,.059,.037,.001],'#c7bfd8','#f4e8fb');
      for(let i=0;i<5;i++)gem(tail,[-.035-i*.061,-.019-Math.sin(i*.68)*.111,-.11-i*.047],[.026,.043,.026],'#b6a5c9');
    }else bow(head,[0,.216,-.162],dress,.68);
  }
  fitHeadwear(id,head,{oval,stroke,lock,gem,sheet,bow,surface,add:batches.add},{hair,tip,dress,light,accent,makeColor:c=>new T.Color(c)});
  const arms=[],elbows=[],hands=[],legs=[],knees=[],ankles=[];
  for(const d of [-1,1]){
    const arm=joint(torso,'shoulder '+d,d*.246,.407,0),elbow=joint(arm,'elbow '+d,d*.028,-.263,0),hand=joint(elbow,'wrist '+d,0,-.246,.005);
    arms.push(arm);elbows.push(elbow);hands.push(hand);
    // Fitted sleeves or bell sleeves nest into rounded shoulder seams.
    const longSleeves=characterIs('qwen','claude','kimi','glm');
    oval(arm,[0,-.038,0],[.087,.09,.086],characterIs('deepseek','gpt','glm','kimi','doubao')?light:dress,[0,0,d*.17]);
    lathe(arm,[[-.28,.052,.052],[-.249,.057,.056],[-.15,.066,.060],[-.107,.074,.067],[-.082,.075,.071],[-.033,.068,.064]],
      longSleeves||characterIs('deepseek','grok','doubao')?dress:skin,16);
    lathe(arm,[[-.14,.074,.068],[-.122,.076,.069],[-.105,.075,.068]],light,16);
    oval(elbow,[0,0,0],[.054,.056,.054],longSleeves?light:skin);
    lathe(elbow,[[-.251,.036,.042],[-.198,.042,.046],[-.122,.056,.050],[-.04,.055,.055],[.002,.050,.050]],skin,16);
    if(longSleeves){
      lathe(elbow,[[-.24,.103,.086],[-.206,.095,.082],[-.110,.066,.061],[-.029,.062,.058],[.008,.054,.055]],
        id==='qwen'?dress:light,20,.045,8);lathe(elbow,[[-.242,.105,.087],[-.228,.104,.085]],accent,20);
    }else{
      lathe(elbow,[[-.234,.048,.048],[-.221,.05,.049],[-.193,.045,.046]],id==='deepseek'?silk:accent,16,.035,7);
    }
    oval(hand,[0,-.040,.014],[.043,.066,.024],skin,[.04,0,d*.04]);
    for(let i=0;i<4;i++){
      const x=(i-1.5)*.016;
      lock(hand,[[x,-.074,.014],[x+d*.002,-.10+(Math.abs(x)*.25),.019],[x+d*.004,-.13+Math.abs(x)*.60,.025]],
        [.008,.008,.003],[.007,.007,.003],skin,null,[1,0,0],4);
    }
    oval(hand,[-d*.040,-.051,.032],[.014,.033,.014],skin,[.2,0,d*.35]);
    const leg=joint(hips,'thigh '+d,d*.111,-.029,0),knee=joint(leg,'knee '+d,0,-.46,.008),ankle=joint(knee,'ankle '+d,0,-.457,-.012);
    legs.push(leg);knees.push(knee);ankles.push(ankle);
    const tights=characterIs('grok','glm','kimi')?'#4c4555':characterIs('deepseek','gpt','qwen')?'#edebf1':skin;
    lathe(leg,[[-.468,.064,.071,.009],[-.411,.073,.077,.009],[-.252,.085,.096,.002],[-.105,.096,.109,-.008],[0,.101,.108]],tights,18);
    oval(knee,[0,0,.004],[.061,.069,.064],tights);
    lathe(knee,[[-.47,.040,.047],[-.395,.046,.050],[-.25,.053,.060,-.009],[-.13,.072,.073,-.010],[-.04,.067,.067],[.006,.060,.060]],tights,18);
    const boots=characterIs('qwen','gemini','doubao','minimax','grok'),shoe=characterIs('gpt','doubao','minimax')?light:id==='claude'?'#523936':dress;
    if(boots){
      lathe(knee,[[-.455,.051,.053],[-.34,.058,.061,-.007],[-.26,.066,.072,-.008]],shoe,16);
      lathe(knee,[[-.283,.066,.07,-.008],[-.259,.069,.075,-.008]],accent,16);
    }
    oval(ankle,[0,-.056,.046],[.070,.069,.132],shoe,[.05,0,0],16);
    oval(ankle,[0,-.09,.049],[.073,.027,.131],mix(shoe,outline,.53),[0,0,0],16);
    stroke(ankle,[[-.052,-.032,.072],[0,-.006,.092],[.052,-.032,.072]],.010,boots?accent:shoe);
    if(id==='deepseek'||id==='claude'||id==='kimi')gem(ankle,[0,-.015,.096],[.013,.011,.008],accent);
  }
  function book(b){
    const p=[.014,-.098,.032];
    batches.add(b,new T.BoxGeometry(.115,.153,.033),light,p,[.1,0,-.17]);
    for(const d of [-1,1])batches.add(b,new T.BoxGeometry(.128,.167,.009),id==='glm'?outline:'#6c412f',[.014,-.098,.032+d*.022],[.1,0,-.17]);
    stroke(b,[[-.04,-.158,.060],[-.04,-.031,.06],[.057,-.031,.06]],.004,gold);
    gem(b,[.013,-.094,.063],[.018,.026,.004],gold);
  }
  if(characterIs('claude','glm'))book(hands[0]);
  if(id==='qwen'){
    const b=hands[1],v=[[0,-.045,.025]],indices=[];
    for(let i=0;i<=12;i++){
      const a=-.93+i/12*1.86,r=.167;
      v.push([Math.sin(a)*r,-.045+Math.cos(a)*r,.033+(i%2)*.012]);if(i)indices.push(0,i,i+1);
    }
    sheet(b,v,indices,light);
    for(let i=0;i<=12;i+=2)stroke(b,[v[0],v[i+1]],.0038,gold);
  }
  if(id==='kimi'){
    const b=hands[1];stroke(b,[[0,-.236,.01],[0,-.043,.01],[0,.122,.01]],.011,'#c0c2cb');
    for(let i=0;i<5;i++)oval(b,[.010,-.16+i*.044,.013],[.007,.007,.006],gold);
  }
  if(id==='grok'){
    const b=hands[1];stroke(b,[[0,-.49,.015],[0,-.12,.015],[0,.21,.015]],.018,'#533e47');
    const top=.184;
    for(const d of [-1,1]){
      const v=[[0,top+.013,.015],[d*.134,top+.139,.015],[d*.141,top+.075,.030],[d*.081,top,.032],[d*.143,top-.087,.027],[d*.139,top-.143,.014],[0,top-.017,.014]];
      sheet(b,v,[0,1,2,0,2,3,0,3,6,6,3,4,6,4,5],'#504753');
      stroke(b,[v[1],v[2],v[3],v[4],v[5]],.006,gold);
    }
  }
  if(id==='minimax'){
    const b=hands[1];oval(b,[0,-.079,.052],[.056,.055,.051],'#f1bca9');
    for(let i=0;i<5;i++){const t=i/4;stroke(b,[[.010,-.065,.077],[.008+Math.cos(t*3.9)*.044,-.056+.040*Math.sin(t*3.9),.082],[-.021,-.101,.06]],.0035,light);}
  }
  if(id==='doubao'){
    const b=hands[0];oval(b,[0,-.045,.066],[.091,.092,.071],outline);oval(b,[0,-.046,.113],[.066,.062,.045],skin);
    for(const d of [-1,1])oval(b,[d*.023,-.039,.156],[.006,.008,.004],outline);
  }
  const waistRibbons=[];
  if(formal){
    // Tailored overskirt panels overlap the petticoat and open as the character runs.
    const lining=mix(dress,outline,.34),trim=mix(accent,light,.44);
    for(let j=0;j<6;j++){
      const center=(j+.5)*TAU/6;
      if(apron&&Math.cos(center)>.48)continue;
      const panel=surface(19,24,(v,u)=>{
        const theta=center+(u-.5)*1.00+.095*Math.sin(v*Math.PI)*(j%2?1:-1);
        const bottomLine=.09+.13*(1-Math.sin(Math.PI*u))+.055*(j%2);
        const h=(1-v)*bottomLine+v*skirtLen;
        const [x,y,z]=skirtPoint(theta,h,.019+.022*Math.sin(Math.PI*v));
        return [x,y,z];
      });
      batches.add(skirt,panel,(x,y,z,k)=>{
        const u=(k%25)/24,v=Math.floor(k/25)/19;
        const fold=.5+.5*Math.cos(13*u+3*v);
        if(v<.038||u<.042||u>.96)return trim;
        if(v<.12&&Math.abs(Math.sin(15*u*Math.PI))<.26)return mix(light,accent,.27);
        const lightness=.23+fold*.37+.20*(1-v)+.12*Math.sin(Math.PI*u);
        return lining.clone().lerp(new T.Color(dress),lightness).lerp(new T.Color(tip),.10+fold*.11);
      });
    }
    for(const d of [-1,1]){
      const ribbon=joint(skirt,'sash '+d,d*.051,.025,-.203);
      waistRibbons.push(ribbon);
      const tailSilk=surface(20,8,(t,u)=>{
        const w=.046*(1+.35*Math.sin(t*Math.PI));
        return [d*(.035+.20*t+.026*Math.sin(t*6))+(u-.5)*2*w,
          -.53*t-.042*t*(u>.5?1-u:u),-.032-.119*t-.062*Math.sin(t*3.2)-.015*Math.cos(u*Math.PI)];
      });
      batches.add(ribbon,tailSilk,(x,y,z,k)=>{
        const u=k%9/8,t=Math.floor(k/9)/20;
        if(u===0||u===1||t>.951)return trim;
        return mix(light,accent,.10+.24*Math.sin(Math.PI*u)**2+.12*t);
      });
    }
  }
  let familiar=null;
  if(id==='deepseek'){
    familiar=joint(root,'鲸灵',.58,1.50,.11);
    // One curved spindle gives the whale its domed head, narrow peduncle and pale belly.
    const profile=[[.30,.005,.015,-.025],[.23,.097,.106,.001],[.11,.149,.139,0],[-.02,.156,.127,.006],[-.18,.111,.090,-.008],[-.31,.063,.042,-.015],[-.40,.023,.025,.016]];
    const body=surface(profile.length-1,30,(t,u,j)=>{
      const [z,w,h,dy]=profile[j],an=u*TAU;return [w*Math.sin(an),dy+h*Math.cos(an),z];
    });
    batches.add(familiar,body,(x,y,z)=>{
      const lightness=T.MathUtils.clamp((y+.07)*6,0,1);
      return y<-.03?mix('#baf3f6','#8bceec',lightness):mix('#498cc9','#82dce8',.25+lightness*.6);
    });
    for(const d of [-1,1]){
      lock(familiar,[[d*.104,-.015,.045],[d*.176,-.054,-.014],[d*.23,-.094,-.070],[d*.238,-.088,-.105]],[.033,.042,.022,.001],[.014,.016,.007,.001],'#5295c8','#c0f4ee',[0,0,1]);
      lock(familiar,[[0,.017,-.389],[d*.073,.035,-.403],[d*.141,.055,-.438],[d*.189,.066,-.418]],[.017,.044,.032,.001],[.012,.016,.012,.001],'#529bd5','#b3f4ed',[0,0,1]);
      oval(familiar,[d*.132,.009,.151],[.012,.014,.009],outline);
      oval(familiar,[d*.139,.015,.156],[.005,.005,.006],silk);
      for(let j=0;j<4;j++)oval(familiar,[d*(.110+j*.009),.073,.16-j*.046],[.007,.007,.010],'#d1fff4');
    }
    lock(familiar,[[0,.084,-.110],[0,.146,-.14],[0,.167,-.186]],[.04,.029,.001],[.012,.011,.001],'#5cadd3','#c1faf5',[0,0,1]);
    for(let j=0;j<3;j++)gem(familiar,[-.037+j*.071,.115+.055*Math.sin(j*2),-.46-j*.095],[.015-j*.002,.022-j*.003,.014-j*.002],j%2?'#c6fff6':'#8ed4ec');
  }
  const animateCloth=tailorAvatar({id,torso,hips,mane,head,hands,ankles,skirtLen,
    colors:{hair,tip,dress,light,accent},part:{lock,stroke,oval,gem},joint,surface,add:batches.add});
  const release=batches.finalize();
  // Capture a pose only on a state change; blend on its own clock so an idle-to-run
  // or cast-to-walk transition never snaps even if the world clock is large.
  const animated=[hips,torso,head,mane,skirt,tail,equipment,...arms,...elbows,...hands,...legs,...knees,...ankles];
  const fromPose=animated.map(()=>new T.Quaternion()),fromHips=new T.Vector3();
  let lastMotion='idle',lastTime=NaN,stridePhase=0,blendAge=1,motionAge=0;

  function animate(mode='idle',time=0,amount=1){
    const t=Number.isFinite(time)?time:0,w=T.MathUtils.clamp(Number.isFinite(amount)?amount:1,0,1);
    const run=mode==='run',walk=mode==='walk'||run,swim=mode==='swim',climb=mode==='climb',glide=mode==='glide',jump=mode==='jump',attack=mode==='attack',cast=mode==='cast';
    const skipped=!Number.isFinite(lastTime)||t<lastTime||t-lastTime>.5;
    const dt=skipped?0:Math.min(.10,t-lastTime);lastTime=t;
    if(mode!==lastMotion){
      animated.forEach((node,i)=>fromPose[i].copy(node.quaternion));fromHips.copy(hips.position);
      blendAge=skipped?1:0;motionAge=0;lastMotion=mode;
    }
    const f=run?10.6:swim?5.0:climb?5.5:7.15;
    stridePhase+=dt*f*(walk?.76+.24*w:1);blendAge+=dt;motionAge+=dt;
    const p=stridePhase,s=Math.sin(p),c=Math.cos(p);
    const blinkCycle=(t+.19*id.length)%4.73;
    const blink=blinkCycle<.18?Math.sin(Math.PI*blinkCycle/.18)**1.7:0;
    gaze.scale.y=(1-.965*blink)*(attack?.91:1);
    gaze.position.y=eyeLine-.006*blink;gaze.position.z=.0015*blink;
    const swing=walk?(run?.81:.52)*w:0;
    hips.position.y=1.07+(walk?(1-Math.abs(c))*.057*w:swim?.03*Math.sin(p):.008*Math.sin(t*2.28));
    hips.rotation.set(swim?.87:glide?.19:jump?-.07:run?.115:0,walk?.05*s*w:0,walk?.042*c*w:0);
    torso.rotation.set(run?.12:swim?.14:climb?-.085:0,walk?-.102*s*w:0,0);
    hips.position.x=walk?.022*c*w:.014*Math.sin(t*.82);
    if(mode==='idle'){
      hips.rotation.z=-.034+.015*Math.sin(t*.91);
      torso.rotation.z=.032;torso.rotation.y=-.065+.018*Math.sin(t*.67);
    }
    animateCloth(t,p,walk?(run?.96:.49)*w:0,swim||glide?.85:jump?.3:0,attack||cast?1:0);
    head.rotation.set(swim?-.64:glide?-.15:run?-.09:.018*Math.cos(t*2.1),.036*Math.sin(t*(walk?3.6:.87)),.024*Math.sin(t*1.34));
    mane.rotation.set(run?-.17+.065*c:swim?-.47+.08*s:glide?-.32:-.035+.028*Math.sin(t*2.1),.038*Math.sin(t*2),.022*Math.cos(t*2.2));
    skirt.rotation.set(run?-.10-.045*Math.abs(c):swim?-.25:glide?-.17:0,walk?.051*s:0,.024*Math.sin(walk?p:t*1.9));
    tail.rotation.set(-.067+.10*Math.sin(t*(walk?4:2.1)),.11*Math.sin(t*(walk?4:1.7)),.058*Math.sin(t*2));
    for(let i=0;i<waistRibbons.length;i++){
      const r=waistRibbons[i],d=i===0?-1:1;
      r.rotation.set((run?.29:.06)+.06*Math.sin(t*(run?7:2.1)+i),d*.09*Math.sin(t*2+i),d*.095*Math.sin(t*2.1+i));
    }
    if(familiar){
      const tide=t*(run?3.3:1.8);
      familiar.position.set(.60+.071*Math.sin(t*.81),1.54+.09*Math.sin(tide),.13+.10*Math.cos(t*.93));
      familiar.rotation.set(.13*Math.cos(tide),.75+.43*Math.sin(t*.72),.12*Math.cos(tide));
    }
    equipment.rotation.set(.025*Math.sin(t*2),.012*Math.sin(t),.035*Math.sin(t*2.2));
    for(let i=0;i<2;i++){
      const d=i===0?-1:1,st=s*d,phase=p+i*Math.PI;
      const leg=legs[i],knee=knees[i],ankle=ankles[i],arm=arms[i],elbow=elbows[i],hand=hands[i];
      leg.rotation.set(st*swing,0,-d*.022);
      knee.rotation.set(walk?Math.max(0,-st)*swing*.97:.025,0,0);
      ankle.rotation.set(walk?.20*st*w:0,0,0);
      arm.rotation.set(-st*swing*.78-.023,0,d*(.17+.027*Math.cos(t*1.65+2*i)));
      elbow.rotation.set(walk?-.29-.37*Math.max(0,st)*w:-.13,0,d*.034);
      hand.rotation.set(0,d*.10,d*.035);
      if(mode==='idle'){
        leg.rotation.z=-d*.032+(i?.035:-.010);
        knee.rotation.x=i?.105:.025;ankle.rotation.y=d*.115;
        arm.rotation.x=i?-.05:.085;hand.rotation.y=d*(.13+.045*Math.sin(t*1.14+i));
        if(i===0&&characterIs('claude','glm','qwen')){arm.rotation.x=-.32;elbow.rotation.x=-.75;}
      }
      if(glide){arm.rotation.set(-.09,0,d*1.29);elbow.rotation.x=-.13;leg.rotation.x=.23+i*.11;knee.rotation.x=.32+.13*i;}
      if(jump){arm.rotation.set(-.53+.12*d,0,d*.64);elbow.rotation.x=-.26;leg.rotation.x=-.52+i*.39;knee.rotation.x=.88-i*.47;}
      if(swim){arm.rotation.set(-.93+.81*Math.sin(phase),d*.31,d*(.55+.26*Math.cos(phase)));elbow.rotation.x=-.44-.26*Math.cos(phase);leg.rotation.x=.26*Math.sin(phase);knee.rotation.x=.23+.2*Math.cos(phase);}
      if(climb){arm.rotation.set(-2.17+.47*st,0,d*.18);elbow.rotation.x=-.45+.21*st;leg.rotation.x=-.35-.43*st;knee.rotation.x=.62+.40*st;}
    }
    if(attack){
      const hit=Math.sin(Math.min(1,motionAge/.36)*Math.PI*.76)**1.3;
      torso.rotation.y=.68-hit*1.35;torso.rotation.x=.12*hit;
      arms[1].rotation.set(-.51-1.28*hit,-.7+.95*hit,.75-.71*hit);elbows[1].rotation.x=-.72+.59*hit;
      arms[0].rotation.set(.18,0,-.45);legs[0].rotation.x=-.27;legs[1].rotation.x=.19;
    }
    if(cast){
      const wave=Math.sin(Math.min(1,motionAge/.66)*Math.PI*.64)*(.93+.07*Math.cos(motionAge*5));
      torso.rotation.x=-.096;head.rotation.x=-.06;skirt.rotation.z=.04*Math.sin(t*4);
      for(let i=0;i<2;i++){const d=i===0?-1:1;arms[i].rotation.set(-1.01-wave*.23,0,d*.48);elbows[i].rotation.x=-.49-wave*.27;hands[i].rotation.z=-d*.27;}
    }
    if(blendAge<.16){
      const u=blendAge/.16,k=u*u*(3-2*u);
      animated.forEach((node,i)=>node.quaternion.slerp(fromPose[i],1-k));
      hips.position.lerp(fromHips,1-k);
    }
  }
  animate('idle',0,1);
  return {root,animate,dispose:release};
}
