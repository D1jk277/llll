'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const Pool=require('../public/physics.js');

// Both renderers take their cutouts from this geometry. Only the canvas
// drawing functions require a browser, so test the profiles directly.
const context={Pool,window:{},document:{getElementById:()=>null}};
vm.runInNewContext(fs.readFileSync(require.resolve('../public/table.js'),'utf8'),context);
const {wells,fall}=context.window.Table;
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);
test('俯视和三维共用的六个袋口与物理台沿和库边斜面吻合',()=>{
  assert.equal(wells.length,6);
  for(const [i,{hole,edge,xy,mid}] of wells.entries()){
    const {x,y,nx,ny,half}=Pool.lips[i];
    assert.equal(mid,nx===0);
    for(const [u,v] of [hole[0],hole.at(-1)]){
      near((u-x)*nx+(v-y)*ny,0);
      near(Math.abs((u-x)*ny-(v-y)*nx),half);
    }
    for(const [u,v] of edge){
      assert.ok((u-x)*nx+(v-y)*ny<0,'袋后壁必须在台沿外');
    }
    for(const [u,v] of [edge[0],edge.at(-1)]){
      assert.ok(Pool.rails.some(r=>r.jaw&&Math.hypot(r.bx-u,r.by-v)<1e-6),'袋后壁必须与库边斜面相接');
    }
    const [a,b]=xy(0,0);near(a,x);near(b,y);
  }
});
test('六袋的下落画面都从实际进球点开始，球移向袋内并落到台面以下',()=>{
  for(const lip of Pool.lips){
    const {nx,ny}=lip;
    const g=Pool.newGame();g.balls.length=1;
    const s=Pool.start(g,{angle:0,power:1,top:0,side:0});
    Object.assign(s.balls[0],{x:lip.x+nx*65,y:lip.y+ny*65,vx:-400*nx,vy:-400*ny});
    while(!s.done)Pool.tick(s);
    const [kind,n,x,y,edge,vx,vy]=s.events.at(-1);
    assert.equal(kind,'pot');assert.equal(edge,lip);
    const event={n,x,y,lip:edge,vx,vy};
    const start=fall(event,0);
    near(start.x,x);near(start.y,y);near(start.drop,0);
    let previous=0;
    for(const t of [.1,.25,.5,.75,1]){
      const p=fall(event,t);
      assert.ok((p.x-x)*nx+(p.y-y)*ny<0);
      assert.ok(p.drop>previous);
      previous=p.drop;
    }
    assert.ok(previous>2*Pool.R);
  }
});
