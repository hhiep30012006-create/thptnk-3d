import * as T from 'three';
import { groundShadow, halo } from './festival-world.js';

const {clamp,lerp} = T.MathUtils;
const cx=-46.59, cz=-126.1, floorY=.425, reach=1.05, win=5;
const approach=(x,target,step)=>x+clamp(target-x,-step,step);

// Six curved panels on one small sphere. The round owns the texture and geometry.
function makeBall(group) {
  const canvas=document.createElement('canvas');
  canvas.width=256;canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fffcdd';ctx.fillRect(0,0,256,128);
  for(let i=-1;i<6;i++){
    const x=i*256/6;
    ctx.fillStyle=i%2?'#ffc224':'#205dbe';
    ctx.beginPath();ctx.moveTo(x,0);
    ctx.bezierCurveTo(x+48,38,x-20,87,x,128);
    ctx.lineTo(x+31,128);ctx.bezierCurveTo(x+11,87,x+79,38,x+31,0);
    ctx.fill();
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const mesh=new T.Mesh(new T.SphereGeometry(.20,22,14),new T.MeshBasicMaterial({map,toneMapped:false}));
  group.add(mesh);
  return mesh;
}

export function volleyball({group,camera,player,team,ball,keys,hud,flash,finish,animate,sound}) {
  const rival=team[0], orb=makeBall(group);
  for(const member of team)member.root.visible=member===rival;
  ball.visible=false;
  player.visible=true;
  rival.root.rotation.set(0,0,0);
  player.rotation.set(0,Math.PI,0);
  const ring=halo(group,.78,0xffcf41,.07);
  ring.rotation.x=-Math.PI/2;
  const shadow=groundShadow(group,.23),feet=groundShadow(group,.39),other=groundShadow(group,.39);
  const projected=new T.Vector3();
  let home=0,away=0,x=0,cpu=0,clock=0,serveDelay=.85;
  let shot=null,autoX=null,armed=false,smash=false,swing=0,reply=0,rally=0;
  let previousAspect=0,ended=false;

  function frame(){
    if(previousAspect===camera.aspect)return;
    previousAspect=camera.aspect;
    const height=Math.max(8.8,10.8/camera.aspect);
    camera.position.set(cx, floorY+height, cz+11.6);
    camera.lookAt(cx,1.65,cz+1.45);
    camera.updateMatrixWorld();
  }
  function send(incoming,fast=false){
    // Use a lower, faster arc on well-timed hits. Force a change of direction on a long rally.
    const start=incoming?cpu:x;
    const dir=cpu>0?-1:1;
    const end=incoming ? (Math.random()-.5)*7.5 : dir*(fast||rally>=3?3.92:2.3+Math.random()*1.1);
    shot={incoming,start,end,t:0,duration:incoming?Math.max(1.24,1.85-rally*.12):fast?.93:1.36,
      rise:fast?1.92:3.14};
    autoX=null;armed=smash=false;
    if(incoming)reply=.38;else swing=.38;
    orb.position.set(cx+start,2.17,cz+(incoming?-5:5));
  }
  function aim(nx,ny,held){
    if(!held||!shot?.incoming)return;
    projected.set(cx+4.5,floorY,cz+5).project(camera);
    const pos=nx*4.5/projected.x;
    autoX=Math.abs(pos-shot.end)<1.25?shot.end:clamp(pos,-4.35,4.35);
  }
  function shoot(){
    if(!shot?.incoming)return;
    armed=true;
    if(shot.t>=.68 && Math.abs(x-shot.end)<=reach)smash=true;
  }
  function point(scored){
    if(scored)home++;else away++;
    flash(scored?'Bóng chạm sân đối thủ! +1':'Đối thủ ghi điểm',scored);
    shot=null;serveDelay=1.08;rally=0;
    autoX=null;armed=smash=false;
  }
  function tick(dt){
    if(ended)return;
    frame();clock+=dt;
    swing=Math.max(0,swing-dt);reply=Math.max(0,reply-dt);
    const direction=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
    if(direction)autoX=null;
    const oldX=x,oldCPU=cpu;
    x=clamp(autoX===null?x+direction*dt*6.25:approach(x,autoX,dt*6.3),-4.35,4.35);
    if(!shot){
      serveDelay-=dt;
      cpu=approach(cpu,0,dt*4.3);
      if((!home&&!away)||serveDelay<.38)orb.position.set(cx+cpu,2.17,cz-5);
      if(serveDelay<=0){
        if(Math.max(home,away)>=win){
          ended=true;
          finish(home,home===win?3:home>=3?2:home?1:0,
            (home>away?'Bạn thắng ':'Bạn thua ')+home+' – '+away+'.');
          return;
        }
        send(true);
      }
    }else{
      const s=shot;
      s.t+=dt/s.duration;
      const t=s.t;
      if(!s.incoming && t>.12 && t<=1.04)
        cpu=approach(cpu,s.end,dt*3.9);
      orb.position.set(cx+lerp(s.start,s.end,t),Math.max(floorY+.20,2.17+4*s.rise*t*(1-t)),
        cz+lerp(-5,5,t)*(s.incoming?1:-1));
      orb.rotation.x+=dt*(s.incoming?7:-7);orb.rotation.z+=dt*2.8;
      if(t>=1){
        if(s.incoming && armed && Math.abs(x-s.end)<=reach && t<=1.095){
          rally++;send(false,smash);sound.effect('flower-pickup');
        }else if(!s.incoming && Math.abs(cpu-s.end)<.88 && t<=1.12){
          send(true);
        }else if(orb.position.y<=floorY+.201)point(!s.incoming);
      }
    }
    const inRange=shot?.incoming && Math.abs(x-shot.end)<=reach;
    const green=inRange && shot.t>=.68;
    ring.visible=Boolean(shot?.incoming);
    if(ring.visible){
      ring.position.set(cx+shot.end,floorY+.085,cz+5);
      ring.material.color.setHex(green?0x63ff96:0xffd136);
      ring.scale.setScalar(1+.065*Math.sin(clock*11));
    }
    const speed=Math.abs(x-oldX)/(dt||1);
    const offset=animate(player,dt,speed,speed>4,true);
    const hand=Math.sin(Math.PI*swing/.38);
    player.position.set(cx+x,floorY+offset+.24*hand,cz+5.47);
    player.rotation.y=Math.PI-(x-oldX)*.56;
    const ready=green?1:0;
    for(const arm of player.userData.arms)arm.rotation.x=-.35-ready*1.35-hand*2.3;
    const stride=Math.abs(cpu-oldCPU)>.005?Math.sin(clock*14)*.47:0;
    const block=Math.sin(Math.PI*reply/.38);
    rival.root.position.set(cx+cpu,floorY+.14*block,cz-5.47);
    rival.legs[0].rotation.x=stride;rival.legs[1].rotation.x=-stride;
    for(const arm of rival.arms)arm.rotation.x=-.52-block*2.1;
    feet.position.set(cx+x,floorY+.012,cz+5.47);
    other.position.set(cx+cpu,floorY+.012,cz-5.47);
    shadow.position.set(orb.position.x,floorY+.015,orb.position.z);
    hud('Bạn  '+home+' – '+away+'  Đối thủ',
      !shot?'Đấu đến 5':!shot.incoming?'Qua lưới':smash?'Đập bóng!':armed?'Sẵn sàng đỡ':green?'Đánh ngay!':'Đón vòng vàng',home/win);
  }
  return {tick,aim,shoot};
}


