const {makeServer}=require('../server');
const test=require('node:test');
const assert=require('node:assert/strict');
test('创建双人房、加入、轮次校验、同步击球、刷新重连和退出', {timeout:10000}, async t=>{
  const s=makeServer();
  await new Promise(r=>s.listen(0,'127.0.0.1',r));
  t.after(()=>{s.closeAllConnections();s.close();});
  const url='http://127.0.0.1:'+s.address().port;
  const call=(op,data)=>fetch(url+'/api/'+op,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
  const state=async player=>{
    const r=await call('stream',player);
    assert.equal(r.status,200);
    const reader=r.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf='';
    return async check=>{
      for(;;){
        if(!buf.includes('\n')){
          const {value,done}=await reader.read();assert.ok(!done);buf+=value;
        }
        while(buf.includes('\n')){
          const index=buf.indexOf('\n'),line=buf.slice(0,index);buf=buf.slice(index+1);
          const info=JSON.parse(line);
          if(check(info))return info;
        }
      }
    };
  };
  assert.equal((await fetch(url+'/health')).status,200);
  const a=await (await call('create',{})).json(),code=a.code;
  assert.match(code,/^\d{6}$/);
  const A=await state(a);
  const b=await (await call('join',{code})).json();
  const B=await state(b);
  const joined=x=>x.ready?.every(Boolean);
  const init=await A(joined);assert.deepEqual(init,await B(joined));
  assert.deepEqual(init.cues,[0,0]);
  for(const cue of [-1,7,2.5,'2',null]){
    assert.equal((await call('cue',{...a,cue})).status,400);
  }
  assert.equal((await call('cue',{...a,cue:6})).status,200);
  assert.equal((await call('cue',{...b,cue:2})).status,200);
  const selected=x=>x.cues?.[0]===6&&x.cues[1]===2;
  const equipped=await A(selected);
  assert.deepEqual(equipped,await B(selected));
  assert.deepEqual(equipped.game,init.game);
  assert.equal(equipped.seq,init.seq);
  const move={power:2,angle:0,top:0,side:0},seq=init.seq;
  assert.equal((await call('join',{code})).status,400);
  assert.equal((await call('shoot',{...b,move,seq})).status,400);
  assert.equal((await call('shoot',{...a,move,seq})).status,200);
  assert.equal((await call('shoot',{...a,move,seq})).status,400);
  const finished=x=>x.game?.shots===1&&!x.move;
  const after=await A(finished);
  assert.deepEqual(after.cues,[6,2]);
  assert.deepEqual(after,await B(finished));
  assert.equal(after.game.turn,1);assert.equal(after.game.hand,true);
  const again=await state(b);
  assert.deepEqual(await again(joined),after);
  assert.equal((await call('leave',a)).status,200);
  assert.equal((await call('join',{code})).status,404);
});
