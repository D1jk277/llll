// Only the packaged app exposes the native listener. Browser guests use the
// regular HTTP protocol. The host's JS engine decides both players' shots.
(function(){
  if(!window.NativePool)return;
  let r,listener,streamId=0,timer,disconnected,beat;
  function random(){
    return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
  }
  function write(id,data,status=200){NativePool.respond(id,status,JSON.stringify(data));}
  function send(data){if(streamId)write(streamId,data,0);}
  function snapshot(){
    const m={type:'state',code:r.code,game:r.game,move:r.move,at:r.start?Date.now()-r.start:0,
      cues:r.cues.slice(),faces:r.faces.slice(),ready:[true,!!streamId],again:r.again,seq:r.seq,aim:r.aim};
    send(m);if(listener)listener(m);
  }
  function close(msg,inform){
    if(!r)return;
    clearTimeout(timer);clearTimeout(disconnected);clearInterval(beat);
    const m={type:'closed',msg};send(m);
    const old=listener;r=null;streamId=0;listener=null;NativePool.stop();
    if(inform&&old)old(m);
  }
  function action(op,data,index){
    if(op==='cue'){
      if(!Number.isInteger(data.cue)||data.cue<0||data.cue>6)throw Error('无效球杆');
      r.cues[index]=data.cue;snapshot();return {ok:true};
    }
    if(op==='face'){
      const face=data.face??null;
      if(face!==null&&(typeof face!=='string'||face.length>60000||
        !/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(face)))throw Error('无效贴图');
      r.faceAt=r.faceAt||[0,0];
      const now=Date.now();
      if(now-r.faceAt[index]<1000)throw Error('换脸太频繁，稍等一下');
      r.faceAt[index]=now;r.faces[index]=face;snapshot();return {ok:true};
    }
    if(op==='leave'){close('对方已离开，房间已关闭',index===1);return {ok:true};}
    if(!streamId)throw Error('等待好友连接');
    if(r.move||r.seq!==data.seq)throw Error('请等待本杆结束');
    if(op==='chalk'){
      const now=Date.now();
      if(r.game.winner!==null||now-r.chalk[index]<Pool.chalkMs)throw Error('请稍后再擦巧克');
      r.chalk[index]=now;
      const msg={type:'chalk',seat:index,seq:r.seq};
      if(index===0)send(msg);else listener(msg);
      return {ok:true};
    }
    if(op==='taunt'){
      const now=Date.now();
      if(!Number.isInteger(data.taunt)||data.taunt<0||data.taunt>9)throw Error('无效语音');
      r.taunt=r.taunt||[0,0];
      if(now-r.taunt[index]<3000)throw Error('语音冷却中');
      r.taunt[index]=now;
      const msg={type:'taunt',seat:index,taunt:data.taunt,seq:r.seq};
      if(index===0)send(msg);else listener(msg);
      return {ok:true};
    }
    if(op==='again'){
      if(r.game.winner===null)throw Error('对局尚未结束');
      r.again[index]=true;
      if(r.again.every(Boolean)){
        r.game=Pool.newGame(false,r.game);r.seq++;r.again=[false,false];r.aim=null;
      }
      snapshot();return {ok:true};
    }
    if(index!==r.game.turn||!Pool.checkInput(r.game,data.move))throw Error('无效击球');
    const {angle,power,top,side,x,y}=data.move,move={angle,power,top,side};
    if(r.game.hand)Object.assign(move,{x,y});
    if(op==='aim'){
      r.aim=move;
      const m={type:'aim',seq:r.seq,move};
      if(index===0)send(m);else listener(m);
      return {ok:true};
    }
    if(op!=='shoot')throw Error('无效操作');
    const result=Pool.play(r.game,move);
    r.start=Date.now();r.move=move;r.aim=null;r.seq++;snapshot();
    timer=setTimeout(()=>{
      r.game=result.game;r.seq++;r.move=r.start=null;snapshot();
    },Pool.strokeMs+Math.ceil(result.steps*1000/Pool.HZ)+105);
    return {ok:true};
  }
  function offline(){
    streamId=0;clearTimeout(disconnected);
    disconnected=setTimeout(()=>close('玩家离线超过两分钟，房间已关闭',true),120000);
    snapshot();
  }
  window.LAN={
    async request(op,body){
      if(op==='create'){
        const code=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
        const url=NativePool.start();
        if(!url)throw Error('未能创建房间，请检查 Wi-Fi 连接');
        r={code,game:Pool.newGame(),move:null,seq:1,again:[false,false],cues:[0,0],faces:[null,null],chalk:[0,0],aim:null};
        beat=setInterval(()=>send({type:'ping'}),6500);
        return {code,url,seat:0};
      }
      if(!r)throw Error('房间已关闭');
      return action(op,body,0);
    },
    subscribe(cb){listener=cb;snapshot();},
    disconnected(id){if(r&&id===streamId)offline();},
    receive(id,op,raw){
      try{
        const data=JSON.parse(raw);
        if(!r||!data||r.code!==data.code){write(id,{error:'房间不存在，请检查房间号'},404);return;}
        if(op==='join'){
          if(r.token)throw Error('房间已有两位玩家');
          r.token=random();offline();
          write(id,{code:r.code,seat:1,token:r.token});return;
        }
        if(!r.token||r.token!==data.token){write(id,{error:'座位已失效'},403);return;}
        if(op==='stream'){
          clearTimeout(disconnected);
          if(streamId)write(streamId,{type:'closed',msg:'已在其他页面接管座位'},-1);
          streamId=id;snapshot();return;
        }
        write(id,action(op,data,1));
      }catch(e){write(id,{error:e.message},400);}
    }
  };
})();
