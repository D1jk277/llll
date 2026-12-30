'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {makeServer}=require('../server');
const check=require('../check');

async function start(t){
  const server=makeServer();
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{
    if(server.listening)server.shutdown();
    server.closeAllConnections();
  });
  return {server,url:'http://127.0.0.1:'+server.address().port+'/'};
}

test('服务自检能在多个房间同时完成两方出杆并回收房间',{timeout:15000},async t=>{
  const {url}=await start(t);
  const all=await Promise.all(Array.from({length:4},async()=>{
    const steps=[];
    await check(url,msg=>steps.push(msg));
    return steps;
  }));
  for(const steps of all){
    assert.equal(steps.length,5);
    assert.match(steps.at(-1),/房间已关闭/);
  }
});

test('代理访问保留外部网址，状态探测支持 HEAD',async t=>{
  const {url}=await start(t);
  for(const path of ['','health','cues.js']){
    const head=await fetch(url+path,{method:'HEAD'});
    assert.ok(head.ok);
    assert.equal(await head.text(),'');
  }
  const headers={'Content-Type':'application/json',Origin:url.slice(0,-1),'X-Forwarded-Proto':'https'};
  const r=await fetch(url+'api/create',{method:'POST',headers,body:'{}'});
  assert.equal(r.status,200);
  const player=await r.json();
  assert.equal(player.ip,undefined);
  assert.equal((await fetch(url+'api/leave',{method:'POST',headers,body:JSON.stringify(player)})).status,200);
});

test('正常停止服务时通知玩家并关闭长连接',{timeout:5000},async t=>{
  const {server,url}=await start(t);
  const post=(op,data)=>fetch(url+'api/'+op,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  });
  const host=await (await post('create',{})).json();
  const stream=await post('stream',host);
  const closed=once(server,'close');
  server.shutdown();
  const lines=(await stream.text()).trim().split('\n').map(s=>JSON.parse(s));
  assert.deepEqual(lines.map(m=>m.type),['state','closed']);
  await closed;
});
