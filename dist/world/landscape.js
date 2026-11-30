import {plantCoast} from './coastal-garden.js';
import {regionLight} from './region-light.js';
import * as T from './three.module.min.js';
import {valleyDetails} from './valley-details.js';
import {groveGeometry,leafSprays,mossyStone,flowerSpire} from './grove.js';
import {addTideSanctuary} from './tide-sanctuary.js';
import {createLakeMirror} from './lake-mirror.js';
import {addSkyWhales} from './sky-whale.js';
import {coastalHeight,addSingingCoast} from './singing-coast.js';

export const WATER_Y = 0;
const clamp = (value,lo,hi) => Math.max(lo,Math.min(hi,value));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = (lo,hi,x) => { const t=clamp((x-lo)/(hi-lo),0,1); return t*t*(3-2*t); };
function hash(x,z) {
  let h = Math.imul(x,374761393) + Math.imul(z,668265263) | 0;
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}
function noise(x,z) {
  const i=Math.floor(x),j=Math.floor(z);
  let u=x-i,v=z-j; u=u*u*(3-2*u);v=v*v*(3-2*v);
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}
function bump(x,z,cx,cz,rx,rz) {
  const dx=(x-cx)/rx,dz=(z-cz)/rz;
  return Math.exp(-dx*dx-dz*dz);
}
const sites = [[-48,12,5.1],[100,-55,15.2],[-108,-115,10.8]];
export const trails = [
  [[0,86],[-3,79],[-12,73],[-19,69],[-44,56],[-59,36],[-48,12],[-69,-13],[-76,-43],[-89,-79],[-108,-115]],
  [[0,86],[7,81],[15,76],[25,73],[51,57],[68,29],[76,1],[89,-29],[100,-55]]
];
trails.push([[0,86],[-3,78],[-5,71],[-3,65],[3,59],[8,54],[10,50]]);
const segments=trails.flatMap(trail=>trail.slice(1).map((b,i)=>{
  const a=trail[i],dx=b[0]-a[0],dz=b[1]-a[1];return [a[0],a[1],dx,dz,1/(dx*dx+dz*dz)];
}));
function trailDistance(x,z) {
  let best=1e5;
  for(const [ax,az,dx,dz,inv] of segments) {
    const fx=x-ax,fz=z-az,t=clamp((fx*dx+fz*dz)*inv,0,1);
    best=Math.min(best,(fx-t*dx)**2+(fz-t*dz)**2);
  }
  return Math.sqrt(best);
}
// Each ridge is a range of peaks at a different depth, not a vertical skybox.
const peaks=[
  [-189,-54,58,59,59],[-164,-158,90,57,61],[-137,-197,102,68,68],[-111,-180,57,36,39],
  [-72,-238,95,70,68],[-46,-245,60,31,41],[-5,-281,105,77,74],[18,-263,68,37,47],
  [74,-226,96,57,68],[109,-224,128,79,82],[149,-201,67,45,57],[209,-153,84,61,63],
  [224,-60,66,66,52],[226,28,42,54,57],[206,90,64,69,52],[-209,44,58,63,68],
  [-210,110,37,58,54],[-205,218,69,78,60],[-90,260,83,66,64],[1,313,89,70,90],[142,244,91,76,84],
  [-360,-214,150,117,111],[-274,-293,148,81,81],[-237,-341,101,86,102],[-170,-345,160,95,117],
  [-111,-398,175,114,125],[-61,-377,175,76,82],[36,-396,165,93,113],[93,-384,118,86,110],
  [168,-343,142,94,102],[258,-305,159,128,101],[333,-151,112,101,100],[355,27,104,103,106],
  [-367,19,155,130,117],[-377,139,105,127,104],[441,271,105,162,112],[247,408,121,114,129],
  [-45,459,123,163,100],[-277,377,112,115,128],[-460,-373,176,154,152],[-270,-515,188,145,151],
  [-28,-552,197,183,130],[265,-511,181,181,141],[455,-333,146,157,129]
];
function mountains(x,z) {
  const xx=x+(noise(x*.026+81,z*.025)-.5)*18+(noise(x*.078,z*.07)-.5)*5;
  const zz=z+(noise(x*.025,z*.028+32)-.5)*20;
  let tallest=0;
  for(const [cx,cz,h,rx,rz] of peaks) {
    const dx=(xx-cx)/rx,dz=(zz-cz)/rz,d2=dx*dx+dz*dz;
    if(d2>=1.35) continue;
    const cone=Math.max(0,1-Math.sqrt(d2)/1.16);
    const spine=Math.max(0,1-Math.abs(dx*.82+dz*.4)*1.22);
    tallest=Math.max(tallest,h*cone*(.76+.24*spine));
  }
  const edge=Math.max(Math.abs(x),Math.abs(z)),strata=noise(x*.043,z*.039+21);
  const ridge=(1-.12*smooth(157,231,edge))*tallest*(.34+.23*noise(x*.012+18,z*.014+35))*(1-.76*smooth(177,359,edge));
  const shelf=3.3*smooth(.26,.44,strata)+2.3*smooth(.55,.67,strata);
  return ridge+Math.min(1,tallest*.052)*(shelf+4.1*noise(x*.09+9,z*.078)-4.5);
}
export function heightAt(x,z) {
  const n=noise(x*.018+9,z*.018),n2=noise(x*.045,z*.047+7),n3=noise(x*.096+3,z*.099);
  let h=4.4+3.8*n+2.2*n2+n3;
  h+=9.8*bump(x,z,2,89,58,27)+10*bump(x,z,111,-56,67,60);
  h+=10*bump(x,z,-110,-139,62,62)+12*bump(x,z,-138,54,45,33);
  h+=19*bump(x,z,139,54,48,42)+16*bump(x,z,-124,-40,30,33);
  // An irregular basin gradually sinks below the water plane.
  const dx=(x-8+(n2-.5)*7)/57,dz=(z+13+(n-.5)*11)/72;
  const shore=Math.sqrt(dx*dx+dz*dz);
  h=mix(-7.7+(n2-.5)*2.3,h,smooth(.54,1.19,shore));
  h+=11.2*bump(x,z,2,-25,9,13)+10.2*bump(x,z,25,-44,8,12)+7.0*bump(x,z,-18,-51,8,7);
  h=coastalHeight(x,z,h,n2);
  const apron=Math.max(Math.abs(x)-118,-z-124,z-150);
  if(apron>0)h+=mountains(x,z)*smooth(0,42,apron);
  if(x> -125&&x<113&&z> -129&&z<100) {
    const dist=trailDistance(x,z);
    if(h<2.0 && dist<6) h=mix(h,2.0,1-smooth(2.5,6,dist));
  }
  for(const [cx,cz,level] of sites) {
    const ds=(x-cx)**2+(z-cz)**2;
    if(ds<39*39) h=mix(level+(n2-.5)*.12,h,smooth(23,39,Math.sqrt(ds)));
  }
  return h;
}
const colors=Object.fromEntries(Object.entries({
  grassA:0x739676, grassB:0xb3b980, shade:0x517e74, sand:0xe8d4af,
  path:0xd5bc91, waterbed:0x579e9a, gold:0xd2ad70, violet:0x827a9c,
  stone:0x7a9894, lightStone:0xadb8ad, alpine:0x738f9b, snow:0xe4f1f1
}).map(([k,v])=>[k,new T.Color(v)]));
function buildTerrain(low) {
  const ext=[-720,-610,-500,-420,-360,-312,-276,-250,-232,-220];
  const axis=[...ext];
  const step=low?3.5:2.5;
  for(let i=0,n=Math.ceil(432/step);i<=n;i++) axis.push(-216+i*432/n);
  axis.push(...ext.slice().reverse().map(n=>-n));
  // Preserve finer silhouettes on the skyline outside the playable square.
  const coords=[];
  axis.forEach((x,i)=>{
    if(i){const a=axis[i-1],count=Math.ceil((x-a)/(low?13:9));
      for(let j=1;j<count;j++) coords.push(mix(a,x,j/count));
    } coords.push(x);
  });
  const size=coords.length,points=[],indices=[],coastVertices=new Map();
  for(const z of coords)for(const x of coords)points.push(x,heightAt(x,z),z);
  const point=(i,j,u,v)=>{
    if(u%4===0&&v%4===0)return (j+v/4)*size+i+u/4;
    const key=(j*4+v)*(size*4+1)+i*4+u;
    if(coastVertices.has(key))return coastVertices.get(key);
    const x=mix(coords[i],coords[i+1],u/4),z=mix(coords[j],coords[j+1],v/4),index=points.length/3;
    points.push(x,heightAt(x,z),z);coastVertices.set(key,index);return index;
  };
  for(let j=0;j<size-1;j++)for(let i=0;i<size-1;i++){
    const x=coords[i],z=coords[j],count=x>0&&x<69&&z> -91&&z< -27?4:1;
    if(count===1){const a=j*size+i;indices.push(a,a+size,a+1,a+size,a+size+1,a+1);continue;}
    for(let v=0;v<count;v++)for(let u=0;u<count;u++){
      const a=point(i,j,u,v),b=point(i,j,u,v+1),c=point(i,j,u+1,v),d=point(i,j,u+1,v+1);indices.push(a,b,c,b,d,c);
    }
  }
  const positions=new Float32Array(points),values=new Float32Array(positions.length);
  const inds=positions.length/3>65535?new Uint32Array(indices):new Uint16Array(indices);
  const blends=new Float32Array(positions.length);
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.BufferAttribute(positions,3));geom.setIndex(new T.BufferAttribute(inds,1));
  geom.computeVertexNormals();const normal=geom.attributes.normal.array,c=new T.Color();
  for(let i=0;i<positions.length;i+=3) {
    const x=positions[i],h=positions[i+1],z=positions[i+2],rough=1-normal[i+1];
    const blot=noise(x*.038+31,z*.042),detail=noise(x*.14,z*.15+7);
    c.copy(colors.grassA).lerp(colors.grassB,clamp(blot*1.15+(detail-.5)*.30,0,1));
    c.lerp(colors.shade,smooth(.53,.95,noise(x*.062,z*.067))*.60);
    c.lerp(colors.gold,.74*bump(x,z,104,-56,72,62));
    c.lerp(colors.violet,.78*bump(x,z,-109,-115,54,51));
    c.lerp(colors.alpine,smooth(23,65,h)*.82);
    c.lerp(colors.stone,smooth(.06,.28,rough)*.78);
    c.lerp(colors.lightStone,smooth(.16,.52,rough)*(.24+.52*detail));
    c.lerp(colors.snow,smooth(70,111,h+(blot-.5)*22+(normal[i+1]-.65)*29));
    // Overlapping warm grassy shoulders and cooler folded rock faces separate the distant ridges.
    const headland=smooth(67,141,Math.abs(x)+Math.abs(z)*.32)*smooth(14,31,h);
    if(headland>.01){
      const stratum=.5+.5*Math.cos(h*.59+x*.12+2.4*noise(x*.046,z*.058));
      const cut=smooth(.21,.68,blot+.25*normal[i]-.25*normal[i+2]);
      const ridgePaint=colors.shade.clone().lerp(colors.grassB,smooth(.17,.78,detail*.41+blot*.50+.23*normal[i+1]));
      ridgePaint.lerp(new T.Color(0x627885),cut*.64);
      const exposure=smooth(.035,.23,rough)*(.41+.57*stratum);
      ridgePaint.lerp(new T.Color(0xb9b5a0),exposure*.81);
      ridgePaint.lerp(new T.Color(0x667c82),smooth(.64,.87,detail)*.69);
      c.lerp(ridgePaint,headland*.94);
    }
    if(h<2.1){c.lerp(colors.sand,1-smooth(-.5,2.1,h));c.lerp(colors.waterbed,1-smooth(-3,-.1,h));}
    if(x> -124&&x<115&&z> -128&&z<101){
      const width=1.24+detail*.72;
      c.lerp(colors.path,(1-smooth(width,width+1.9,trailDistance(x,z)))*.83);
    }
    if(x>1&&x<69&&z< -31&&z> -91&&h>-.3){
      const slope=smooth(.035,.27,rough),strata=h*.28+1.13*noise(x*.12,z*.09)+.74*Math.sin(x*.21+z*.10);
      const seam=strata-Math.floor(strata), block=noise(x*.31+5,z*.25);
      const stoneColor=new T.Color(0x688191).lerp(new T.Color(0xa1b8ab),detail*.61+block*.28);
      stoneColor.lerp(new T.Color(0x687983),.40*(1-smooth(.06,.29,seam)));
      stoneColor.lerp(new T.Color(0xcabaa3),smooth(.68,.90,seam)*.48);
      c.lerp(stoneColor,slope*.97);
      const moss=(1-slope)*smooth(.32,.71,block)*smooth(2,16,h);
      c.lerp(new T.Color(0x759a65),moss*.73);
    }
    const path=(x> -125&&x<115&&z> -129&&z<102)?1-smooth(.8,2.95,trailDistance(x,z)):0;
    const shore=1-smooth(-.3,2,h);
    const cliff=smooth(.055,.23,rough)*.94+smooth(26,65,h)*.43;
    blends.set([Math.max(path,shore),Math.min(1,cliff),smooth(.40,.75,blot)*.85],i);
    values.set([c.r,c.g,c.b],i);
  }
  geom.setAttribute('biome',new T.BufferAttribute(blends,3));
  geom.setAttribute('color',new T.BufferAttribute(values,3));
  return geom;
}
function groundMaterial(texture) {
  texture.flipY=false;texture.anisotropy=4;
  const mat=new T.MeshLambertMaterial({vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.meadowAtlas={value:texture};
    shader.vertexShader='attribute vec3 biome; varying vec3 vBiome; varying vec3 vTerrain;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvTerrain=position;vBiome=biome;');
    shader.fragmentShader=`varying vec3 vTerrain; varying vec3 vBiome; uniform sampler2D meadowAtlas;
      vec3 tile(vec2 p,vec2 cell){return texture2D(meadowAtlas,cell*.5+(.014+.972*fract(p))*.5).rgb;}
      vec3 terrainDetail(vec2 p){
        vec3 grass=tile(p*.30,vec2(0.))/vec3(.43,.53,.265);
        vec3 bloom=tile(p*.265+.31,vec2(1.))/vec3(.50,.58,.32);
        vec3 rock=tile(p*.18+vTerrain.y*.09,vec2(1.,0.))/vec3(.49,.51,.44);
        vec3 dirt=tile(p*.255+.17,vec2(0.,1.))/vec3(.64,.51,.35);
        vec3 paint=mix(grass,bloom,vBiome.z);
        return clamp(mix(mix(paint,rock,vBiome.y),dirt,vBiome.x),.34,2.3);
      }\n`+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        vec3 brush=terrainDetail(vTerrain.xz);
        float nearPaint=1.-smoothstep(25.,108.,distance(cameraPosition,vTerrain));
        diffuseColor.rgb*=mix(vec3(1.),brush*brush,.47*nearPaint);
        float shade=sin(vTerrain.x*.037+sin(vTerrain.z*.052)*1.3)*sin(vTerrain.z*.025+vTerrain.x*.012);
        diffuseColor.rgb*=mix(vec3(.80,.88,.96),vec3(1.07,1.045,1.00),smoothstep(-.61,.45,shade));`);
  };
  return {mat,texture};
}
function addSky(group,skyTexture) {
  skyTexture.colorSpace=T.SRGBColorSpace;
  const mat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,depthTest:false,
    uniforms:{clouds:{value:skyTexture},time:{value:0},regionLight:{value:new T.Vector2()}},
    vertexShader:`varying vec3 ray; void main(){
      ray=position; vec3 rot=mat3(viewMatrix)*position;
      vec4 p=projectionMatrix*vec4(rot,1.0);gl_Position=p.xyww;
    }`,
    fragmentShader:`varying vec3 ray;uniform sampler2D clouds; uniform float time; uniform vec2 regionLight;
      void main(){
        vec3 d=normalize(ray);
        float u=1.-abs(fract(atan(d.x,-d.z)/6.2831853+.30)*2.-1.);
        float elev=asin(clamp(d.y,-1.,1.));
        float v=clamp((elev+.181)/.610,.003,.997);
        vec3 sky=texture2D(clouds,vec2(u,v)).rgb;
        sky=mix(sky,vec3(.223,.429,.638),smoothstep(.82,1.,v));
        vec3 horizon=vec3(.54,.76,.82);
        sky=mix(horizon,sky,smoothstep(-.17,-.03,elev));
        sky=mix(sky,vec3(.22,.48,.69),smoothstep(.408,.908,elev)*.55);
        // Keep the value structure of the painted panorama under sunset and starlight.
        sky=mix(sky,sky*vec3(1.30,.76,.54)+vec3(.10,.030,.010),regionLight.x);
        sky=mix(sky,sky*vec3(.36,.24,.53)+vec3(.035,.015,.065),regionLight.y);
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const dome=new T.Mesh(new T.SphereGeometry(1,46,22),mat);
  dome.renderOrder=-9999;dome.frustumCulled=false;group.add(dome);
  return {uniforms:mat.uniforms,texture:skyTexture};
}
function addLake(group,low) {
  const geom=new T.PlaneGeometry(158,182,low?48:70,low?53:82);
  geom.rotateX(-Math.PI/2); geom.translate(6,.015,-13);
  const pos=geom.getAttribute('position'),depth=new Float32Array(pos.count);
  for(let i=0;i<pos.count;i++) depth[i]=WATER_Y-heightAt(pos.getX(i),pos.getZ(i));
  geom.setAttribute('depthBelow',new T.BufferAttribute(depth,1));
  const mat=new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{time:{value:0},reflectionMap:{value:null},reflectionView:{value:new T.Matrix4()},useMirror:{value:0}},
    vertexShader:`attribute float depthBelow;varying float dep;varying vec3 w; varying vec4 reflected; uniform mat4 reflectionView; uniform float time;
      void main(){dep=depthBelow;w=position;
        w.y+=.018*sin(position.x*.57+position.z*.48+time*1.1)+.014*cos(position.z*.37+time*.63);
        reflected=reflectionView*vec4(w,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(w,1.);
      }`,
    fragmentShader:`varying float dep; varying vec3 w; varying vec4 reflected; uniform sampler2D reflectionMap; uniform float useMirror;uniform float time;
      float hsh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noiseW(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hsh(i),hsh(i+vec2(1,0)),f.x),mix(hsh(i+vec2(0,1)),hsh(i+1.),f.x),f.y);}
      void main(){
        if(dep<-.24)discard;
        vec2 p=w.xz; vec3 viewD=normalize(cameraPosition-w);
        float fres=pow(1.-max(viewD.y,0.),3.);
        float wiggle=noiseW(vec2(p.x*.4,p.y*.27)+time*.08);
        float ripple=sin(p.y*3.8+p.x*.34+sin(p.x*.40+time*.59)*.99+time*1.32+wiggle*2.);
        float detail=noiseW(p*vec2(.44,2.6)+vec2(time*.13,0.));
        float glint=smoothstep(.90,.992,ripple)*smoothstep(.53,.87,detail);
        float foam=(1.-smoothstep(.04,.36,abs(dep-.10+wiggle*.13)))*.67;
        float second=(1.-smoothstep(.035,.12,abs(dep-.60+.15*wiggle)))*.36;
        vec3 col=mix(vec3(.085,.66,.58),vec3(.016,.29,.37),smoothstep(.65,6.5,dep));
        col=mix(col,vec3(.19,.57,.68),fres*.70);
        vec2 uv=reflected.xy/max(reflected.w,.001)*.5+.5;
        uv+=vec2(wiggle-.5,ripple*.28)*(.003+.006*fres);
        vec3 reflection=texture2D(reflectionMap,clamp(uv,.002,.998)).rgb;
        col=mix(col,reflection,clamp(.19+fres*.72,.0,.80)*useMirror);
        float shaft=pow(max(0.,dot(normalize(vec3(-.50,.68,-.52))+viewD,vec3(.0,1.,.0))*.50),12.);
        col+=vec3(.30,.39,.34)*(glint*(.78+shaft)+ripple*.019);
        col=mix(col,vec3(.78,.97,.89),clamp(foam+second,0.,.84));
        gl_FragColor=vec4(col,mix(.55,.935,smoothstep(-.1,2.5,dep)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const mesh=new T.Mesh(geom,mat);mesh.renderOrder=2;group.add(mesh);return mesh;
}
let randomState=1234567;
function rng(){randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296;}
function between(a,b){return mix(a,b,rng());}
function addScenery(group,low,obstacles,foliage) {
  randomState=7368719;
  const tmp=new T.Object3D(), treeTypes=new Map(), contact=[], plants=[], rocks=[];
  const canopyMat=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  function transform(x,y,z,sx,sy,sz,angle,tilt=0){
    tmp.position.set(x,y,z);tmp.rotation.set(0,angle,tilt,'YXZ');tmp.scale.set(sx,sy,sz);tmp.updateMatrix();return tmp.matrix.clone();
  }
  function tree(x,z,scale,pine=false){
    const y=heightAt(x,z),kind=pine?'fir':x>55&&z< -23?'gold':x<-77&&z< -67?'lilac':rng()<.26?'birch':'alder';
    const variant=rng()<.55?0:1,key=kind+variant;
    if(!treeTypes.has(key))treeTypes.set(key,{kind,variant,items:[]});
    treeTypes.get(key).items.push({x,z,matrix:transform(x,y,z,scale,scale,scale,between(0,6.28),between(-.035,.035))});
    obstacles.push({x,z,r:.41*scale,y,height:8*scale});contact.push([x,y,z,2.65*scale]);
  }
  [[-13,79,1.13],[14,82,1.08],[-21,65,.93],[21,64,.99],[-29,75,1.21],[-18,99,1.09],[24,96,1.15],[-13,57,.62],[41,44,.68],[2,-25,.52],[25,-44,.72]].forEach(([x,z,s])=>tree(x,z,s));
  const nearClear=(x,z,r)=>sites.some(([cx,cz])=>(x-cx)**2+(z-cz)**2<r*r);
  const glades=[[-82,-59],[-133,-93],[-149,-19],[-167,-129],[-121,-63],[115,-97],[139,-85],[141,-32],[132,-123],[-139,-139],[-154,-146],[-122,-155],[123,-158],[138,-162]];
  for(const [cx,cz] of glades)for(let j=0;j<13;j++){
    const x=cx+between(-8,8),z=cz+between(-8,8);
    if(!nearClear(x,z,30)&&trailDistance(x,z)>5)tree(x,z,between(.49,.91),j%5!==0);
  }
  for(const [x,z,scale,pine] of [[22,-55,.64,false],[18,-58,.46,true],[26,-61,.74,false],
    [35,-56,.54,true],[37,-58,.60,false],[39,-60,.44,true],[12,-40,.36,false],[47,-59,.58,false],[49,-61,.40,true],[48,-64,.66,true]])tree(x,z,scale,pine);
  const total=low?340:525;
  for(let k=0,count=0;k<total*8&&count<total;k++){
    const x=between(-263,265),z=between(-261,246),y=heightAt(x,z);
    if(y<2.2||y>57||nearClear(x,z,26)||trailDistance(x,z)<4.0||(z>40&&z<106&&Math.abs(x)<32))continue;
    if(noise(x*.025+8,z*.029)<.40&&rng()<.84)continue;
    tree(x,z,between(.60,1.30),y>24||noise(x*.017,z*.020+6)>.68);count++;
  }
  for(let i=0;i<(low?260:390);i++){
    const x=between(-211,211),z=between(-211,210),y=heightAt(x,z);
    if(y<-.7||y>58||nearClear(x,z,23)||trailDistance(x,z)<2.5||Math.hypot(x,z-86)<6)continue;
    const size=between(.40,1.95);
    for(let j=0;j<3;j++){const xx=x+between(-1,1)*size,zz=z+between(-1,1)*size,r=size*(1-j*.23),by=heightAt(xx,zz);
      rocks.push(transform(xx,by+.22*r,zz,r*1.5,r*1.35,r,between(0,6.28),between(-.11,.11)));
      if(r>.9)obstacles.push({x:xx,z:zz,r:r*.98,y:by,height:r*.88});
    }
  }
  const flowerBeds=[[-5,83],[5,81],[-8,73],[9,70],[-22,58],[-53,39],[35,58],[55,19],[93,-27],[-116,-88]];
  for(const [cx,cz] of flowerBeds)for(let j=0;j<(low?13:24);j++){
    const x=cx+between(-4.2,4.2),z=cz+between(-3,3),y=heightAt(x,z),s=between(.46,1.10);
    if(y>.4&&trailDistance(x,z)>1.3)plants.push(transform(x,y-.04,z,s,s,s,between(0,6.28)));
  }
  function batch(geometry,items,material=canopyMat){
    const mesh=new T.InstancedMesh(geometry,material,items.length);
    items.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));mesh.computeBoundingSphere();mesh.castShadow=true;mesh.receiveShadow=true;group.add(mesh);return mesh;
  }
  batch(mossyStone(),rocks);batch(flowerSpire(),plants);
  const groves=[], leaves=new T.MeshLambertMaterial({map:foliage,alphaTest:.39,side:T.DoubleSide,vertexColors:true});leaves.userData.foliage=true;
  for(const {kind,variant,items} of treeTypes.values()){
    const near=batch(groveGeometry(kind,variant,true),items.map(t=>t.matrix));
    const far=batch(groveGeometry(kind,variant,false),items.map(t=>t.matrix));
    const boughG=leafSprays(near.geometry,kind,variant,true),bough=batch(boughG,items.map(t=>t.matrix),leaves);
    const farBough=batch(leafSprays(far.geometry,kind,variant,false),items.map(t=>t.matrix),leaves);
    bough.castShadow=farBough.castShadow=far.castShadow=false;
    groves.push({near,far,bough,farBough,items});
  }
  let priorX=Infinity,priorZ=Infinity;
  function updateTrees(x,z){
    if((x-priorX)**2+(z-priorZ)**2<49)return;
    priorX=x;priorZ=z;const detailRadius=low?39:61;
    for(const {near,far,bough,farBough,items} of groves){
      let n=0,f=0,mid=0;
      for(const item of items){
        const d2=(item.x-x)**2+(item.z-z)**2;
        if(d2<detailRadius**2){near.setMatrixAt(n,item.matrix);bough.setMatrixAt(n++,item.matrix)}
        else{far.setMatrixAt(f++,item.matrix);if(d2<158**2)farBough.setMatrixAt(mid++,item.matrix)}
      }
      near.count=n;far.count=f;near.instanceMatrix.needsUpdate=far.instanceMatrix.needsUpdate=true;
      bough.count=n;farBough.count=mid;bough.instanceMatrix.needsUpdate=farBough.instanceMatrix.needsUpdate=true;
      near.visible=bough.visible=n>0;far.visible=f>0;farBough.visible=mid>0;
    }
  }
  // Soft contact under each crown grounds the trees even with mobile shadows disabled.
  const shadeGeometry=new T.PlaneGeometry(1,1);shadeGeometry.rotateX(-Math.PI/2);
  const shadeMat=new T.ShaderMaterial({transparent:true,depthWrite:false,
    vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st;void main(){float r=length(st-.5)*2.;gl_FragColor=vec4(.045,.115,.084,(1.-smoothstep(.16,1.,r))*.25);}`});
  const shade=new T.InstancedMesh(shadeGeometry,shadeMat,contact.length);
  contact.forEach(([x,y,z,r],i)=>{
    tmp.position.set(x,y+.08,z);
    const n=new T.Vector3(heightAt(x-1,z)-heightAt(x+1,z),2,heightAt(x,z-1)-heightAt(x,z+1)).normalize();
    tmp.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),n);
    tmp.scale.set(r*2.6,1,r*2.2);tmp.updateMatrix();shade.setMatrixAt(i,tmp.matrix);
  });
  shade.renderOrder=1;shade.computeBoundingSphere();group.add(shade);
  return {updateTrees,contact};
}
function plantGeometry(flowers) {
  const pos=[],layers=[],uv=[],geo=new T.InstancedBufferGeometry();
  const left=flowers?.507:.008,right=flowers?.993:.494,h=flowers?.51:.40,r=flowers?.34:.43;
  for(const angle of [0,1.65]){
    const x=Math.cos(angle)*r,z=Math.sin(angle)*r;
    for(const [side,top] of [[-1,0],[1,0],[-1,1],[-1,1],[1,0],[1,1]]){
      pos.push(side*x,top*h-.012,side*z+top*.09);
      uv.push(side<0?left:right,top?.504:.964);layers.push(top);
    }
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('layer',new T.Float32BufferAttribute(layers,1));
  const g=geo;
  return g;
}
function addGroundCover(group,low,foliage) {
  const cells=low?7:9,perCell=low?68:115,cellSize=11;
  const uniforms={leafAtlas:{value:foliage},clock:{value:0},fadeFar:{value:cellSize*(cells/2-.36)}};
  const mat=new T.ShaderMaterial({side:T.DoubleSide,uniforms,
    vertexShader:`attribute vec4 anchor;attribute vec2 variation;attribute float layer;
      uniform float clock;uniform float fadeFar; varying vec3 tint; varying float fogD; varying vec2 leafUV;
      void main(){
        leafUV=uv;float an=variation.x,cs=cos(an),sn=sin(an);
        vec3 p=position*anchor.w; p.xz=mat2(cs,-sn,sn,cs)*p.xz;
        p.x+=p.y*p.y*(.21*sin(clock*1.42+anchor.x*.26+anchor.z*.13)+.10*sin(clock*2.11+anchor.z*.55));
        float ds=distance(cameraPosition.xz,anchor.xz);
        p.y*=1.-smoothstep(fadeFar-10.,fadeFar,ds);
        vec3 w=anchor.xyz+p; vec3 lowCol=vec3(.070,.209,.099),topCol=vec3(.34,.55,.14);
        float hue=fract(variation.y*4.73);
        topCol=mix(topCol,vec3(.21,.47,.20),hue);if(anchor.x>55.&&anchor.z< -25.)topCol=mix(topCol,vec3(.66,.49,.14),.52);
        tint=mix(lowCol,topCol,min(1.,layer))*(.89+.22*hue);
        if(layer>1.05){
          vec3 petal=variation.y<.35?vec3(.37,.59,1.):variation.y<.72?vec3(.97,.94,.69):variation.y<.88?vec3(.64,.49,.90):vec3(.98,.69,.34);
          tint=mix(petal*.70,petal,smoothstep(1.18,1.98,layer));
          if(layer>2.5)tint=vec3(.98,.68,.14);
        }
        vec4 mv=viewMatrix*vec4(w,1.);fogD=-mv.z;gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`varying vec3 tint;varying float fogD; varying vec2 leafUV; uniform sampler2D leafAtlas;
      void main(){
        vec4 leaf=texture2D(leafAtlas,leafUV);if(leaf.a<.38)discard;
        gl_FragColor=vec4(mix(leaf.rgb*(.75+tint*.38),vec3(.45,.63,.64),smoothstep(45.,115.,fogD)*.38),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});mat.userData.foliage=true;
  function meshFor(isFlower,count) {
    const geom=plantGeometry(isFlower);
    const o=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
    const v=new T.InstancedBufferAttribute(new Float32Array(count*2),2).setUsage(T.DynamicDrawUsage);
    geom.setAttribute('anchor',o);geom.setAttribute('variation',v);geom.instanceCount=count;
    const mesh=new T.Mesh(geom,mat);mesh.frustumCulled=false;group.add(mesh);
    return {o,v};
  }
  const g=meshFor(false,cells*cells*perCell),flowerCount=low?6:11,f=meshFor(true,cells*cells*flowerCount);
  const slotKey=new Array(cells*cells);
  const mod=(v,n)=>((v%n)+n)%n;
  function write(type,slot,cx,cz,amount,flower) {
    for(let j=0;j<amount;j++){
      const n=j+(flower?376:129),k=slot*amount+j;
      const x=(cx+hash(cx*913+n*31,cz))*cellSize,z=(cz+hash(cx,cz*731+n*43))*cellSize;
      const h=heightAt(x,z);
      const p=trailDistance(x,z),patch=noise(x*.108+87,z*.104);
      const visible=h>.55&&h<60&&p>1.1+hash(n,38)*.85&&(!flower||patch>.44);
      const s=visible?(flower?.57:.40)+hash(n+cx,cz+22)*(flower?.40:.52):0;
      type.o.setXYZW(k,x,h-.055,z,s);
      type.v.setXY(k,hash(cx+n*9,cz)*6.283,flower?noise(x*.19,z*.20):hash(cx,cz+n*8));
    }
  }
  let lastCx=Infinity,lastCz=Infinity;
  function update(time,x,z) {
    uniforms.clock.value=time;
    const cx=Math.floor(x/cellSize),cz=Math.floor(z/cellSize);
    if(lastCx===cx&&lastCz===cz) return;
    const half=Math.floor(cells/2);
    for(let j=cz-half;j<=cz+half;j++)for(let i=cx-half;i<=cx+half;i++){
      const slot=mod(j,cells)*cells+mod(i,cells),key=i+','+j;
      if(slotKey[slot]===key)continue;
      write(g,slot,i,j,perCell,false);write(f,slot,i,j,flowerCount,true);slotKey[slot]=key;
    }
    for(const a of [g.o,g.v,f.o,f.v])a.needsUpdate=true;
    lastCx=cx;lastCz=cz;
  }
  return {update};
}
function addBirds(group) {
  const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute([0,0,.3,-.48,.18,0,-1.1,.05,.28,0,0,.3,1.1,.05,.28,.48,.18,0],3));
  const mat=new T.MeshBasicMaterial({color:0x738d91,side:T.DoubleSide,fog:true});
  const count=12,flock=new T.InstancedMesh(geom,mat,count);flock.frustumCulled=false;group.add(flock);
  const d=new T.Object3D();
  return time=>{
    for(let i=0;i<count;i++){
      const t=time*.040+i*.10;
      d.position.set(-28+Math.cos(t)*31+(i%3)*2.4,31+i*.48+Math.sin(t*2+i)*.55,-39+Math.sin(t)*17+Math.floor(i/3)*2.2);
      d.rotation.set(0,-t+.4,Math.cos(t)*.14);d.scale.set(.72,.49+Math.sin(time*3.6+i)*.48,.75);
      d.updateMatrix();flock.setMatrixAt(i,d.matrix);
    }flock.instanceMatrix.needsUpdate=true;
  };
}
export function loadLandscapeTextures() {
  const loader=new T.TextureLoader();
  return Promise.all(['vale-sky.webp','meadow-atlas.webp','foliage-atlas.webp'].map(name=>
    loader.loadAsync(new URL(name,import.meta.url).href)));
}

export function createLandscape(scene,lowFX,gpu,[skyTexture,groundTexture,foliage]) {
  const root=new T.Group();root.name='CloudmereLandscape';scene.add(root);
  const priorFog=scene.fog,priorBackground=scene.background;
  scene.background=new T.Color(0xabe2e8);scene.fog=new T.FogExp2(0xc4ced4,.0042);
  const hemi=new T.HemisphereLight(0xe3ebef,0xafad9b,1.12);
  const sun=new T.DirectionalLight(0xffdcac,2.12);sun.position.set(-36,54,-30);
  sun.castShadow=gpu;sun.shadow.mapSize.set(1536,1536);Object.assign(sun.shadow.camera,{left:-27,right:27,top:27,bottom:-27,near:1,far:135});sun.shadow.camera.updateProjectionMatrix();sun.shadow.normalBias=.035;sun.shadow.bias=-.00025;root.add(sun.target);
  root.add(hemi,sun);
  const sky=addSky(root,skyTexture),ground=groundMaterial(groundTexture),terrain=new T.Mesh(buildTerrain(lowFX),ground.mat);
  terrain.name='valleyTerrain';terrain.receiveShadow=true;root.add(terrain);
  const lakeMesh=addLake(root,lowFX),lake=lakeMesh.material.uniforms,obstacles=[];
  foliage.colorSpace=T.SRGBColorSpace;foliage.flipY=false;foliage.anisotropy=4;
  const trees=addScenery(root,lowFX,obstacles,foliage),sanctuary=addTideSanctuary(root,heightAt,obstacles,lowFX);
  const whales=addSkyWhales(root),coast=addSingingCoast(root,heightAt,obstacles);
  const lightRegion=regionLight(scene,root,sky.uniforms,hemi,sun,sites[1],sites[2]);
  const mirror=gpu?createLakeMirror(scene,lakeMesh):null;
  // Low-frequency crown shadows anchor the vegetation in both renderers.
  const grid=new Map(),cell=16;
  for(const tree of trees.contact){
    const [x,,z,r]=tree,cx=Math.floor((x+1.5)/cell),cz=Math.floor((z+1.1)/cell);
    for(let j=cz-1;j<=cz+1;j++)for(let i=cx-1;i<=cx+1;i++){
      const key=i+','+j;if(!grid.has(key))grid.set(key,[]);grid.get(key).push([x+1.5,z+1.1,r]);
    }
  }
  const pos=terrain.geometry.attributes.position,col=terrain.geometry.attributes.color;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i),near=grid.get(Math.floor(x/cell)+','+Math.floor(z/cell));
    let occ=0;if(near)for(const [cx,cz,r] of near){const d=((x-cx)/1.22)**2+((z-cz)/.92)**2;occ=Math.max(occ,1-smooth(r*r*.09,r*r*3.8,d))}
    const lightPatch=noise(x*.046+9,z*.041)*.12+.92;
    col.setXYZ(i,col.getX(i)*(1-occ*.52)*lightPatch,col.getY(i)*(1-occ*.38)*lightPatch,col.getZ(i)*(1-occ*.22)*lightPatch);
  }
  plantCoast(root,heightAt,obstacles);
  const mill=valleyDetails(root,heightAt,obstacles);
  const cover=addGroundCover(root,lowFX,foliage),birds=addBirds(root);cover.update(0,0,86);trees.updateTrees(0,86);birds(0);
  return {obstacles,mirror,
    update(time,playerX,playerZ){lightRegion(playerX,playerZ);sky.uniforms.time.value=time;lake.time.value=time;cover.update(time,playerX,playerZ);birds(time);mill(time);sanctuary(time);whales(time);coast(time);trees.updateTrees(playerX,playerZ);
      const x=Math.round(playerX),z=Math.round(playerZ),y=heightAt(x,z);sun.target.position.set(x,y,z);sun.position.set(x-36,y+54,z-30);},
    dispose(){
      scene.remove(root);scene.fog=priorFog;scene.background=priorBackground;
      const geometries=new Set(),materials=new Set();
      root.traverse(o=>{if(o.geometry)geometries.add(o.geometry);if(o.material)materials.add(o.material);if(o.isInstancedMesh)o.dispose();});
      geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());ground.texture.dispose();foliage.dispose();sky.texture.dispose();mirror?.dispose();
    }
  };
}
