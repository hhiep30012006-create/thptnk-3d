import {training} from './field-day.js';
import {tug} from './rope-match.js';
import { volleyball } from './volleyball.js';
import * as T from 'three';
import { buildCountry, festivalSign, releaseRound } from './festival-world.js';
import { shootout, flight, relay } from './festival-sports.js';

const games = [
  {id:'tug', title:'Kéo co', place:'Giữa sân trường', color:'#ffd576', make:tug,
    intro:'Hai đội, mỗi đội 10 người. Cùng bạn bè chọn Đỏ hoặc Xanh. NPC sẽ thay các vị trí còn trống.',
    guide:'Nhấn Space hoặc chạm liên tục để kéo. Đưa dải băng qua vạch đội mình hoặc dẫn trước sau 20 giây.',
    tips:'Space hoặc chạm liên tục để kéo',levels:'10 đấu 10'},
  {id:'practice', title:'Tháo lắp súng mô hình', place:'Giáo dục quốc phòng', color:'#93c591', make:training,
    intro:'Tháo 5 mảnh của mô hình gỗ xuống khay rồi ghép lại theo ký hiệu. Càng nhanh và chính xác, điểm càng cao.',
    guide:'Chạm vào mảnh có ký hiệu được yêu cầu hoặc nhấn phím số tương ứng.',
    tips:'Chọn mảnh theo ký hiệu · Phím 1–5',levels:'10 lượt'},

  {id:'ball', title:'Loạt sút vàng', place:'Sân bóng', color:'#ffbe46', make:shootout,
    intro:'Quan sát thủ môn, sút 5 quả. Mỗi bàn được 100 điểm, trúng vòng vàng thêm 30.',
    guide:'Chạm vào khung thành để sút, hoặc ngắm bằng phím mũi tên và nhấn Space.',
    tips:'Chạm để sút   ·   ← ↑ ↓ → ngắm   ·   Space sút', levels:'1 / 3 / 5 bàn'},
  {id:'volley', title:'Bóng chuyền', place:'Sân bóng chuyền', color:'#6ecbc7', make:volleyball,
    intro:'Đấu đơn đến 5 điểm. Đón bóng ở vòng vàng rồi đánh qua lưới. Đánh đúng lúc để đập bóng chéo sân!',
    guide:'Di chuyển bằng A và D. Nhấn Space khi vòng chuyển xanh, hoặc chạm vòng vàng để tự chạy và đỡ bóng.',
    tips:'A D di chuyển   ·   Space đánh bóng   ·   Hoặc chạm vòng vàng', levels:'1 / 3 / 5 điểm'},
  {id:'plane', title:'Cánh thư mùa hạ', place:'Trên cao', color:'#68d7ce', make:flight,
    intro:'Lượn qua 12 vòng vàng, bay từ cổng trường đến sân bóng, ngắm kênh nước rồi vòng về dãy lớp.',
    guide:'Giữ A hoặc D để nghiêng cánh. Trên điện thoại, kéo ngang để chọn đường bay.',
    tips:'A D hoặc kéo ngang để lái', levels:'4 / 8 / 12 vòng'},
  {id:'run', title:'Tiếp sức sân trường', place:'Sân chính', color:'#ff8764', make:relay,
    intro:'Chạy qua 8 viên pha lê theo đường chấm vàng. Né cột đèn và cây để rút ngắn thời gian.',
    guide:'Dùng WASD hoặc phím mũi tên. Bạn cũng có thể chạm vào sân để chạy tới đó.',
    tips:'W A S D hoặc chạm vào sân để chạy', levels:'Về đích / 28 s / 18 s'}
];

const el = id => document.getElementById(id);
const scoreText = (game, score) => game.id==='run' ? (score/10).toFixed(1).replace('.',',')+' s' : score+' điểm';
const earned = stars => '<span class="fair-stars" aria-label="'+stars+' trên 3 sao"><b>'+'★'.repeat(stars)+'</b>'+'★'.repeat(3-stars)+'</span>';
const grades = [0,1,2,3];

function illustration(id) {
  const common = '<path d="M0 84 Q62 54 126 80 T300 63 V140H0Z" fill="#153e3f" opacity=".14"/>'+
    '<circle cx="232" cy="34" r="20" fill="#ffefb1"/><path d="M11 36h65q-4-12-16-9q-15-23-28 0q-13-3-21 9" fill="ivory" opacity=".75"/>';
  const art = {
    tug:'<path fill="#e39547" d="M0 119Q150 86 300 119V140H0Z"/><path stroke="#714425" stroke-width="10" d="M0 80H300"/><path stroke="#fff3c4" stroke-dasharray="5 4" stroke-width="5" d="M0 80H300"/><path fill="#de3b34" d="M144 72H156L164 115 151 107 142 117Z"/>'+
      [0,1].map(i=>'<g transform="translate('+(i?300:0)+' 0) scale('+(i?-1:1)+' 1)"><path d="M72 86L90 98 76 121M72 89L55 115" stroke="#163444" stroke-width="12" fill="none"/><path d="M72 90L57 56" stroke="'+(i?'#2474ad':'#dc4131')+'" stroke-width="29"/><circle cx="53" cy="39" r="16" fill="#bf723f"/><path d="M36 45Q25 10 65 24L72 33Z" fill="#1b3544"/><path d="M61 61L88 81H116" stroke="#995433" stroke-width="11" fill="none" stroke-linecap="round"/></g>').join(''),
    practice:'<g transform="rotate(-8 150 70)"><rect x="37" y="24" width="226" height="98" rx="10" fill="#b37d49"/><rect x="43" y="30" width="214" height="84" rx="6" fill="#214d41"/><path fill="#f1be75" d="M60 60L116 64V83L60 96ZM165 54H209V73H165Z"/><path fill="#cbdbce" d="M121 54H160V78L155 95H143V78H121ZM214 58H245V67H214Z"/><path stroke="#f5d471" stroke-width="3" stroke-dasharray="3 5" d="M118 36V108M163 36V108M211 36V108"/></g>',

    ball:'<g transform="translate(153 34) skewY(-6)" stroke="#fff9dd" stroke-width="2" fill="none"><path fill="#18524f" fill-opacity=".54" stroke-width="6" d="M0 73V0H116V73"/><path d="M0 18H116M0 36H116M0 54H116 M20 0V73 M40 0V73 M60 0V73 M80 0V73 M100 0V73"/></g><path fill="#387f5d" d="M0 94L300 89V140H0Z"/><path d="M0 125L300 94" stroke="ivory" stroke-width="3"/><ellipse cx="91" cy="117" rx="53" ry="7" fill="#174145" opacity=".45"/><g transform="translate(97 68) rotate(-14)" fill="#143f43"><circle r="47" fill="#fffce9" stroke="#173f42" stroke-width="3"/><path d="M0-18L18-5 11 16 -12 16 -18-5ZM-13-44L0-34 14-44Q0-49-13-44 M-45-14L-35-6 -30-24 -34-31ZM45-14L35-6 30-24 34-31ZM-36 29L-26 25 -13 38 -18 43ZM36 29L26 25 13 38 18 43Z"/><path fill="none" stroke="#143f43" stroke-width="2" d="M0-34V-16M-32-14L-16-5 M32-14L16-5 M-26 26L-11 14 M26 26L11 14"/></g>',
    volley:'<defs><pattern id="vnet" width="10" height="10" patternUnits="userSpaceOnUse"><path d="M0 10V0H10" fill="none" stroke="#164a56" stroke-width="2"/></pattern></defs>'+
      '<g transform="rotate(7 150 70)"><path fill="url(#vnet)" d="M-10 56H310V113H-10Z"/><path stroke="ivory" stroke-width="6" d="M-10 56H310M-10 113H310"/></g>'+
      '<path stroke="#fff9da" stroke-width="4" d="M34 91L122 42M76 107L145 70"/><g transform="translate(147 64) rotate(17)"><circle r="46" fill="#fff9dc" stroke="#174354" stroke-width="3"/>'+
      [0,120,240].map(a=>'<g transform="rotate('+a+')"><path fill="#225fad" d="M0 0Q-15-19 0-46A46 46 0 0 1 18-42Q2-26 0 0"/><path fill="#f9bc29" d="M0 0Q7-27 20-41A46 46 0 0 1 35-29Q13-20 0 0"/></g>').join('')+'</g>',
    plane:'<path d="M-5 101Q47 140 67 102C89 56 15 54 31 86S115 81 136 76" stroke="#1c6d71" stroke-dasharray="5 6" stroke-width="3" fill="none"/><g stroke-linejoin="round"><path d="M65 53L254 17 174 116 132 85 104 104 105 73Z" fill="#fffbea" stroke="#153e3f" stroke-width="3"/><path d="M105 73L254 17 132 85 104 104Z" fill="#5598ad"/><path d="M132 85L104 104 126 77 254 17Z" fill="#17576a"/><path d="M159 104L211 55 168 111Z M81 50L142 38 92 65Z" fill="#fa603a"/></g><path d="M230 90h63q-7-10-17-8q-17-23-26-1q-14-3-20 9" fill="#fff9e4"/>',
    run:'<path d="M0 106L300 74V140H0Z" fill="#cb4c39"/><path d="M0 113L300 79 M10 140L300 87M145 140L300 96" stroke="#ffeaba" stroke-width="3"/><g transform="translate(182 20)"><path d="M0 0V86" stroke="#143f43" stroke-width="5"/><path d="M0 0L76 13V54L0 40Z" fill="#fff5cc"/><path d="M0 0L19 3V23L0 20ZM38 6L57 10V30L38 26ZM19 23L38 26V46L19 43ZM57 30L76 33V54L57 50Z" fill="#154442"/></g><g fill="none" stroke="#183942" stroke-linecap="round" stroke-linejoin="round"><path stroke-width="12" d="M117 41L89 37 72 53M112 42L131 59 155 45 M100 70L135 77 121 111 M100 70L78 95 42 85"/><path stroke-width="24" stroke="#fff6ce" d="M116 42L102 67"/><circle cx="132" cy="23" r="13" fill="#183942"/></g>'
  };
  return '<svg viewBox="0 0 300 140" aria-hidden="true" preserveAspectRatio="xMidYMid slice">'+common+art[id]+'</svg>';
}

function souvenir(profile,records) {
  const canvas=document.createElement('canvas');
  canvas.width=1500; canvas.height=900;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#103c40';ctx.fillRect(0,0,1500,900);
  ctx.fillStyle='#fff5da';ctx.fillRect(34,34,1432,832);
  ctx.strokeStyle='#d7913d';ctx.lineWidth=3;ctx.strokeRect(58,58,1384,784);
  for(let j=0;j<4;j++){
    ctx.save();ctx.translate(j%2?1400:100,j<2?100:800);
    for(let i=0;i<5;i++){
      ctx.rotate(Math.PI*2/5);ctx.fillStyle=i===2?'#ff9358':'#e44c35';
      ctx.beginPath();ctx.ellipse(0,-30,18,29,0,0,7);ctx.fill();
    }
    ctx.fillStyle='#ffcc56';ctx.beginPath();ctx.arc(0,0,13,0,7);ctx.fill();
    ctx.restore();
  }
  const text=(s,y,size,color='#153e3f',x=750,width=1250)=>{
    ctx.textAlign='center';ctx.fillStyle=color;ctx.font='bold '+size+'px "Segoe UI",sans-serif';
    ctx.fillText(s,x,y,width);
  };
  text('THPT NGUYỄN KHUYẾN     •     VĨNH BẢO, HẢI PHÒNG',139,32);
  text('Hội thao Phượng Đỏ',274,100,'#c33d2e');
  text('KỶ NIỆM NGÀY HỘI TRONG GAME',342,28,'#94703d');
  text(profile.name,461,68);
  text('Lớp '+profile.className+'    ·    Niên khóa '+profile.year+' – '+(+profile.year+3),523,32);
  for(const [i,g] of games.entries()){
    const x=750+(i%3-1)*398,y=Math.floor(i/3)*106,r=records[g.id];
    text('★'.repeat(r?.stars||0),573+y,32,'#cd7c0a',x);
    text(g.title,607+y,25,'#153e3f',x,300);
    text(r?scoreText(g,r.best):'Chưa chơi',638+y,23,'#b54334',x);
  }
  text('THPT NGUYỄN KHUYẾN 3D     /     '+new Date().toLocaleDateString('vi-VN'),807,23);
  const link=document.createElement('a');
  link.download='Phuong-Do-'+profile.className+'.png';
  link.href=canvas.toDataURL('image/png');link.click();
}

export function createFestival(env) {
  const {scene,camera,controller,sound,profile,player,team,ball,reset,canStart,notice,animate,
    collides,floor,ambient,settle,hideChat}=env;
  const ui=el('sportUI');
  const modal=el('fair'), menu=el('fairMenu'),panel=el('fairPanel'),score=el('fairScore');
  const gamesBox=el('fairGames'),status=el('fairStatus'),toast=el('fairFlash');
  const keys=new Set();
  let game=null,round=null, mode='home', group, hero, restored, storageKey,records={},time=0;
  let toastUntil=0,ptr=null,firstRender=false;
  const sessionRecords=new Map();
  function community(data) {
    const strip=el('fairCommunity');
    if(!strip)return;
    strip.hidden=!data;
    if(!data)return;
    const {stars,goal}=data;
    el('fairCommunityTitle').textContent=stars>=goal?'Cả trường đã đạt mục tiêu!':'Góp sao cùng cả trường';
    el('fairCommunityCount').textContent=stars+' / '+goal+' sao';
    const bar=el('fairCommunityBar');
    bar.max=goal;
    bar.value=Math.min(stars,goal);
  }
  function read() {
    const p=profile();
    storageKey='nk-fair-v1:'+JSON.stringify([p.name,p.className,p.year]);
    if(sessionRecords.has(storageKey)){records=sessionRecords.get(storageKey);return;}
    records={};
    try{
      const data=JSON.parse(localStorage.getItem(storageKey));
      for(const g of games){
        const r=data?.[g.id];
        if(r&&grades.includes(r.stars)&&Number.isFinite(r.best)&&r.best>=0)records[g.id]=r;
      }
    }catch{}
    sessionRecords.set(storageKey,records);
  }
  const count=()=>games.filter(g=>records[g.id]?.stars).length;
  function home() {
    clearRound();
    mode='home';modal.dataset.state=mode;menu.hidden=false;panel.hidden=true;
    const stamps=count();
    el('fairCount').textContent=stamps+' / '+games.length+' huy hiệu';
    el('fairPrize').hidden=stamps<3;
    el('fairReward').textContent=stamps>=3?'Đã mở máy bay vàng và thẻ kỷ niệm cá nhân.':'Giành ít nhất một sao ở 3 trò bất kỳ để mở máy bay vàng và thẻ kỷ niệm.';
    gamesBox.replaceChildren();
    for(const entry of games){
      const record=records[entry.id];
      const card=document.createElement('button');
      card.type='button';card.dataset.game=entry.id;
      card.style.setProperty('--poster',entry.color);
      card.innerHTML='<span class="fair-art">'+illustration(entry.id)+'</span><span class="fair-description"><small>'+entry.place+
        '</small><strong>'+entry.title+'</strong><span class="fair-record">'+earned(record?.stars||0)+
        '<span>'+(record?'Kỷ lục · '+scoreText(entry,record.best):'Chưa chơi')+'</span></span><span class="fair-cta">Vào chơi <b>↗</b></span></span>';
      card.onclick=()=>prepare(entry);
      gamesBox.append(card);
    }
    menu.scrollTop=0;
    el('fairClose').focus({preventScroll:true});
  }
  function open() {
    if(modal.open||!canStart())return;
    hideChat();reset();read();
    modal.showModal();document.body.classList.add('at-fair');
    home();
  }
  function enter(id,station){
    if(modal.open)return;
    open();
    if(modal.open)prepare(games.find(g=>g.id===id),station);
  }
  function clearRound() {
    round?.dispose?.();
    ui.hidden=true;ui.replaceChildren();ui.className='';
    el('fairPause').hidden=false;
    keys.clear();ptr=null;toast.hidden=true;
    arrow.hidden=true;
    if(!group)return;
    releaseRound(group);
    group=null;round=null;
    restored();
    restored=null;hero=null;
    reset();
    controller.firstFrame();
  }
  function leave() {
    clearRound();
    document.body.classList.remove('at-fair');
    mode='home';
    modal.close();
    reset();
  }
  function saveScene() {
    const nodes=[];
    const roster=team();
    for(const root of [hero,ball(),...roster.map(p=>p.root)]) {
      root.traverse(o=>{
        if(o.isMesh&&o!==root)return;
        nodes.push([o,o.position.clone(),o.quaternion.clone(),o.visible]);
      });
    }
    const gait={...hero.userData.gait};
    const {near,fov}=camera;
    camera.near=.1;
    camera.fov=58;
    camera.updateProjectionMatrix();
    const light=ambient.intensity, fog=scene.fog.density;
    return ()=>{
      Object.assign(hero.userData.gait,gait);
      camera.near=near;camera.fov=fov;camera.updateProjectionMatrix();
      for(const [node,pos,q,visible] of nodes) {
        node.position.copy(pos);node.quaternion.copy(q);node.visible=visible;
      }
      ambient.intensity=light;scene.fog.density=fog;
    };
  }
  function panelView(state,title,body,hint,action) {
    mode=state;
    modal.dataset.state=state;
    ui.hidden=true;panel.hidden=false;
    el('fairHeadline').textContent=title;
    el('fairCopy').textContent=body;
    el('fairHint').textContent=hint;
    el('fairPlay').textContent=action;
    el('fairPlay').focus({preventScroll:true});
    keys.clear();ptr=null;toast.hidden=true;
  }
  function prepare(entry,station) {
    clearRound();
    game=entry;
    modal.dataset.station=station||1;
    controller.suspend();reset();
    hero=player();
    restored=saveScene();
    group=new T.Group();group.name='Hội thao • '+entry.title;
    scene.add(group);
    settle(hero);
    menu.hidden=true;
    time=0;
    firstRender=true;
    el('fairName').textContent=entry.title;
    el('fairTips').textContent=matchMedia('(pointer: coarse)').matches ? {
      tug:'Chạm liên tục để kéo dây',
      practice:'Chạm mảnh có ký hiệu phù hợp',
      ball:'Chạm vào khung thành để sút',
      volley:'Chạm vòng vàng để chạy và đỡ bóng',
      plane:'Kéo ngang để lái máy bay',
      run:'Chạm đường chấm vàng để chạy'
    }[entry.id] : entry.tips;
    el('fairTag').textContent=entry.place+'  /  '+entry.levels;
    try{
      round=entry.make({group, camera, player:hero, team:team(), ball:ball(), keys, hud, flash, finish,guide,
        ui,network:env.network,props:env.props(),station,previous:records[entry.id],
        golden:count()>=3, collides,floor,animate,sound});
      panelView('ready',game.title,game.intro,round.guide||game.guide,entry.id==='tug'?'Vào chọn đội':'Bắt đầu');
      el('fairPause').hidden=Boolean(round.live);
      round.tick(0);
    }catch(error){
      console.error('Hội thao',error);leave();notice('Chưa mở được trò chơi. Bạn thử lại nhé.');
    }
  }
  function pause(){
    if(mode==='play'&&!round.live)panelView('pause','Tạm dừng',game.title,round.guide||game.guide,'Chơi tiếp');
  }
  function play(){
    if(mode==='result')prepare(game,+modal.dataset.station);
    if(mode!=='ready'&&mode!=='pause')return;
    if(mode==='ready')env.trackActivity?.('start',game.id);
    ui.hidden=!ui.childElementCount;
    mode='play';modal.dataset.state=mode;panel.hidden=true;
    modal.focus({preventScroll:true});firstRender=true;
    sound.effect('flower-pickup');
  }
  function hud(left,right,progress){
    if(score.textContent!==left)score.textContent=left;
    if(status.textContent!==right)status.textContent=right;
    el('fairBar').style.transform='scaleX('+progress+')';
  }
  const arrow=el('fairArrow');
  function guide(dx,dz,distance) {
    arrow.hidden=distance<4;
    if(arrow.hidden)return;
    const radius=Math.min(innerWidth,innerHeight)*.155;
    arrow.style.transform='translate(-50%,-50%) translate('+(radius*dx/distance)+'px,'+
      (radius*dz/distance)+'px) rotate('+Math.atan2(dz,dx)+'rad)';
  }
  function flash(label,good) {
    toastUntil=time+.83; toast.hidden=false;
    toast.dataset.good=String(good);toast.textContent=label;
    sound.effect(good?'flower-pickup':'warning');
  }
  function finish(value,stars,detail,replay) {
    env.trackActivity?.('finish',game.id,stars);
    const old=records[game.id];
    const better=!old||(game.id==='run'?value<old.best:value>old.best);
    const wasComplete=count()>=3;
    records[game.id]={best:better?value:old.best,stars:Math.max(stars,old?.stars||0)};
    if(game.id==='run') records.run.replay=better || (value===old.best&&!old.replay) ? replay : old.replay;
    let saved=true;
    try{localStorage.setItem(storageKey,JSON.stringify(records));}catch{saved=false;}
    const prize=!wasComplete&&count()>=3;
    el('fairTag').innerHTML=earned(stars);
    const hint=prize?'Về Hội thao để tải thẻ kỷ niệm và bay cùng máy bay vàng.':
      !stars?'Thử lại nhé! '+game.levels+' để nhận 1, 2, 3 sao.':
      (better?'Kỷ lục mới · ':'Kỷ lục · ')+scoreText(game,records[game.id].best)+'   /   '+count()+' huy hiệu';
    panelView('result',prize?'Đã mở quà Hội thao!':stars===3?'Tuyệt đỉnh!':stars?'Nhận huy hiệu!':'Suýt nữa thôi!',detail,
      hint+(saved?'':' Kỷ lục chỉ giữ đến khi đóng trang.'),'Chơi lại');
    sound.effect(stars?'flower-gift':'warning');
  }
  function paint(dt){
    ambient.intensity=Math.max(.94,ambient.intensity);
    scene.fog.density=game.id==='plane'?.0038:.0026;
    if(mode==='play'&&!document.hidden){
      const step=firstRender?0:Math.min(dt,.1);
      firstRender=false;
      time+=step;
      if(time>toastUntil)toast.hidden=true;
      round.tick(step);
    }
  }
  const launch=el('fairLaunch');
  const header=el('hud');
  new ResizeObserver(()=>{
    const bottom=header.getBoundingClientRect().bottom;
    launch.style.top=bottom>0?(bottom+6)+'px':'';
  }).observe(header);
  launch.onclick=open;
  el('fairClose').onclick=leave;
  el('fairBack').onclick=home;
  el('fairMenuBtn').onclick=home;
  el('fairPlay').onclick=play;
  el('fairPause').onclick=pause;
  el('fairPrize').onclick=()=>souvenir(profile(),records);
  modal.addEventListener('cancel',e=>{e.preventDefault();if(mode==='play'&&!round.live)pause();else if(mode==='home')leave();else home();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  window.addEventListener('blur',pause);
  const surface=el('fairPad');
  function pointer(e,held){
    round?.aim?.((e.clientX/innerWidth)*2-1,1-(e.clientY/innerHeight)*2,held);
  }
  surface.onpointerdown=e=>{
    if(mode!=='play'||ptr!==null||e.button!==0)return;
    e.preventDefault();ptr=e.pointerId;surface.setPointerCapture(ptr);pointer(e,true);
  };
  surface.onpointermove=e=>{
    if(mode==='play'&&(ptr===e.pointerId||ptr===null))pointer(e,ptr!==null);
  };
  surface.onpointerup=e=>{
    if(mode!=='play'||ptr!==e.pointerId)return;
    pointer(e,true);ptr=null;round.shoot?.();
  };
  surface.onpointercancel=()=>{ptr=null;};
  window.addEventListener('keydown',e=>{
    if(e.code==='Escape'||e.code==='Tab')return;
    if(!modal.open || mode!=='play')return;
    if(round.live && e.target.closest?.('#sportUI button'))return;
    if(round.key&&!e.repeat)round.key(e.code);
    if(e.code==='KeyP'){e.preventDefault();pause();return;}
    if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyS','KeyA','KeyD','Space'].includes(e.code))return;
    e.preventDefault();keys.add(e.code);
    if(e.code==='Space'&&!e.repeat)round.shoot?.();
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  return {
    open, enter, paint, leave, community,
    init(){
      buildCountry(scene);
      const sign=festivalSign(scene);
      if(env.props())env.props().sign=sign;
      return sign;
    },
    get active(){return modal.open;},
    get activeGame(){return round && (mode==='play'||mode==='pause') ? game.id : null;},
    get playing(){return Boolean(round);}
  };
}
