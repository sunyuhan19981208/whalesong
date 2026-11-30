import * as T from './three.module.min.js';

const TAU = 2 * Math.PI;
const palette = {
  foot: 0x637c79, joint: 0x6f847e, shadedStone: 0xa6b4a4, stone: 0xe2d6b3,
  pearl: 0xffebc2, cornice: 0xb8b697, bronze: 0x8d7048, gold: 0xd6a456,
  gilding: 0xffdb88, deepTile: 0x254f59, tile: 0x3c8386, patina: 0x71aca2,
  glass: 0x2da7bc, glint: 0xa7f6ef, ivory: 0xfff2ce
};
const tint = new T.Color();
const direction = new T.Vector3(), side = new T.Vector3(), axis = new T.Vector3();
const up = new T.Vector3(0, 1, 0), horizontal = new T.Vector3(1, 0, 0);

function pointOnCircle(radius, angle, y) {
  return [Math.sin(angle) * radius, y, Math.cos(angle) * radius];
}
function offset(point, x, y, z) { return [point[0] + x, point[1] + y, point[2] + z]; }

// All masonry and metalwork uses indexed, vertex-coloured geometry. The same
// facets, mouldings and inlays survive on the software rendering path.
class Surface {
  constructor() { this.positions = []; this.colors = []; this.indices = []; }
  face(points, color, shade = 1) {
    const base = this.positions.length / 3;
    tint.set(color).multiplyScalar(shade);
    for (const point of points) {
      this.positions.push(...point);
      this.colors.push(tint.r, tint.g, tint.b);
    }
    for (let i = 1; i < points.length - 1; i++) this.indices.push(base, base + i, base + i + 1);
  }
  band(bottom, top, color, variation = 0) {
    for (let i = 0; i < bottom.length; i++) {
      const next = (i + 1) % bottom.length;
      this.face([bottom[i], bottom[next], top[next], top[i]], color, 1 + variation * Math.sin(i * 7.17));
    }
  }
  round(x, z, rows, count = 12, spin = 0) {
    const contours = rows.map(([radius, y]) =>
      Array.from({length: count}, (_, i) => offset(pointOnCircle(radius, spin + i * TAU / count, y), x, 0, z)));
    for (let i = 1; i < contours.length; i++) this.band(contours[i - 1], contours[i], rows[i][2], .028);
    this.face(contours.at(-1), rows.at(-1)[2]);
  }
  beam(a, b, r1, r2, color, count = 5) {
    direction.set(b[0]-a[0], b[1]-a[1], b[2]-a[2]).normalize();
    side.crossVectors(Math.abs(direction.y) > .95 ? horizontal : up, direction).normalize();
    axis.crossVectors(direction, side).normalize();
    const ring = (p,r) => Array.from({length:count}, (_,i) => {
      const angle = -TAU*i/count, s = Math.sin(angle)*r, c = Math.cos(angle)*r;
      return offset(p, c*side.x+s*axis.x, c*side.y+s*axis.y, c*side.z+s*axis.z);
    });
    const bottom = ring(a,r1), top = ring(b,r2);
    this.band(bottom, top, color); this.face(top, color);
  }
  wedge(x,z,r1,r2,angle1,angle2,base,top,body,cap) {
    const level = y => [[r1,angle1],[r1,angle2],[r2,angle2],[r2,angle1]]
      .map(([r,a]) => offset(pointOnCircle(r,a,y),x,0,z));
    const lower = level(base), upper = level(top);
    this.band(lower,upper,body); this.face(upper,cap);
  }
  finish(parent, material, name) {
    if (!this.positions.length) return;
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors,3));
    geometry.setIndex(this.indices); geometry.computeVertexNormals(); geometry.computeBoundingSphere();
    const mesh = new T.Mesh(geometry,material);
    mesh.name=name; mesh.castShadow=mesh.receiveShadow=!material.isMeshBasicMaterial;
    parent.add(mesh);
  }
}

// The arch planes point radially outward. The crown is a true lancet rather
// than a semicircle so the sanctuary retains a profile against the mountains.
function lancet(masonry, trim, a, b, spring, rise) {
  const mx=(a[0]+b[0])/2, mz=(a[2]+b[2])/2, width=Math.hypot(b[0]-a[0],b[2]-a[2]);
  const tx=(b[0]-a[0])/width, tz=(b[2]-a[2])/width, nx=-tz, nz=tx;
  const local=(x,y,d)=>[mx+tx*x+nx*d,y,mz+tz*x+nz*d];
  const frame=(t,side,thickness,depth)=>{
    const x=(1-.65*t*t-.35*t*t*t)*(-width/2)*side;
    const y=spring+rise*(1.48*t-.48*t*t);
    const dx=(width/2)*(1.3*t+1.05*t*t),dy=rise*(1.48-.96*t),ln=Math.hypot(dx,dy);
    return local(x-side*thickness*dy/ln,y+thickness*dx/ln,depth);
  };
  for(const sign of [-1,1]){
    for(let i=0;i<7;i++){
      const t0=i/7+.003, t1=(i+1)/7-.003;
      const solid=(dst,t0,t1,lo,hi,depth,front,color,sideColor)=>{
        const ring=d=>[frame(t0,sign,lo,d),frame(t1,sign,lo,d),frame(t1,sign,hi,d),frame(t0,sign,hi,d)];
        const f=ring(front),back=ring(depth);
        // Both halves have the same front-facing winding.
        if(sign<0){f.reverse();back.reverse();}
        dst.face(f,color);dst.face(back.slice().reverse(),sideColor);dst.band(f,back,sideColor);
      };
      solid(masonry,t0,t1,-.22,.44,-.39,.40,i%3===1?palette.stone:palette.pearl,palette.shadedStone);
      solid(trim,t0,t1,-.23,-.125,.41,.48,palette.bronze,palette.gold);
    }
  }
  const y=spring+rise+.28;
  // A projecting, diamond-cut keystone catches the sun at each apex.
  const crest=[local(-.38,y+.05,.43),local(0,y-.47,.50),local(.38,y+.05,.43),local(0,y+.72,.43)];
  for(let i=0;i<4;i++)trim.face([crest[i],crest[(i+1)%4],local(0,y+.08,.91)],i%2?palette.gold:palette.gilding);
}

function buildColonnade(surface,trim,obstacle,lowFX) {
  const count=8, radius=8.15, spin=Math.PI/8;
  const columns=Array.from({length:count},(_,i)=>pointOnCircle(radius,spin+i*TAU/count,0));
  for(let i=0;i<count;i++){
    const [x,,z]=columns[i], a=spin+i*TAU/count;
    surface.round(x,z,[
      [1.23,.84],[1.23,1.33,palette.joint],[1.13,1.48,palette.pearl],
      [1.04,1.59,palette.shadedStone],[1.04,1.88,palette.stone],[.82,2.03,palette.pearl],
      [.75,2.22,palette.cornice],[.63,2.40,palette.stone],[.56,7.45,palette.stone],
      [.68,7.57,palette.cornice],[.77,7.77,palette.pearl],[.70,7.88,palette.gold],
      [.77,8.11,palette.shadedStone],[1.03,8.42,palette.stone],[1.13,8.53,palette.pearl],
      [1.13,8.72,palette.cornice],[.98,8.82,palette.pearl]
    ],10,a);
    obstacle(x,z,.71,.90,7.80);
    for(let j=0;j<(lowFX?4:6);j++){
      const t=a+j*TAU/(lowFX?4:6), dx=Math.sin(t),dz=Math.cos(t);
      const foot=[x+dx*.65,2.37,z+dz*.65], top=[x+dx*.57,7.44,z+dz*.57];
      trim.beam(foot,top,.069,.060,palette.cornice,4);
    }
    // Two off-axis buttresses double as sculpted wave fins.
    const radial=(r,y,s=0)=>[x+r*Math.sin(a)+s*Math.cos(a),y,z+r*Math.cos(a)-s*Math.sin(a)];
    const outer=radial(1.88,2.14), tip=radial(.62,6.32),ridge=radial(1.21,3.72);
    for(const s of [-1,1]){
      const left=radial(.47,2.01,.47*s), mid=radial(.61,4.83,.21*s);
      surface.face([left,outer,ridge,mid],palette.shadedStone);
      surface.face([mid,ridge,tip],palette.stone);
    }
    trim.beam(outer,ridge,.092,.082,palette.gold);
    trim.beam(ridge,tip,.081,.02,palette.gilding);
    lancet(surface,trim,columns[i],columns[(i+1)%count],8.48,3.09);
  }
  return columns;
}

// The back half of the eight-sided canopy carries overlapping enamel panels.
// Its missing front panels expose the hanging armillary through the stone ribs.
function canopy(surface,trim,columns) {
  const segments=8, phase=Math.PI/8;
  const rows=[[8.65,12.0],[8.73,12.31],[7.59,12.61],[6.25,13.30],[4.82,14.53],[3.15,16.37],[1.75,17.90],[.93,18.63]];
  const point=(row,a)=>pointOnCircle(rows[row][0],a,rows[row][1]);
  for(let i=0;i<segments;i++){
    const a=phase+i*TAU/segments, b=a+TAU/segments;
    const back=Math.cos((a+b)/2)<.14;
    const rearHalf=i===1||i===5;
    for(let k=0;k<rows.length-1;k++){
      if(!back&&k<5)continue;
      const left=rearHalf?a+.12:a, right=b;
      for(let j=0;j<4;j++){
        const u=left+(right-left)*j/4, v=left+(right-left)*(j+1)/4;
        const col=k===0?palette.gold:k===1?palette.deepTile:(j+k+i)%4===0?0x579293:(j+i)%2===0?palette.tile:0x367678;
        surface.face([point(k,u),point(k,v),point(k+1,v),point(k+1,u)],col);
      }
      if(back&&k>=1)for(let j=0;j<4;j++)
        trim.beam(point(k,a+(b-a)*j/4),point(k,a+(b-a)*(j+1)/4),.035,.036,palette.patina,4);
    }
    // Slender rib in the front; solid rear ribs over the tiled shell.
    for(let j=0;j<rows.length-1;j++){
      const r=back?.18:.126;
      trim.beam(point(j,a),point(j+1,a),r,r*.86,back?palette.gilding:palette.gold,6);
    }
    const [cx,,cz]=columns[i];
    surface.round(cx,cz,[[.72,8.76],[.59,9.52,palette.stone],[.37,10.68,palette.pearl],
      [.53,10.91,palette.gold],[.41,11.32,palette.stone],[.22,12.41,palette.pearl],[.025,13.55,palette.gilding]],8,a);
  }
  surface.round(0,0,[[1.45,18.22],[1.58,18.57,palette.deepTile],[1.58,18.73,palette.gold],
    [1.03,18.94,palette.patina],[.79,19.33,palette.stone],[.65,19.47,palette.gold],
    [.38,20.68,palette.pearl],[.46,20.90,palette.gold],[.06,22.44,palette.gilding]],8);
}

function spire(surface,trim,x,z,s,obstacle) {
  const levels=[ [1.95,-1],[1.95,.55,palette.foot],[1.85,1.26,palette.shadedStone],
    [1.96,1.40,palette.pearl],[1.65,1.72,palette.cornice],[1.37,2.15,palette.stone],
    [1.17,7.88,palette.stone],[1.29,8.04,palette.pearl],[1.32,8.23,palette.gold],
    [1.16,8.53,palette.deepTile],[1.03,10.12,palette.tile],[1.34,10.45,palette.patina],
    [1.43,10.61,palette.gold],[1.03,11.1,palette.pearl],[.74,13.72,palette.stone],
    [.82,14.08,palette.gold],[.32,15.69,palette.tile],[.025,17.02,palette.gilding] ];
  surface.round(x,z,levels.map(([r,y,c])=>[r*s,y*s,c]),8,.39);
  obstacle(x,z,1.30*s,-.9,11.4*s);
  for(let i=0;i<4;i++){
    const a=i*TAU/4+.39,dx=Math.sin(a),dz=Math.cos(a);
    const fin=(r,y,w)=>[x+s*(dx*r+dz*w),y*s,z+s*(dz*r-dx*w)];
    const foot=fin(1.27,5.42,0), tip=fin(1.83,12,0), ridge=fin(1.74,9.88,0);
    for(const side of [-1,1]){
      const lower=fin(1.33,7.62,.44*side), upper=fin(1.33,10.38,.18*side);
      surface.face([foot,lower,ridge],palette.shadedStone);surface.face([lower,upper,ridge],palette.stone);
      surface.face([upper,tip,ridge],palette.pearl);
    }
    trim.beam(ridge,tip,.081*s,.008,palette.gilding);
  }
}

function armillary(group,lit,bright,lowFX) {
  const pivot=new T.Group();pivot.name='潮汐星仪';pivot.position.set(0,11.15,0);group.add(pivot);
  const metal=new Surface(), light=new Surface();
  const orbit=(radius,angle,angleY=0)=>[Math.sin(angle)*radius,Math.cos(angle)*radius,angleY];
  // Open-ended concentric arcs and an enamel channel form a single forged ring.
  for(let i=0;i<48;i++){
    const a=.39+i*(TAU-.85)/48,b=.39+(i+1)*(TAU-.85)/48;
    const p=(r,t,z)=>orbit(r,t,z);
    metal.face([p(4.34,a,.24),p(4.34,b,.24),p(4.02,b,.24),p(4.02,a,.24)],i%6===0?palette.gilding:palette.gold);
    metal.face([p(4.34,a,-.22),p(4.34,a,.24),p(4.34,b,.24),p(4.34,b,-.22)],palette.bronze);
    metal.face([p(4.02,a,.24),p(4.02,a,-.22),p(4.02,b,-.22),p(4.02,b,.24)],palette.bronze);
    metal.face([p(4.02,a,-.22),p(4.02,b,-.22),p(4.34,b,-.22),p(4.34,a,-.22)],palette.gold);
    light.face([p(4.23,a,.253),p(4.23,b,.253),p(4.18,b,.253),p(4.18,a,.253)],palette.glint);
    if(i%3===0)metal.beam(p(4.0,a,.26),p(i%6===0?3.68:3.83,a,.24),.07,.021,palette.gilding,4);
  }
  for(const s of [-1,1]){
    const start=orbit(4.16,s*.41),end=offset(start,s*.65,.84,0);
    metal.beam(start,end,.19,.004,palette.gilding,6);
  }
  metal.finish(pivot,lit,'鎏金外环');light.finish(pivot,bright,'水色珐琅');
  const inclined=new T.Group();pivot.add(inclined);inclined.rotation.set(.62,-.68,-.57);
  const hoop=new Surface();
  for(let j=0,n=lowFX?32:48;j<n;j++){
    hoop.beam(orbit(3.43,j*TAU/n),orbit(3.43,(j+1)*TAU/n),.086,.086,j%4===0?palette.gilding:palette.gold,5);
  }
  hoop.finish(inclined,lit,'内星轨');
  const core=new T.Group();pivot.add(core);
  const crystal=new Surface(), seams=new Surface();
  const lower=[0,-2.45,0],upper=[0,2.55,0];
  const gems=[0x16778d,0x38abb7,0x47c8c7,0x8ee3d1,0x2d96a5,0x1c7488];
  for(let j=0;j<6;j++){
    const a=j*TAU/6,b=(j+1)*TAU/6;
    const l=pointOnCircle(1.13,a,-.18),r=pointOnCircle(1.13,b,-.18);
    crystal.face([lower,r,l],gems[(j+2)%6]);crystal.face([l,r,upper],gems[j]);
    seams.beam(l,upper,.021,.004,palette.glint,3);
  }
  crystal.finish(core,lit,'潮心晶石');seams.finish(core,bright,'晶石棱光');
  return time=>{
    pivot.rotation.set(-.055,.16+.21*Math.sin(time*.22),-.15);
    core.rotation.y=time*.43;
    core.position.y=Math.sin(time*1.1)*.17;
    inclined.rotation.z=-.57+.22*Math.sin(time*.31);
  };
}

export function addTideSanctuary(root,heightAt,obstacles,lowFX=false) {
  const x=-7, z=0, group=new T.Group();group.name='潮镜圣所';group.position.set(x,0,z);root.add(group);
  const lit=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  const bright=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false});
  const masonry=new Surface(), trim=new Surface(), base=new Surface();
  const obstacle=(dx,dz,r,y,height)=>obstacles.push({x:x+dx,z:z+dz,r,y,height});
  // A low stone quay meets a level causeway at the south shore; the interior
  // and approach are traversable using the game's existing floor colliders.
  base.round(0,0,[[10.3,-1.65],[10.45,-.18,palette.foot],[10.37,.30,palette.joint],
    [10.39,.49,palette.shadedStone],[10.23,.66,palette.stone],[10.18,.91,palette.shadedStone]],40);
  obstacle(0,0,10.13,-1.40,2.35);
  for(let side=0;side<28;side++){
    const a=TAU*side/28,b=TAU*(side+1)/28;
    base.wedge(0,0,8.82,10.32,a+.005,b-.005,.87,.955,palette.joint,side%4===1?palette.pearl:palette.stone);
    base.wedge(0,0,6.9,7.13,a,b,.915,.945,palette.bronze,palette.gold);
  }
  for(let t=11.1;t<55;t+=2.28){
    const dx=.22*Math.sin(t*.24);
    const ground=heightAt(x+dx,z+t);
    if(ground>1.15)break;
    const top=.95+.03*Math.cos(t*.43);
    base.round(dx,t,[[1.74,-.76],[1.78,top-.25,palette.foot],[1.85,top-.12,palette.cornice],[1.80,top,palette.shadedStone]],8,Math.PI/8);
    obstacle(dx,t,1.73,-.74,top+.74);
    if(t>13&&Math.round((t-11.1)/2.28)%3===0){
      for(const s of [-1,1]){
        base.round(s*1.54+dx,t,[[.30,top],[.30,top+.17,palette.joint],[.21,top+.51,palette.stone],[.26,top+.61,palette.gold],[.02,top+.98,palette.glint]],8);
      }
    }
  }
  const columns=buildColonnade(masonry,trim,obstacle,lowFX);canopy(masonry,trim,columns);
  spire(masonry,trim,-12.4,-4.8,1.29,obstacle);spire(masonry,trim,11.9,-8.0,.91,obstacle);
  const water=new Surface();
  for(const s of [-1,1]){
    const bx=s*9.68,bz=4.6;
    masonry.round(bx,bz,[[.86,-1.05],[.82,.92,palette.foot],[.59,1.36,palette.stone],[.42,2.36,palette.stone],
      [1.06,2.63,palette.cornice],[1.43,2.94,palette.pearl],[1.47,3.08,palette.gold],[1.32,3.12,palette.glass]],12);
    obstacle(bx,bz,.57,-.4,3.23);
    for(let j=0;j<5;j++){
      const a=(.2+j/4*.92)*s, dx=Math.sin(a),dz=Math.cos(a);
      const edge=(r,y,w)=>[bx+dx*r+dz*w,y,bz+dz*r-dx*w];
      const fall=[edge(1.28,3.13,-.065),edge(1.28,3.13,.065),edge(1.56,2.80,.065),edge(1.56,2.80,-.065)];
      water.face(fall,palette.glint);
      water.face([edge(1.56,2.80,-.065),edge(1.56,2.80,.065),edge(1.73,.02,.04),edge(1.73,.02,-.04)],j%2===0?0x72cec7:0x97e6d8);
    }
  }
  base.finish(group,lit,'临水石阶');masonry.finish(group,lit,'珐琅穹顶与拱廊');trim.finish(group,lit,'雕花与金饰');water.finish(group,bright,'溢流泉');
  return armillary(group,lit,bright,lowFX);
}
