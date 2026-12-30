// The same fixed-step model runs locally and on the room server.
(function (root) {
  'use strict';
  const W=1000, H=500, R=14.25, HZ=240, DT=1/HZ, STOP=4, GAP=0.055;
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

  // Coordinates are shared with the renderer. A ball must fit between two
  // finite cushion faces, then roll beyond the edge of the slate.
  const shape={corner:36,side:29,backCorner:20,backSide:24,depth:22};
  const {corner:C,side:S,backCorner:BC,backSide:BS,depth:D}=shape;
  const pockets=[],rails=[],lips=[];
  for(const y of [0,H]){
    const sy=y===0?1:-1;
    pockets.push([W/2,y-10*sy,24.8]);
    // Lip normal points back into the playing area. At a side pocket the
    // unsupported edge of the slate starts 5 units behind the cushion.
    lips.push({x:W/2,y:y-5*sy,nx:0,ny:sy,half:S});
    for(const x of [0,W]){
      const sx=x===0?1:-1;
      pockets.push([x-5*sx,y-5*sy,28.8]);
      lips.push({x:x+4*sx,y:y+4*sy,nx:sx*Math.SQRT1_2,ny:sy*Math.SQRT1_2,half:C*Math.SQRT1_2});
      function segment(a,b,c,d,jaw=false){
        const ax=x+sx*a,ay=y+sy*b,bx=x+sx*c,by=y+sy*d;
        const length=Math.hypot(bx-ax,by-ay);
        rails.push({ax,ay,bx,by,ux:(bx-ax)/length,uy:(by-ay)/length,length,jaw,
          x0:Math.min(ax,bx)-R,x1:Math.max(ax,bx)+R,y0:Math.min(ay,by)-R,y1:Math.max(ay,by)+R});
      }
      segment(C,0,W/2-S,0);
      segment(C,0,BC,-D,true);
      segment(W/2-S,0,W/2-BS,-D,true);
      segment(0,C,0,H/2);
      segment(0,C,-D,BC,true);
    }
  }
  function ball(n,x,y){return {n,x,y,vx:0,vy:0,down:false};}
  function rack(){
    const balls=[ball(0,249,250)];
    const order=[1,12,3,6,8,10,13,2,15,4,5,14,7,11,9];
    let i=0;
    for(let col=0;col<5;col++) for(let row=0;row<=col;row++){
      const n=order[i++];
      balls[n]=ball(n,738+col*(2*R+GAP)*Math.sqrt(.75),250+(row-col/2)*(2*R+GAP));
    }
    return balls;
  }
  function newGame(practice=false,previous=null){
    const round=previous ? previous.round+1 : 1;
    return {practice,round,score:previous ? previous.score.slice() : [0,0],turn:practice?0:(round-1)%2,
      balls:rack(),groups:[null,null],shots:0,run:0,hand:false,winner:null,note:'',last:[]};
  }
  function group(n){return n===0||n===8?null:n<8?'solid':'stripe';}
  function left(g,t){return g.balls.filter(b=>!b.down&&group(b.n)===t&&t).length;}
  function validPlace(balls,x,y){
    return Number.isFinite(x)&&Number.isFinite(y)&&x>=R&&y>=R&&x<=W-R&&y<=H-R&&
      pockets.every(([px,py,pr])=>Math.hypot(px-x,py-y)>pr+4)&&
      balls.every(b=>b.down||!b.n||Math.hypot(b.x-x,b.y-y)>=2*R+.02);
  }
  function restore(balls,n,x=249,y=250){
    const b=balls[n];
    b.down=true;
    const free=(a,c)=>validPlace(balls,a,c)&&(!n||balls[0].down||Math.hypot(balls[0].x-a,balls[0].y-c)>2*R+.02);
    if(!free(x,y)){
      search: for(let k=1;k<20;k++) for(let i=0;i<k*8;i++){
        const a=x+k*(2*R+1)*Math.cos(i*Math.PI/(4*k)),c=y+k*(2*R+1)*Math.sin(i*Math.PI/(4*k));
        if(free(a,c)){x=a;y=c;break search;}
      }
    }
    Object.assign(b,ball(n,x,y));
  }
  function checkInput(g,move){
    if(!move || g.winner!==null) return false;
    const {angle,power,side,top,x,y}=move;
    return [angle,power,side,top].every(Number.isFinite)&&Math.abs(angle)<=Math.PI*2+.0001&&power>=1&&power<=100&&
      side*side+top*top<=1.0001&&(!g.hand||validPlace(g.balls,x,y));
  }
  function start(g,move){
    if(!checkInput(g,move)) throw Error('请检查击球参数和白球位置');
    const balls=g.balls.map(b=>({...b}));
    const cue=balls[0],v=46+Math.pow(move.power*.01,1.24)*1954;
    if(g.hand){cue.x=move.x;cue.y=move.y;}
    cue.vx=v*Math.cos(move.angle);cue.vy=v*Math.sin(move.angle);
    return {balls,step:0,first:null,rail:false,pots:[],events:[],done:false,
      english:move.side,follow:move.top,fx:0,fy:0};
  }

  // Continuous circle vs. segment contact, including both rounded ends.
  // Find the first impact along this path, so fast shots cannot jump a jaw.
  function impact(b,r,dt,hit){
    const {ax,ay,bx,by,ux,uy,length}=r;
    const px=b.x-ax,py=b.y-ay,along=px*ux+py*uy;
    const h=py*ux-px*uy,v=b.vy*ux-b.vx*uy;
    const sign=h<0?-1:1;
    if(v*sign < -1e-9){
      const time=Math.max(0,(sign*R-h)/v);
      const at=along+time*(b.vx*ux+b.vy*uy);
      if(time<=dt&&time<hit.t&&at>=0&&at<=length){
        hit.t=time;hit.nx=-uy*sign;hit.ny=ux*sign;hit.jaw=r.jaw;
      }
    }
    const vv=b.vx*b.vx+b.vy*b.vy;
    if(vv<1e-10)return;
    for(let end=0;end<2;end++){
      const x=b.x-(end?bx:ax),y=b.y-(end?by:ay);
      const dot=x*b.vx+y*b.vy;
      if(dot>=0)continue;
      const disc=dot*dot-vv*(x*x+y*y-R*R);
      if(disc<=0)continue;
      const time=Math.max(0,(-dot-Math.sqrt(disc))/vv);
      if(time>dt||time>=hit.t)continue;
      const dx=x+b.vx*time,dy=y+b.vy*time;
      const norm=Math.hypot(dx,dy)||1;
      hit.t=time;hit.nx=dx/norm;hit.ny=dy/norm;hit.jaw=true;
    }
  }
  function rebound(s,b,hit){
    const {nx,ny,jaw}=hit;
    const speed=-(b.vx*nx+b.vy*ny);
    if(speed<=0)return;
    if(s.first!==null)s.rail=true;
    // Rubber loses some normal energy. Friction also damps tangential slip.
    const e=jaw?.74:.81;
    const slide=-b.vx*ny+b.vy*nx;
    const side=b.n===0?s.english*Math.min(300,speed*.27):0;
    const impulse=side-clamp(slide*(jaw?.085:.025),-speed*.15,speed*.15);
    b.vx+=(1+e)*speed*nx-impulse*ny;
    b.vy+=(1+e)*speed*ny+impulse*nx;
    if(!b.n){s.english*=.52;s.follow*=.55;s.fx*=.22;s.fy*=.22;}
    if(speed>10)s.events.push(['rail',speed,b.x,jaw]);
  }
  function travel(s,b,dt){
    for(let count=0;count<6&&dt>1e-9;count++){
      const ex=b.x+b.vx*dt,ey=b.y+b.vy*dt;
      const xmin=Math.min(b.x,ex),xmax=Math.max(b.x,ex),ymin=Math.min(b.y,ey),ymax=Math.max(b.y,ey);
      if(xmin>R&&xmax<W-R&&ymin>R&&ymax<H-R){b.x=ex;b.y=ey;return;}
      const hit={t:Infinity};
      for(const r of rails){
        if(xmin>r.x1||xmax<r.x0||ymin>r.y1||ymax<r.y0)continue;
        impact(b,r,dt,hit);
      }
      // Compare times, not distances to a nominal pocket center. A jaw
      // struck first changes the direction before another crossing is tested.
      for(const lip of lips){
        const {nx,ny,x,y,half}=lip;
        const px=b.x-x,py=b.y-y;
        if(Math.abs(px)>60||Math.abs(py)>60)continue;
        const approach=-(b.vx*nx+b.vy*ny);
        if(approach<=1e-9)continue;
        const t=Math.max(0,(px*nx+py*ny)/approach);
        if(t>dt||t>=hit.t-1e-9)continue;
        const across=(px+b.vx*t)*ny-(py+b.vy*t)*nx;
        if(Math.abs(across)>half)continue;
        b.x+=b.vx*t;b.y+=b.vy*t;
        s.events.push(['pot',b.n,b.x,b.y,lip,b.vx,b.vy]);
        b.down=true;b.vx=b.vy=0;
        s.pots.push(b.n);return;
      }
      if(hit.t>dt){b.x=ex;b.y=ey;return;}
      b.x+=b.vx*hit.t+hit.nx*1e-6;b.y+=b.vy*hit.t+hit.ny*1e-6;
      dt-=hit.t;rebound(s,b,hit);
    }
  }
  function collide(s,a,b){
    let nx=b.x-a.x,ny=b.y-a.y;
    if(Math.abs(nx)>=2*R||Math.abs(ny)>=2*R) return;
    const d=Math.hypot(nx,ny);
    if(d>=2*R||d<1e-8) return;
    nx/=d;ny/=d;
    const push=(2*R-d)*.5001;
    a.x-=nx*push;a.y-=ny*push;b.x+=nx*push;b.y+=ny*push;
    const speed=(a.vx-b.vx)*nx+(a.vy-b.vy)*ny;
    if(speed<=0) return;
    if(a.n===0 && s.first===null){
      s.first=b.n;
      s.fx=s.follow*speed*nx*.52;s.fy=s.follow*speed*ny*.52;
    }
    const j=.984*speed;
    a.vx-=j*nx;a.vy-=j*ny;b.vx+=j*nx;b.vy+=j*ny;
    if(speed>26) s.events.push(['hit',speed,a.x]);
  }
  function tick(s){
    if(s.done) return;
    s.step++;
    s.english*=.998;s.follow*=.9978;
    const balls=s.balls;
    if(!balls[0].down){
      balls[0].vx+=s.fx*.045;balls[0].vy+=s.fy*.045;
      s.fx*=.955;s.fy*=.955;
    }
    let maxV=0;
    for(const b of balls)if(!b.down)maxV=Math.max(maxV,b.vx*b.vx+b.vy*b.vy);
    // Limit ball-ball penetration on a fast break, independent of the
    // screen refresh rate. Cushion hits have exact time-of-impact above.
    const steps=Math.max(1,Math.ceil(Math.sqrt(maxV)*DT/(R*.125)));
    for(let k=0;k<steps;k++){
      for(const b of balls)if(!b.down)travel(s,b,DT/steps);
      for(let i=0;i<balls.length;i++)if(!balls[i].down){
        for(let j=i+1;j<balls.length;j++)if(!balls[j].down)collide(s,balls[i],balls[j]);
      }
    }
    let moving=false;
    for(const b of balls){
      if(b.down)continue;
      const speed=Math.hypot(b.vx,b.vy);
      const v=speed-(142+speed*.072)*DT;
      if(v<STOP||s.step>=HZ*18){b.vx=b.vy=0;}
      else {b.vx*=v/speed;b.vy*=v/speed;moving=true;}
    }
    s.done=!moving;
  }
  function settle(g,s){
    const {balls,first,pots,rail}=s;
    const player=g.turn,other=1-player,t=g.groups[player];
    const res={...g,balls,groups:g.groups.slice(),score:g.score.slice(),shots:g.shots+1,
      hand:false,note:'',last:pots.slice(),run:0};
    const scratch=balls[0].down;
    if(g.practice){
      if(!scratch&&pots.length)res.run=(g.run||0)+1;
      if(scratch)restore(balls,0);
      res.note=scratch?'白球落袋，已复位':pots.length?'进球 × '+pots.length:'';
      if(balls.slice(1).every(b=>b.down)){res.winner=0;res.note='已清台';}
      return res;
    }
    const onBlack=!!t && !left(g,t);
    let foul='';
    if(scratch)foul='白球落袋';
    else if(first===null)foul='未碰到目标球';
    else if(onBlack?first!==8:t?group(first)!==t:first===8)foul='先碰错球';
    else if(!rail&&!pots.length)foul='碰球后未碰库';
    if(pots.includes(8)){
      if(g.shots===0){
        restore(balls,8,738);
        res.note='开球进黑八，已重置黑八';
      } else {
        const win=onBlack&&!foul;
        if(win)res.run=(g.run||0)+1;
        res.winner=win?player:other;
        res.score[res.winner]++;
        res.note=win?'合法打进黑八':foul?foul+'，黑八落袋':'提前打进黑八';
        return res;
      }
    }
    if(foul){
      res.note=foul;res.hand=true;res.turn=other;
      restore(balls,0);
      return res;
    }
    const legal=pots.filter(n=>group(n));
    if(!t && legal.length){
      res.groups[player]=group(legal[0]);
      res.groups[other]=res.groups[player]==='solid'?'stripe':'solid';
      res.note='分球完成';
    }
    if(legal.some(n=>group(n)===res.groups[player]))res.run=(g.run||0)+1;
    else if(!pots.includes(8))res.turn=other;
    return res;
  }
  function play(g,m){
    const s=start(g,m);
    while(!s.done){tick(s);s.events.length=0;}
    return {game:settle(g,s),steps:s.step};
  }
  const api={W,H,R,HZ,DT,pockets,lips,rails,shape,group,left,validPlace,newGame,checkInput,start,tick,settle,play,strokeMs:240,chalkMs:1900};
  if(typeof module!=='undefined'&&module.exports) module.exports=api;
  else root.Pool=api;
})(globalThis);
