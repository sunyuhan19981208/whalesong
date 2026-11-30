import * as T from './three.module.min.js';

const TAU = Math.PI * 2;
const swatches = {
  water: ['#196caf', '#44cce4', '#d9ffff'],
  fire: ['#cd463d', '#ff9b45', '#fff4b0'],
  ice: ['#4a8cce', '#95e3f7', '#f4ffff'],
  electric: ['#885ac8', '#c69cfb', '#ffefff'],
  grass: ['#4c936e', '#b7de78', '#ffffbd'],
  wind: ['#379e99', '#85e1c1', '#efffd5'],
  rock: ['#b87835', '#f5c269', '#fff1c0'],
  neutral: ['#a17955', '#ffd59b', '#fff8da']
};

// Flat ribbons and faceted volumes share vertex colours and a single material per effect.
class BrushMesh {
  constructor() {
    this.positions = [];
    this.colors = [];
    this.indices = [];
    this.inks = new Map();
  }
  point(p, ink) {
    if (!this.inks.has(ink)) this.inks.set(ink, new T.Color(ink));
    const color = this.inks.get(ink);
    this.positions.push(...p);
    this.colors.push(color.r, color.g, color.b);
    return this.positions.length / 3 - 1;
  }
  triangle(a,b,c,ink) {
    this.indices.push(this.point(a,ink),this.point(b,ink),this.point(c,ink));
  }
  ribbon(segments, sample, innerInk, outerInk=innerInk) {
    let last;
    for (let i = 0; i <= segments; i++) {
      const [a,b] = sample(i/segments);
      const edge = [this.point(a,innerInk), this.point(b,outerInk)];
      if (last) this.indices.push(last[0],last[1],edge[1],last[0],edge[1],edge[0]);
      last = edge;
    }
  }
  finish() {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
}

const cache = new Map();
function cached(key,build) {
  if (!cache.has(key)) {
    const mesh = new BrushMesh();
    build(mesh);
    cache.set(key,mesh.finish());
  }
  return cache.get(key);
}

function pointAt(radius,angle,lift=0) {
  return [Math.sin(angle)*radius,lift,Math.cos(angle)*radius];
}

function annulus(mesh,start,end,inside,outside,segments,innerInk,outerInk=innerInk) {
  mesh.ribbon(segments,t=>{
    const a=start+(end-start)*t;
    return [pointAt(inside,a),pointAt(outside,a)];
  },innerInk,outerInk);
}

export function rippleShape() {
  return cached('ripple',mesh=>{
    annulus(mesh,0,TAU,.965,1,64,'#82a9bf','#ffffff');
    for (let i=0;i<6;i++) {
      const a=TAU*i/6;
      mesh.ribbon(12,t=>{
        const angle=a+t*.83, r=.905+.016*Math.sin(Math.PI*t);
        return [pointAt(r-.012*Math.sin(Math.PI*t),angle),pointAt(r,angle)];
      },'#b5d1dd','#ffffff');
    }
  });
}

export function slashShape() {
  return cached('slash',mesh=>{
    function stroke(radius,width,start,length,color,edge,lift) {
      mesh.ribbon(42,t=>{
        const angle=start+length*t;
        const pressure=Math.pow(Math.sin(Math.PI*t),.64) * (.43+.83*t);
        const y=lift + .10*Math.sin(Math.PI*(t-.22));
        return [pointAt(radius-width*pressure,angle,y-.08*pressure),pointAt(radius,angle,y)];
      },color,edge);
    }
    stroke(1,.23,-1.56,3.55,'#8a98b0','#fffcf1',0);
    stroke(1.012,.034,-1.39,3.34,'#ffffff','#ffffff',.004);
    stroke(.87,.037,-1.98,2.74,'#c6d3dc','#f9fffd',-.07);
    stroke(1.10,.014,-.92,2.04,'#a0b7c0','#f5ffef',.04);
  });
}

// All projectiles point along local +Z. Faceted bodies retain a readable profile in flight.
function spindle(mesh, rings, n, inks) {
  for (let k=0;k<n;k++) {
    const a=TAU*k/n, b=TAU*(k+1)/n, up=Math.sin((a+b)*.5);
    const shade=up>.55?inks[2]:up>-.30?inks[1]:inks[0];
    mesh.ribbon(rings.length-1,t=>{
      const [z,rx,ry,y=0] = rings[Math.round(t*(rings.length-1))];
      return [[rx*Math.cos(a),y+ry*Math.sin(a),z],[rx*Math.cos(b),y+ry*Math.sin(b),z]];
    },shade);
  }
}

function leaf(mesh,root,tip,width,side,colors) {
  for (const sign of [-1,1]) {
    mesh.ribbon(8,t=>{
      const arch=Math.sin(Math.PI*t), spread=arch*width*sign;
      const x=root[0]+(tip[0]-root[0])*t, y=root[1]+(tip[1]-root[1])*t, z=root[2]+(tip[2]-root[2])*t;
      return [[x,y+arch*.075,z],[x+side[0]*spread,y+side[1]*spread,z+side[2]*spread]];
    },colors[2],sign===1?colors[0]:colors[1]);
  }
}

function whalesong(mesh,colors) {
  // A short-headed calf, broad pectoral fins and two swept flukes.
  spindle(mesh,[[-.81,.025,.026,.055],[-.49,.092,.091,.035],[-.19,.18,.159,.015],[.14,.231,.19,0],[.40,.207,.15,-.012],[.55,.12,.082,-.018],[.61,.012,.018,-.014]],14,colors);
  for (const s of [-1,1]) {
    leaf(mesh,[s*.135,-.055,.21],[s*.61,-.19,-.34],.12,[0,0,1],colors);
    leaf(mesh,[0,.055,-.72],[s*.37,.135,-.99],.093,[0,0,1],colors);
    const eyeX=.197*s;
    mesh.triangle([eyeX,.026,.355],[eyeX,.056,.323],[eyeX,.025,.294],colors[0]);
  }
  leaf(mesh,[0,.135,-.12],[0,.34,-.40],.085,[0,0,1],colors);
}

function signedRibbon(mesh,turns,zLength,r,width,phase,colors) {
  mesh.ribbon(30,t=>{
    const a=phase+t*TAU*turns, fade=Math.sin(Math.PI*t), z=.24-t*zLength;
    const radius=r*(.22+.78*Math.sin(Math.PI*t*.84));
    return [[Math.cos(a)*radius,Math.sin(a)*radius,z],[Math.cos(a)*(radius+width*fade),Math.sin(a)*(radius+width*fade),z-.13*fade]];
  },colors[0],colors[2]);
}

function lightning(mesh,points,width,c1,c2) {
  const n=points.length-1;
  mesh.ribbon(n,t=>{
    const [x,y,z]=points[Math.round(t*n)], w=width*(.18+Math.sin(Math.PI*t)*.82);
    return [[x-w,y,z],[x+w,y+.014,z+.015]];
  },c1,c2);
}

export function elementShape(element) {
  const key=Object.hasOwn(swatches,element)?element:'neutral', col=swatches[key];
  return cached('spell-'+key,mesh=>{
    switch(key) {
      case 'water': whalesong(mesh,col); break;
      case 'ice':
        spindle(mesh,[[-.86,.002,.002],[-.49,.12,.13],[-.21,.19,.21],[.63,.002,.002]],6,col);
        for(const s of [-1,1]) leaf(mesh,[s*.08,0,-.25],[s*.24,.15,-.61],.079,[.3,1,0],col);
        break;
      case 'fire':
        spindle(mesh,[[-.98,.009,.011,.19],[-.59,.08,.084,.035],[-.30,.22,.20,0],[.02,.18,.15],[.42,.009,.008]],8,col);
        for(let i=0;i<3;i++) signedRibbon(mesh, .58,1.43,.19+i*.04,.103,TAU*i/3,col);
        break;
      case 'electric':
        lightning(mesh,[[.01,0,.72],[-.09,0,.28],[.14,0,.25],[-.13,0,-.22],[.12,0,-.16],[-.18,0,-.92]],.090,col[1],col[2]);
        lightning(mesh,[[.02,0,.22],[-.20,.05,-.12],[-.26,.11,-.045],[-.46,.04,-.61]],.035,col[0],col[1]);
        lightning(mesh,[[.02,0,.21],[.17,.05,.06],[.21,.08,.15],[.46,.11,-.34]],.034,col[0],col[2]);
        break;
      case 'grass':
        leaf(mesh,[0,0,-.60],[.10,.19,.6],.22,[1,0,0],col);
        leaf(mesh,[-.02,.01,-.40],[-.42,.16,.03],.11,[.4,.3,-.8],col);
        leaf(mesh,[.05,.03,-.29],[.39,.23,.02],.116,[.6,-.1,-.8],col);
        break;
      case 'wind':
        for(let i=0;i<3;i++) signedRibbon(mesh,.78,1.34,.24,.135,i*TAU/3,col);
        break;
      case 'rock':
        spindle(mesh,[[-.67,.038,.03],[-.31,.21,.18],[-.08,.18,.215],[.41,.025,.02]],5,col);
        leaf(mesh,[-.11,-.03,-.25],[-.32,.14,-.72],.11,[.4,.8,.3],col);
        leaf(mesh,[.11,.015,-.16],[.37,.08,-.57],.096,[.3,.8,0],col);
        break;
      default:
        spindle(mesh,[[-.76,.01,.01],[-.20,.14,.14],[.46,.014,.014]],6,col);
    }
  });
}

export function dangerShape(x,base,z,radius,groundHeight) {
  const mesh=new BrushMesh();
  function surface(r,a,lift=0) {
    const [dx,,dz]=pointAt(r,a);
    return [dx, (groundHeight?Math.max(0,groundHeight(x+dx,z+dz)):base)-base+.105+lift, dz];
  }
  // The outer edge marks the actual maximum hit distance. Teeth point towards the attacker.
  const width=Math.min(.145,.075+radius*.006);
  mesh.ribbon(84,t=>[surface(radius-width,TAU*t),surface(radius,TAU*t)],'#fd764f','#fff0bb');
  for(let i=0;i<16;i++) {
    const a=i*TAU/16, inset= i%4===0?.39:.21;
    mesh.triangle(surface(radius-width-.055,a-.018),surface(radius-inset,a),surface(radius-width-.055,a+.018),'#ffc087');
    mesh.ribbon(3,t=>[surface(radius-.25, a+.055+.17*t),surface(radius-.222, a+.055+.17*t)],'#ffa576');
  }
  return mesh.finish();
}
