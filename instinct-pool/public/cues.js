(function(){
'use strict';
// All dimensions are visual. Only the base shot parameters enter Pool.start.
const styles=[
  ['枫木典藏','枫木 · 黄铜','#fdd48c','#63331c','#201915','#fff2be'],
  ['冰川极光','冰晶 · 银刃','#60eaff','#0765ac','#091930','#dcffff'],
  ['赤焰龙鳞','赤金 · 烈焰','#ff6c39','#a41113','#2c1015','#ffdc69'],
  ['星云幻影','星紫 · 极光','#c793ff','#6934d7','#160e34','#ff97de'],
  ['黑曜锋芒','碳黑 · 荧绿','#c2ff46','#476d15','#10181a','#edffc1'],
  ['白夜流金','白瓷 · 鎏金','#ffd16d','#bb7f36','#f2f4ee','#fffce1'],
  ['青龙逐浪','青玉 · 潮汐','#36f1c3','#0b837f','#042733','#f5e6a1']
];
function paint(c,id,preview=false){
  const [,,a,b,base,shine]=styles[id]||styles[0];
  const shape=(fill,...p)=>{c.fillStyle=fill;c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;i+=2)c.lineTo(p[i],p[i+1]);c.closePath();c.fill();};
  const band=(x,w,col)=>{c.fillStyle=col;c.fillRect(x,-10,w,20);};
  const metal=c.createLinearGradient(0,-7,0,7);
  [b,shine,a,b,shine].forEach((col,i)=>metal.addColorStop(i*.25,col));
  c.save();
  shape(base,0,-3.5,545,-8.7,558,-8.7,561,-6.2,561,6.2,558,8.7,545,8.7,0,3.5);
  c.clip();c.shadowColor='transparent';
  if(id===0){
    const wood=c.createLinearGradient(0,0,260,0);
    wood.addColorStop(0,'#fff5c8');wood.addColorStop(.7,'#d7944e');wood.addColorStop(1,'#b56e39');
    band(0,248,wood);
    for(let k=-3;k<=3;k++)shape('#8c4d1e56',19,k,220,k*1.6,90,k+.36);
    for(const sign of [-1,1])shape(b,109,sign*5,250,0,246,sign*6);
    for(const x of [281,313,487])shape(metal,x-15,0,x,-4,x+15,0,x,4);
  }else{
    const shaft=c.createLinearGradient(15,0,245,0);
    shaft.addColorStop(0,id===5?'#fffff9':a);shaft.addColorStop(.32,id===5?'#ebe6d6':b);shaft.addColorStop(1,base);
    band(16,235,shaft);
    for(const start of [48,244,438]){
      c.save();c.translate(start,0);
      if(id===1){
        for(let j=0;j<6;j++){
          const x=j*22,sign=j%2?1:-1;
          shape(j%2?metal:shine,x,-6*sign,x+45,sign*3,x+21,-5*sign);
          shape(a,x+10,6*sign,x+55,-2*sign,x+31,6*sign);
        }
      }else if(id===2){
        for(let j=0;j<4;j++)for(const sign of [-1,1]){
          const x=j*33;
          shape(a,x,-sign*1,x+19,-sign*6,x+48,-sign*7,x+25,-sign*2,x+36,-sign*4,x+12,sign*1);
          shape(shine,x+2,0,x+21,-sign*4,x+14,0);
        }
      }else if(id===3){
        for(let j=0;j<10;j++){
          const x=j*15,y=Math.sin(j*4)*2.8,r=j%3===0?3.9:1.7;
          shape(j%2?a:shine,x-2*r,y,x-1,y-1,x,y-r,x+1,y-1,x+2*r,y,x+1,y+1,x,y+r,x-1,y+1);
        }
        shape('#eca9ffae',2,4,103,-5,68,0,151,-3,66,2,92,-2);
      }else if(id===4){
        for(let j=0;j<6;j++){
          const x=j*23;
          shape(j%3?b:a,x,-7,x+10,-7,x+22,0,x+10,7,x,7,x+12,0);
        }
        c.fillStyle=a;c.fillRect(0,-.75,151,1.5);
      }else if(id===5){
        for(let j=0;j<4;j++){
          const x=j*36;
          shape(metal,x,0,x+18,-7,x+36,0,x+18,7);
          shape('#272122',x+7,0,x+18,-3.7,x+29,0,x+18,3.7);
          shape(a,x+12,0,x+18,-2,x+24,0,x+18,2);
        }
      }else{
        for(let j=0;j<6;j++){
          c.strokeStyle=j%2?shine:a;c.lineWidth=2.3;c.beginPath();c.moveTo(j*23-9,6);
          c.bezierCurveTo(j*23+10,5,j*23+18,-9,j*23+31,-4);
          c.bezierCurveTo(j*23+19,-3,j*23+22,2,j*23+28,0);c.stroke();
        }
      }
      c.restore();
    }
  }
  band(345,94,id===5?'#2b2624':'#101419');
  for(let x=346;x<434;x+=5)shape('#ffffff22',x-3,-8,x-1,-8,x+6,8,x+4,8);
  for(const x of [22,26,198,205,224,231,337,342,434,441,527,536,545])band(x,x===205||x===536?7:2.8,metal);
  band(0,4,'#235171');band(4,14,'#fff6db');band(18,3,base);band(550,12,'#121215');
  const glass=c.createLinearGradient(0,-7,0,7);
  ['#0007','#fff2','#fff7','#fff0','#0004','#0008'].forEach((col,i)=>glass.addColorStop(i/5,col));
  band(0,562,glass);c.restore();
}
function preview(el,id){
  el.width=1126;el.height=80;
  const c=el.getContext('2d');c.translate(1124,40);c.scale(-2,3.45);paint(c,id,true);
}
function burst(el,x,y,id){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const wrap=document.createElement('div');
  wrap.className='burst';wrap.style.cssText='left:'+x+'%;top:'+y+'%;--spark:'+styles[id][2];
  for(let i=0;i<14;i++){
    const p=document.createElement('i');
    p.style.setProperty('--rot',(i*360/14+9)+'deg');p.style.setProperty('--len',(i%2?33:51)+'px');wrap.append(p);
  }
  el.append(wrap);setTimeout(()=>wrap.remove(),950);
}
window.Cues={styles,paint,preview,burst};
})();
