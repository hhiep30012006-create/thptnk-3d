import * as T from 'three';
import { foldedPlane, groundShadow, halo, pennants } from './festival-world.js';

const {clamp,lerp,smoothstep} = T.MathUtils;
const point = (x,y,z) => new T.Vector3(x,y,z);
const up = point(0,1,0);
const glow = color => new T.MeshBasicMaterial({color,toneMapped:false});
const axis = (keys,plus,minus) => Number(keys.has(plus[0])||keys.has(plus[1]))-Number(keys.has(minus[0])||keys.has(minus[1]));
const horizontal = keys => axis(keys,['KeyD','ArrowRight'],['KeyA','ArrowLeft']);
const vertical = keys => axis(keys,['KeyW','ArrowUp'],['KeyS','ArrowDown']);
const timed = value => value.toFixed(1).replace('.',',')+' s';

export function shootout({group, camera, player, team, ball, keys, hud, flash, finish, sound}) {
  // West goal in the school GLB. Right on screen is negative world Z.
  const goal=-23.65, center=-135.7254, turf=.434, spot=-16.25;
  const keeper=team[0], floor=turf+.17;
  const ray=new T.Raycaster(), plane=new T.Plane(point(1,0,0),-goal);
  const hit=point(0,0,0);
  const reticle=halo(group,.155,0xfff5cc,.024);
  reticle.rotation.y=Math.PI/2;
  const bonus=halo(group,.38,0xffb928,.055);
  bonus.rotation.y=Math.PI/2;
  const under=groundShadow(group,.17), feet=groundShadow(group,.36), defender=groundShadow(group,.38);
  const targets=[[1.75,1.32],[-1.6,.57],[1.9,.62],[-1.87,1.46],[1.36,1.48]];
  let x=1.4,y=1.15,time=0,goals=0,stars=0,attempt=0,shot=null;
  for (const member of team) member.root.visible=member===keeper;
  keeper.root.rotation.set(0,Math.PI/2,0);
  ball.visible=true;
  player.visible=true;
  player.rotation.set(0,-Math.PI/2,0);
  for(const s of [-1,1]) {
    const pole=new T.Mesh(new T.CylinderGeometry(.036,.045,4.4,7),glow(0xfff3d1));
    pole.position.set(goal-2.2,turf+2.2,center+s*5.6);
    group.add(pole);
  }
  pennants(group,[goal-2.2,4.8,center-5.6],[goal-2.2,4.8,center+5.6],23,.63);
  function aim(nx,ny) {
    if(shot) return;
    ray.setFromCamera({x:nx,y:ny},camera);
    if(ray.ray.intersectPlane(plane,hit)) {
      x=clamp(center-hit.z,-3.1,3.1);
      y=clamp(hit.y-turf,.19,2.48);
    }
  }
  function shoot() {
    if(shot) return;
    const from=center-keeper.root.position.z;
    // The goalkeeper commits to the side he is covering. Watch his feet.
    const dive=Math.sign(from);
    const reach=smoothstep(Math.abs(from),.22,.94);
    shot={age:0,from,to:clamp(from+dive*reach*(.7+.1*attempt),-1.88,1.88),struck:false,judged:false};
    reticle.visible=false;
  }
  function tick(dt) {
    time+=dt;
    const camBack=Math.max(12.1,6.8/Math.max(camera.aspect,.32));
    camera.position.set(goal+camBack,turf+2.26,center);
    camera.lookAt(goal,turf+.54,center);
    const [bx,by]=targets[attempt];
    bonus.position.set(goal+.14,turf+by,center-bx);
    bonus.scale.setScalar(1+.06*Math.sin(time*6));
    if(!shot) {
      x=clamp(x+horizontal(keys)*dt*3.6,-3.1,3.1);
      y=clamp(y+vertical(keys)*dt*2.25,.19,2.48);
    }
    reticle.position.set(goal+.28,turf+y,center-x);
    reticle.material.color.setHex(Math.abs(x)<2.34&&y<1.78?0xffffff:0xff533b);
    const progress=shot?(shot.age+=dt):0;
    const t=clamp((progress-.27)/.48,0,1);
    const dive=shot?smoothstep(t,.12,1):0;
    const guard=shot?lerp(shot.from,shot.to,dive):Math.sin(time*(1.65+attempt*.23)) * 1.15;
    keeper.root.position.set(goal+.38,turf+Math.sin(Math.PI*dive)*.23,center-guard);
    keeper.bodyPivot.rotation.z=-clamp(guard,-1,1)*dive*.42;
    keeper.legs[0].rotation.x=.18;
    keeper.legs[1].rotation.x=-.18;
    keeper.arms[0].rotation.set(-.32,0,-.86-dive*.75);
    keeper.arms[1].rotation.set(-.32,0,.86+dive*.75);
    const approach=smoothstep(progress,0,.27);
    player.position.set(spot+1.17-.94*approach,turf,center+1.05-.85*approach);
    player.userData.legs[1].rotation.x= -1.12*Math.sin(smoothstep(progress,.16,.62)*Math.PI)+.52*Math.sin(smoothstep(progress,0,.24)*Math.PI);
    player.userData.arms[0].rotation.x=-.54*approach;
    player.userData.arms[1].rotation.x=.52*approach;
    feet.position.set(player.position.x,turf+.026,player.position.z);
    defender.position.set(goal+.38,turf+.026,center-guard);
    if(shot && progress>=.27 && !shot.struck) {sound.effect('kick');shot.struck=true;}
    if(shot && t===1 && !shot.judged) {
      const inside=Math.abs(x)<2.34 && y<1.78;
      const saved=inside && Math.abs(x-guard)<.67+.1*attempt && (y>.51 || Math.abs(x-guard)<.5);
      const scored=inside && !saved;
      const gold=scored && Math.hypot(x-bx,y-by)<.43;
      shot.judged=true;
      shot.saved=saved;
      shot.goal=scored;
      goals+=Number(scored);
      stars+=Number(gold);
      flash(gold?'Trúng hồng tâm!':scored?'Vào rồi!':saved?'Thủ môn cản phá!':'Ra ngoài!',scored);
    }
    const roll=Math.max(0,progress-.75);
    const rebound=shot?.saved?4.4*roll:shot?.goal?-Math.min(.78,roll*5):-roll*4;
    ball.position.set(lerp(spot,goal,t)+rebound,
      Math.max(floor,lerp(floor,turf+y,t)+.5*9.81*.48**2*t*(1-t)-4.9*roll**2),
      center-x*t-(shot?.saved?Math.sign(x)*roll:0));
    if(t>0) ball.rotation.z+=dt*15;
    under.position.set(ball.position.x,turf+.018,ball.position.z);
    hud('Quả '+(attempt+1)+' / 5',goals+' bàn · '+stars+' 🎯',attempt/5+t/5);
    if(progress>1.68) {
      attempt++;
      if(attempt===5) {
        finish(goals*100+stars*30,[1,3,5].filter(n=>goals>=n).length,
          goals+' bàn trong 5 lượt · '+stars+' lần trúng hồng tâm');
        return;
      }
      shot=null; x=0; y=1.05;
      reticle.visible=true;
    }
  }
  return {tick, aim, shoot};
}

export function flight({group, camera, player, keys, hud, flash, finish, golden}) {
  player.visible=false;
  const craft=foldedPlane(golden);
  group.add(craft);
  const curve=new T.CatmullRomCurve3([
    [8,18,20],[8,17,-29],[18,20,-81],[15,19,-136],[12,25,-197],
    [-21,27,-236],[-66,28,-201],[-62,26,-131],[-49,24,-76],[-25,18,-25],[12,22,-7],
    [47,25,-33],[47,26,-87],[20,23,-129],[-22,21,-128],[-24,19,-80],[5,18,-43]
  ].map(v=>point(...v)));
  curve.arcLengthDivisions=560;
  const length=curve.getLength(), duration=38;
  const rings=[0,-3.9,2.5,5.2,-2.4,-5.6,2.8,5.6,-2,-4.4,1,4.5].map((lane,i)=>{
    const at=.063+i*.081;
    const direction=curve.getTangentAt(at);
    const center=curve.getPointAt(at).addScaledVector(direction.clone().cross(up).normalize(),lane);
    const ring=halo(group,2.65,0xffbe3d,.18);
    ring.position.copy(center);
    ring.quaternion.setFromUnitVectors(point(0,0,1),direction);
    const rim=halo(ring,2.92,0xfff9dc,.045);
    const star=new T.Mesh(new T.OctahedronGeometry(.43),glow(0xffdc4c));
    star.scale.set(.75,1.25,.75);
    ring.add(star);
    return {at,lane,ring,rim,star};
  });
  const trails=[-1,1].map(side=>{
    const positions=new Float32Array(24*3);
    const geo=new T.BufferGeometry();
    const attr=new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage);
    geo.setAttribute('position',attr);
    const line=new T.Line(geo,new T.LineBasicMaterial({color:0xfff8db,transparent:true,opacity:.53}));
    line.frustumCulled=false;
    group.add(line);
    return {side,positions,geo,attr};
  });
  let elapsed=0,lane=0,velocity=0,next=0,hits=0,drag=null;
  const pos=point(0,0,0),tangent=point(0,0,0),right=point(0,0,0),target=point(0,0,0),wing=point(0,0,0);
  function tick(dt) {
    elapsed+=dt;
    const u=Math.min(1,elapsed/duration);
    const axisX=horizontal(keys);
    if(axisX) drag=null;
    const speed=drag===null?axisX*8.6:clamp((drag-lane)*7,-10,10);
    velocity=lerp(velocity,speed,1-Math.exp(-dt*9));
    lane=clamp(lane+velocity*dt,-7.5,7.5);
    curve.getPointAt(u,pos);
    curve.getTangentAt(u,tangent);
    right.crossVectors(tangent,up).normalize();
    craft.position.copy(pos).addScaledVector(right,lane);
    craft.position.y+=Math.sin(elapsed*3)*.12;
    craft.lookAt(target.copy(craft.position).sub(tangent));
    craft.rotateZ(-velocity*.045);
    craft.rotateX(.05);
    camera.position.copy(pos).addScaledVector(tangent,-(camera.aspect<.85?12:8.8)).addScaledVector(right,lane*.64);
    camera.position.y+=4.3;
    camera.lookAt(target.copy(pos).addScaledVector(tangent,6).addScaledVector(right,lane*.57));
    for(const {side,positions,geo,attr} of trails) {
      craft.localToWorld(wing.set(1.15*side,.23,1.08));
      positions.copyWithin(3,0,-3); wing.toArray(positions,0);
      attr.needsUpdate=true;
      geo.setDrawRange(0,Math.min(24,geo.drawRange.count===Infinity?1:geo.drawRange.count+1));
    }
    for(let i=next;i<rings.length;i++) {
      const item=rings[i];
      item.ring.visible=(item.at-u)*length<115;
      item.star.rotation.y=elapsed*3;
      item.ring.material.color.setHex(i===next?0xffb21b:0xffedab);
    }
    const goal=rings[next];
    if(goal && u>=goal.at) {
      const ok=Math.abs(goal.lane-lane)<2.65;
      goal.ring.visible=false;
      hits+=Number(ok);next++;
      flash(ok?'Qua vòng!':'Lỡ một vòng',ok);
    }
    const pending=rings[next];
    const hint=pending?Math.abs(pending.lane-lane)<2.5?'Giữ hướng':pending.lane<lane?'◀ Sang trái':'Sang phải ▶':'Về đích';
    hud(hits+' / 12 vòng',hint,u);
    if(u>=1) finish(hits*100,[4,8,12].filter(n=>hits>=n).length,'Bay qua '+hits+' trong 12 vòng');
  }
  return {tick,aim(nx,ny,held){if(held)drag=nx*8.3;}};
}

// Sample the route at 10 Hz in decimetres. A typical personal best takes
// under 2 KB. Longer walks still score, with a two-minute cap on the replay.
function paceMarker(group,previous) {
  const replay=previous?.replay;
  const {path,splits}=replay||{};
  if(!Array.isArray(path)||path.length<4||path.length>2402||path.length%2||
    !path.every(n=>Number.isInteger(n)&&Math.abs(n)<=600)||
    !Array.isArray(splits)||splits.length!==8||!splits.every(Number.isFinite))return null;
  const marker=new T.Mesh(new T.OctahedronGeometry(.37),glow(0x5af6ff));
  const rim=halo(group,.54,0x12e4ff,.052);
  rim.rotation.x=-Math.PI/2;
  group.add(marker);
  return {
    splits,
    move(time,x,z){
      const frame=time*10, i=Math.floor(frame)*2, ratio=frame%1;
      marker.visible=rim.visible=i+3<path.length;
      if(!marker.visible)return;
      const gx=lerp(path[i],path[i+2],ratio)/10, gz=lerp(path[i+1],path[i+3],ratio)/10;
      rim.position.set(gx,.43,gz);
      marker.position.set(gx,1.2,gz);
      marker.rotation.y=time*4;
      marker.visible=Math.hypot(gx-x,gz-z)>.65;
    }
  };
}

export function relay({group,camera,player,keys,hud,flash,finish,collides,floor,animate,guide,previous}) {
  const course=[[7,-29],[7,-41],[-5,-49],[-12,-44],[0,-36],[13,-37],[13,-50],[5,-55],[5,-43]];
  const trackY=.34;
  const flags=course.slice(1).map(([x,z],i)=>{
    const root=new T.Group();
    root.position.set(x,trackY,z);
    const ring=halo(root,1.56,0xffce45,.08);
    ring.rotation.x=-Math.PI/2;
    ring.position.y=.11;
    const flag=new T.Mesh(new T.OctahedronGeometry(.53),glow(0xffde53));
    flag.position.y=1.55;
    flag.scale.y=1.4;
    root.add(flag);
    const base=new T.Mesh(new T.CircleGeometry(1.52,36),new T.MeshBasicMaterial({
      color:0xff9636,transparent:true,opacity:.33,depthWrite:false
    }));
    base.position.y=.084;
    base.rotation.x=-Math.PI/2;
    root.add(base);
    group.add(root);
    root.visible=i===0;
    return {root,flag};
  });
  const dots=new T.InstancedMesh(new T.SphereGeometry(.088,6,4),glow(0xffeb87),18);
  dots.frustumCulled=false;
  group.add(dots);
  const matrix=new T.Matrix4(), shadow=groundShadow(group,.38);
  const direction=new T.Vector2();
  const ray=new T.Raycaster(), surface=new T.Plane(up,-trackY), aimPoint=point(0,0,0);
  let target=null,elapsed=0,index=0,speed=0;
  let [x,z]=course[0],y=trackY;
  const replay={path:[x*10,z*10],splits:[]};
  const pace=paceMarker(group,previous);
  player.visible=true;
  player.rotation.set(0,Math.PI,0);
  function aim(nx,ny,held) {
    if(!held)return;
    ray.setFromCamera({x:nx,y:ny},camera);
    if(!ray.ray.intersectPlane(surface,aimPoint))return;
    target=aimPoint;
    // Tapping on the dotted guide also works when the goal is off-screen.
    const [a,b]=course[index+1], dx=target.x-x,dz=target.z-z;
    const range=Math.hypot(dx,dz);
    if(range>.9 && (dx*(a-x)+dz*(b-z))>.974*range*Math.hypot(a-x,b-z))target.set(a,trackY,b);
  }
  function tick(dt) {
    elapsed+=dt;
    const dx=horizontal(keys), dz=-vertical(keys);
    if(dx||dz)target=null;
    direction.set(dx,dz);
    if(target) {
      direction.set(target.x-x,target.z-z);
      if(direction.length()<.24){direction.set(0,0);target=null;}
    }
    direction.normalize();
    speed=lerp(speed,direction.lengthSq()?7.9:0,1-Math.exp(-dt*15));
    const distance=dt*speed;
    const oldX=x,oldZ=z;
    function step(px,pz){
      if(px< -14.4||px>15.5||pz> -26||pz< -60)return;
      const py=floor(px,pz,y,.32);
      if(py!==null&&Math.abs(py-trackY)<.29&&!collides(px,pz,py)){x=px;z=pz;y=py;}
    }
    const steps=Math.max(1,Math.ceil(distance/.16));
    for(let i=0;i<steps&&distance>0;i++){
      step(x+direction.x*distance/steps,z);
      step(x,z+direction.y*distance/steps);
    }
    const moving=Math.hypot(x-oldX,z-oldZ);
    pace?.move(elapsed,x,z);
    if(elapsed<=120 && Math.floor(elapsed*10)>=replay.path.length/2){
      const k=clamp(1-(elapsed-replay.path.length/20)/dt,0,1);
      replay.path.push(Math.round(lerp(oldX,x,k)*10),Math.round(lerp(oldZ,z,k)*10));
    }
    if(moving>.001)player.rotation.y=Math.atan2(x-oldX,z-oldZ);
    const bob=animate(player,dt,moving/Math.max(dt,.001),true,true);
    player.position.set(x,y+bob,z);
    shadow.position.set(x,y+.04,z);
    // Cut away the canopies above the course while keeping the ground in frame.
    const zoom=clamp(1/camera.aspect,1,1.72);
    if(camera.near!==9.5*zoom){
      camera.near=9.5*zoom;
      camera.updateProjectionMatrix();
    }
    camera.position.set(x,13.5*zoom,z+2.5*zoom);
    camera.lookAt(x,.45,z-.65);
    const [a,b]=course[index+1], range=Math.hypot(a-x,b-z);
    guide(a-x,b-z,range);
    const flag=flags[index];
    flag.flag.rotation.y=elapsed*2;
    flag.flag.position.y=1.65+.19*Math.sin(elapsed*4);
    dots.count=Math.min(18,Math.floor(range/.66));
    for(let i=0;i<dots.count;i++){
      const k=(i+(elapsed*2)%1)/dots.count;
      dots.setMatrixAt(i,matrix.makeTranslation(lerp(x,a,k),.51,lerp(z,b,k)));
    }
    dots.instanceMatrix.needsUpdate=true;
    if(range<1.63) {
      flag.root.visible=false;
      const split=Math.round(elapsed*10);
      replay.splits.push(split);
      const delta=pace?split-pace.splits[index]:0;
      index++;
      const diff=delta===0?'':(delta<0?' · Nhanh hơn ':' · Chậm hơn ')+timed(Math.abs(delta)/10);
      flash(index===8?'Về đích!':'Mốc '+index+' / 8'+diff,true);
      if(index===8){
        finish(split,split<=180?3:split<=280?2:1,'Hoàn thành 8 mốc trong '+timed(elapsed),elapsed<=120?replay:null);
        return;
      }
      flags[index].root.visible=true;
    }
    hud('Mốc '+(index+1)+' / 8',timed(elapsed),index/8);
  }
  return {tick,aim,guide:pace?'Đua với kỷ lục '+timed(previous.best/10)+' của bạn. Dấu xanh chạy theo lượt nhanh nhất. Dùng WASD hoặc chạm đường chấm vàng.':null};
}
