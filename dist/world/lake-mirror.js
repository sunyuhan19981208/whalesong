import * as T from './three.module.min.js';

// Mirror the camera in the lake and clip everything below the surface.
export function createLakeMirror(scene,lake){
  const camera=new T.PerspectiveCamera(),target=new T.WebGLRenderTarget(448,256,{minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  const plane=new T.Plane(),normal=new T.Vector3(0,1,0),look=new T.Vector3(),up=new T.Vector3(),clip=new T.Vector4(),q=new T.Vector4();
  const uniforms=lake.material.uniforms;
  uniforms.reflectionMap.value=target.texture;
  let last=-10;
  return {
    render(renderer,eye,time,enabled){
      uniforms.useMirror.value=enabled&&eye.position.y>.05?1:0;
      if(!uniforms.useMirror.value||time-last<.105)return;
      last=time;
      eye.getWorldDirection(look).reflect(normal);
      up.set(0,1,0).applyQuaternion(eye.quaternion).reflect(normal);
      camera.position.copy(eye.position);camera.position.y=-eye.position.y;
      camera.up.copy(up);camera.lookAt(look.add(camera.position));camera.updateMatrixWorld();
      camera.projectionMatrix.copy(eye.projectionMatrix);
      plane.set(normal,0).applyMatrix4(camera.matrixWorldInverse);clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
      const p=camera.projectionMatrix.elements;
      q.set((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
      clip.multiplyScalar(2/clip.dot(q));p[2]=clip.x;p[6]=clip.y;p[10]=clip.z+1-.001;p[14]=clip.w;
      uniforms.reflectionView.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      const old=renderer.getRenderTarget(),shadow=renderer.shadowMap.autoUpdate;
      lake.visible=false;renderer.shadowMap.autoUpdate=false;
      try{renderer.setRenderTarget(target);renderer.render(scene,camera);}
      finally{renderer.setRenderTarget(old);renderer.shadowMap.autoUpdate=shadow;lake.visible=true;}
    },
    dispose(){target.dispose()}
  };
}
