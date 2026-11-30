import * as T from './three.module.min.js';
import {dangerShape, elementShape, rippleShape, slashShape} from './element-shapes.js';

const TAU=Math.PI*2;
const clamp=T.MathUtils.clamp;
const easeOut=t=>1-(1-t)**3;
const smooth=t=>t*t*(3-2*t);
const white=new T.Color('#fffcf0');

function ink(color,painted=false) {
  return new T.MeshBasicMaterial({
    color, vertexColors:painted, transparent:true, depthWrite:false,
    toneMapped:false, side:T.DoubleSide
  });
}

export function createEffects(scene,{reduced=()=>false,constrained=()=>false,groundHeight}={}) {
  const fx=[], labels=[], fly=document.querySelector('#floats');
  const projection=new T.Vector3(), dummy=new T.Object3D(), tint=new T.Color();
  const glint=new T.OctahedronGeometry(1);
  const ring=rippleShape(), slash=slashShape();

  function release(effect) {
    effect.mesh.removeFromParent();
    effect.mesh.traverse(part=>{
      part.material?.dispose();
      if(part.userData.temporaryGeometry)part.geometry.dispose();
      if(part.isInstancedMesh)part.dispose();
    });
  }

  function add(mesh,duration,update,done,liveProgress) {
    // Keep enemy warnings alive if several characters trigger particles on the same tick.
    const limit=constrained()?25:47;
    if(fx.length>=limit) {
      const oldest=fx.findIndex(item=>!item.liveProgress);
      if(oldest<0){release({mesh});return}
      release(fx[oldest]);fx.splice(oldest,1);
    }
    mesh.name='combat-effect';
    scene.add(mesh);
    update(0);
    fx.push({mesh,duration,age:0,update,done,liveProgress});
  }

  function stars(x,y,z,color,count=12,power=1) {
    const quiet=reduced(), lean=constrained()||quiet;
    const n=Math.max(1,Math.min(lean?10:28,quiet?Math.ceil(count*.34):lean?Math.ceil(count*.67):count));
    const petals=new T.InstancedMesh(glint,ink(0xffffff),n);
    petals.position.set(x,y,z);
    petals.frustumCulled=false;
    const particles=[], base=new T.Color(color);
    for(let i=0;i<n;i++) {
      const a=i*2.39996+.37;
      const speed=power*(.52+((i*37+11)%23)/13), lift=.6+((i*11+5)%17)/12;
      const dx=Math.sin(a)*speed, dz=Math.cos(a)*speed;
      const spin=Math.atan2(dx,dz);
      const size=.039+((i*7+3)%11)*.005;
      particles.push({dx,dy:lift*power,dz,size,spin});
      tint.copy(base).lerp(white,i%4===0?.78:.09*(i%4));
      petals.setColorAt(i,tint);
    }
    add(petals,quiet?.39:.60,t=>{
      const speed=easeOut(t),tail=Math.max(.001,(1-t)**.64);
      for(let i=0;i<n;i++) {
        const p=particles[i];
        dummy.position.set(p.dx*speed,p.dy*speed-1.1*t*t,p.dz*speed);
        dummy.rotation.set(.72-.68*t,p.spin,t*.7-p.spin*.2,'YXZ');
        dummy.scale.set(p.size*tail,p.size*(2.1-.64*t)*tail,p.size*tail);
        dummy.updateMatrix();
        petals.setMatrixAt(i,dummy.matrix);
      }
      petals.instanceMatrix.needsUpdate=true;
      petals.material.opacity=1-smooth(t);
    });
  }

  function wave(x,y,z,color,size=3,life=.48) {
    const mesh=new T.Mesh(ring,ink(color,true));
    mesh.position.set(x,y+.05,z);
    const quiet=reduced();
    add(mesh,life,t=>{
      const r=size*((quiet?.53:.12)+(quiet?.47:.88)*easeOut(t));
      mesh.scale.setScalar(r);
      mesh.rotation.y=t*(quiet?0:.27);
      mesh.material.opacity=(quiet?.72:.95)*(1-smooth(t));
    });
  }

  function strike(x,y,z,yaw,color,combo=0) {
    const mesh=new T.Mesh(slash,ink(color,true));
    const hand=combo%2?1:-1;
    mesh.position.set(x,y+1.06,z);
    mesh.rotation.order='YXZ';
    mesh.rotation.x=hand*.43;
    mesh.rotation.z=hand*.30;
    const quiet=reduced(),radius=combo%3===0?2.2:1.82;
    add(mesh,quiet?.24:.34,t=>{
      const travel=easeOut(t);
      mesh.rotation.y=yaw+hand*(-.84+1.52*travel);
      const size=radius*(quiet?.98:.80+.20*travel);
      mesh.scale.set(size*hand,size,size);
      mesh.material.opacity=(1-smooth(clamp((t-.24)/.76,0,1)))*(quiet?.70:1);
    });
  }

  function shot(x,y,z,tx,ty,tz,color,element='',isSkill=false) {
    const quiet=reduced(), rich=!quiet&&!constrained();
    const root=new T.Group(), body=new T.Mesh(elementShape(element),ink(0xffffff,true));
    const start=new T.Vector3(x,y,z),end=new T.Vector3(tx,ty,tz), aim=new T.Vector3();
    const distance=start.distanceTo(end);
    root.add(body);
    // Instanced wake diamonds trace the path; the actual projectile stays readable in low FX.
    const count=rich?(isSkill?8:5):0;
    let wake;
    if(count) {
      wake=new T.InstancedMesh(glint,ink(color),count);
      wake.frustumCulled=false;
      root.add(wake);
    }
    const size=(isSkill?1.46:.94)*(element==='electric'?1.18:1);
    const arc=element==='water'?.64:element==='grass'?.49:element==='rock'?.29:.13;
    const duration=clamp(.20+.015*distance,.22,isSkill?.44:.34);
    add(root,duration,t=>{
      const travel=t*(1.17-.17*t);
      const height=quiet?0:arc*Math.sin(Math.PI*travel);
      root.position.lerpVectors(start,end,travel);root.position.y+=height;
      aim.copy(end).sub(start);
      if(!quiet)aim.y+=arc*Math.PI*Math.cos(Math.PI*travel);
      if(aim.lengthSq()>.0001)root.lookAt(aim.add(root.position));
      const swell=size*(.76+.24*Math.sin(Math.PI*t));
      body.scale.setScalar(swell);
      if(element==='electric')body.rotation.z=.45;
      else if(element==='wind'||element==='rock')body.rotation.z=quiet?.3:.3+travel*1.3;
      else if(element==='water')body.rotation.z=quiet?0:Math.sin(t*5)*.16;
      if(wake) {
        for(let i=0;i<count;i++) {
          const k=(i+1)/count, angle=k*7.3+t*3.5;
          const r=k*.17*(isSkill?1.7:1);
          dummy.position.set(Math.sin(angle)*r,Math.cos(angle)*r,-k*Math.min(distance*travel,(isSkill?2.1:1.37)));
          dummy.rotation.set(0,angle,.13);
          const w=.045*(1-.72*k)*swell;
          dummy.scale.set(w,w,w*(3+2*k));dummy.updateMatrix();wake.setMatrixAt(i,dummy.matrix);
        }
        wake.instanceMatrix.needsUpdate=true;
        wake.material.opacity=.76*(1-.45*t);
      }
    },()=>{
      stars(tx,ty,tz,color,isSkill?12:5,isSkill?1.05:.60);
    });
  }

  function burst(x,y,z,color,element,radius=11) {
    const quiet=reduced(), lean=quiet||constrained();
    wave(x,y,z,color,radius,quiet?.55:.82);
    // An elemental crest crests into orbit, leaving the centre free for the player silhouette.
    const n=lean?3:6, marks=new T.InstancedMesh(elementShape(element),ink(0xffffff,true),n);
    marks.position.set(x,y,z);marks.frustumCulled=false;
    add(marks,quiet?.58:.94,t=>{
      const open=easeOut(t), outward=(.12+.62*open)*radius;
      const arc=quiet?.24:1.28;
      for(let i=0;i<n;i++) {
        const a=TAU*(i+.25)/n+open*arc;
        const lift=.20+(quiet?.7:1.6)*Math.sin(t*Math.PI);
        dummy.position.set(Math.sin(a)*outward,lift,Math.cos(a)*outward);
        dummy.rotation.set(-.16*(1-t),a+.55+open*.35,-.19,'YXZ');
        const s=(quiet?1.05:1.45)*(.69+.50*Math.sin(Math.PI*t));
        dummy.scale.setScalar(s);dummy.updateMatrix();marks.setMatrixAt(i,dummy.matrix);
      }
      marks.instanceMatrix.needsUpdate=true;
      marks.material.opacity=1-smooth(clamp((t-.46)/.54,0,1));
    });
  }

  function warning(x,y,z,radius,progress) {
    const mesh=new T.Mesh(dangerShape(x,y,z,radius,groundHeight),ink(0xffffff,true));
    mesh.userData.temporaryGeometry=true;
    mesh.position.set(x,y,z);
    mesh.renderOrder=3;
    // Winding up is stopped by gameplay stuns, so the tell reads the attack clock.
    add(mesh,Infinity,t=>{
      mesh.material.opacity=.54+.43*smooth(t);
      mesh.material.color.setRGB(1,.83+.17*t,.79+.21*t);
    },null,progress);
  }

  function label(x,y,z,word,color) {
    if(!fly)return;
    const limit=constrained()?9:18;
    if(labels.length>=limit)labels.shift().el.remove();
    const el=document.createElement('span');
    el.className='damage';el.style.color=color;el.textContent=word;fly.appendChild(el);
    const near=labels.filter(f=>Math.abs(f.x-x)+Math.abs(f.z-z)<1.5&&f.age<.3).length;
    labels.push({el,x,y,z,age:0,drift:near?(near%2?1:-1)*Math.min(near,3)*9:0});
  }

  function advance(dt,camera,width,height) {
    for(let i=fx.length-1;i>=0;i--) {
      const effect=fx[i];
      effect.age+=dt;
      const t=effect.liveProgress?effect.liveProgress():effect.age/effect.duration;
      if(t==null||(!effect.liveProgress&&t>=1)) {
        release(effect);fx.splice(i,1);effect.done?.();continue;
      }
      effect.update(clamp(t,0,1));
    }
    for(let i=labels.length-1;i>=0;i--) {
      const f=labels[i];f.age+=dt;
      if(f.age>=.88){f.el.remove();labels.splice(i,1);continue}
      const t=f.age/.88,motion=easeOut(t);
      projection.set(f.x,f.y+motion*.95,f.z).project(camera);
      f.el.hidden=Math.abs(projection.z)>1;
      f.el.style.left=((projection.x*.5+.5)*width+motion*f.drift)+'px';
      f.el.style.top=((.5-projection.y*.5)*height)+'px';
      f.el.style.opacity=String(1-smooth(clamp((t-.61)/.39,0,1)));
    }
  }
  return {wave,stars,shot,strike,burst,warning,label,advance};
}
