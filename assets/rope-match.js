import * as T from 'three';

const cx=4.7,cz=-43;
const sides=[-1,1];
const sideName=s=>s===-1?'Đỏ':'Xanh';
const tint=s=>s===-1?0xda3834:0x1775cb;

// A single instanced mesh draws all twenty students, the rope and the centre ribbon.
function teams(group) {
  const mesh=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial({roughness:.88}),480);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;
  const tmp=new T.Object3D(),color=new T.Color();
  const label=new T.Group();
  group.add(mesh,label);
  let count=0,paint=true,signature='';
  function part(x,y,z,w,h,d,shade,angle=0){
    tmp.position.set(x,y,z);tmp.scale.set(w,h,d);tmp.rotation.z=angle;tmp.updateMatrix();
    mesh.setMatrixAt(count,tmp.matrix);
    if(paint)mesh.setColorAt(count,color.set(shade));
    count++;
  }
  function limb(x,y,a,b,z,size,shade){
    part((x+a)/2,(y+b)/2,z,Math.hypot(x-a,y-b)+.026,size,size,shade,Math.atan2(b-y,a-x));
  }
  function draw(players,slide,t,power,fillVacancies){
    count=0;
    const key=JSON.stringify([fillVacancies,players]);
    if(signature!==key){
      signature=key;paint=true;
      for(const sprite of [...label.children]){
        sprite.material.map.dispose();sprite.material.dispose();label.remove(sprite);
      }
      for(const s of sides)players.filter(p=>p.side===s).forEach((p,i)=>{
        const c=document.createElement('canvas');c.width=256;c.height=64;
        const ctx=c.getContext('2d');
        ctx.fillStyle=p.me?'#ffe07c':'#163236';ctx.fillRect(0,0,256,64);
        ctx.font='bold 35px "Segoe UI",sans-serif';ctx.fillStyle=p.me?'#42290c':'#ffffff';ctx.textAlign='center';
        ctx.fillText(p.me?'Bạn':p.name,128,44,242);
        const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
        const tag=new T.Sprite(new T.SpriteMaterial({map,toneMapped:false,depthTest:false}));
        tag.scale.set(1.62,.405,1);tag.position.set(cx+s*(1.56+i*.944),2.36+(i%2)*.54,cz);
        tag.renderOrder=5;label.add(tag);
      });
    }
    label.position.x=slide;
    const mid=cx+slide;
    const ropeY=1.315+.044*Math.sin(t*12);
    part(mid,ropeY,cz,21.6,.081,.081,0xf4c57b);
    part(mid,ropeY,cz,.18,.12,.115,0xef422a);
    part(mid,ropeY-.28,cz,.145,.57,.048,0xffcb35,.17*Math.sin(t*7));
    // Empty places are filled only when the shared countdown expires.
    for(const s of sides){
      const teamSize=fillVacancies?10:players.filter(p=>p.side===s).length;
      for(let i=0;i<teamSize;i++){
        const x=mid+s*(1.56+i*.944);
        const z=cz+(i%2?.25:-.25);
        const skin=[0xb57750,0xe6ac7b,0xf6c396][(i+(s===1?1:0))%3];
        const dark=0x202e40,kit=tint(s),hair=0x33272b;
        const bend=.13+.04*Math.sin(t*10+i*.36)+.042*power;
        const hip=.99-.08*Math.sin(t*10+i*.36);
        const shoulder=x+s*bend,sy=hip+.44;
        for(const d of sides){
          const foot=x+d*.28, knee=x+d*.14-s*.122,zz=z+d*.081;
          part(foot,.395,zz,.246,.11,.137,0xf4ead6);
          limb(foot,.48,knee,.678,zz,.13,dark);
          limb(knee,.678,x,hip,zz,.156,dark);
        }
        part(x+s*bend*.5,hip+.215,z,.285,.535,.4,kit,-s*bend*2);
        part(x+s*.025,hip+.02,z,.294,.054,.41,0xfff1d0,-s*bend*2);
        part(shoulder,sy+.22,z,.29,.32,.311,skin);
        part(shoulder+s*.02,sy+.355,z,.32,.115,.33,hair);
        part(shoulder+s*.14,sy+.242,z,.066,.22,.317,hair);
        if(i%2)part(shoulder+s*.216,sy+.18,z,.119,.242,.14,hair,-s*.26);
        part(shoulder,sy+.302,z,.33,.052,.347,kit);
        for(const d of sides){
          part(shoulder-s*.15,sy+.206,z+d*.072,.02,.04,.035,dark);
          const hand=x-s*(.385+d*.077);
          const elbow=x-s*.109;
          limb(shoulder,sy,elbow,sy-.159,z+d*.205,.136,kit);
          const start=z+d*.205;
          const dx=hand-elbow,dz=cz-start;
          const len=Math.hypot(dx,dz,ropeY-sy+.159);
          tmp.position.set((hand+elbow)/2,(sy-.159+ropeY)/2,(cz+start)/2);
          tmp.scale.set(.1,.1,len);
          tmp.lookAt(hand,ropeY,cz);tmp.updateMatrix();mesh.setMatrixAt(count,tmp.matrix);
          if(paint)mesh.setColorAt(count,color.set(skin));
          count++;tmp.rotation.set(0,0,0);
          part(hand,ropeY,cz,.105,.126,.127,skin);
        }
      }
    }
    mesh.count=count;
    mesh.instanceMatrix.needsUpdate=true;
    if(paint){mesh.instanceColor.needsUpdate=true;paint=false;}
  }
  return draw;
}

export function tug({group,camera,player,hud,finish,ui,network,props,sound}){
  player.visible=false;props.rope.visible=false;
  if(props.sign)props.sign.visible=false;
  const spectators=new Map();
  function hideAvatars(){
    for(const {root} of network.remotePlayers.values()){
      if(!spectators.has(root))spectators.set(root,root.visible);
      root.visible=false;
    }
  }
  const draw=teams(group);
  const ticket=Math.random().toString(36).slice(2);
  let state={players:[],side:0,startsIn:null,offset:0,winner:null};
  let disposed=false,started=false,ended=false,busy=false,offline=false;
  let solo,rules,client,queued='',lastPull=-1,t=0,slide=0,power=0,next=0;
  ui.className='tug-ui';
  ui.innerHTML='<section><h3>Chọn đội kéo co</h3><p class="tug-note"></p><div class="teams">'+
    sides.map((s,i)=>'<button type="button" data-side="'+s+'"><b>Đội '+sideName(s)+'</b><strong></strong><span></span></button>').join('')+
    '</div><p class="tug-info" role="status"></p><button type="button" class="tug-start">Bắt đầu đếm ngược</button></section>'+
    '<div class="tug-meter"><b>Đỏ</b><div><i></i></div><b>Xanh</b></div>';
  const panel=ui.querySelector('section'),note=ui.querySelector('.tug-note'),info=ui.querySelector('.tug-info');
  const start=ui.querySelector('.tug-start'),meter=ui.querySelector('.tug-meter'),pin=ui.querySelector('i');
  const choices=[...ui.querySelectorAll('[data-side]')];
  const caption='Bạn có thể chơi một mình hoặc cùng bạn bè. Hết giờ chờ, NPC sẽ vào cho đủ 10 người mỗi đội.';
  note.textContent=caption;
  function show(s){
    state=s;
    const playing=s.side&&s.startsIn===0;
    if(playing&&!panel.hidden)ui.closest('dialog').focus({preventScroll:true});
    panel.hidden=Boolean(playing);meter.hidden=!playing;
    if(!playing){
      const locked=s.startsIn===0&&!s.side;
      for(const btn of choices){
        const side=Number(btn.dataset.side),roster=s.players.filter(p=>p.side===side);
        btn.querySelector('strong').textContent=roster.length+' người · '+(10-roster.length)+(locked?' NPC':' chỗ trống');
        btn.querySelector('span').textContent=roster.map(p=>p.me?'Bạn':p.name).join(', ')||'Chưa có người chơi';
        btn.setAttribute('aria-pressed',String(s.side===side));
        btn.disabled=locked||roster.length===10&&s.side!==side;
      }
      start.hidden=!s.side||s.startsIn!==null;
      if(!start.hidden&&s.waitSeconds)start.textContent='Bắt đầu đếm ngược · '+s.waitSeconds+' giây';
      info.textContent=locked?'Đang thi đấu · Còn '+Math.ceil(s.left/1000)+' giây':
        s.startsIn!==null?'Còn '+Math.ceil(s.startsIn/1000)+' giây · Bạn bè vẫn có thể vào đội.':
        s.side?'Bạn ở đội '+sideName(s.side)+'. Bạn có thể bắt đầu ngay.':'Chọn Đỏ hoặc Xanh để vào sân.';
    }
    if(playing&&s.winner!==null&&!ended){
      ended=true;
      const won=s.winner===s.side,drawn=s.winner===0;
      const score=s.hits*10+(won?200:drawn?50:0);
      const grade=won&&s.hits>=15?3:won?2:s.hits?1:0;
      finish(score,grade,(drawn?'Hai đội hòa nhau':('Đội '+sideName(s.winner)+' thắng!'))+' Bạn kéo được '+s.hits+' nhịp.');
    }
  }
  async function send(action,side){
    if(disposed||ended)return;
    if(busy){if(action!=='watch'&&action!=='state')queued=[action,side];return;}
    busy=true;
    try{
      if(!client&&!offline){
        client=network.id();
        if(!client&&t<2){
          info.textContent='Đang kết nối với sân trường…';
          if(action==='join')queued=[action,side];
          await new Promise(resolve=>setTimeout(resolve,240));
          return;
        }
      }
      let snapshot;
      if(client){
        const controller=new AbortController();
        const timer=setTimeout(()=>controller.abort(),2800);
        try{snapshot=await network.post('/api/tug',{id:client,ticket,action,side},controller.signal);}
        finally{clearTimeout(timer);}
      }else{
        if(!rules){
          rules=await import('./tug-rules.mjs');
          solo=rules.newMatch(Date.now());offline=true;
          note.textContent='Tập với NPC trên máy này. Kết nối máy chủ để kéo cùng bạn bè.';
        }
        const now=Date.now();
        rules.act(solo,'me','Bạn',action,side,now);
        snapshot=rules.snapshot(solo,'me',now);
      }
      if(!disposed)show(snapshot);
      else if(client&&action==='join')leave();
    }catch(e){
      if(disposed)return;
      if(e.status===404&&!state.side){client='';offline=true;}
      else if(e.status===409||e.status===403){info.textContent=e.message;panel.hidden=false;}
      else {info.textContent='Mất kết nối. Đang thử lại…';panel.hidden=false;}
    }finally{
      busy=false;
      if(queued){const args=queued;queued='';send(...args);}
    }
  }
  function leave(){
    if(client)network.post('/api/tug',{id:client,ticket,action:'leave'}).catch(()=>{});
  }
  for(const b of choices)b.onclick=()=>send('join',Number(b.dataset.side));
  start.onclick=()=>send('start');
  show(state);
  function shoot(){
    if(!state.side||state.startsIn!==0||ended||performance.now()-lastPull<295)return;
    lastPull=performance.now();power=1;send('pull');
  }
  function tick(dt){
    t+=dt;
    if(!ui.hidden&&(!started||t>=next)){
      started=true;next=t+(state.side ? .22 : .6);
      send(state.side?'state':'watch');
    }
    power=Math.max(0,power-dt*3.3);
    slide+=(state.offset*1.65-slide)*(1-Math.exp(-dt*11));
    hideAvatars();
    draw(state.players,slide,t,power,state.startsIn===0);
    const dist=Math.max(12,24.6/Math.max(.25,camera.aspect));
    const pitch=camera.aspect<.85 ? .89 : .48;
    camera.position.set(cx,1.23+dist*Math.sin(pitch),cz+dist*Math.cos(pitch));
    camera.lookAt(cx,1.23,cz);
    const near=dist*.36;
    if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix();}
    pin.style.left=(50+slide/1.65*50)+'%';
    const playing=state.side&&state.startsIn===0;
    hud(playing?'Đội '+sideName(state.side)+' · '+state.hits+' nhịp':'10 vs 10',
      playing?Math.ceil(state.left/1000)+' s':state.startsIn>0?'Chờ '+Math.ceil(state.startsIn/1000)+' s':'Chọn đội',
      playing?state.left/20000:state.startsIn>0&&state.waitSeconds?state.startsIn/(state.waitSeconds*1000):0);
  }
  return {tick,shoot,live:true,dispose(){
    disposed=true;leave();props.rope.visible=true;
    if(props.sign)props.sign.visible=true;
    for(const [root,visible] of spectators)root.visible=visible;
    spectators.clear();
  }};
}
