import * as T from './three.module.min.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';

const actorHeight = 2.2;
const clipNames = {
  idle: ['idle', 'humanspidle', 'standingidle'],
  walk: ['walk', 'humanspwalking6', 'walking', 'walking6'],
  run: ['run', 'humansprun', 'running', 'jog'],
  jump: ['jump', 'humanspforwardjump', 'jumping'],
  attack: ['attack', 'humanspboxing', 'punch'],
  cast: ['cast', 'humanspfrisbeethrow', 'spellcast'],
  swim: ['swim', 'swimming'],
  climb: ['climb', 'climbing'],
  glide: ['glide', 'gliding']
};
const rigAliases = {
  hips:['hips','pelvis'], spine:'spine', head:'head', neck:'neck',
  tailBase:'tail01', tailMid:'tail02', tailTip:'tail03', leftSkirt:'skirtl', rightSkirt:'skirtr',
  leftUpperArm:['leftarm','upperarml'], rightUpperArm:['rightarm','upperarmr'],
  leftLowerArm:['leftforearm','forearml'], rightLowerArm:['rightforearm','forearmr'],
  leftUpperLeg:['leftupleg','thighl'], rightUpperLeg:['rightupleg','thighr'],
  leftLowerLeg:['leftleg','shinl'], rightLowerLeg:['rightleg','shinr']
};
const cleanName = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g,'');
const bound = T.MathUtils.clamp;

function findBones(scene) {
  const bones = {};
  const aliases = new Map();
  scene.traverse(node => {
    if (node.isBone) aliases.set(cleanName(node.name).replace(/^mixamorig[0-9]*/,''),node);
  });
  for (const [key, alias] of Object.entries(rigAliases))
    bones[key] = [cleanName(key)].concat(alias).map(name => aliases.get(name)).find(Boolean);
  return bones;
}

function releaseScene(scene) {
  const materials = new Set(), textures = new Set(), images = new Set();
  const geometries = new Set(), skeletons = new Set();
  scene.traverse(node => {
    if (node.geometry) geometries.add(node.geometry);
    if (node.skeleton) skeletons.add(node.skeleton);
    if (node.material) for (const mat of [].concat(node.material)) materials.add(mat);
  });
  for (const mat of materials) {
    for (const value of Object.values(mat)) if (value?.isTexture) textures.add(value);
    mat.dispose();
  }
  for (const texture of textures) {
    if (texture.source?.data) images.add(texture.source.data);
    texture.dispose();
  }
  for (const image of images) image.close?.();
  for (const mesh of geometries) mesh.dispose();
  for (const skeleton of skeletons) skeleton.dispose();
  scene.clear();
}

function prepareMeshes(scene) {
  let meshes = 0;
  const decorations = [];
  scene.traverse(node => {
    if (node.isLight || node.isCamera) decorations.push(node);
    if (!node.isMesh) return;
    meshes++;
    node.userData.importedAvatar = true;
    node.castShadow = true;
    node.receiveShadow = false;
    if (node.isSkinnedMesh) node.frustumCulled = false;
    for (const mat of [].concat(node.material)) {
      if ('metalness' in mat && !mat.metalnessMap) mat.metalness = 0;
      if ('roughness' in mat) mat.roughness = Math.max(.78,mat.roughness);
    }
  });
  for (const object of decorations) object.removeFromParent();
  if (!meshes) throw new Error('这个模型没有可显示的角色。');
}

// Apply joint rotations in the character's rest-space axes. Blender's bone roll
// is different for each limb and writing local Euler angles directly twists the mesh.
function movementRig(bones) {
  const joints = {}, defaultPose = new Map(), restArm = {};
  const sculpt = cleanName(bones.hips?.name) === 'pelvis';
  const origin = new T.Vector3(), endpoint = new T.Vector3();
  const q = new T.Quaternion(), euler = new T.Euler();
  for (const key of Object.keys(rigAliases)) {
    const bone = bones[key];
    if (!bone) continue;
    const basis = bone.getWorldQuaternion(new T.Quaternion());
    joints[key] = {bone,basis,inverse:basis.clone().invert(),rest:bone.quaternion.clone()};
    defaultPose.set(bone, {q:bone.quaternion.clone(),p:bone.position.clone()});
  }
  for (const side of ['left','right']) {
    const upper = bones[side+'UpperArm'], lower = bones[side+'LowerArm'];
    if (!upper || !lower) continue;
    upper.getWorldPosition(origin);
    const dir = lower.getWorldPosition(endpoint).sub(origin).normalize();
    const sign = Math.sign(dir.x) || (side === 'left' ? 1 : -1);
    restArm[side] = {sign,angle:Math.atan2(dir.y,Math.max(.01,Math.abs(dir.x)))};
  }
  function turn(key,x=0,y=0,z=0) {
    const joint = joints[key];
    if (!joint) return;
    q.setFromEuler(euler.set(x,y,z,'XYZ'));
    joint.bone.quaternion.copy(joint.rest).multiply(joint.inverse).multiply(q).multiply(joint.basis);
  }
  function restore() {
    for (const [bone,pose] of defaultPose) {
      bone.quaternion.copy(pose.q);
      bone.position.copy(pose.p);
    }
  }
  function pose(mode, time, speed) {
    const run = mode === 'run', walking = run || mode === 'walk';
    const swim = mode === 'swim', climb = mode === 'climb', glide = mode === 'glide';
    const jump = mode === 'jump', punch = mode === 'attack', cast = mode === 'cast';
    const phase = time * (run ? 10 : walking ? 6.8 : swim || climb ? 4.5 : 1.8);
    const sway = Math.sin(phase);
    const gait = walking ? (.65 + .35 * bound(speed || 1,0,1)) * (run ? .90 : .52) : 0;
    const impact = Math.sin(Math.PI * Math.min(1,time/.5));
    turn('hips',swim ? .88 : glide ? .23 : run ? .1 : 0, walking ? .05*sway : 0, .018*sway);
    turn('spine',run ? .11 : 0,punch ? .65*impact : -.06*sway*gait,0);
    turn('head',swim ? -.66 : glide ? -.16 : .02*Math.cos(phase),.045*Math.sin(time*.93),0);
    const tailSpeed = run ? 4.8 : walking || swim ? 3.5 : 1.9;
    for (const [index, key] of ['tailBase','tailMid','tailTip'].entries()) {
      const beat = time*tailSpeed - index*.50;
      turn(key,-.055+.075*Math.sin(beat),.085*Math.cos(beat),.028*Math.sin(beat*.9));
    }
    for (const side of ['left','right']) {
      const arm = restArm[side], sign = arm?.sign ?? (side === 'left' ? 1 : -1);
      const wave = sway * (side === 'left' ? 1 : -1);
      const lift = glide ? -.12 : swim ? -.42 + wave*.55 : jump ? -.77 : cast ? -.55 : -1.35;
      let armAngle = gait*wave - .08;
      if (climb) armAngle = -2.15 + .62*wave;
      if (swim) armAngle = -1.1 + .90*wave;
      if (cast) armAngle = -.98 - .34*impact;
      if (punch && side === 'right') armAngle = -.60 - 1.15*impact;
      let spread = lift-(arm?.angle ?? 0);
      let elbow = walking ? -.22-.40*Math.max(0,wave) : climb ? -.62 : -.12;
      // The theatre meshes have fused sleeve, skirt and hair edges. A restrained
      // reach keeps those edges together, while the tail, legs and torso carry the gesture.
      if (sculpt) {
        spread = bound(spread,-.11,.17);
        armAngle = bound(armAngle,-.35,.28);
        elbow = bound(elbow,-.23,0);
      }
      turn(side+'UpperArm',armAngle,0,sign*spread);
      turn(side+'LowerArm',elbow);
      const leg = climb ? -.52-.48*wave : jump ? -.36+sign*.18 : swim ? .26*wave : glide ? .16 : -gait*wave;
      turn(side+'UpperLeg',leg);
      turn(side+'Skirt',leg*.35, .018*Math.sin(phase), sign*.012);
      turn(side+'LowerLeg',climb ? .65+.39*wave : jump ? .72 : glide ? .24 : Math.max(0,wave)*gait*.98);
    }
  }
  return {restore,pose};
}

function facialMovement(scene) {
  const tracks = [];
  scene.traverse(mesh => {
    if (!mesh.morphTargetDictionary) return;
    for (const [name,index] of Object.entries(mesh.morphTargetDictionary)) {
      const channel = cleanName(name);
      if (['blinkr','blinkl','blink','breath','headnod','headturn','browssoft','smile','moutha','arml','armr'].includes(channel) ||
          channel === 'close' && /blink/i.test(mesh.name)) {
        tracks.push({weights:mesh.morphTargetInfluences,index,channel});
      }
    }
  });
  return (mode,t) => {
    const cycle = (t+1.5)%4.45, blink = cycle<.185 ? Math.sin(Math.PI*cycle/.185)**2 : 0;
    for (const {weights,index,channel} of tracks) {
      let value = 0;
      if (channel.startsWith('blink') || channel === 'close') value = blink;
      if (channel === 'breath') value = .22+.19*Math.sin(t*1.8);
      if (channel === 'headnod') value = .10+.09*Math.sin(t*.97);
      if (channel === 'headturn') value = .14+.12*Math.sin(t*.65);
      if (channel === 'browssoft' || channel === 'smile') value = mode==='idle' ? .20 : .05;
      if (channel === 'moutha' && mode==='cast') value = .19+.10*Math.sin(t*7);
      if (channel === 'arml' || channel === 'armr') value = .12+.09*Math.sin(t*1.45+(channel==='armr' ? .64 : 0));
      weights[index] = value;
    }
  };
}

function animateActor(scene,model,bones,clips) {
  const mixer = new T.AnimationMixer(scene), rig = movementRig(bones);
  const byName = new Map(clips.map(c => [cleanName(c.name),c]));
  const animateFace = facialMovement(scene);
  const actions = {};
  for (const [motion, names] of Object.entries(clipNames)) {
    const clip = names.map(name => byName.get(name)).find(Boolean);
    if (clip) actions[motion] = mixer.clipAction(clip);
  }
  const movingBones = [...new Set(Object.values(bones).filter(Boolean))];
  const transitionPose = movingBones.map(() => new T.Quaternion());
  let current = null, previousMode = null, lastTime = NaN, elapsed = 0, blendAge = 1;
  const modelY = model.position.y;
  function animate(mode='idle',time=0,speed=1) {
    const isSeek = !Number.isFinite(lastTime) || time < lastTime || time-lastTime > .3;
    const dt = isSeek ? 0 : bound(time-lastTime,0,.1);
    lastTime = time;
    if (previousMode !== mode || isSeek) {
      const next = actions[mode];
      elapsed = 0;
      blendAge = previousMode && !isSeek && !(next && current) ? 0 : 1;
      if (!blendAge) movingBones.forEach((bone,i) => transitionPose[i].copy(bone.quaternion));
      if (next && current && next !== current && !isSeek) {
        next.reset().setEffectiveWeight(1).play();
        current.crossFadeTo(next,.13,false);
      } else {
        mixer.stopAllAction();
        rig.restore();
        next?.reset().setEffectiveWeight(1).play();
      }
      current = next;
      previousMode = mode;
    }
    elapsed += dt;
    if (current) {
      current.timeScale = mode==='walk' || mode==='run' ? .78 + .22*bound(speed || 1,0,1) : 1;
      mixer.update(dt);
    } else {
      rig.pose(mode,elapsed,speed);
    }
    if (blendAge < .14) {
      blendAge += dt;
      const u = bound(blendAge/.14,0,1);
      const from = 1-u*u*(3-2*u);
      movingBones.forEach((bone,i) => bone.quaternion.slerp(transitionPose[i],from));
    }
    animateFace(mode,time);
    model.position.y = modelY + (!current && mode==='idle' ? .008*Math.sin(elapsed*1.8) : 0);
  }
  return {animate, stop(){mixer.stopAllAction();mixer.uncacheRoot(scene);}};
}

export async function loadExternalAvatar({buffer,url,signal}) {
  if (!buffer) {
    const response = await fetch(url,{signal});
    if (!response.ok) throw new Error('角色模型暂时无法载入。');
    buffer = await response.arrayBuffer();
  }
  signal?.throwIfAborted();
  const resources = new Set();
  let textureFailed = false;
  const manager = new T.LoadingManager();
  manager.onError = () => { textureFailed = true; };
  manager.setURLModifier(path => {
    if (path.startsWith('blob:')) { resources.add(path); return path; }
    if (/^data:/i.test(path)) return path;
    throw new Error('模型需要外部文件，请使用内嵌贴图的模型。');
  });
  let scene, animation;
  try {
    const gltf = await new GLTFLoader(manager).parseAsync(buffer,'');
    scene = gltf.scene;
    signal?.throwIfAborted();
    if (textureFailed) throw new Error('角色贴图未能载入。');
    prepareMeshes(scene);
    const root = new T.Group(), model = new T.Group();
    root.name = '外部角色';
    root.add(model);
    model.add(scene);
    root.updateMatrixWorld(true);
    const bones = findBones(scene);
    const bounds = new T.Box3().setFromObject(model,true);
    const height = bounds.max.y-bounds.min.y;
    if (!Number.isFinite(height) || height < .001) throw new Error('这个角色模型没有有效尺寸。');
    const scale = actorHeight / height;
    // Center on the spine instead of the bounding box; long hair and tails shift the latter.
    const hips = bones.hips?.getWorldPosition(new T.Vector3()) || bounds.getCenter(new T.Vector3());
    model.scale.setScalar(scale);
    model.position.set(-hips.x*scale,-bounds.min.y*scale,-hips.z*scale);
    root.updateMatrixWorld(true);
    const head = bones.head?.getWorldPosition(new T.Vector3()).y;
    const faceHeight = Number.isFinite(head) ? head + (actorHeight-head)*.38 : actorHeight*.83;
    animation = animateActor(scene,model,bones,gltf.animations);
    animation.animate('idle',0,1);
    const hasBodyRig = Boolean(bones.hips && bones.leftUpperLeg && bones.rightUpperLeg);
    let released = false;
    return {root, faceHeight, hasBodyRig, animate:animation.animate,
      dispose() {
        if (released) return;
        released = true;
        animation.stop();
        releaseScene(scene);
        root.clear();
      }
    };
  } catch (error) {
    animation?.stop();
    if (scene) releaseScene(scene);
    throw error;
  } finally {
    // Also clean up object URLs when an embedded image fails to decode.
    for (const url of resources) URL.revokeObjectURL(url);
  }
}
