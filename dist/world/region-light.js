import * as T from './three.module.min.js';

function starCanopy(group){
 // Small octahedra remain three-dimensional as the camera moves under the night sky.
 const vertex=[],tint=[],index=[];
 let seed=97129;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 const swatches=[0xf7eee5,0xb5dbff,0xf3d9fc].map(c=>new T.Color(c));
 for(let i=0;i<194;i++){
  const a=rand()*Math.PI*2, elevation=.15+rand()*.82, h=155+rand()*65;
  const radial=h*Math.cos(elevation),x=radial*Math.cos(a),z=radial*Math.sin(a),y=h*Math.sin(elevation);
  const radius=.11+.45*rand()**3,base=vertex.length/3,c=swatches[i%3];
  vertex.push(x,y+radius*1.4,z, x+radius,y,z, x,y,z+radius, x-radius,y,z, x,y,z-radius, x,y-radius*1.4,z);
  for(let j=0;j<6;j++)tint.push(c.r,c.g,c.b);
  for(let j=0;j<4;j++){const k=base+1+j,next=base+1+(j+1)%4;index.push(base,k,next,base+5,next,k);}
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(vertex,3));
 geometry.setAttribute('color',new T.Float32BufferAttribute(tint,3));geometry.setIndex(index);
 const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false,fog:false});
 const mesh=new T.Mesh(geometry,mat);mesh.visible=false;mesh.renderOrder=1;group.add(mesh);return mesh;
}

export function regionLight(scene,group,sky,hemi,sun,amberSite,amethystSite){
 const stars=starCanopy(group);
 const fogDay=scene.fog.color.clone(),fogSun=new T.Color(0xe9bb99),fogNight=new T.Color(0x938cb6);
 const day=sun.color.clone(),sundown=new T.Color(0xffc28b),twilight=new T.Color(0xcecbff);
 const ambient=hemi.color.clone(),peach=new T.Color(0xffddd0),mauve=new T.Color(0xa9afe6);
 const mix=sky.regionLight.value;
 scene.userData.regionLight=mix;
 let lastX=Infinity,lastZ=Infinity;
 const influence=(x,z,c)=>1-T.MathUtils.smoothstep(Math.hypot(x-c[0],z-c[1]),20,106);
 return (x,z)=>{
  if(Math.abs(x-lastX)+Math.abs(z-lastZ)<.32)return;
  lastX=x;lastZ=z;
  const amber=influence(x,z,amberSite),violet=influence(x,z,amethystSite);
  mix.set(amber,violet);
  scene.fog.color.copy(fogDay).lerp(fogSun,amber).lerp(fogNight,violet);
  hemi.color.copy(ambient).lerp(peach,amber*.68).lerp(mauve,violet*.89);
  sun.color.copy(day).lerp(sundown,amber).lerp(twilight,violet);
  sun.intensity=2.12-.36*amber-.73*violet;
  stars.visible=violet>.20;stars.material.opacity=(violet-.20)*.98;
  stars.position.set(x,6,z);
 };
}
