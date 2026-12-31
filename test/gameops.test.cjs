'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const { createGameOps } = require('../gameops.cjs');
const { summarize } = require('../ops/panel.js');

test('Local reports give counts only, including quoted and multiline CSV',()=>{
  assert.deepEqual(summarize('title,severity\n"abc,def",high\n"x\ny",low\n',true),[0,1,0,1,0,0]);
  assert.deepEqual(summarize('{"findings":[{"severity":"Medium"},{"severity":"critical"}]}',false),[1,0,1,0,0,0]);
  assert.throws(()=>summarize('{"findings":[{}]}',false));
  assert.deepEqual(summarize('\uFEFF[{"severity":"info"}]',false),[0,0,0,0,1,0]);
});

test('Switching games within a second counts only the newly completed round',()=>{
  let time=10000;
  const ops=createGameOps({env:{},now:()=>time});
  const user={room:'check'};
  assert.ok(ops.activity(user,{kind:'start',game:'ball'}));
  time+=650;
  assert.ok(ops.activity(user,{kind:'start',game:'volley'}));
  const result={kind:'finish',game:'volley',stars:2};
  assert.equal(ops.activity(user,result),false);
  time+=1600;
  assert.equal(ops.activity(user,{...result,game:'ball'}),false);
  assert.equal(ops.activity(user,result),true);
  assert.equal(ops.activity(user,result),false);
  assert.equal(ops.snapshot('check').stars,2);
  assert.equal(ops.summary().counts.rounds,1);
});

const config = {STRIX_GAMEOPS_URL:'https://gameops.example.org/',STRIX_GAMEOPS_SECRET:'test-only',STRIX_GAMEOPS_BUILD:'main'};

test('Anonymous Strix events, fair totals and the Vietnam day boundary', async t => {
  let time = Date.parse('2026-03-01T16:59:45Z');
  const sent=[];
  const ops = createGameOps({env:config, now:()=>time, request: async (url, options)=>{
    assert.equal(url.href,'https://gameops.example.org/sdk/api/analytics/v1/sendEvent');
    assert.equal(options.redirect,'error');
    sent.push(JSON.parse(options.body));
    return {ok:true,json:async()=>({success:true})};
  }});
  t.after(()=>ops.close());
  const user={id:'private-id',room:'private-room',sessionKey:'private-key',profile:{name:'private-name'}};
  ops.visit();
  ops.ride('moto-0',false);
  ops.ride('moto-0',true);
  ops.activity(user,{kind:'fish'});
  assert.equal(ops.activity(user,{kind:'start',game:'volley'}),true);
  time+=2000;
  const result={kind:'finish',game:'volley',stars:3};
  assert.equal(ops.activity(user,result),true);
  assert.equal(ops.activity(user,result),false);
  assert.equal(ops.snapshot(user.room).stars,3);
  assert.equal(ops.snapshot('second').stars,0);
  time+=20_000;
  assert.equal(ops.snapshot(user.room).stars,0);
  await ops.flush();
  assert.equal(sent.length,1);
  assert.doesNotMatch(JSON.stringify(sent),/private-/);
  assert.deepEqual(sent[0].payload.map(e=>e.customData.metric),['visits','rides','passengers','catches','rounds','stars']);
  assert.equal(sent[0].payload.at(-1).customData.total,3);
  assert.equal(ops.summary().delivered,1);
});

test('No outbound traffic without a configured endpoint, fail open for gameplay', async t => {
  const calls=[];
  for (const env of [{},{...config,STRIX_GAMEOPS_URL:'http://example.org'}]) {
    const ops=createGameOps({env,warn:()=>{},request:async()=>calls.push(1)});
    ops.visit();
    await ops.close();
    assert.equal(ops.summary().mode,'local');
  }
  assert.equal(calls.length,0);
  const ops=createGameOps({env:config,warn:()=>{},request:async()=>{throw Error('offline');}});
  t.after(()=>ops.close());
  ops.visit();
  await ops.flush();
  assert.equal(ops.summary().failed,1);
  assert.equal(ops.summary().counts.visits,1);
});

test('Two connected players share rides and see the same fair progress', {timeout:18000}, async t=>{
  const child = fork(path.resolve(__dirname,'../server.js'),[],{
    env:{...process.env,PORT:'0',GAMEOPS_LOCAL_PORT:'',STRIX_GAMEOPS_SECRET:'',STRIX_GAMEOPS_BUILD:'',STRIX_GAMEOPS_URL:''},silent:true
  });
  t.after(()=>child.kill());
  const [{port}] = await once(child,'message');
  const base='http://127.0.0.1:'+port+'/api/';
  const position={x:1.8,y:.34,z:-13.5,yaw:0};
  async function connect() {
    const {id,sessionKey,players}=await (await fetch(base+'connect?room=check')).json();
    assert.ok(sessionKey);
    assert.ok(players.every(p=>!('sessionKey' in p)));
    return {id,sessionKey};
  }
  async function post(route,who,body={},expected=200) {
    const res=await fetch(base+route,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...who,...body})});
    assert.equal(res.status,expected,route);
    return res.json();
  }
  const a=await connect();
  await post('join',a,{profile:{name:'Kiểm thử A'},position});
  const b=await connect();
  await post('join',b,{profile:{name:'Kiểm thử B'},position});
  await post('join',{id:a.id},{},404);
  const bike={key:'moto-0',position};
  await post('ride',a,{...bike,action:'take'});
  const shared=await post('ride',b,{...bike,action:'passenger',driver:a.id});
  assert.equal(shared.vehicles[0].passenger,b.id);
  const solo=await post('ride',b,{...bike,action:'park'});
  assert.equal(solo.vehicles[0].owner,a.id);
  assert.ok(!solo.vehicles[0].returnsAt);
  const parked=await post('ride',a,{...bike,action:'park'});
  assert.ok(Math.abs(parked.vehicles[0].returnsAt-Date.now()-30000)<2000);
  await post('activity',b,{kind:'fish'});
  await post('activity',b,{kind:'fish'},409);
  await post('chat',b,{text:'Chào bạn'});
  await post('activity',a,{kind:'start',game:'ball'});
  await new Promise(resolve=>setTimeout(resolve,1100));
  await post('activity',a,{kind:'finish',game:'ball',stars:2});
  for(const player of [a,b]){
    const {events}=await post('poll',player);
    assert.equal(events.find(e=>e.event==='community').data.stars,2);
    assert.ok(JSON.stringify(events).includes('Chào bạn'));
    assert.ok(!JSON.stringify(events).includes('sessionKey'));
    await post('leave',player);
  }
});
