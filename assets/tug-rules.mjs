// Shared rules for a server room and an offline practice match. Only the host advances time.
const duration=20000, countdown=30000, limit=10;
export function newMatch(now) {
  return {players:new Map(),start:0,last:now,offset:0,winner:null};
}
export function advance(m,now) {
  if(!m.start||now<m.start||m.winner!==null)return;
  const end=Math.min(now,m.start+duration);
  // Each vacant slot pulls at a steady pace. A human replaces that contribution.
  let humans=0, balance=0;
  for(const p of m.players.values()){humans++;balance+=p.side;}
  while(m.last<end){
    const dt=Math.min(80,end-m.last);
    const sway=.025*Math.sin((m.last-m.start)*.003);
    m.offset+=dt*.001*(sway-.16*balance/Math.sqrt(humans||1));
    m.last+=dt;
    if(Math.abs(m.offset)>=1)break;
  }
  if(Math.abs(m.offset)>=1||end===m.start+duration){
    m.winner=Math.abs(m.offset)<.01?0:Math.sign(m.offset);
    m.offset=Math.max(-1,Math.min(1,m.offset));
  }
}
export function act(m,id,name,action,side,now){
  advance(m,now);
  const p=m.players.get(id);
  if(action==='leave'){m.players.delete(id);return;}
  if(action==='join'){
    if(m.winner!==null||now>=m.start&&m.start)return 'Trận đang diễn ra. Hãy chờ lượt tiếp theo.';
    if(side!==-1 && side!==1)return 'Hãy chọn đội.';
    const full=[...m.players.values()].filter(q=>q.side===side).length>=limit;
    if(full&&p?.side!==side)return 'Đội này đã đủ 10 người. Hãy chọn đội kia.';
    m.players.set(id,{name,side,hits:0,lastHit:0});
  }else if(action==='start'&&p&&!m.start){
    m.start=m.last=now+countdown;
  }else if(action==='pull'&&p&&m.start&&now>=m.start&&m.winner===null&&now-p.lastHit>=285){
    p.lastHit=now;p.hits++;
    m.offset+=p.side*.106/Math.sqrt(m.players.size);
    if(Math.abs(m.offset)>=1){m.winner=p.side;m.offset=p.side;}
  }
}
export function snapshot(m,id,now){
  const me=m.players.get(id);
  return {players:Array.from(m.players,([key,p])=>({name:p.name,side:p.side,me:key===id})),
    waitSeconds:countdown/1000,side:me?.side||0,hits:me?.hits||0,offset:m.offset,winner:m.winner,
    startsIn:m.start?Math.max(0,m.start-now):null,
    left:m.start?Math.max(0,m.start+duration-now):duration};
}
