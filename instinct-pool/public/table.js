(function(){
'use strict';
const {W,H,R,pockets,shape}=Pool, pad=56, width=W+pad*2,height=H+pad*2, TAU=Math.PI*2;
const {corner:C,side:S,backCorner:BC,backSide:BS,depth:D}=shape;
const base=document.getElementById('felt'),view=document.getElementById('game');
const colors=['#fffdfa','#ffbf08','#1161dd','#ef2929','#8537ce','#ff7115','#099758','#a11631','#17191e'];
const color=n=>colors[n<9?n:n-8];
function grad(c,x,y,w,h,...stops){
  const g=c.createLinearGradient(x,y,x+w,y+h);
  stops.forEach((s,i)=>g.addColorStop(i/(stops.length-1),s));return g;
}
function rect(c,x,y,w,h,r,fill,stroke,lw=1){
  c.beginPath();
  if(c.roundRect)c.roundRect(x,y,w,h,r);
  else {c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);
    c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath();}
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.lineWidth=lw;c.strokeStyle=stroke;c.stroke();}
}
function circle(c,x,y,r,fill,stroke,lw=1){
  c.beginPath();c.arc(x,y,r,0,TAU);
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.lineWidth=lw;c.strokeStyle=stroke;c.stroke();}
}
function poly(c,pts,fill,stroke,lw=1){
  c.beginPath();pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();
  if(fill){c.fillStyle=fill;c.fill();}
  if(stroke){c.lineWidth=lw;c.strokeStyle=stroke;c.stroke();}
}
let seed=17673;
function rand(){seed=(seed*16807)%2147483647;return seed/2147483647;}
function noise(c,w,h,amount){
  const layer=document.createElement('canvas');layer.width=w;layer.height=h;
  const z=layer.getContext('2d'),data=z.createImageData(w,h);
  for(let i=0;i<data.data.length;i+=4){
    data.data[i]=data.data[i+1]=data.data[i+2]=rand()<.5?0:255;
    data.data[i+3]=rand()*amount;
  }
  z.putImageData(data,0,0);return c.createPattern(layer,'repeat');
}
let ratio,portrait;
function size(){
  const vertical=matchMedia('(orientation: portrait)').matches;
  const target=Math.min(3.5,Math.max(1.5,view.clientWidth/width*Math.max(devicePixelRatio||1,1.65)*1.22));
  if(Math.abs(target-ratio)<.001&&portrait===vertical)return;
  ratio=target;portrait=vertical;
  for(const el of [base,view]){
    el.width=Math.round(width*ratio);el.height=Math.round(height*ratio);
    const c=el.getContext('2d');
    c.setTransform(ratio,0,0,ratio,pad*ratio,pad*ratio);
  }
  table(base.getContext('2d'));
}
function wood(c,len){
  rect(c,0,-53,len,32,0,grad(c,0,-53,0,32,'#281915','#c5824e','#834426','#60301e','#4e291a','#62331c','#c27d47','#301912'));
  c.save();rect(c,0,-52,len,29,0);c.clip();
  for(let i=0;i<len*.67;i++){
    const x=rand()*len,y=-52+rand()*30;
    c.beginPath();c.moveTo(x-80,y);c.bezierCurveTo(x-40,y+rand()*3-1,x+40,y-2,x+110,y+rand()*2);
    c.strokeStyle=rand()<.5?'#f3b37026':'#210e0b52';c.lineWidth=.2+rand()*.9;c.stroke();
  }
  c.restore();
  rect(c,0,-51,len,1.2,0,'#ffdb9e8c');
  rect(c,0,-26,len,1,0,'#fbc99087');
  for(let x=125;x<len;x+=125){
    if(len===1000&&x===500)continue;
    poly(c,[[x,-42],[x+3.5,-38],[x,-34],[x-3.5,-38]],'#ffeac1','#3a2011',.7);
  }
}
function cushion(c,points){
  c.save();c.shadowColor='#001912bc';c.shadowOffsetY=3*ratio;c.shadowBlur=6*ratio;
  poly(c,points,grad(c,0,-22,0,23,'#022e25','#09604a','#118965','#27af84','#07543d'),'#033e31',1.5);
  c.restore();
  const [a,b,d,e]=points;
  poly(c,[[a[0],a[1]+1],[b[0],b[1]+1],[b[0]-1,b[1]+2],[a[0]+1,a[1]+2]],'#53c79477');
  poly(c,[a,e,[e[0]+.4,-4]],'#74d5a097');
  poly(c,[b,d,[d[0]-.4,-4]],'#00190f9c');
  rect(c,e[0],-3,d[0]-e[0],1.4,0,'#50c7958c');
}
// Local u runs across the mouth. v starts at the physics lip and points
// out of the playfield. The back arc begins where the two jaw faces end.
function pocketProfile(lip){
  const {x,y,nx,ny,half}=lip,mid=nx===0;
  const xy=(u,v)=>[x+ny*u-nx*v,y-nx*u-ny*v];
  const back=mid?BS:(BC+D)*Math.SQRT1_2;
  const offset=mid?D-Math.abs(y-(ny>0?0:H)):
    (Math.abs(x-(nx>0?0:W))+Math.abs(y-(ny>0?0:H))+D-BC)*Math.SQRT1_2;
  const arc=(extra=0)=>Array.from({length:33},(_,i)=>{
    const a=i*Math.PI/32;
    return xy((back+extra)*Math.cos(a),offset+(back+extra)*Math.sin(a));
  });
  const edge=arc(),hole=[xy(half,0),...edge,xy(-half,0)];
  return {mid,xy,offset,arc,edge,hole};
}
const wells=Pool.lips.map(pocketProfile);
// The simulation has already registered the pot. Let the ball roll beyond
// the slate edge and fall under gravity into the lined cavity.
function fall(p,k){
  const {nx,ny,x,y}=p.lip;
  const speed=Math.max(0,-p.vx*nx-p.vy*ny);
  const depth=(nx===0?23:20)*(1-Math.exp(-k*(3.8+Math.min(9,speed*.015))));
  const across=(p.x-x)*ny-(p.y-y)*nx;
  const slide=(p.vx*ny-p.vy*nx)*.024*k;
  const u=Math.max(-13,Math.min(13,across+slide));
  const late=Math.min(1,k*3);
  const q=across+(u-across)*late;
  return {x:x+ny*q-nx*depth,y:y-nx*q-ny*depth,drop:67*k*k};
}
function table(c){
  seed=761;
  rect(c,-55,-55,1110,610,46,'#090e0d','#55574c',1.2);
  rect(c,-53,-53,1106,606,43,'#39231b');
  const g=c.createRadialGradient(470,215,40,510,250,580);
  g.addColorStop(0,'#129c74');g.addColorStop(.62,'#0c8966');g.addColorStop(1,'#035840');
  rect(c,-22,-22,1044,544,27,g);
  rect(c,-22,-22,1044,544,27,noise(c,317,289,17));
  c.save();
  c.translate(500,250);if(portrait)c.rotate(Math.PI/2);c.transform(1,0,-.19,1,0,0);
  c.fillStyle='#004d3942';c.textAlign='center';c.textBaseline='middle';
  c.font='900 28px Arial, sans-serif';c.fillText('INSTINCT',0,-4);
  c.font='bold 10px Arial, sans-serif';c.fillText('P  O  O  L',0,14);
  c.restore();
  for(let side=0;side<4;side++){
    c.save();c.translate([0,1000,1000,0][side],[0,0,500,500][side]);
    c.rotate(side*Math.PI/2);
    const len=side%2?500:1000;
    wood(c,len);
    if(side%2)cushion(c,[[BC,-D],[H-BC,-D],[H-C,0],[C,0]]);
    else{
      cushion(c,[[BC,-D],[W/2-BS,-D],[W/2-S,0],[C,0]]);
      cushion(c,[[W/2+BS,-D],[W-BC,-D],[W-C,0],[W/2+S,0]]);
    }
    c.restore();
  }
  for(const [x,y] of pockets){
    const sx=x>500?-1:1,sy=y>250?-1:1,mid=x===500;
    c.save();
    c.translate(mid?500:sx===1?0:1000,sy===1?0:500);c.scale(sx,sy);
    const metal=grad(c,-34,-54,50,78,'#171917','#555553','#20211f','#101313','#393b37','#181c19');
    const trim=grad(c,0,-53,0,32,'#5a574b','#f8deaa','#887656','#c5a771','#5a4734');
    if(!mid){
      c.beginPath();c.moveTo(42,-54);c.lineTo(-10,-54);c.arcTo(-54,-54,-54,-10,44);
      c.lineTo(-54,42);c.lineTo(-22,42);c.lineTo(-22,20);c.lineTo(20,-22);c.lineTo(42,-22);c.closePath();
      c.fillStyle=metal;c.fill();c.strokeStyle='#ffffff38';c.lineWidth=1;c.stroke();
      rect(c,37,-54,6,32,1,trim);c.save();c.transform(0,1,1,0,0,0);rect(c,37,-54,6,32,1,trim);c.restore();
      circle(c,-31,-31,2.4,'#111','#8e8c75');

    }else{
      rect(c,-38,-54,76,32,3,metal,'#888578',.8);
      rect(c,-40,-54,4,32,1,trim);rect(c,36,-54,4,32,1,trim);

    }
    c.restore();
  }
  for(const {xy,hole,arc} of wells){
    const [x,y]=xy(0,0),[a,b]=xy(0,35);
    const g=grad(c,x,y,a-x,b-y,'#031411','#030607','#010103','#100f12','#292728');
    poly(c,hole,g);
    c.beginPath();for(const [u,v] of arc(2))c.lineTo(u,v);
    c.lineWidth=1.6;c.strokeStyle='#786043';c.stroke();
  }
}
const sprites=new Map();
function sprite(n,phase=0){
  const key=n*32+phase;
  if(sprites.has(key))return sprites.get(key);
  const a=document.createElement('canvas');a.width=a.height=150;
  const c=a.getContext('2d');c.translate(75,75);c.scale(4.5,4.5);
  circle(c,0,0,R,n>8?'#fff9e9':color(n));
  c.save();c.clip();
  if(n){
    c.rotate([0,.0,-.26,.4,-.33,.56,-.18,.22,-.15,-.25,.45,-.2,-.47,.29,.12,.35][n]+phase*TAU/24);
    if(n>8)rect(c,-15,-8.7,30,17.4,0,color(n));
    const t=phase*TAU/24;
    c.translate(0,Math.sin(t)*R);c.scale(1,Math.abs(Math.cos(t)));
    circle(c,0,-.4,6.55,'#fff9e9');
    c.fillStyle='#11151a';c.font='900 '+(n>=10?9.7:11.4)+'px Arial';c.textAlign='center';c.textBaseline='middle';
    c.fillText(n,0,0,11.7);
  }
  c.restore();
  const glass=c.createRadialGradient(-4,-6,1,-1,-1,15.3);
  glass.addColorStop(0,'#ffffff37');glass.addColorStop(.42,'#ffffff01');
  glass.addColorStop(.7,'#28180015');glass.addColorStop(.91,'#11090d65');glass.addColorStop(1,'#072018a8');
  circle(c,0,0,R,glass,'#16190e69',.35);
  c.save();c.rotate(-.52);rect(c,-3,-11.9,6.8,2.5,1.2,'#ffffffc4');circle(c,-5,-10,.95,'#ffffffa1');c.restore();
  c.beginPath();c.arc(0,0,R-1,.48,1.65);c.strokeStyle='#ffffe74a';c.lineWidth=1;c.stroke();
  sprites.set(key,a);return a;
}
function stick(c,b,angle,power,cue,stroke=0){
  c.save();c.translate(b.x,b.y);c.rotate(angle);
  c.translate(-R-5-power*.075-stroke,0);c.scale(-1,1);
  c.shadowColor='#041a148c';c.shadowBlur=5*ratio;c.shadowOffsetY=6*ratio;
  Cues.paint(c,cue);c.restore();
}
function draw(balls,aim,hand,phase=[],sinking=[]){
  const c=view.getContext('2d');c.clearRect(-pad,-pad,width+2,height+2);
  for(const b of balls) if(!b.down){
    const g=c.createRadialGradient(b.x+1,b.y+4,6,b.x+1,b.y+4,19);
    g.addColorStop(0,'#00170fd0');g.addColorStop(.55,'#00180894');g.addColorStop(1,'#00180900');
    circle(c,b.x+1,b.y+4,19,g);
  }
  if(hand)circle(c,balls[0].x,balls[0].y,21,null,'#d1ff6f',1.7);
  for(const b of balls) if(!b.down){
    c.save();c.translate(b.x,b.y);
    if(portrait)c.rotate(Math.PI/2);
    c.drawImage(sprite(b.n,Math.round(phase[b.n]||0)%24),-16.67,-16.67,33.34,33.34);c.restore();
  }
  for(const p of sinking){
    const k=Math.max(0,(performance.now()-p.time)/165);
    if(k>=1)continue;
    const {x,y}=fall(p,k),d=33.34*(1-.19*k*k);
    c.save();c.globalAlpha=1-k*k;
    c.drawImage(sprite(p.n),x-d*.5,y-d*.5,d,d);c.restore();
  }
  if(aim&&!balls[0].down)stick(c,balls[0],aim.angle,aim.power,aim.cue,aim.stroke);
}
window.Table={size,draw,width,height,pad,sprite,wells,fall};
})();
