const test=require('node:test');
const assert=require('node:assert/strict');
const P=require('../public/physics');
const shot={angle:0,power:85,top:0,side:0};
function finishShot(game,pots,first){
  const balls=game.balls.map(b=>({...b,down:b.down||pots.includes(b.n)}));
  return P.settle(game,{balls,first,pots,rail:true});
}
test('连杆按成功击球次数计算，换手、犯规和新局归零',()=>{
  const first=finishShot(P.newGame(),[1,2],1);
  assert.equal(first.run,1);
  const next=finishShot(first,[3],3);
  assert.equal(next.run,2);
  assert.equal(next.turn,0);
  for(const [pots,hit,hand] of [[[],4,false],[[9],4,false],[[4,0],4,true],[[4],9,true]]){
    const g=finishShot(next,pots,hit);
    assert.equal(g.run,0);assert.equal(g.turn,1);assert.equal(g.hand,hand);
  }
  const black=finishShot(next,[8],4);
  assert.equal(black.winner,1);assert.equal(black.run,0);
  const win=finishShot(finishShot(next,[4,5,6,7],4),[8],8);
  assert.equal(win.winner,0);assert.equal(win.run,4);
  assert.equal(P.newGame(false,win).run,0);
});
test('练习模式可跨球组连杆，白球落袋时中断',()=>{
  let g=finishShot(P.newGame(true),[1],1);
  g=finishShot(g,[8,9],8);
  assert.equal(g.run,2);
  assert.equal(finishShot(g,[],null).run,0);
  const scratch=finishShot(g,[10,0],10);
  assert.equal(scratch.run,0);assert.equal(scratch.balls[0].down,false);
});
test('完整开球可以重复回放，不改动开球前数据',()=>{
  const g=P.newGame(),before=JSON.stringify(g);
  const a=P.play(g,shot),b=P.play(g,shot);
  assert.deepEqual(a,b);assert.equal(JSON.stringify(g),before);
  assert.ok(a.steps>200&&a.steps<16*P.HZ);
  assert.deepEqual(a.game.groups,['stripe','solid']);
  assert.equal(a.game.turn,0);assert.equal(a.game.balls[9].down,true);
  assert.ok(a.game.balls.every(b=>!b.vx&&!b.vy));
});
test('白球落袋、空杆、摆球重叠和触库判定',()=>{
  const g=P.newGame();
  const scratch=P.play(g,{...shot,power:75,angle:-Math.PI/4}).game;
  assert.equal(scratch.note,'白球落袋');assert.equal(scratch.balls[0].down,false);
  const empty=P.play(g,{...shot,power:2}).game;
  assert.equal(empty.turn,1);assert.equal(empty.hand,true);
  assert.equal(P.checkInput(empty,{...shot,x:738,y:250}),false);
  assert.equal(P.checkInput(empty,{...shot,x:80,y:200}),true);
  assert.equal(P.play(g,{...shot,power:25}).game.note,'碰球后未碰库');
});
test('进错球、打黑八和下一局开球权',()=>{
  const g=P.newGame();g.shots=3;g.groups=['solid','stripe'];
  const finish=(pots,first=8)=>{
    const balls=g.balls.map(b=>({...b,down:b.down||pots.includes(b.n)}));
    return P.settle(g,{balls,first,pots,rail:true});
  };
  assert.equal(finish([8]).winner,1);
  assert.equal(finish([12],12).hand,true);
  for(let i=1;i<=7;i++)g.balls[i].down=true;
  assert.equal(finish([8,0]).winner,1);
  const win=finish([8]);assert.equal(win.winner,0);
  const again=P.newGame(false,win);
  assert.equal(again.turn,1);assert.deepEqual(again.score,[1,0]);assert.equal(again.round,2);
});
test('开球进黑八会复位，练习模式可清台',()=>{
  const g=P.newGame(),balls=g.balls.map(b=>({...b,down:b.n===8}));
  const reset=P.settle(g,{balls,first:1,rail:false,pots:[8]});
  assert.equal(reset.winner,null);assert.equal(reset.balls[8].down,false);
  const training=P.newGame(true);
  training.balls.forEach(b=>{b.down=b.n!==0;});
  assert.equal(P.settle(training,{balls:training.balls,pots:[8]}).winner,0);
});
test('中袋可进，旋转影响走位，非法的力度和旋转被拒绝',()=>{
  const g=P.newGame();
  g.balls[0].x=500;
  assert.equal(P.play(g,{...shot,angle:-Math.PI/2}).game.note,'白球落袋');
  assert.equal(P.checkInput(g,{...shot,power:101}),false);
  assert.equal(P.checkInput(g,{...shot,side:.9,top:.9}),false);
  const center=P.play(g,shot),draw=P.play(g,{...shot,top:-1});
  assert.notEqual(center.game.balls[0].x,draw.game.balls[0].x);
});
