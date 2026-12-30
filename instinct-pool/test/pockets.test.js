const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/physics.js');
function fire(x,y,vx,vy,steps=80){
  const g=P.newGame();g.balls.length=1;
  const s=P.start(g,{angle:0,power:1,side:0,top:0});
  const b=s.balls[0];Object.assign(b,{x,y,vx,vy});
  while(s.step<steps&&!s.done)P.tick(s);
  return {...b,events:s.events};
}
test('六个袋口正向均能进，球心越过台面边缘后才落袋',()=>{
  for(const y of [0,500]){
    const sy=y?-1:1;
    const b=fire(500,y+sy*50,0,-sy*360);
    assert.ok(b.down);assert.ok(Math.abs(b.y-y+sy*5)<1e-6);
    for(const x of [0,1000]){
      const sx=x?-1:1;
      const c=fire(x+sx*50,y+sy*50,-sx*450,-sy*450);
      assert.ok(c.down);assert.ok(Math.abs(c.x-x-sx*4)<1e-6);
    }
  }
});
test('力度不足会停在袋口，静止球不被吸入',()=>{
  const h=fire(500,25,0,-85,500);
  assert.ok(h.y<4&&h.y>-5);
  assert.ok(!h.down);assert.equal(h.vy,0);
  assert.equal(fire(500,1,0,0).down,false);
});
test('贴库高速通过中袋，浅角擦边碰袋角反弹，斜向穿过开口可进',()=>{
  for(const speed of [330,800,1400,2000]){
    const b=fire(350,P.R,speed,0,Math.ceil(250/speed*P.HZ));
    assert.ok(!b.down&&b.x>530&&b.vx>0);
  }
  const glancing=fire(350,27,1400,-110,70);
  assert.ok(!glancing.down&&glancing.vy>0);
  assert.ok(glancing.events.some(e=>e[0]==='rail'&&e[3]));
  assert.ok(fire(450,40,520,-400).down);
});
test('同一入射角，轻推不够深、正常力度落袋',()=>{
  assert.equal(fire(500,50,0,-70,400).down,false);
  assert.equal(fire(500,50,0,-400,400).down,true);
});
test('白球撞击目标后，按目标球的二次运动判定进球',()=>{
  const g=P.newGame();g.balls.length=2;
  Object.assign(g.balls[0],{x:500,y:210});
  Object.assign(g.balls[1],{x:500,y:85});
  const run=x=>{g.balls[0].x=x;return P.play(g,{angle:-Math.PI/2,power:33,top:0,side:0}).game;};
  assert.ok(run(500).balls[1].down);
  assert.ok(!run(510).balls[1].down);
});
