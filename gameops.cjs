'use strict';
const { randomUUID } = require('node:crypto');

const games = new Set(['tug','practice','ball','volley','plane','run']);
const vehicles = new Set(['bike','moto','parking']);
const goal = 30;
const dayOf = ms => new Date(ms + 7 * 3600_000).toISOString().slice(0,10);

// Analytics uses a server identity, never a player ID. All dimensions are enumerated.
function makeSink(env, request, warn) {
  const { STRIX_GAMEOPS_URL: base, STRIX_GAMEOPS_SECRET: secret, STRIX_GAMEOPS_BUILD: build } = env;
  if (!base && !secret && !build) return null;
  let endpoint;
  try {
    const url = new URL(base);
    const local = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
    if ((!local || url.protocol !== 'http:') && url.protocol !== 'https:') throw Error();
    if (url.username || url.password || url.search || url.hash || !secret?.trim() || !build?.trim()) throw Error();
    endpoint = new URL('sdk/api/analytics/v1/sendEvent',url.href.replace(/\/?$/, '/'));
  } catch {
    warn('[GameOps] Kiểm tra STRIX_GAMEOPS_URL, STRIX_GAMEOPS_SECRET và STRIX_GAMEOPS_BUILD. Đang dùng thống kê nội bộ.');
    return null;
  }
  const device = randomUUID(), session = randomUUID();
  return async payload => {
    const res = await request(endpoint,{
      method:'POST', redirect:'error', signal:AbortSignal.timeout(4000),
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({
        device, session, secret, language:'vi', platform:'WebGL', gameVersion:'1.0.0',
        engineVersion:'Three.js r170', build:build.trim(), environment:env.STRIX_GAMEOPS_ENVIRONMENT || 'production',
        time:new Date().toISOString(), payload
      })
    });
    if (!res.ok || (await res.json()).success !== true) throw Error('Strix did not acknowledge the batch');
  };
}

function createGameOps({env=process.env, request=globalThis.fetch, now=Date.now, warn=console.warn}={}) {
  const send = makeSink(env,request,warn);
  let pending = new Map(), active = null, day = dayOf(now());
  const rooms = new Map();
  const counts = {visits:0,rides:0,passengers:0,catches:0,rounds:0,stars:0};
  const status = {mode:send ? 'strix' : 'local', delivered:0, failed:0};
  function record(metric, kind='', amount=1) {
    counts[metric] += amount;
    if (!send || !amount) return;
    const key = metric + '/' + kind;
    const row = pending.get(key) || {metric,kind:kind || 'campus',total:0};
    row.total += amount;
    pending.set(key,row);
  }
  function flush() {
    if (active) return active;
    if (!send || !pending.size) return Promise.resolve();
    const batch = pending;
    pending = new Map();
    const time = new Date(now()).toISOString();
    const payload = [...batch.values()].map(customData=>({type:'campusActivity',time,actions:{},customData}));
    // Never retry a batch with an unknown outcome: the upstream API has no idempotency key.
    active = send(payload).then(()=>{status.delivered++;},()=>{
      status.failed++;
      if (status.failed===1 || status.failed%10===0)
        warn('[GameOps] Strix chưa xác nhận gói thống kê. Trò chơi vẫn hoạt động.');
    }).finally(()=>{active=null;});
    return active;
  }
  const timer = send && setInterval(flush,60000);
  timer?.unref();
  function snapshot(room) {
    const today = dayOf(now());
    if (today !== day) { day=today; rooms.clear(); }
    return {day,goal,stars:rooms.get(room) || 0};
  }
  function activity(client, body) {
    const t=now();
    if (body.kind==='fish') {
      if (t-(client.lastCatchAt ?? -Infinity)<2000) return false;
      client.lastCatchAt=t;
      record('catches');
      return true;
    }
    if (!games.has(body.game)) return false;
    if (body.kind==='start') {
      // A player can leave a round and choose another game immediately.
      // Only the latest start is eligible for a single finish after one second.
      client.fairStarted=t;
      client.fairGame=body.game;
      return true;
    }
    if (body.kind!=='finish' || client.fairGame!==body.game || t-client.fairStarted<1000 ||
        !Number.isInteger(body.stars) || body.stars<0 || body.stars>3) return false;
    client.fairGame=null;
    record('rounds',body.game);
    record('stars',body.game,body.stars);
    const current = snapshot(client.room);
    if (!rooms.has(client.room) && rooms.size>=512) rooms.delete(rooms.keys().next().value);
    rooms.set(client.room,current.stars+body.stars);
    return true;
  }
  return {
    snapshot,activity,flush,
    visit:()=>record('visits'),
    ride(key,passenger) {
      const kind=key.split('-')[0];
      if (vehicles.has(kind)) record(passenger?'passengers':'rides',kind);
    },
    summary:()=>({...status,counts:{...counts},pending:pending.size}),
    async close() { clearInterval(timer); await active; await flush(); }
  };
}
module.exports = {createGameOps};
