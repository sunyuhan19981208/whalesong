import * as T from './three.module.min.js';

const TAU=Math.PI*2;
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b);
const shelves=[
  // A broad, broken shelf behind the lake and a separate sea stack to its west.
  [32,-61,23,18,22],[47,-67,19,23,27],[17,-69,14,14,16],[14,-40,6.7,6.1,13]
];
export function coastalHeight(x,z,base,blot) {
  if(x<0||x>74||z< -94||z> -31)return base;
  let h=base;
  for(const [cx,cz,rx,rz,top] of shelves){
    const dx=(x-cx)/rx,dz=(z-cz)/rz;
    if(Math.abs(dx)>1.16||Math.abs(dz)>1.16)continue;
    const edge=Math.sqrt(dx*dx+dz*dz)+.055*Math.sin(dx*5.2+dz*3)+.035*Math.sin(dz*8-dx*3);
    const cap=top+1.3*blot+1.4*Math.sin((x+z)*.15);
    const t=1-smooth(.70,1.15,edge),band=t*6;
    const ledge=(Math.floor(band)+smooth(.28,.78,band%1))/6;
    h=Math.max(h,base+(cap-base)*(.53*t+.47*ledge));
  }
  return h;
}
const colors={
  face:0x77969e,light:0xafbdaf,deep:0x586e85,vein:0xd8c6a1,moss:0x819c69,
  copper:0x906749,brass:0xe6c577,pale:0xfcf1cc,foot:0x737f79,
  aqua:0x7ccfc8,white:0xe0f8ea,flow:0x59acba
};
class Surfaces{
  constructor(weathered=false){this.p=[];this.c=[];this.index=[];this.weathered=weathered;}
  polygon(vertices,c,gain=1){
    const from=this.p.length/3, tint=new T.Color(c).multiplyScalar(gain);
    if(this.weathered&&vertices.length===4){
      const [a,b,c,d]=vertices,height=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]),width=Math.hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2]);
      if(height>.85&&width>.9&&Math.abs(b[1]-a[1])>.4){
        // Broad brush strokes break up the colour on exposed rock faces. The
        // paint is baked into vertices, so it also works through the WASM path.
        const rows=height>2.4?4:2,cols=3;
        for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
          const u=i/cols,v=j/rows;
          const p=a.map((n,k)=>T.MathUtils.lerp(T.MathUtils.lerp(n,d[k],u),T.MathUtils.lerp(b[k],c[k],u),v));
          const [x,y,z]=p;
          const striation=Math.sin(y*1.32+x*.24+z*.37+1.2*Math.sin(z*.46-x*.19));
          const mottling=Math.cos(x*1.20+z*.84+y*.18+Math.sin(y*.84));
          const patina=smooth(.45,.92,striation*.69+mottling*.38);
          const shadow=.90+.12*striation+.09*mottling;
          this.p.push(x,y,z);this.c.push(tint.r*(shadow+.19*patina),tint.g*(shadow+.16*patina),tint.b*(shadow+.055*patina));
          if(j<rows&&i<cols){
            const n=from+j*(cols+1)+i;
            this.index.push(n,n+cols+1,n+1,n+1,n+cols+1,n+cols+2);
          }
        }
        return;
      }
    }
    for(const v of vertices){this.p.push(...v);this.c.push(tint.r,tint.g,tint.b);}
    for(let i=1;i<vertices.length-1;i++)this.index.push(from,from+i,from+i+1);
  }
  join(bottom,top,color,highlight=0){
    for(let j=0;j<top.length;j++){
      const k=(j+1)%top.length;
      this.polygon([bottom[j],top[j],top[k],bottom[k]],color,1+highlight*Math.sin(j*2.76));
    }
  }
  toMesh(root,name,bright=false){
    if(!this.p.length)return;
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(this.p,3));geometry.setAttribute('color',new T.Float32BufferAttribute(this.c,3));
    geometry.setIndex(this.index);geometry.computeVertexNormals();geometry.computeBoundingSphere();
    const params={vertexColors:true,side:T.DoubleSide};
    const mesh=new T.Mesh(geometry,bright?new T.MeshBasicMaterial(params):new T.MeshLambertMaterial(params));
    mesh.name=name;mesh.receiveShadow=!bright;root.add(mesh);return mesh;
  }
}
// Eroded basalt blocks expose offset strata, with continuous grass on the cap.
function stratifiedRock(geo,x,y,z,radius,rise,depth,spin,seed){
  const count=10;
  const ring=(r,h,shove)=>Array.from({length:count},(_,i)=>{
    const a=spin+i*TAU/count, irregular=.87+.15*Math.sin(i*3.1+seed)+.07*Math.cos(i*1.9-seed);
    return [x+r*radius*irregular*Math.cos(a)+shove,y+h+(.12+rise*.074)*Math.sin(a*2+seed)+.045*rise*Math.sin(a*3.12+seed+h*.11),z+r*depth*irregular*Math.sin(a)];
  });
  const rows=[[1.03,0,0,colors.deep],[1.0,.17,.12,colors.deep],[.96,.30,.2,colors.face],[1.00,.345,.35,colors.light],
    [.90,.40,.35,colors.deep],[.94,.64,.05,colors.face],[.88,.665,-.17,colors.light],[.90,.92,-.22,colors.face],
    [.97,.96,-.15,colors.light],[.91,1,-.08,colors.moss]];
  let lower=ring(rows[0][0],0,rows[0][2]);
  for(let i=1;i<rows.length;i++){const [r,h,s,c]=rows[i],upper=ring(r,h*rise,s);geo.join(lower,upper,c,.095);lower=upper;}
  geo.polygon([...lower].reverse(),colors.moss);
}
function stoneDisc(geo,x,y,z,r,ry,angle,color,sides=8){
  const verts=(rad,h)=>Array.from({length:sides},(_,i)=>[x+rad*Math.cos(angle+i*TAU/sides),y+h,z+rad*Math.sin(angle+i*TAU/sides)]);
  const lower=verts(r*.90,0),edge=verts(r,ry*.24),upper=verts(r*.95,ry);
  geo.join(lower,edge,colors.deep);geo.join(edge,upper,color);geo.polygon([...upper].reverse(),color);
}
function paving(geo,heightAt,x,z,angle,s){
  const local=(a,b,h)=>{const xx=x+Math.cos(angle)*a-Math.sin(angle)*b,zz=z+Math.sin(angle)*a+Math.cos(angle)*b;
    return [xx,heightAt(xx,zz)+h,zz];};
  // Partial compass rose with paths between weathered pieces.
  for(let i=0;i<24;i++){
    const a=i*TAU/24+.045,b=(i+1)*TAU/24-.015;
    if(i===5||i===18||i===19)continue;
    const pts=(r,t,h)=>local(r*Math.cos(t)*s,r*Math.sin(t)*s,h);
    geo.polygon([pts(2.7,a,.081),pts(2.7,b,.081),pts(2.41,b,.081),pts(2.41,a,.081)],i%4?0xb7b3a0:0xc9b78a);
    if(i%3===0)geo.polygon([pts(2.39,a,.096),pts(2.39,b,.096),pts(1.55,(a+b)*.5,.096)],colors.brass);
  }
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,cos=Math.cos(a),sin=Math.sin(a),length=i%2?1.22:1.88;
    geo.polygon([local(0,0,.11),local(-sin*.18*s,cos*.18*s,.11),local(cos*length*s,sin*length*s,.11)],colors.brass);
    geo.polygon([local(0,0,.115),local(cos*length*s,sin*length*s,.115),local(sin*.18*s,-cos*.18*s,.115)],colors.foot);
  }
}
// Geometry follows the actual sampling surface. Streaks project past its lip and splash into the basin.
function addCascades(root,heightAt,obstacles){
  const stone=new Surfaces(true),water=new Surfaces(),foam=new Surfaces();
  const falling=[];
  for(const [x,z,r,h,d,spin] of [[23,-48,3.5,10,3,.6],[35.5,-46.4,3.8,11.8,3.1,.24],
    [39.4,-47,2.6,9.3,2.8,.6],[19.5,-46.3,2.3,5,2.4,1.1],[13.5,-35.2,2.1,5.6,1.7,.2]]){
    stratifiedRock(stone,x,-.82,z,r,h,d,spin,x*3.1);
    obstacles.push({x,z,y:-.82,r:Math.min(r,d)*.76,height:h*.94});
  }
  // Basalt ribs and split blocks trace the exposed escarpment. The rock meets
  // the water at different depths, leaving the two channels open.
  let stoneSeed=41311;
  const random=()=>(stoneSeed=(Math.imul(1664525,stoneSeed)+1013904223)>>>0)/4294967296;
  for(let x=8;x<65;x+=1.5+random()*1.5){
    if(x>25&&x<36||x>43&&x<47.3)continue;
    let edge=-29;
    while(edge> -75&&heightAt(x,edge)<2.1)edge-=.45;
    if(edge< -71)continue;
    const top=heightAt(x,edge-5.7),wide=1.65+random()*2.25;
    for(let k=0;k<3;k++){
      const off=(k-1)*wide*.62,sink=1.4-random();
      const r=wide*(.6+.5*random()),y=-sink,depth=2.0+random()*2.2;
      const rise=Math.max(2.9,(top+sink)*(.49+.40*random())),zz=edge+1.55-k*.60;
      stratifiedRock(stone,x+off,y,zz,r,rise,depth,random()*TAU,x+k);
      obstacles.push({x:x+off,y,z:zz,r:Math.min(r,depth)*.74,height:rise*.94});
    }
    // Vines with individual leaf pairs grow down the seams of the taller piers.
    if(random()>.35){
      for(let j=0;j<3;j++){
        const xx=x+(j-1)*.8,zz=edge-2.8,at=t=>{
          const z=zz+t*3.4,y=heightAt(xx,z)+.10;
          return [xx+Math.sin(t*6+j)*.18,y,z];
        };
        for(let i=0;i<13;i++){
          const t=i/13,a=at(t),b=at((i+1)/13),ss=i%2?1:-1,w=.12+random()*.22;
          stone.polygon([a,[a[0]+.05,a[1],a[2]],b],0x596e60);
          stone.polygon([a,[a[0]+ss*w*.44,a[1]+w*.65,a[2]+w*.21],[a[0]+w*ss,a[1]+w*.47,a[2]+w*.63],[a[0]+w*.48*ss,a[1]+w*.23,a[2]+w*.60]],i%3?0x719866:0x9aac70);
        }
      }
    }
  }
  // Lower, partly buried outcrops catch the light on the hills above the forest.
  for(const [cx,cz] of [[-142,-145],[-120,-158],[-151,-112],[-159,-91],[114,-152],[132,-154],[144,-129],[121,-117]]){
    for(let i=0;i<8;i++){
      const x=cx+(random()-.5)*18,z=cz+(random()-.5)*14,r=2.1+random()*3.7,h=2.0+random()*4.6;
      const base=heightAt(x,z);
      stratifiedRock(stone,x,base-h*.62,z,r,h,r*(.45+.43*random()),random()*TAU,x+z);
    }
  }
  for(const [cx,startZ,endZ,width] of [[29.35,-51.0,-39.2,5.6],[34.2,-51.8,-40.4,1.55],[45.3,-53.5,-43.2,2.15]]){
    const path=(t,lane)=>{
      const sourceZ=startZ+(endZ-startZ)*t;
      const spread=1+.19*Math.sin(t*7+cx)+.47*smooth(.76,1,t);
      const x=cx+lane*width*spread+.63*Math.sin(t*4.3+cx)+.34*Math.sin(t*8-.54);
      const h=heightAt(x,sourceZ);
      // Water bows outward over the lip and parts around teeth in the shelf.
      const jump=.22+1.33*smooth(.06,.29,t)*(1-smooth(.72,1,t));
      return [x,Math.max(.20,h+.24+.10*Math.sin(lane*14+t*11)),sourceZ+jump];
    };
    const lanes=width>3?20:10,segments=32;
    for(let j=0;j<lanes;j++){
      for(let k=0;k<segments;k++){
        const t=k/segments,nt=(k+1)/segments;
        if(t>.35&&t<.58&&(j===1||j===lanes-2))continue;
        const left=j/lanes-.5,right=(j+1)/lanes-.5;
        const bend=(v,l)=>l+.030*Math.sin(v*7+j*.18+cx)*Math.sin(v*Math.PI);
        const heightStreak=.5+.5*Math.cos(j*1.7+Math.sin(t*9+j*.57)*2.1+t*7);
        const value=new T.Color(0x63a4b0).lerp(new T.Color(0xaff1e6),heightStreak*.83);
        value.lerp(new T.Color(0xf0fff1),smooth(.79,1,heightStreak)*.66);
        water.polygon([path(t,bend(t,left)),path(nt,bend(nt,left)),path(nt,bend(nt,right)),path(t,bend(t,right))],value);
      }
    }
    const where=path(.97,0);
    for(let k=0;k<4;k++){
      const rad=width*(.35+k*.34),n=36;
      for(let i=0;i<n;i++){
        const a=i*TAU/n,b=(i+.83)*TAU/n;if(Math.sin(a*3+k)>.58)continue;
        const pt=(ang,r)=>[where[0]+Math.cos(ang)*r,.19+k*.003,where[2]+Math.sin(ang)*r*.55];
        foam.polygon([pt(a,rad),pt(b,rad),pt(b,rad+.065),pt(a,rad+.065)],k<2?colors.white:colors.aqua);
      }
    }
    for(let j=0;j<(width>3?10:4);j++)falling.push({path,lane:(j+.35)/10-.47,phase:(j*.381+cx)%1});
  }
  stone.toMesh(root,'断层海崖');water.toMesh(root,'双溪瀑布',true);foam.toMesh(root,'水潭白沫',true);
  const droplets=new T.InstancedMesh(new T.SphereGeometry(1,5,4),new T.MeshBasicMaterial({color:0xd7f6eb}),falling.length);
  droplets.name='溪流高光';droplets.frustumCulled=false;root.add(droplets);
  const tf=new T.Object3D();
  return t=>{
    for(let i=0;i<falling.length;i++){
      const {path,lane,phase}=falling[i],u=(t*.34+phase)%1,p=path(u,lane),q=path(Math.min(1,u+.032),lane);
      tf.position.set(p[0],p[1]+.085,p[2]+.065);
      tf.rotation.x=Math.atan2(q[2]-p[2],q[1]-p[1]);tf.scale.set(.042,Math.min(.46,.06+Math.hypot(q[1]-p[1],q[2]-p[2])*.38),.042);
      tf.updateMatrix();droplets.setMatrixAt(i,tf.matrix);
    }droplets.instanceMatrix.needsUpdate=true;
  };
}
function coastalPlants(geo,x,y,z,scale,kind,seed){
  const base=kind===1?0x846748:kind===2?0x42665f:0x547760;
  const leaf=kind===1?0xcab169:kind===2?0x87bca6:0x92aa71;
  const colors=kind===1?[0xffc969,0xe99357,0xf7d99a]:kind===2?[0xb39dd5,0xcfc1e8,0x92c6e0]:[0xa9c4e5,0xcfdae9,0x929abe];
  for(let j=0;j<5;j++){
    const a=j*2.4+seed,r=scale*(.26+.17*Math.sin(seed+j)),h=scale*(.71+.25*Math.cos(j+seed));
    const ex=x+r*Math.cos(a),ez=z+r*Math.sin(a);
    const at=t=>[x+(ex-x)*t*t,y+h*t,z+(ez-z)*t*t];
    const ribbon=(lo,hi,w,c)=>{const p=at(lo),q=at(hi);geo.polygon([[p[0]-.012,p[1],p[2]], [q[0]-w,q[1],q[2]], [q[0]+w,q[1],q[2]], [p[0]+.012,p[1],p[2]]],c);};
    ribbon(0,1,.009,base);
    for(let k=0;k<3;k++){
      const p=at(.21+k*.13),sgn=k%2?1:-1,dx=Math.cos(a+.9)*scale*.24*sgn,dz=Math.sin(a+.9)*scale*.24*sgn;
      geo.polygon([p,[p[0]+dx*.6-dz*.12,p[1]+h*.10,p[2]+dz*.6+dx*.12],[p[0]+dx,p[1]+h*.27,p[2]+dz],[p[0]+dx*.45+dz*.13,p[1]+h*.13,p[2]+dz*.45-dx*.13]],leaf);
    }
    for(let k=0;k<6;k++){
      const t=.61+k*.071,p=at(t),a2=k*2.4+a,rad=(.13-k*.013)*scale;
      const dx=Math.cos(a2)*rad,dz=Math.sin(a2)*rad,center=[p[0]+dx,p[1]+.02,p[2]+dz];
      const bloom=colors[(j+k)%3];
      for(let m=0;m<4;m++){
        const angle=a2+m*Math.PI/2,l=rad*.80,cx=Math.cos(angle),cz=Math.sin(angle);
        geo.polygon([center,[center[0]+l*(cx*.65-cz*.5),center[1]+l*.38,center[2]+l*(cz*.65+cx*.5)],
          [center[0]+cx*l,center[1]+l*.57,center[2]+cz*l],[center[0]+l*(cx*.65+cz*.5),center[1]+l*.24,center[2]+l*(cz*.65-cx*.5)]],bloom);
      }
    }
  }
}
export function addSingingCoast(root,heightAt,obstacles=[]){
  const animateFalls=addCascades(root,heightAt,obstacles), masonry=new Surfaces();
  paving(masonry,heightAt,1.2,79.3,-.32,1.1);
  for(const [x,z,r,h,spin] of [[-5.2,81.8,1.1,.44,.36],[-6.3,82.12,.73,.35,.61],[5.7,76.7,.96,.48,.74],[-10,72.6,.82,.62,.12],[9.37,67.08,1.22,.58,.63]]){
    stoneDisc(masonry,x,heightAt(x,z)-.083,z,r,h,spin,0x9da6a0,7);
  }
  masonry.toMesh(root,'望潮坡的旧罗盘石刻');
  let state=57031;
  const rnd=()=>(state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296;
  const beds=[[-4.3,81,0],[4.3,80,0],[-7.4,76.3,0],[6.8,74.6,0],[-9.5,68.4,0],[-1,63,0],[-32,51,0],[-48,31,0],[64,-27,1],[85,-44,1],[110,-56,1],[75,-64,1],[-81,-85,2],[-100,-103,2],[-120,-110,2]];
  const transform=new T.Object3D();
  for(let kind=0;kind<3;kind++){
    const flower=new Surfaces();
    coastalPlants(flower,0,0,0,1,kind,kind*.83+.4);
    const prototype=flower.toMesh(root,'海岸植物');
    const matrices=[];
    for(const [x,z,region] of beds)if(region===kind){
      for(let j=0;j<14;j++){
        const xx=x+(rnd()-.5)*5,zz=z+(rnd()-.5)*3.3,s=.65+rnd()*.69;
        transform.position.set(xx,heightAt(xx,zz)-.03,zz);transform.rotation.y=rnd()*TAU;
        transform.scale.setScalar(s);transform.updateMatrix();matrices.push(transform.matrix.clone());
      }
    }
    const mesh=new T.InstancedMesh(prototype.geometry,prototype.material,matrices.length);
    matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
    mesh.computeBoundingSphere();mesh.name=['银蓝海薰草','琥珀金穗','紫晶花烛'][kind];mesh.receiveShadow=true;
    root.remove(prototype);root.add(mesh);
  }
  return animateFalls;
}
