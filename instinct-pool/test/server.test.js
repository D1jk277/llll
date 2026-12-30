const {makeServer}=require('../server');
const test=require('node:test');
const assert=require('node:assert/strict');
async function room(t){
  const s=makeServer();
  await new Promise(r=>s.listen(0,'127.0.0.1',r));
  t.after(()=>{s.shutdown();s.closeAllConnections();});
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
  return {call,state,code,a,b,A,B,joined,init};
}
test('对手能看到双方擦巧克，重复动作限流，动作不改变球局或回合', {timeout:10000}, async t=>{
  const {call,a,b,A,B,init}=await room(t);
  const seq=init.seq;
  for(const [player,read,seat] of [[a,B,0],[b,A,1]]){
    assert.equal((await call('chalk',{...player,seq:seq-1})).status,400);
    assert.equal((await call('chalk',{...player,seq})).status,200);
    assert.deepEqual(await read(m=>m.type==='chalk'),{type:'chalk',seq,seat});
    assert.equal((await call('chalk',{...player,seq})).status,400);
  }
  await call('cue',{...a,cue:2});
  for(const read of [A,B]){
    const after=await read(m=>m.cues?.[0]===2);
    assert.deepEqual(after.game,init.game);
    assert.equal(after.seq,seq);
    assert.equal(after.move,null);
  }
});
test('出杆后两端都不能插入擦巧克动作', {timeout:10000}, async t=>{
  const {call,A,a,b,init}=await room(t);
  const move={angle:0,power:85,side:0,top:0};
  assert.equal((await call('shoot',{...a,move,seq:init.seq})).status,200);
  const {seq}=await A(m=>!!m.move);
  for(const player of [a,b])assert.equal((await call('chalk',{...player,seq})).status,400);
});
test('创建双人房、加入、轮次校验、同步击球、刷新重连和退出', {timeout:10000}, async t=>{
  const {call,state,code,a,b,A,B,joined,init}=await room(t);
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
test('自定义贴图同步给对手，非法格式/超大/刷频被拒', {timeout:10000}, async t=>{
  const {call,a,b,A,B,init}=await room(t);
  assert.deepEqual(init.faces,[null,null]);
  const face='data:image/jpeg;base64,'+Buffer.from('fake-jpeg-bytes').toString('base64');
  for(const bad of ['http://x/y.png','data:image/gif;base64,AAAA','data:image/jpeg;base64,'+'A'.repeat(60001),123,{}]){
    assert.equal((await call('face',{...a,face:bad})).status,400);
  }
  assert.equal((await call('face',{...a,face})).status,200);
  const seen=await B(m=>m.faces?.[0]===face);
  assert.deepEqual(seen.faces,[face,null]);
  assert.deepEqual(seen.game,init.game);
  assert.equal(seen.seq,init.seq);
  // Rate limited: immediate second change rejected.
  assert.equal((await call('face',{...a,face:null})).status,400);
  // Opponent can set their own seat only.
  assert.equal((await call('face',{...b,face})).status,200);
  const both=await A(m=>m.faces?.[0]===face&&m.faces?.[1]===face);
  assert.deepEqual(both.faces,[face,face]);
});
