import * as T from './three.module.min.js';

const TAU = Math.PI * 2;
const up = new T.Vector3(0, 1, 0);
const primitives = new Map();
const box = () => cached('box', () => new T.BoxGeometry());
const round = () => cached('sphere', () => new T.SphereGeometry(1, 14, 10));
const gem = () => cached('gem', () => new T.OctahedronGeometry(1));
const cylinder = (top, n=8) => cached('c'+top+':'+n, () => new T.CylinderGeometry(top,1,1,n));
const torus = (width=.075,n=28) => cached('t'+width+':'+n, () => new T.TorusGeometry(1,width,5,n));
function cached(key, make) {
  if (!primitives.has(key)) primitives.set(key, make());
  return primitives.get(key);
}
function sheen(seed) { return .975 + .05 * Math.sin(seed*12.32); }

// Parts that move together share one draw call per surface type.
class Model {
  constructor() {
    this.root = new T.Group();
    this.parts = [];
    this.materials = {
      stone: new T.MeshStandardMaterial({vertexColors:true,roughness:.8,metalness:.08,side:T.DoubleSide}),
      metal: new T.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.43,side:T.DoubleSide}),
      light: new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false}),
    };
  }
  part(parent=this.root, p=[0,0,0]) {
    const head = new T.Group();
    head.position.set(...p);
    parent.add(head);
    this.parts.push(new Part(head, this));
    return this.parts[this.parts.length-1];
  }
  seal() { this.parts.forEach(part=>part.seal()); }
  dispose() {
    this.root.traverse(node=>{if(node.geometry) node.geometry.dispose();});
    Object.values(this.materials).forEach(m=>m.dispose());
    this.root.removeFromParent();
  }
}
class Part {
  constructor(head,model) { this.head=head; this.model=model; this.batches={}; }
  shape(g,p,s,c,material='stone',rotation=[0,0,0]) {
    const quat=rotation.isQuaternion ? rotation : new T.Quaternion().setFromEuler(new T.Euler(...rotation));
    const matrix=new T.Matrix4().compose(new T.Vector3(...p),quat,new T.Vector3(...s));
    const nm=new T.Matrix3().getNormalMatrix(matrix);
    const {position,normal}=g.attributes;
    const color=new T.Color(c), v=new T.Vector3(), nv=new T.Vector3();
    const batch=this.batches[material] ||= {p:[],n:[],c:[],i:[]};
    const base=batch.p.length/3;
    for(let i=0;i<position.count;i++) {
      v.fromBufferAttribute(position,i).applyMatrix4(matrix);
      nv.fromBufferAttribute(normal,i).applyMatrix3(nm).normalize();
      batch.p.push(v.x,v.y,v.z); batch.n.push(nv.x,nv.y,nv.z);
      const a=material==='light'?1:sheen(Math.floor(i/3)+base);
      batch.c.push(color.r*a,color.g*a,color.b*a);
    }
    const ix=g.index;
    for(let i=0;i<(ix?ix.count:position.count);i++) batch.i.push(base+(ix?ix.getX(i):i));
  }
  beam(a,b,r1,r2,color,m='stone',n=8) {
    const v=new T.Vector3(...a), w=new T.Vector3(...b), d=w.clone().sub(v);
    const length=d.length();
    if(length<.0001 || r1<=0)return;
    const q=new T.Quaternion().setFromUnitVectors(up,d.normalize());
    // This unit shape has its wide bottom at -Y.
    const geom=cylinder(Number((r2/r1).toFixed(3)),n);
    this.shape(geom,v.lerp(w,.5).toArray(),[r1,length,r1],color,m,q);
  }
  orb(p,s,c,m='stone') { this.shape(round(),p,s,c,m); }
  jewel(p,s,c,m='metal',r=[0,0,0]) { this.shape(gem(),p,s,c,m,r); }
  slab(p,s,c,m='stone',r=[0,0,0]) { this.shape(box(),p,s,c,m,r); }
  ring(p,r,t,c,m='metal',rot=[0,0,0]) { this.shape(torus(t),p,[r,r,r],c,m,rot); }
  face(a,b,c,col,m='stone') {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([...a,...b,...c],3));
    g.computeVertexNormals();
    this.shape(g,[0,0,0],[1,1,1],col,m);
    g.dispose();
  }
  seal(){
    for(const [k,b] of Object.entries(this.batches)) {
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(b.p,3));
      g.setAttribute('normal',new T.Float32BufferAttribute(b.n,3));
      g.setAttribute('color',new T.Float32BufferAttribute(b.c,3));
      g.setIndex(b.i); g.computeBoundingSphere();
      const mesh=new T.Mesh(g,this.model.materials[k]);
      mesh.castShadow=k!=='light'; mesh.receiveShadow=k!=='light';
      this.head.add(mesh);
    }
    this.batches={};
  }
}
function column(part,x,z,base,r,height,c,trim,accent,n=8) {
  part.beam([x,base,z],[x,base+.17*height,z],r*1.4,r*1.13,c,'stone',n);
  part.beam([x,base+.17*height,z],[x,base+.82*height,z],r,r*.72,c,'stone',n);
  part.beam([x,base+.79*height,z],[x,base+.86*height,z],r*.94,r*1.01,trim,'metal',n);
  part.beam([x,base+.85*height,z],[x,base+height,z],r*.87,r*1.23,c,'stone',n);
  part.beam([x,base+.12*height,z],[x,base+.16*height,z],r*1.25,r*1.16,accent,'metal',n);
}
function makeSlime(model,boss) {
  const squish=model.part();
  const contour=cached('slimebody',()=>new T.LatheGeometry([
    [.02,0],[.52,.025],[.72,.12],[.77,.28],[.72,.48],[.62,.67],[.44,.82],[.23,.9],[.02,.92]
  ].map(([x,y])=>new T.Vector2(x,y)),22));
  squish.shape(contour,[0,.03,0],[1,1,1],'#168aca','metal');
  for(let i=0;i<7;i++) {
    const a=TAU*i/7;
    squish.orb([.58*Math.cos(a),.15,.57*Math.sin(a)],[.23,.11,.24],'#2477ae','metal');
  }
  for(const side of [-1,1]) {
    squish.orb([side*.22,.51,.61],[.113,.16,.068],'#082746','stone');
    squish.orb([side*.224,.535,.654],[.079,.118,.051],'#a5fdf6','light');
    squish.slab([side*.228,.673,.595],[.26,.058,.083],'#123a59','metal',[0,0,side*.23]);
    squish.orb([side*.4,.39,.584],[.085,.046,.031],'#58dfe3','light');
    squish.jewel([side*.45,.98,-.085],[.17,.48,.17],'#58dfea','metal',[0,0,-side*.32]);
    squish.jewel([side*.49,1.05,-.05],[.085,.36,.07],'#99ffff','light',[0,0,-side*.32]);
    squish.orb([side*.24,.72,.474],[.12,.046,.041],'#97f7f4','light',[0,0,side*.32]);
    squish.orb([side*.54,.31,-.42],[.11,.052,.065],'#46cddf','metal');
  }
  squish.jewel([0,.9,-.12],[.096,.16,.1],'#c5feff','light');
  if(boss) for(let i=0;i<5;i++){
    const a=i*TAU/5;
    squish.jewel([.38*Math.cos(a),1.02,.32*Math.sin(a)],[.08,.19,.08],'#e9b461','metal',[0,0,.16*Math.cos(a)]);
  }
  return (t,move,wind,hit)=>{
    const bounce=Math.abs(Math.sin(t*(move?5.7:2.1)));
    squish.head.position.y=bounce*(move?.18:.032);
    const stretch=1+bounce*(move?.105:.033)-wind*.15-hit*.075;
    squish.head.scale.set(1/Math.sqrt(stretch),stretch,1/Math.sqrt(stretch));
    squish.head.rotation.x=-wind*.18;
  };
}
function makeSentry(model,boss) {
  const hover=model.part(),core=model.part(hover.head),wings=[];
  core.jewel([0,0,0],[.61,.73,.59],'#254552');
  core.jewel([0,.18,-.19],[.72,.63,.52],'#a68452');
  core.jewel([0,.57,0],[.34,.46,.35],'#d2a45d');
  core.jewel([0,-.56,0],[.29,.48,.32],'#94714c');
  core.jewel([0,-.96,0],[.12,.22,.13],'#e3ac67');
  core.orb([0,.03,.34],[.38,.38,.28],'#5a4e3d','metal');
  core.ring([0,.04,.57],.255,.22,'#cf9950');
  core.orb([0,.04,.618],[.208,.208,.105],'#ffae43','light');
  core.orb([0,.04,.697],[.097,.097,.057],'#ffeebb','light');
  core.jewel([0,.18,-.6],[.15,.3,.06],'#54c6bf','light');
  for(const side of [-1,1]) {
    const wing=model.part(hover.head,[side*.47,.12,0]); wings.push(wing);
    for(let f=0;f<3;f++) {
      const a=[side*(.05+.04*f),.16-f*.21,.03-f*.11], b=[side*(.65-f*.08),.54-f*.45,-.04-f*.12];
      wing.beam(a,b,.16-f*.022,.015,'#d7a05a','metal',4);
      wing.beam([a[0],a[1]-.06,a[2]+.1],[b[0]*.89,b[1]-.07,b[2]+.09],.054,.003,'#55463a','stone',4);
    }
    wing.jewel([side*.16,.05,.02],[.12,.25,.1],'#72c5b7','light');
  }
  if(boss){
    core.ring([0,.21,-.25],.87,.052,'#c9904d');
    core.ring([0,.21,-.25],.76,.023,'#ffd680','light');
  }
  return (t,move,wind,hit)=>{
    hover.head.position.y=1.29+Math.sin(t*2.4)*.12+wind*.18;
    core.head.rotation.z=Math.sin(t*1.5)*.058+hit*.12;
    core.head.rotation.x=wind*-.18+Math.sin(t*2.3)*.034;
    wings.forEach((w,i)=>w.head.rotation.z=(i?1:-1)*(Math.sin(t*(move?5:2.5))*.13+wind*.39));
  };
}
function makeDragon(model,boss) {
  const torso=model.part(),head=model.part(torso.head,[0,.1,.27]),wings=[],legs=[],tails=[];
  const dark='#2b294e',scale='#48406d', edge='#796097',violet='#ad80dd',shine='#dab8ff';
  torso.orb([0,1.07,-.17],[.49,.54,.79],scale);
  torso.orb([0,.96,.12],[.34,.36,.54],'#766485');
  torso.jewel([0,1.18,.17],[.46,.42,.52],'#4d4277');
  head.beam([0,1.16,.04],[0,1.59,.35],.34,.22,scale,'stone',7);
  head.jewel([0,1.57,.48],[.34,.29,.43],edge);
  head.jewel([0,1.49,.78],[.225,.155,.36],scale);
  head.slab([0,1.438,.84],[.32,.045,.38],dark);
  head.jewel([0,1.64,.47],[.11,.151,.33],violet);
  for(const side of [-1,1]) {
    head.jewel([side*.228,1.615,.70],[.093,.055,.13],'#f7b4ff','light',[0,0,side*-.24]);
    head.beam([side*.17,1.76,.43],[side*.38,2.02,.05],.106,.057,edge,'metal',6);
    head.beam([side*.38,2.02,.05],[side*.43,2.17,-.17],.057,.005,shine,'metal',6);
    head.beam([side*.23,1.52,.37],[side*.54,1.57,.02],.112,.003,violet,'metal',5);
    head.beam([side*.119,1.48,.92],[side*.119,1.37,.96],.037,.002,shine,'metal',4);
    head.jewel([side*.19,1.43,.36],[.1,.19,.15],'#77669b');
    const wing=model.part(torso.head,[side*.35,1.36,-.26]);wings.push(wing);
    const point=(x,y,z)=>[x*side,y,z];
    const root=point(0,0,0), wrist=point(.59,.65,-.12),tip=point(1.33,1.04,-.39);
    const ridge=[tip,point(1.23,.34,-.79),point(.89,.11,-1.03),point(.49,.12,-.86),point(.12,.02,-.60),root];
    for(let i=0;i<ridge.length-1;i++) {
      wing.face(wrist,ridge[i],ridge[i+1],['#9275ac','#645187','#76618f','#554574','#50436e'][i]);
      wing.beam(wrist,ridge[i],i===0?.073:.042,.007,i===0?violet:edge,'metal',5);
    }
    wing.beam(root,wrist,.095,.066,edge,'metal',6);
    wing.beam(wrist,tip,.06,.004,violet,'metal',5);
    wing.beam(wrist,point(.72,.9,.02),.056,.002,shine,'metal',5);
    for(const z of [.32,-.50]){
      const leg=model.part(torso.head,[side*.28,.88,z]);legs.push(leg);
      leg.beam([0,.02,0],[side*.145,-.36,z>0?.12:-.2],.135,.102,scale,'stone',7);
      leg.beam([side*.145,-.36,z>0?.12:-.2],[side*.13,-.72,.045],.104,.074,edge,'stone',7);
      leg.orb([side*.13,-.77,.13],[.13,.084,.19],dark);
      for(let j=-1;j<=1;j++) leg.beam([side*.13+j*.058,-.765,.21],[side*.13+j*.081,-.83,.33],.038,.003,shine,'metal',5);
    }
  }
  for(let i=0;i<6;i++){
    torso.jewel([0,1.52-i*.035,.32-i*.21],[.095,.21-i*.011,.16],i%2?violet:edge,'metal',[-.35,0,0]);
  }
  let parent=torso.head;
  for(let i=0;i<4;i++){
    const joint=model.part(parent,i===0?[0,1.08,-.74]:[0,.015,-.39]);tails.push(joint);parent=joint.head;
    joint.beam([0,0,0],[0,.015,-.42],.206-i*.042,.161-i*.038,scale,'stone',7);
    joint.jewel([0,.126-i*.025,-.19],[.07,.133,.115],violet,'metal',[-.4,0,0]);
    if(i===3)joint.jewel([0,.012,-.42],[.115,.11,.226],violet);
  }
  if(boss){
    for(const s of [-1,1]){
      torso.jewel([s*.35,1.41,-.35],[.15,.39,.17],violet,'metal',[0,0,-s*.42]);
      torso.jewel([s*.41,1.29,-.55],[.13,.27,.14],edge,'metal',[0,0,-s*.62]);
    }
  }
  return (t,move,wind,hit)=>{
    torso.head.position.y=.038+Math.sin(t*(move?7:2.25))*(move?.06:.026);
    torso.head.rotation.x=wind*.09; head.head.rotation.x=-wind*.37+Math.sin(t*2.8)*.037+hit*.12;
    wings.forEach((w,i)=>{w.head.rotation.z=(i?1:-1)*(.08+Math.sin(t*(move?5:2.25))*.17+wind*.35);});
    legs.forEach((l,i)=>l.head.rotation.x=(move?.29:.027)*Math.sin(t*(move?6.5:2.25)+(i===0||i===3?0:Math.PI)));
    tails.forEach((tail,i)=>{tail.head.rotation.y=.04+Math.sin(t*2.75-i*.44)*.093;tail.head.rotation.x=-.025+.036*Math.cos(t*2.2-i*.2);});
  };
}

export function createEnemy(type,boss=false) {
  const model=new Model();
  const motion=[makeSlime,makeSentry,makeDragon][type] || makeSlime;
  const tick=motion(model,boss);
  const size=boss?([2.05,1.65,1.82][type]||1.8):1;
  model.root.scale.setScalar(size);
  model.seal();
  const animate=(time,moving=false,windup=0,hit=0)=>{
    const wind=Math.max(0,Math.min(1,Number(windup)||0)), h=Math.max(0,Math.min(1,Number(hit)||0));
    tick(time,!!moving,wind,h);
    model.materials.stone.emissive.setRGB(h*.55,h*.16,h*.27);
    model.materials.metal.emissive.setRGB(h*.52+wind*.085,h*.17+wind*.025,h*.21);
  };
  animate(0);
  return {root:model.root, animate, dispose:()=>model.dispose()};
}

const palettes=[
  {stone:'#455d68',base:'#304454',trim:'#b99c6e',edge:'#88b9c2',lit:'#75f4f3'},
  {stone:'#7b6c59',base:'#4c5359',trim:'#d6a55d',edge:'#f0cf82',lit:'#ffe4a2'},
  {stone:'#4d415d',base:'#332d46',trim:'#9985a8',edge:'#bd97d3',lit:'#d7adff'}
];
function shard(model,p) {
  const spin=model.part(),bits=model.part(spin.head);
  spin.jewel([0,0,0],[.235,.53,.22],p.edge,'metal',[.12,.22,.17]);
  spin.jewel([0,.02,.035],[.136,.41,.177],p.lit,'light',[.12,.22,.17]);
  spin.ring([0,.005,0],.34,.055,p.trim,'metal',[.62,.29,.38]);
  for(let i=0;i<3;i++){
    const a=TAU*i/3;bits.jewel([.36*Math.sin(a),.06*Math.sin(a),.36*Math.cos(a)],[.035,.091,.035],p.lit,'light');
  }
  return (time)=>{spin.head.position.y=1.16+.15*Math.sin(time*2.3);spin.head.rotation.y=time*.96;bits.head.rotation.y=-time*1.62;};
}
function chest(model,p) {
  const base=model.part(), lid=model.part(base.head,[0,.67,-.46]), treasure=model.part();
  base.slab([0,.32,0],[1.43,.60,.90],'#503e3c');
  base.slab([0,.33,.455],[1.36,.43,.035],'#9b7047');
  for(const side of [-1,1]){
    base.slab([side*.725,.34,0],[.046,.43,.85],'#987047');
    base.slab([side*.49,.32,0],[.112,.70,.98],p.trim,'metal');
    for(const z of [-.455,.455]) base.slab([side*.66,.29,z],[.092,.5,.1],p.trim,'metal');
  }
  base.slab([0,.085,0],[1.53,.13,1.01],p.trim,'metal');
  base.slab([0,.64,0],[1.52,.094,1.01],p.trim,'metal');
  base.slab([0,.688,0],[1.26,.035,.73],'#392c31');
  // The arched lid is hinged on its back edge.
  const shape = cached('chestcap',()=>{
    const outline=new T.Shape();
    outline.moveTo(-.46,0);outline.lineTo(.46,0);outline.lineTo(.46,.083);
    outline.quadraticCurveTo(.41,.41,0,.412);outline.quadraticCurveTo(-.40,.40,-.46,.083);outline.closePath();
    const g=new T.ExtrudeGeometry(outline,{depth:1,bevelEnabled:false,curveSegments:7});
    g.translate(0,0,-.5);g.rotateY(Math.PI/2);return g;
  });
  lid.shape(shape,[0,0,.46],[1.46,1,1],'#906147');
  for(const side of [-1,1])lid.shape(shape,[side*.5,-.017,.46],[.12,1.11,1.06],p.trim,'metal');
  lid.slab([0,.062,.930],[1.46,.068,.041],p.trim,'metal');
  lid.jewel([0,.071,.96],[.142,.184,.049],p.edge,'metal');
  lid.jewel([0,.067,.994],[.059,.082,.028],p.lit,'light');
  for(let i=0;i<7;i++){
    const a=i*TAU/7;
    treasure.jewel([.35*Math.cos(a),.72+.03*Math.sin(i*2),.23*Math.sin(a)],[.084,.15,.078],i%2?p.trim:p.edge,'metal',[0,i,.14*Math.cos(i)]);
  }
  let amount=0,last=null;
  return (time,active)=>{
    const dt=last===null?.016:Math.max(0,Math.min(.12,time-last));last=time;
    amount+=((active?1:0)-amount)*(1-Math.exp(-dt*8.5));
    lid.head.rotation.x=-amount*1.66; treasure.head.visible=amount>.16;
  };
}
function anchor(model,p) {
  const pedestal=model.part(),floating=model.part(),satellites=model.part(floating.head);
  pedestal.beam([0,.015,0],[0,.14,0],.81,.77,p.base,'stone',8);
  pedestal.beam([0,.14,0],[0,.235,0],.67,.60,p.trim,'metal',8);
  pedestal.beam([0,.233,0],[0,.48,0],.535,.38,p.stone,'stone',8);
  pedestal.ring([0,.251,0],.61,.044,p.lit,'light',[Math.PI/2,0,0]);
  pedestal.jewel([0,.665,0],[.18,.26,.18],p.trim);
  for(let i=0;i<3;i++) {
    const a=TAU*i/3, point=(r,y)=>[Math.cos(a)*r,y,Math.sin(a)*r];
    pedestal.beam(point(.49,.25),point(.66,.66),.091,.08,p.stone,'stone',5);
    pedestal.beam(point(.66,.66),point(.55,1.13),.08,.012,p.edge,'metal',5);
  }
  floating.jewel([0,0,0],[.34,.82,.34],p.edge,'metal');
  floating.jewel([0,.06,0],[.243,.76,.27],p.lit,'light',[0,Math.PI/4,0]);
  floating.ring([0,-.015,0],.505,.045,p.trim,'metal',[Math.PI*.42,.24,0]);
  for(let i=0;i<3;i++){
    const a=TAU*i/3;satellites.jewel([.54*Math.sin(a),.12*Math.cos(a),.54*Math.cos(a)],[.064,.182,.064],p.edge);
  }
  return (t,active)=>{floating.head.position.y=1.82+.087*Math.sin(t*2);floating.head.rotation.y=t*.59;satellites.head.rotation.y=-t*(active?1.3:.82);};
}
function footprint(list,x,z,r,height,y=0) {list.push({x,z,r,y,height});}
function rim(part,points,thickness,col,mat='stone',n=6) {
  for(let i=1;i<points.length;i++) part.beam(points[i-1],points[i],thickness,thickness,col,mat,n);
}
function arch(part,cx,cz,width,spring,rise,thickness,col,trim) {
  const pts=[];
  for(let i=0;i<=12;i++){
    const a=Math.PI*i/12;pts.push([cx+Math.cos(a)*width,spring+Math.sin(a)*rise,cz]);
  }
  rim(part,pts,thickness,col);
  rim(part,pts.map(([x,y,z])=>[x,y+.20,z+.12]),thickness*.25,trim,'metal');
}
function crescent() {
  return cached('seaCrescent',()=>{
    const R=1,r=.866,d=.39,cross=(1-r*r+d*d)/(2*d),a=Math.acos(cross),b=Math.acos((cross-d)/r);
    const shape=new T.Shape();
    shape.moveTo(Math.cos(a),Math.sin(a));
    shape.absarc(0,0,1,a,TAU-a,false);
    shape.absarc(d,0,r,-b,b,true);
    shape.closePath();
    const g=new T.ExtrudeGeometry(shape,{depth:.10,bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:.015,bevelThickness:.017,curveSegments:24});
    g.translate(0,0,-.05);return g;
  });
}
function seaRuin(model,p,obstacles) {
  const shell=model.part(),relic=model.part(),spin=model.part(relic.head);
  const piers=[
    [-7.7,-4.1,14.6,1.00],[7.7,-4.1,14.6,1],[-7.2,3.0,8.9,.83],[7.2,3.8,5.25,.8],
    [-5.9,7.9,3.65,.8],[5.9,8.2,2.5,.8],[-4.4,-9,11,.98],[4.3,-9,8.8,.98]
  ];
  for(const [x,z,h,r] of piers){
    column(shell,x,z,0,r,h,p.stone,p.trim,p.edge);
    footprint(obstacles,x,z,r*1.32,h);
    for(let j=0;j<3;j++){
      const y=1.7+j*1.33;if(y>h*.69)break;
      shell.jewel([x,y,z+r*.87],[.108,.34,.075],p.edge,'metal',[0,0,.19]);
    }
  }
  arch(shell,0,-4.1,7.7,14.2,4.6,.72,p.stone,p.edge);
  const wall=([x1,z1],[x2,z2],h)=>{
    const len=Math.hypot(x2-x1,z2-z1), x=(x1+x2)/2,z=(z1+z2)/2,yaw=Math.atan2(x2-x1,z2-z1);
    shell.slab([x,h/2,z],[.76,h,len],p.base,'stone',[0,yaw,0]);
    shell.slab([x,h+.04,z],[.99,.25,len],p.stone,'stone',[0,yaw,0]);
    const n=Math.ceil(len/1.1);
    for(let j=0;j<=n;j++) footprint(obstacles,x1+(x2-x1)*j/n,z1+(z2-z1)*j/n,.57,h);
  };
  wall([-7.7,-4.1],[-7.2,3],1.64);wall([7.7,-4.1],[7.2,1.45],1.03);
  wall([-4.4,-9],[-1.8,-9.4],3.05);wall([4.3,-9],[2.9,-9.1],2.0);
  for(const side of [-1,1]) {
    shell.jewel([side*7.7,16.0,-4.1],[.70,2.04,.70],p.edge,'metal',[0,0,side*-.18]);
    shell.beam([side*7.7,14.1,-4.1],[side*5.8,16.6,-4.1],.3,.12,p.trim,'metal',6);
  }
  relic.head.position.set(0,23.5,-4.4);
  relic.shape(crescent(),[0,0,0],[5.7,5.7,5.7],p.edge,'metal',[0,0,-.49]);
  relic.shape(crescent(),[0,0,.27],[5.52,5.52,2.4],p.lit,'light',[0,0,-.49]);
  spin.ring([0,0,0],3.08,.039,p.trim,'metal',[.85,-.12,.2]);
  spin.jewel([0,.02,0],[.48,1.2,.48],p.lit,'light',[0,0,-.3]);
  for(let i=0;i<5;i++){
    const a=i*TAU/5;relic.jewel([6.27*Math.cos(a),6.27*Math.sin(a),-.09],[.15,.42,.15],p.trim,'metal',[0,0,a-1.57]);
  }
  return t=>{spin.head.rotation.y=t*.13;relic.head.position.y=23.5+.08*Math.sin(t);};
}
function floorRing(part,x,y,z,r,t,c,thickness=.20) {
  // Broad annular stone floor with an open oculus.
  const g=cached('plate'+t,()=>{
    const geo=new T.RingGeometry(1-t,1,32);
    geo.rotateX(-Math.PI/2);return geo;
  });
  part.shape(g,[x,y,z],[r,1,r],c);
  part.ring([x,y-thickness*.25,z],r,.034,c,'stone',[Math.PI/2,0,0]);
}
function observatory(model,p,obstacles) {
  const house=model.part(),sphere=model.part(),axis=model.part(sphere.head);
  const cz=-1.5;
  for(let i=0;i<8;i++) {
    const a=TAU*i/8+Math.PI/8,x=8.55*Math.sin(a),z=cz+8.55*Math.cos(a);
    column(house,x,z,0,.82,8.25,p.stone,p.trim,p.edge,10);
    footprint(obstacles,x,z,1.09,9);
    house.jewel([x,8.81,z],[.53,1.17,.53],p.trim);
  }
  floorRing(house,0,8.23,cz,9.3,.22,p.stone);
  house.ring([0,8.65,cz],8.56,.085,p.trim,'metal',[Math.PI/2,0,0]);
  for(let i=0;i<8;i++){
    const a=TAU*i/8+Math.PI/8,x=6.65*Math.sin(a),z=cz+6.65*Math.cos(a);
    column(house,x,z,8.16,.60,6.2,p.stone,p.trim,p.edge,8);
    house.beam([x,8.1,z],[x,12.40,z],.16,.11,p.edge,'metal',5);
  }
  floorRing(house,0,14.52,cz,7.5,.21,p.trim);
  const domeGeom=cached('hemi',()=>new T.SphereGeometry(1,24,10,0,TAU,0,Math.PI*.50));
  house.shape(domeGeom,[0,14.52,cz],[7.40,4.4,7.40],'#386875','metal');
  for(let i=0;i<12;i++) {
    const a=TAU*i/12,points=[];
    for(let j=0;j<8;j++){
      const th=Math.PI*.5*j/7;points.push([7.46*Math.cos(th)*Math.sin(a),14.57+4.4*Math.sin(th),cz+7.46*Math.cos(th)*Math.cos(a)]);
    }
    rim(house,points,.097,p.trim,'metal',5);
  }
  house.beam([0,18.8,cz],[0,20.0,cz],2.2,1.65,p.trim,'metal',12);
  for(let i=0;i<6;i++){
    const a=TAU*i/6;column(house,1.25*Math.sin(a),cz+1.25*Math.cos(a),19.63,.19,2.55,p.stone,p.trim,p.edge,8);
  }
  house.shape(domeGeom,[0,22.17,cz],[1.89,1.25,1.89],p.trim,'metal');
  house.beam([0,23.1,cz],[0,25.1,cz],.4,.22,p.trim,'metal');
  sphere.head.position.set(0,27.9,cz);
  sphere.ring([0,0,0],3.39,.069,p.trim,'metal',[.14,-.13,-.26]);
  sphere.ring([0,0,0],2.80,.055,p.edge,'metal',[.73,-.58,.7]);
  axis.ring([0,0,0],2.47,.065,p.trim,'metal',[1.09,0,-.43]);
  axis.orb([0,0,0],[.84,.84,.84],p.lit,'light');
  axis.jewel([0,2.48,0],[.255,.74,.255],p.edge);
  for(let i=0;i<3;i++){
    const a=TAU*i/3;sphere.orb([3.35*Math.sin(a),3.35*Math.cos(a),0],[.19,.19,.19],p.lit,'light');
  }
  return t=>{sphere.head.rotation.y=.32+Math.sin(t*.17)*.29;axis.head.rotation.y=t*.36;};
}
function dragonHall(model,p,obstacles) {
  const shell=model.part(),crown=model.part();
  const archways=[[6.8,4.6,10.4,8.2], [7.6,-4.4,15.5,9.8], [5.7,-8.0,12.0,7.2]];
  archways.forEach(([rad,z,h,rise],idx)=>{
    for(const side of [-1,1]){
      const x=side*rad,r=idx===1?1.1:.84;
      column(shell,x,z,0,r,h,p.stone,p.trim,p.edge,6);
      footprint(obstacles,x,z,r*1.35,h);
      const arc=[ [x,h,z],[side*rad*.9,h+rise*.45,z],[side*rad*.55,h+rise*.76,z],[0,h+rise,z] ];
      rim(shell,arc,r*.62,p.stone);
      rim(shell,arc.map(([px,y,pz])=>[px,y-.24,pz+.37]),.16,p.edge,'metal');
      shell.jewel([x+side*.46,h+.60,z],[.49,2.65,.53],p.edge,'metal',[0,0,-side*.34]);
      shell.jewel([x+side*1.05,h-1.11,z-.1],[.41,2.27,.41],'#846b95','metal',[0,0,-side*.58]);
      const buttress=[x+side*1.75,.30,z-.3];
      shell.beam(buttress,[x,h*.49,z],.57,.34,p.base,'stone',5);
      footprint(obstacles,buttress[0],buttress[2],.63,2.6);
      for(let j=0;j<3;j++)shell.jewel([x-side*.13,2.5+j*1.77,z+.69],[.12,.44,.13],p.lit,'light');
    }
  });
  for(const side of [-1,1]){
    const x=side*8.7,z=-2.5;
    shell.jewel([x,5.1,z],[1.11,5.0,1.13],p.edge,'metal',[0,0,-side*.19]);
    shell.jewel([x+side*.9,2.4,z+.4],[.66,2.7,.78],'#725c8b','metal',[0,0,-side*.47]);
    footprint(obstacles,x,z,1.35,8.1);
  }
  crown.head.position.set(0,28.9,-4.4);
  crown.jewel([0,.10,0],[1.43,3.02,1.36],p.edge,'metal');
  crown.jewel([0,.2,.41],[.82,2.35,.93],p.lit,'light',[0,.14,0]);
  crown.ring([0,0,0],2.3,.076,p.trim,'metal',[.64,.05,.29]);
  for(const side of [-1,1]) {
    const spire=[ [0,-2.6,0],[side*1.46,-1.8,0],[side*2.75,.15,-.08],[side*3.0,2.55,-.3],[side*2.67,3.79,-.4] ];
    for(let i=1;i<spire.length;i++) crown.beam(spire[i-1],spire[i],.36-i*.054,.29-i*.054,p.edge,'metal',5);
  }
  return t=>{crown.head.position.y=28.90+.11*Math.sin(t*.94);crown.head.rotation.y=.13*Math.sin(t*.43);};
}
export function createRelic(kind,zone=0) {
  const model=new Model(),obstacles=[];
  const idx=Math.max(0,Math.min(2,Math.trunc(zone)||0)), p=palettes[idx];
  const create=kind==='landmark'?[seaRuin,observatory,dragonHall][idx]:({shard,chest,anchor}[kind] || shard);
  const motion=create(model,p,obstacles);
  model.seal();
  motion(0,false);
  return {root:model.root,obstacles,animate:motion,dispose:()=>model.dispose()};
}
