'use strict';
// Exercises the same public HTTP endpoints as two phones. Always closes its own room.
const assert=require('node:assert/strict');
const Pool=require('./public/physics');

async function check(address,log=console.log){
  const base=new URL(address);
  if(!['http:','https:'].includes(base.protocol)||base.username||base.password||base.search||base.hash){
    throw Error('请提供游戏首页的 HTTP 或 HTTPS 地址，不带房间号。');
  }
  if(!base.pathname.endsWith('/'))base.pathname+='/';
  const control=new AbortController();
  const timeout=setTimeout(()=>control.abort(),30000);
  let stage='首页',host;
  async function request(path,data,signal=control.signal){
    const opts={signal,redirect:'manual'};
    if(data)Object.assign(opts,{method:'POST',headers:{'Content-Type':'application/json',Origin:base.origin},body:JSON.stringify(data)});
    const res=await fetch(new URL(path,base),opts);
    if(!res.ok){
      await res.body?.cancel();
      throw Error(path+' 返回 HTTP '+res.status+'，检查访问地址、代理路径与 Host 请求头。');
    }
    return res;
  }
  const post=async(op,data,signal)=>(await request('api/'+op,data,signal)).json();
  async function subscribe(player){
    const res=await request('api/stream',player);
    assert.match(res.headers.get('content-type')||'',/application\/x-ndjson/);
    const reader=res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer='';
    return async predicate=>{
      for(;;){
        const split=buffer.indexOf('\n');
        if(split<0){
          const {value,done}=await reader.read();
          if(done)throw Error('实时连接提前关闭');
          buffer+=value;
          continue;
        }
        const msg=JSON.parse(buffer.slice(0,split));
        buffer=buffer.slice(split+1);
        if(msg.type==='closed')throw Error(msg.msg);
        if(predicate(msg))return msg;
      }
    };
  }
  try{
    const html=await (await request('')).text();
    assert.match(html,/id="game"/);
    assert.match(html,/id="club"/);
    for(const asset of ['club.js','three.js'])assert.ok(html.includes('src="'+asset+'"'));
    for(const [,file] of html.matchAll(/(?:src|href)="([^"#?]+\.(?:js|css|svg))"/g)){
      assert.match(file,/^[\w.-]+$/);
      const asset=await request(file);
      assert.doesNotMatch(asset.headers.get('content-type')||'',/text\/html/);
      assert.ok((await asset.arrayBuffer()).byteLength>0);
    }
    stage='健康检查';
    assert.equal((await (await request('health')).json()).ok,true);
    log('通过 · 游戏首页、静态资源和健康检查');
    stage='建房与连接';
    host=await post('create',{});
    assert.match(host.code,/^\d{6}$/);
    const readHost=await subscribe(host);
    const guest=await post('join',{code:host.code});
    const readGuest=await subscribe(guest);
    async function synced(predicate){
      const [a,b]=await Promise.all([readHost(predicate),readGuest(predicate)]);
      assert.deepEqual(a,b,'两端状态不一致');
      return a;
    }
    const initial=await synced(m=>m.type==='state'&&m.ready.every(Boolean));
    log('通过 · 两名玩家加入同一房间并收到实时状态');
    stage='球杆和转杆同步';
    await post('cue',{...host,cue:3});
    await post('cue',{...guest,cue:6});
    await synced(m=>m.cues?.[0]===3&&m.cues[1]===6);
    const move={angle:0,power:2,side:0,top:0};
    await post('aim',{...host,seq:initial.seq,move});
    assert.deepEqual((await readGuest(m=>m.type==='aim')).move,move);
    stage='擦巧克同步';
    await post('chalk',{...guest,seq:initial.seq});
    assert.deepEqual(await readHost(m=>m.type==='chalk'),{type:'chalk',seat:1,seq:initial.seq});
    log('通过 · 两方球杆、转杆方向和擦巧克同步');
    stage='击球与自由球';
    const shoot=async(player,before,move)=>{
      const expected=Pool.play(before.game,move).game;
      await post('shoot',{...player,seq:before.seq,move});
      const result=await synced(m=>m.game?.shots===expected.shots&&!m.move);
      assert.equal(result.game.turn,expected.turn);
      assert.equal(result.game.hand,expected.hand);
      assert.deepEqual(result.game.last,expected.last);
      for(const b of expected.balls){
        const actual=result.game.balls[b.n];
        assert.equal(actual.down,b.down);
        assert.ok(Math.hypot(actual.x-b.x,actual.y-b.y)<.001,'球位不一致');
      }
      return result;
    };
    const next=await shoot(host,initial,move);
    assert.ok(next.game.hand&&next.game.turn===1);
    const last=await shoot(guest,next,{...move,x:500,y:85,angle:-Math.PI/2,power:31});
    assert.equal(last.game.turn,0);
    assert.deepEqual(last.game.last,[0]);
    log('通过 · 房主出杆、换手、客人摆放白球和击球结算');
    stage='退出房间';
    assert.equal((await post('leave',host)).ok,true);
    host=null;
    log('通过 · 测试房间已关闭');
  }catch(err){
    const why=control.signal.aborted?'等待实时数据超时，请检查代理是否关闭响应缓冲和压缩。':err.cause?.message||err.message;
    throw Error(stage+'失败，'+why);
  }finally{
    clearTimeout(timeout);
    control.abort();
    if(host)await post('leave',host,AbortSignal.timeout(3000)).catch(()=>{});
  }
}
module.exports=check;
if(require.main===module){
  check(process.argv[2]||'http://127.0.0.1:'+(process.env.PORT||8787)+'/')
    .catch(e=>{console.error(e.message);process.exitCode=1;});
}
