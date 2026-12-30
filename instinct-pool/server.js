'use strict';
const http=require('node:http');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {randomInt,randomBytes}=require('node:crypto');
const P=require('./public/physics.js');
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
const files=new Map();
for(const file of fs.readdirSync(path.join(__dirname,'public'))){
  const type=types[path.extname(file)];
  if(type)files.set('/'+file,{type,content:fs.readFileSync(path.join(__dirname,'public',file))});
}
function localIP(){
  const all=Object.values(os.networkInterfaces()).flat().filter(i=>!i.internal && i.family==='IPv4');
  return (all.find(i=>i.address.startsWith('192.168.'))||all[0])?.address;
}
function makeServer(){
  const rooms=new Map();
  const player=()=>({token:randomBytes(20).toString('hex'),stream:null,away:Date.now(),again:false});
  function reply(res,data,status=200){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));}
  const send=(p,data)=>{if(p?.stream&&!p.stream.destroyed)p.stream.write(JSON.stringify(data)+'\n');};
  function state(room){
    return {type:'state',code:room.code,game:room.game,move:room.move,at:room.start?Date.now()-room.start:0,
      cues:room.seats.map(p=>p?.cue||0),faces:room.seats.map(p=>p?.face||null),ready:room.seats.map(p=>!!p?.stream),again:room.seats.map(p=>!!p?.again),seq:room.seq,aim:room.aim};
  }
  function sync(room){const data=state(room);room.seats.forEach(p=>send(p,data));}
  function closeRoom(room,msg){
    clearTimeout(room.timer);
    rooms.delete(room.code);
    for(const p of room.seats){send(p,{type:'closed',msg});p?.stream?.end();}
  }
  const heartbeat=setInterval(()=>{
    for(const r of rooms.values()){
      if(r.seats.some(p=>p&&!p.stream&&Date.now()-p.away>120000)){
        closeRoom(r,'玩家离线超过两分钟，房间已关闭');continue;
      }
      r.seats.forEach(p=>send(p,{type:'ping'}));
    }
  },10000);
  heartbeat.unref();
  const server=http.createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store, no-transform');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    try{
      const url=new URL(req.url,'http://localhost');
      if(req.method==='GET'||req.method==='HEAD'){
        if(url.pathname==='/health')return reply(res,{ok:true});
        const file=files.get(url.pathname==='/'?'/index.html':url.pathname);
        if(!file)return reply(res,{error:'页面不存在'},404);
        res.writeHead(200,{'Content-Type':file.type+'; charset=utf-8'});res.end(file.content);return;
      }
      const fail=(error,status=400)=>reply(res,{error},status);
      if(req.method!=='POST'||!req.headers['content-type']?.startsWith('application/json'))return fail('请求格式有误');
      if(req.headers.origin && new URL(req.headers.origin).host!==req.headers.host)return fail('请在游戏页面操作',403);
      let body='';
      const limit=url.pathname==='/api/face'?70000:4096;
      for await(const chunk of req){body+=chunk;if(body.length>limit)return fail('请求过长',413);}
      const data=JSON.parse(body), op=url.pathname;
      if(!data||typeof data!=='object')return fail('请求格式有误');
      let {code,token}=data;
      if(op==='/api/create'){
        if(rooms.size>=300)return fail('房间已满，请稍后再试');
        do{code=String(randomInt(100000,1000000));}while(rooms.has(code));
        const host=player();
        rooms.set(code,{code,seats:[host,null],game:P.newGame(),seq:1,move:null,aim:null});
        const local=!req.headers['x-forwarded-proto']&&/^(localhost|127\.0\.0\.1)(:|$)/.test(req.headers.host);
        return reply(res,{code,token:host.token,seat:0,ip:local?localIP():undefined});
      }
      const room=rooms.get(code);
      if(!room)return fail('房间不存在或已关闭',404);
      if(op==='/api/join'){
        if(room.seats[1])return fail('房间已有两位玩家');
        const guest=player();
        room.seats[1]=guest;
        return reply(res,{code,token:guest.token,seat:1});
      }
      const idx=room.seats.findIndex(p=>p&&p.token===token);
      if(idx<0)return fail('连接已失效，请重新加入',403);
      const p=room.seats[idx];
      if(op==='/api/stream'){
        res.writeHead(200,{'Content-Type':'application/x-ndjson','X-Accel-Buffering':'no','Connection':'keep-alive'});
        res.flushHeaders();
        const old=p.stream;
        p.stream=res;
        if(old){old.end(JSON.stringify({type:'closed',msg:'已在其他页面接管座位'})+'\n');}
        res.on('close',()=>{
          if(p.stream!==res)return;
          p.stream=null;p.away=Date.now();
          if(rooms.has(code))sync(room);
        });
        sync(room);return;
      }
      if(op==='/api/leave'){closeRoom(room,'对方已离开，房间已关闭');return reply(res,{ok:true});}
      if(op==='/api/cue'){
        if(!Number.isInteger(data.cue)||data.cue<0||data.cue>6)return fail('无效球杆');
        p.cue=data.cue;sync(room);return reply(res,{ok:true});
      }
      if(op==='/api/face'){
        const face=data.face??null;
        if(face!==null&&(typeof face!=='string'||face.length>60000||
          !/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(face)))return fail('无效贴图');
        const now=Date.now();
        if(now-(p.faceAt||0)<1000)return fail('换脸太频繁，稍等一下');
        p.faceAt=now;p.face=face;sync(room);return reply(res,{ok:true});
      }
      if(!room.seats.every(s=>s?.stream))return fail('等待另一位玩家连接');
      if(room.move||data.seq!==room.seq)return fail('球局已更新，请稍后再试');
      if(op==='/api/chalk'){
        const now=Date.now();
        if(room.game.winner!==null||now-(p.chalk||0)<P.chalkMs)return fail('请稍后再擦巧克');
        p.chalk=now;
        send(room.seats[1-idx],{type:'chalk',seat:idx,seq:room.seq});
        return reply(res,{ok:true});
      }
      if(op==='/api/taunt'){
        const now=Date.now();
        if(!Number.isInteger(data.taunt)||data.taunt<0||data.taunt>9)return fail('无效语音');
        if(now-(p.taunt||0)<3000)return fail('语音冷却中');
        p.taunt=now;
        send(room.seats[1-idx],{type:'taunt',seat:idx,taunt:data.taunt,seq:room.seq});
        return reply(res,{ok:true});
      }
      if(op==='/api/again'){
        if(room.game.winner===null)return fail('对局尚未结束');
        p.again=true;
        if(room.seats.every(s=>s.again)){
          room.game=P.newGame(false,room.game);room.seq++;room.aim=null;
          room.seats.forEach(s=>s.again=false);
        }
        sync(room);return reply(res,{ok:true});
      }
      if(room.game.turn!==idx||room.game.winner!==null)return fail('请等待你的回合');
      const m=data.move;
      if(!P.checkInput(room.game,m))return fail('请选择有效的白球位置和击球力度');
      const move={angle:m.angle,power:m.power,side:m.side,top:m.top};
      if(room.game.hand){move.x=m.x;move.y=m.y;}
      if(op==='/api/aim'){
        room.aim=move;
        send(room.seats[1-idx],{type:'aim',move,seq:room.seq});
        return reply(res,{ok:true});
      }
      if(op!=='/api/shoot')return fail('未知操作');
      const result=P.play(room.game,move);
      room.move=move;room.start=Date.now();room.aim=null;room.seq++;
      sync(room);
      room.timer=setTimeout(()=>{
        room.game=result.game;room.move=null;room.start=null;room.seq++;
        sync(room);
      },P.strokeMs+Math.ceil(result.steps*1000/P.HZ)+105);
      return reply(res,{ok:true});
    }catch{
      if(!res.headersSent)reply(res,{error:'请求格式有误'},400);
      else res.end();
    }
  });
  server.on('close',()=>{
    clearInterval(heartbeat);
    for(const room of rooms.values())clearTimeout(room.timer);
    rooms.clear();
  });
  server.shutdown=()=>{
    server.close();
    for(const room of rooms.values())closeRoom(room,'服务器维护中，本局已结束');
    server.closeIdleConnections();
  };
  return server;
}
module.exports={makeServer,localIP};
if(require.main===module){
  const host=process.env.HOST||'0.0.0.0',port=Number(process.env.PORT||8787);
  if(!Number.isInteger(port)||port<1||port>65535){
    console.error('PORT must be an integer between 1 and 65535.');
    process.exit(1);
  }
  const server=makeServer();
  server.on('error',e=>{console.error(e.code==='EADDRINUSE'?'Port already in use: '+port:e.message);process.exitCode=1;});
  server.listen(port,host,()=>{
    const address=host==='0.0.0.0'?'127.0.0.1':host.includes(':')?'['+host+']':host;
    console.log('Instinct Pool   http://'+address+':'+port+'/');
    if(host==='0.0.0.0'&&localIP())console.log('LAN             http://'+localIP()+':'+port+'/');
    for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{
      server.shutdown();
      setTimeout(()=>server.closeAllConnections(),5000).unref();
    });
  });
}
