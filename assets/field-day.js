import * as T from 'three';

const plank=0xb98451, green=0x275145, cream=0xffedba;
function block(parent,color,x,y,z,w,h,d) {
  const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),new T.MeshStandardMaterial({color}));
  mesh.position.set(x,y,z);parent.add(mesh);return mesh;
}
function board(root,x,y,z,width,height,title,caption,bg='#183f37') {
  const canvas=document.createElement('canvas');canvas.width=768;canvas.height=208;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle=bg;ctx.fillRect(0,0,768,208);
  ctx.strokeStyle='#ffda87';ctx.lineWidth=5;ctx.strokeRect(10,10,748,188);
  ctx.fillStyle='#fff9e5';ctx.textAlign='center';
  ctx.font='bold 64px "Segoe UI",sans-serif';ctx.fillText(title,384,95,708);
  ctx.font='bold 40px "Segoe UI",sans-serif';ctx.fillStyle='#ffdb8c';ctx.fillText(caption,384,162,704);
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  const panel=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map,toneMapped:false,side:T.DoubleSide}));
  panel.position.set(x,y,z);root.add(panel);
  return panel;
}

export function schoolSports({scene,pack,obstacle,npc,register}) {
  const yard=new T.Group();
  yard.name='Giáo dục quốc phòng • Dãy Tây';
  yard.position.set(-26,.34,-54.3);yard.rotation.y=Math.PI/2;
  scene.add(yard);
  const tables=[];
  for(let i=0;i<3;i++){
    const x=(i-1)*3.15;
    const table=new T.Group();table.position.x=x;
    table.name='Bàn học cụ '+(i+1);yard.add(table);
    block(table,plank,0,.82,0,2.42,.105,1.04);
    block(table,green,0,.887,0,2.17,.03,.85);
    block(table,0x72513a,0,.68,0,2.36,.19,.95);
    for(const side of [-1,1]){
      for(const end of [-1,1])block(table,0x394944,side*1.04,.39,end*.38,.08,.78,.08);
      block(table,0x394944,side*1.04,.14,0,.08,.08,.83);
    }
    // A solid painted wooden training silhouette, without functional components.
    block(table,0xc18949,-.58,.954,-.02,.49,.10,.23).rotation.y=.13;
    block(table,0x455158,-.08,.954,-.07,.63,.102,.18);
    block(table,0x96552c,-.26,.953,.104,.105,.10,.24).rotation.y=-.32;
    block(table,0x3a4143,.05,.953,.128,.17,.10,.263).rotation.y=.24;
    block(table,0xd99b53,.39,.954,-.07,.36,.10,.14);
    block(table,0x455158,.72,.954,-.07,.33,.09,.07);
    block(table,0xff7126,.87,.954,-.07,.105,.10,.09);
    board(table,0,.67,.49,1.24,.32,'BÀN 0'+(i+1),'HỌC CỤ MÔ PHỎNG');
    pack(table);tables.push(table);
    obstacle(new T.Box3(new T.Vector3(-26.52,.34,-54.3-x-1.21),new T.Vector3(-25.48,1.24,-54.3-x+1.21)));
  }
  for(const x of [-2.35,2.35])block(yard,0x40493c,x,1.55,-3.45,.08,3.1,.08);
  block(yard,0x69452b,0,2.74,-3.45,5.46,1.5,.085);
  board(yard,0,2.74,-3.4,5.36,1.41,'GIÁO DỤC QUỐC PHÒNG','THPT NGUYỄN KHUYẾN');
  pack(yard);
  const instructor=npc('Thầy giáo Quốc phòng','studentBoy',-27.54,-54.3,{training:true,instructor:true,dress:0x536448});
  instructor.root.rotation.y=Math.PI/2;
  instructor.root.scale.set(1.09,1.06,1.09);
  instructor.dialogue='Chọn một trong ba bàn, nhấn E để thực hành trên mô hình nhé!';
  const pupils=[];
  for(let i=0;i<8;i++){
    const side=i%2?1:-1;
    const px=-24.2+Math.floor(i/2)*1.35,pz=-54.3+side*(4.38+Math.floor(i/2)*.27);
    const student=npc('Học sinh Quốc phòng '+(i+1),i%4===1||i%4===2?'studentGirl':'studentBoy',
      px,pz,{training:true,dress:i%3?0x657945:0x617447});
    student.root.rotation.y=Math.atan2(-27.54-px,-54.3-pz);
    student.root.scale.setScalar(.95+.017*(i%4));
    pupils.push(student);
  }
  const lane=new T.Group();lane.name='Kéo co • Sân chính';
  lane.position.set(4.7,.34,-43);scene.add(lane);
  for(const side of [-1,1]){
    const color=side<0?0xc1342b:0x2071bd;
    block(lane,color,side*5.47,.017,0,9.1,.014,.093);
    for(const end of [-1,1]){
      block(lane,cream,side*5.4,.012,end*1.55,10.8,.012,.049);
      block(lane,color,side*1.65,.022,end*.92,.105,.012,1.25);
    }
  }
  block(lane,cream,0,.02,0,.105,.014,3.1);
  pack(lane);
  const rope=new T.Group();lane.add(rope);
  block(rope,0xdbac69,0,.058,0,20.6,.065,.07);
  block(rope,0xe74030,0,.066,0,.17,.08,.59);
  for(const side of [-1,1])block(rope,0x89663b,side*1.26,.88,0,.048,1.76,.048);
  board(rope,0,1.82,0,2.9,.79,'KÉO CO','10 ĐỎ   •   10 XANH','#154363');
  pack(rope);
  scene.updateMatrixWorld(true);
  register(tables,rope);
  return {rope,update(camera,time){
    const near=camera.position.distanceToSquared(yard.position)<65*65;
    yard.visible=near;
    for(const npc of [instructor,...pupils])npc.root.visible=near;
    if(near){
      instructor.arms[1].rotation.x=-.75-Math.sin(time*2)*.48;
      for(const [i,p] of pupils.entries())p.bodyPivot.rotation.y=.055*Math.sin(time+i);
    }
  }};
}

// Flat pieces of a classroom puzzle. Each cut spans the entire silhouette.
const silhouette='<path fill="#df9853" d="M6 50L141 67L189 50H265V114L155 108L13 147Z"/>'+
  '<path fill="#41525c" d="M154 45H364V108H307L322 174H268L252 107H204L184 160H148L163 104H154Z"/>'+
  '<path fill="#d99958" d="M323 46H459V100H323Z"/><path fill="#495d66" d="M457 59H573V85H457Z"/>'+
  '<path fill="#ff7126" d="M562 54H596V90H562Z"/><path stroke="#fae4b9" opacity=".6" stroke-width="6" d="M25 79L115 84M173 63H276M338 64H444"/>';
const symbols=['●','▲','◆','★','✚'];
export function training({player,group,camera,hud,finish,flash,sound,station,ui}){
  player.visible=false;
  camera.position.set(-25.95,5.35,-54.3);camera.lookAt(-26,1,-54.3);
  ui.className='practice-board';
  ui.innerHTML='<div class="bench-label"></div><h3></h3><div class="blueprint"></div><div class="tray"></div><p></p>';
  ui.querySelector('.bench-label').textContent='QUỐC PHÒNG   /   BÀN 0'+(station||1)+'   /   MÔ HÌNH GỖ';
  const name=ui.querySelector('h3'),plan=ui.querySelector('.blueprint'),tray=ui.querySelector('.tray');
  const svg=i=>'<svg preserveAspectRatio="none" viewBox="'+i*120+' 0 120 185" aria-hidden="true">'+silhouette+'</svg>';
  const pieces=[],slots=[];
  let moves=0,errors=0,seconds=0,done=false;
  const order=[0,1,2,3,4];
  for(let i=4;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [order[i],order[j]]=[order[j],order[i]];
  }
  if(order.every((n,i)=>i===n))order.reverse();
  function refresh(){
    const take=moves<5;
    const next=take?order[moves]:moves-5;
    name.textContent=(take?'Tháo':'Ghép')+' mảnh có dấu '+symbols[next];
    ui.querySelector('p').textContent=take?'Chọn mảnh trên mô hình để đưa xuống khay.':'Tìm mảnh trên khay khớp với ô sáng.';
    for(const [i,slot] of slots.entries())slot.classList.toggle('next',!take&&i===next);
    const row=take?plan:tray;
    for(const p of pieces){
      const idx=[...row.children].indexOf(p.parentElement);
      p.disabled=idx===-1;
      p.querySelector('b').textContent=(idx<0?'':(idx+1)+'  ')+symbols[+p.value];
    }
  }
  const bays=order.map(()=>tray.appendChild(document.createElement('div')));
  for(let i=0;i<5;i++){
    const slot=document.createElement('div');plan.append(slot);slots.push(slot);
    slot.innerHTML=svg(i);
    const p=document.createElement('button');p.type='button';p.value=i;
    p.innerHTML=svg(i)+'<b></b>';slot.append(p);pieces.push(p);
    p.onclick=()=>{
      if(done||ui.hidden||p.disabled)return;
      if(i!==(moves<5?order[moves]:moves-5)){
        errors++;flash('Chưa khớp ký hiệu',false);return;
      }
      (moves<5?bays[moves]:slot).append(p);
      sound.effect('flower-pickup');
      moves++;
      if(moves===10){
        done=true;
        const score=Math.max(10,1000-Math.round(seconds*6)-errors*60);
        finish(score,score>=800?3:score>=550?2:1,'Hoàn thành 10 lượt trong '+seconds.toFixed(1)+' giây · '+errors+' lần chọn nhầm.');
      }else refresh();
    };
  }
  refresh();
  return {tick(dt){seconds+=dt;hud(moves+' / 10',Math.floor(seconds)+' s',moves/10);},
    key(code){
      const idx=Number(code.replace(/^(Digit|Numpad)/,''))-1;
      if(idx>=0&&idx<5)(moves<5?slots:bays)[idx].querySelector('button')?.click();
    }};
}
