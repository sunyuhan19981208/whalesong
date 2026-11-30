import * as T from './three.module.min.js';

// Both rendering paths consume the same scene graph, depth-tested triangles and camera.
export async function createSoftwareRenderer(canvas, {studio = false} = {}) {
  const response=await fetch(new URL('./raster.wasm',import.meta.url));
  if(!response.ok)throw new Error('无法载入三维渲染器');
  const {instance}=await WebAssembly.instantiate(await response.arrayBuffer());
  const core=instance.exports,memory=core.memory,ctx=canvas.getContext('2d',{alpha:true});
  if(!ctx)throw new Error('无法创建画布');
  const geometries=new WeakMap(),free=[],sky=new URL('./vale-sky.webp',import.meta.url).href;
  let next=Number(core.__heap_base.value),buffer,params,image,ratio=1,w=1,h=1;
  const paramPtr=core.param_ptr(),pixels=core.color_ptr();
  const projection=new T.Matrix4(),world=new T.Matrix4(),clip=new T.Matrix4();
  const frustum=new T.Frustum(),bounds=new T.Sphere();
  const opaque=[],water=[],translucent=[];
  if (!studio) {
    canvas.style.backgroundImage='url("'+sky+'")';
    canvas.style.backgroundColor='#378acb';
    canvas.style.backgroundRepeat='repeat-x';
  }
  function views(){
    if(buffer===memory.buffer)return;
    buffer=memory.buffer;params=new Float32Array(buffer,paramPtr,48);
    image=new ImageData(new Uint8ClampedArray(buffer,pixels,w*h*4),w,h);
  }
  function allocate(array,blocks){
    if(!array||!array.length)return 0;
    const bytes=(array.byteLength+15)&~15,slot=free.findIndex(s=>s.bytes>=bytes);
    let pointer;
    if(slot>=0){const part=free[slot];pointer=part.pointer;part.pointer+=bytes;part.bytes-=bytes;if(!part.bytes)free.splice(slot,1)}
    else{pointer=next;next+=bytes;if(next>memory.buffer.byteLength)memory.grow(Math.ceil((next-memory.buffer.byteLength)/65536))}
    views();new Uint8Array(buffer,pointer,array.byteLength).set(new Uint8Array(array.buffer,array.byteOffset,array.byteLength));
    blocks.push({pointer,bytes});return pointer;
  }
  function attribute(a,n){
    if(!a)return null;
    if(!a.isInterleavedBufferAttribute&&!a.normalized&&a.itemSize===n&&a.array instanceof Float32Array)return a.array;
    const out=new Float32Array(a.count*n);
    for(let i=0;i<a.count;i++){out[i*n]=a.getX(i);if(n>1)out[i*n+1]=a.getY(i);if(n>2)out[i*n+2]=a.getZ(i);if(n>3)out[i*n+3]=a.getW(i)}
    return out;
  }
  function upload(g){
    let rec=geometries.get(g);if(rec)return rec;
    const a=g.attributes,blocks=[],ia=g.index?Uint32Array.from(g.index.array):null;
    rec={pos:allocate(attribute(a.position,3),blocks),normal:allocate(attribute(a.normal,3),blocks),
      color:allocate(attribute(a.color,3),blocks),uv:allocate(attribute(a.uv,2),blocks),
      biome:allocate(attribute(a.biome,3),blocks),depth:allocate(attribute(a.depthBelow,1),blocks),index:allocate(ia,blocks),
      n:a.position.count,count:ia?ia.length:a.position.count,plants:[]};
    if(a.skinIndex&&a.skinWeight){
      rec.joints=allocate(Uint16Array.from(attribute(a.skinIndex,4)),blocks);
      rec.weights=allocate(attribute(a.skinWeight,4),blocks);
    }
    // Character batches carry normalized UV + blend. Most joints have no painted faces.
    if(a.atelier && a.atelier.array.some((value,i)=>i%3===2 && value>0)){
      rec.atelier=allocate(attribute(a.atelier,3),blocks);
    }
    if(a.layer&&!a.uv){
      for(const petal of [[.39,.60,.99],[.96,.94,.67],[.65,.44,.93],[.96,.68,.29]]){
        const colors=new Float32Array(rec.n*3);
        for(let i=0;i<rec.n;i++){
          const t=a.layer.getX(i),c=t>2.5?[.98,.68,.14]:t>1.05?petal:[.07+.21*t,.21+.30*t,.09+.055*t];
          colors.set(c,i*3);
        }
        rec.plants.push(allocate(colors,blocks));
      }
    }
    geometries.set(g,rec);
    g.addEventListener('dispose',()=>{free.push(...blocks);geometries.delete(g)});
    return rec;
  }
  function draw(r,mat,m,color,kind,alpha,clock,override){
    clip.multiplyMatrices(projection,m);params.set(clip.elements,0);params.set(m.elements,16);
    const base=mat.color;
    params[32]=kind===3?.030:(base?.r??1)*(color?.[0]??1);
    params[33]=kind===3?.073:(base?.g??1)*(color?.[1]??1);
    params[34]=kind===3?.054:(base?.b??1)*(color?.[2]??1);
    params[35]=mat.isMeshBasicMaterial||mat.isShaderMaterial?1:0;
    const v=m.elements;
    params[36]=1/Math.max(.000001,v[0]*v[0]+v[1]*v[1]+v[2]*v[2]);
    params[37]=1/Math.max(.000001,v[4]*v[4]+v[5]*v[5]+v[6]*v[6]);
    params[38]=1/Math.max(.000001,v[8]*v[8]+v[9]*v[9]+v[10]*v[10]);
    core.draw(r.pos,r.normal,override??r.color,kind===1?r.biome:kind===6?(r.atelier||0):r.uv,r.depth,r.index,r.n,r.count,kind,alpha,clock);
  }
  const palettes=new WeakMap(),texturePixels=new WeakMap(),bone=new T.Matrix4();
  function bindSkin(o,rec){
    const skeleton=o.skeleton;
    if(!rec.joints||!skeleton?.bones.length)return;
    let palette=palettes.get(o);
    if(!palette){
      const blocks=[];
      palette=allocate(new Float32Array(skeleton.bones.length*16),blocks);
      palettes.set(o,palette);
      o.geometry.addEventListener('dispose',()=>{free.push(...blocks);palettes.delete(o)});
    }
    const matrices=new Float32Array(memory.buffer,palette,skeleton.bones.length*16);
    for(let j=0;j<skeleton.bones.length;j++){
      bone.multiplyMatrices(skeleton.bones[j].matrixWorld,skeleton.boneInverses[j]);
      bone.premultiply(o.bindMatrixInverse).multiply(o.bindMatrix);
      bone.toArray(matrices,j*16);
    }
    core.avatar_skin(rec.joints,rec.weights,palette,skeleton.bones.length);
  }
  function wrapMode(value){return value===T.RepeatWrapping?1:value===T.MirroredRepeatWrapping?2:0}
  function bindTexture(mat){
    const map=mat.map,source=map?.image;
    if(!source?.width||!source.height)return false;
    let entry=texturePixels.get(map);
    if(!entry){
      // Imported avatars often carry multiple 4K textures. Bound their CPU copies
      // to the useful on-screen resolution and retain the original aspect ratio.
      const scale=Math.min(1,1024/Math.max(source.width,source.height));
      const sheet=document.createElement('canvas');
      sheet.width=Math.max(1,Math.round(source.width*scale));sheet.height=Math.max(1,Math.round(source.height*scale));
      const pen=sheet.getContext('2d',{willReadFrequently:true});
      if(map.flipY){pen.translate(0,sheet.height);pen.scale(1,-1)}
      const blocks=[];
      try{
        pen.drawImage(source,0,0,sheet.width,sheet.height);
        const rgba=pen.getImageData(0,0,sheet.width,sheet.height).data;
        entry={pointer:allocate(rgba,blocks),width:sheet.width,height:sheet.height};
      }catch{entry={pointer:0}}
      texturePixels.set(map,entry);
      map.addEventListener('dispose',()=>{free.push(...blocks);texturePixels.delete(map)});
    }
    if(!entry.pointer)return false;
    const cutoff=mat.alphaTest>0?mat.alphaTest:mat.transparent?0:-1;
    if(map.matrixAutoUpdate)map.updateMatrix();
    const m=map.matrix.elements;
    core.avatar_texture(entry.pointer,entry.width,entry.height,wrapMode(map.wrapS),wrapMode(map.wrapT),
      cutoff,m[0],m[1],m[3],m[4],m[6],m[7]);
    return true;
  }
  const instanceColor=[1,1,1];
  function mesh(o,camera,clock){
    const g=o.geometry,mat=o.material,a=g.attributes;
    const rec=upload(g);
    if(a.anchor){
      const locations=a.anchor.array,variations=a.variation.array;
      const maxDist=rec.n>50?34:24;
      for(let i=0;i<g.instanceCount;i++){
        const k=i*4,x=locations[k],y=locations[k+1],z=locations[k+2],s=locations[k+3];
        if(s<.001||(camera.position.x-x)**2+(camera.position.z-z)**2>maxDist*maxDist)continue;
        bounds.center.set(x,y+.5,z);bounds.radius=s*1.6;if(!frustum.intersectsSphere(bounds))continue;
        const angle=variations[i*2],cs=Math.cos(angle)*s,sn=Math.sin(angle)*s;
        world.set(cs,0,sn,x,0,s,0,y,-sn,0,cs,z,0,0,0,1);
        const v=variations[i*2+1],c=v<.35?0:v<.72?1:v<.88?2:3;
        draw(rec,mat,world,null,mat.userData.foliage?5:0,1,clock,rec.plants[c]);
      }
      return;
    }
    if(o.isSkinnedMesh||o.userData.importedAvatar){
      const textured=rec.uv&&bindTexture(mat);
      bindSkin(o,rec);
      draw(rec,mat,o.matrixWorld,null,textured?7:mat.transparent?4:0,mat.opacity??1,clock);
      core.avatar_skin(0,0,0,0);
      return;
    }
    if(!g.boundingSphere)g.computeBoundingSphere();
    const shadow=mat.transparent&&(mat.map||o.isInstancedMesh&&mat.isShaderMaterial);
    const kind=a.atelier&&core.atelier_paint?6:mat.userData.foliage?5:a.depthBelow?2:shadow?3:mat.transparent?4:a.biome?1:0;
    const opacity=kind===3?(o.isInstancedMesh?.31:.48):mat.opacity??1;
    if(o.isInstancedMesh){
      const transforms=o.instanceMatrix.array,colors=o.instanceColor?.array,max=kind===3?77:300;
      for(let i=0;i<o.count;i++){
        world.fromArray(transforms,i*16).premultiply(o.matrixWorld);
        bounds.copy(g.boundingSphere).applyMatrix4(world);
        if((bounds.center.x-camera.position.x)**2+(bounds.center.z-camera.position.z)**2>max*max||!frustum.intersectsSphere(bounds))continue;
        if(colors){instanceColor[0]=colors[i*3];instanceColor[1]=colors[i*3+1];instanceColor[2]=colors[i*3+2]}
        const detail=g.userData.distant&&bounds.center.distanceToSquared(camera.position)>46*46?upload(g.userData.distant):rec;
        draw(detail,mat,world,colors?instanceColor:null,kind,opacity,clock);
      }
    }else{
      bounds.copy(g.boundingSphere).applyMatrix4(o.matrixWorld);
      if(o.frustumCulled&&!frustum.intersectsSphere(bounds))return;
      draw(rec,mat,o.matrixWorld,null,kind,opacity,clock);
    }
  }
  views();
  const lut=new Float32Array(buffer,core.lut_ptr(),2048);
  for(let i=0;i<lut.length;i++){const c=i/1023;lut[i]=Math.min(255,255*(c<=.0031308?12.92*c:1.055*c**(1/2.4)-.055))}
  if(core.srgb_ptr){
    const srgb=new Float32Array(memory.buffer,core.srgb_ptr(),256);
    for(let i=0;i<256;i++){const c=i/255;srgb[i]=c<=.04045?c/12.92:((c+.055)/1.055)**2.4;}
  }
  async function loadAtelier(){
    if(!core.atelier_paint)return;
    // Geometry retains a baked colour version for offline/failed image requests.
    try {
      const art=new Image();
      art.src=new URL('./character-atelier.webp',import.meta.url).href;
      await art.decode();
      const tile=document.createElement('canvas');
      tile.width=art.naturalWidth;tile.height=art.naturalHeight;
      const pen=tile.getContext('2d',{willReadFrequently:true});
      pen.drawImage(art,0,0);
      const ptr=allocate(pen.getImageData(0,0,tile.width,tile.height).data,[]);

      core.atelier_paint(ptr,tile.width,tile.height);
    } catch { /* baked vertex colours remain available */ }
  }
  const paintReady=loadAtelier();
  let tile, skyPixels;
  if (!studio) {
    const groundArt=new Image();groundArt.src=new URL('./meadow-atlas.webp',import.meta.url).href;
    await groundArt.decode();
    const sample=document.createElement('canvas'),paint=new Uint8Array(348160);
    let offset=0;
    for(const side of [256,128,64,32]){
      sample.width=sample.height=side;
      const pen=sample.getContext('2d',{willReadFrequently:true});
      const half=groundArt.naturalWidth/2;
      for(let slot=0;slot<4;slot++){
        pen.drawImage(groundArt,half*(slot%2),half*(slot>>1),half,half,0,0,side,side);
        const rgba=pen.getImageData(0,0,side,side).data,n=side*side;
        let total=0;
        for(let j=0;j<n;j++){const k=j*4;total+=rgba[k]*.22+rgba[k+1]*.66+rgba[k+2]*.12}
        const gain=128/(total/n);
        for(let j=0;j<n;j++){const k=j*4;paint[offset++]=Math.min(255,Math.round((rgba[k]*.22+rgba[k+1]*.66+rgba[k+2]*.12)*gain))}
      }
    }
    core.ground_paint(allocate(paint,[]));
    const leaves=new Image();leaves.src=new URL('./foliage-atlas.webp',import.meta.url).href;await leaves.decode();
    sample.width=sample.height=512;const leafCanvas=sample.getContext('2d');
    leafCanvas.drawImage(leaves,0,0,512,512);core.leaf_paint(allocate(leafCanvas.getImageData(0,0,512,512).data,[]),512);
    const panorama=new Image();
    panorama.src=sky;
    await panorama.decode();
    tile=document.createElement('canvas');tile.width=Math.min(3072,panorama.naturalWidth);tile.height=Math.round(tile.width*panorama.naturalHeight/panorama.naturalWidth);
    const surface=tile.getContext('2d');surface.drawImage(panorama,0,0,tile.width,tile.height);
    // A uniform cap avoids stretching the topmost cloud texel above the panorama.
    const cap=surface.createLinearGradient(0,0,0,tile.height*.18);
    cap.addColorStop(0,'#82afd1');cap.addColorStop(1,'rgba(130,175,209,0)');
    surface.fillStyle=cap;surface.fillRect(0,0,tile.width,Math.ceil(tile.height*.18));
    skyPixels=allocate(surface.getImageData(0,0,tile.width,tile.height).data,[]);
  }
  let budget=820000,lastReflection=-10,mirroredMeshes=null,mirrorH=0;
  const mirror=new T.PerspectiveCamera(),reflectDir=new T.Vector3(),planeNormal=new T.Vector3(0,1,0);
  const mirrorW=256,mirrorPtr=studio?0:allocate(new Uint32Array(mirrorW*320),[]);
  function drawSky(camera){
    params.set(camera.matrixWorld.elements,0);const halfY=Math.tan(camera.fov*Math.PI/360);
    core.sky(skyPixels,tile.width,tile.height,halfY,halfY*camera.aspect);
  }
  function updateReflection(scene,camera,clock){
    if(budget<=550000||camera.position.y<.05){core.lake_reflection(0,0,0);return}
    if(clock-lastReflection<.23)return;lastReflection=clock;
    if(!mirroredMeshes){mirroredMeshes=[];scene.getObjectByName('潮镜圣所')?.traverse(o=>{if(o.isMesh)mirroredMeshes.push(o)})}
    mirror.aspect=camera.aspect;mirror.fov=camera.fov;mirror.near=camera.near;mirror.far=camera.far;
    mirror.updateProjectionMatrix();mirror.position.copy(camera.position);mirror.position.y*=-1;
    reflectDir.set(0,0,-1).applyQuaternion(camera.quaternion).reflect(planeNormal);
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(planeNormal);
    mirror.lookAt(reflectDir.add(mirror.position));mirror.updateMatrixWorld();
    projection.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);frustum.setFromProjectionMatrix(projection);
    mirrorH=Math.max(1,Math.min(320,Math.round(mirrorW/camera.aspect)));core.clear(mirrorW,mirrorH);
    for(const o of mirroredMeshes)mesh(o,mirror,clock);drawSky(mirror);
    const reflectedPixels=new Uint32Array(memory.buffer,mirrorPtr,mirrorW*mirrorH);reflectedPixels.set(new Uint32Array(memory.buffer,pixels,mirrorW*mirrorH));
    core.lake_reflection(mirrorPtr,mirrorW,mirrorH);
  }
  await paintReady;
  return {
    software:true,
    setBudget(preset){budget=preset==="high"?1048576:preset==="fast"?550000:820000},
    setPixelRatio(v){ratio=v},
    setSize(width,height){
      const scale=Math.min(ratio,Math.sqrt((budget-2*Math.max(width,height))/(width*height)),1600/width,1200/height);
      w=Math.max(1,Math.round(width*scale));h=Math.max(1,Math.round(height*scale));
      canvas.width=w;canvas.height=h;buffer=null;views();
    },
    render(scene,camera){
      scene.updateMatrixWorld();camera.updateMatrixWorld();
      const clock=performance.now()/1000;
      params[41]=scene.userData.regionLight?.x||0;params[42]=scene.userData.regionLight?.y||0;
      if(!studio)updateReflection(scene,camera,clock);
      projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);frustum.setFromProjectionMatrix(projection);
      params[39]=camera.position.y;params[40]=studio?1:0;
      core.clear(w,h);opaque.length=water.length=translucent.length=0;
      scene.traverseVisible(o=>{
        if(!o.isMesh||!o.geometry?.attributes.position||!o.material?.visible||o.material.uniforms?.clouds||o.material.opacity<.02)return;
        (o.geometry.attributes.depthBelow?water:o.material.transparent?translucent:opaque).push(o);
      });
      for(const list of [opaque,water,translucent])for(const o of list)mesh(o,camera,clock);
      if(!studio)drawSky(camera);
      ctx.putImageData(image,0,0);
    }
  };
}
