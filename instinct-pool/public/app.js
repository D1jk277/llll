(function(){
'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const P=Pool,gameCanvas=$('#game'),apk=!!window.NativePool,web=location.protocol.startsWith('http'),android=apk&&!web;
const clean=angle=>Math.atan2(Math.sin(angle),Math.cos(angle)),clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
let mode='local',g=P.newGame(),session=null,online=null,stream=null,anim=null,seq=-1,pending=false;
const openingAngle=.08,openingPower=70;
let power=openingPower,angle=openingAngle,side=0,top=0,port=false,mini=false,place=null,dialog='',lastAim=0,aimTimer;
let sound=true,ac=null,toastTimer,phase=[],sinking=[],remote=null;
const equipped=[0,0];
let view='first',club=null,action=null,placing=false,previousView='first',oldView=null;
const screen3D=$('#club');
let watching=false,chalkAudio;
let feedback=true,cheerTimeout;
try{
  for(let i=0;i<2;i++){
    const id=Number(localStorage.getItem('pool-cue-'+i));
    if(Number.isInteger(id)&&Cues.styles[id])equipped[i]=id;
  }
  feedback=localStorage.getItem('pool-celebrate')!=='off';
  const saved=localStorage.getItem('pool-view');
  if(['first','top','room'].includes(saved))view=saved;
}catch{}
// Custom face stickers: local players keep one each, online keeps "mine".
const FACE_RE=/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;
const validFace=v=>typeof v==='string'&&v.length<=60000&&FACE_RE.test(v)?v:null;
const customFaces=[null,null];
let myFace=null;
try{
  for(let i=0;i<2;i++)customFaces[i]=validFace(localStorage.getItem('pool-face-'+i));
  myFace=validFace(localStorage.getItem('pool-face-me'))||customFaces[0];
}catch{}
function effectiveFaces(){
  if(mode==='online'&&session){
    const faces=[online?.faces?.[0]||null,online?.faces?.[1]||null];
    faces[session.seat]=myFace;
    return faces;
  }
  return customFaces;
}
function applyFaces(){
  if(!club)return;
  const faces=effectiveFaces();
  club.setFace(0,faces[0]);club.setFace(1,faces[1]);
}
const owner=()=>mode==='local'?g.turn:0;
const playingCue=()=>mode==='online'&&session?.seat!==g.turn?(online?.cues?.[g.turn]||0):equipped[owner()];
function saveChoice(index,id){
  equipped[index]=id;
  try{localStorage.setItem('pool-cue-'+index,id);}catch{}
  if(session)api('cue',{cue:id}).catch(()=>toast('球杆同步失败，请检查连接'));
}
function clearCheer(){
  clearTimeout(cheerTimeout);$('#cheer').hidden=true;
  for(const el of $$('.burst'))el.remove();
}
function celebrate(past,next,cue){
  if(!feedback||!next.run||next.hand||next.last.includes(0))return false;
  const win=next.winner===past.turn;
  const legal=next.last.filter(n=>next.practice||n===8&&win||P.group(n)&&P.group(n)===next.groups[past.turn]);
  if(!legal.length)return false;
  const mine=mode!=='online'||past.turn===session?.seat;
  const word=legal.length>1?'一杆进 '+legal.length+' 球！':
    next.run>=5?'势不可挡！':next.run>=3?'手感火热！':next.run===2?'连杆漂亮！':!past.shots?'漂亮开球！':'好球！';
  const detail=(!mine?'对手 · ':mode==='local'?names(past.turn)+' · ':'')+
    (next.run>1?next.run+' 连杆':!next.practice&&!past.groups[past.turn]&&next.groups[past.turn]?
    (next.groups[past.turn]==='solid'?'全色球':'花色球')+' · 继续击球':legal.join('、')+' 号球落袋');
  const hue=Cues.styles[cue][2];
  clearCheer();
  let topPocket=false;
  for(const p of sinking.filter(p=>legal.includes(p.n))){
    const u=100*(p.x+Table.pad)/Table.width,v=100*(p.y+Table.pad)/Table.height;
    if((port?100-u:v)<20)topPocket=true;
    const [x,y]=view==='top'?[port?v:u,port?100-u:v]:club.project(p.x,p.y);
    if(x>=0&&y>=0&&x<=100&&y<=100)Cues.burst($('#stage'),x,y,cue);
  }
  if(!win&&!dialog){
    $('#toast').classList.remove('show');
    const banner=$('#cheer');
    banner.classList.toggle('below',topPocket);
    banner.style.setProperty('--spark',hue);
    banner.firstElementChild.textContent=word;banner.lastElementChild.textContent=detail;
    banner.hidden=false;cheerTimeout=setTimeout(clearCheer,1320);
  }
  if(sound&&ac?.state==='running'){
    const len=win?.55:.28,rate=ac.sampleRate;
    const buffer=ac.createBuffer(1,Math.floor(rate*len),rate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++){
      const t=i/data.length;
      data[i]=(Math.random()*2-1)*Math.sin(Math.PI*t)*(.17-.09*t);
    }
    const src=ac.createBufferSource(),filter=ac.createBiquadFilter();
    filter.type='bandpass';filter.frequency.setValueAtTime(640,ac.currentTime);
    filter.frequency.exponentialRampToValueAtTime(2400+Math.min(next.run,5)*210,ac.currentTime+len);
    src.buffer=buffer;src.connect(filter).connect(ac.destination);src.start();
  }
  if(mine&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
    if(apk)NativePool.pulse();
    else if(navigator.vibrate)navigator.vibrate(win?[25,40,30]:15);
  }
  return true;
}
const save=(k,v)=>{try{if(v===null)sessionStorage.removeItem(k);else sessionStorage.setItem(k,v);}catch{}};
const stored=k=>{try{return sessionStorage.getItem(k);}catch{return null;}};
const toast=(msg,delay=2200)=>{
  clearTimeout(toastTimer);const t=$('#toast');t.textContent=msg;t.classList.add('show');
  toastTimer=setTimeout(()=>t.classList.remove('show'),delay);
};
function resumeAudio(){
  if(!sound)return;
  try{if(!ac)ac=new (window.AudioContext||window.webkitAudioContext)();if(ac.state==='suspended')ac.resume();}catch{}
}
function playSound(kind,v){
  if(!ac||!sound||ac.state!=='running')return;
  const t=ac.currentTime,d={shot:.065,hit:.042,rail:.065,pot:.15}[kind],f={shot:490,hit:1250,rail:235,pot:175}[kind];
  for(const k of [1,1.63,2.37]){
    const o=ac.createOscillator(),gain=ac.createGain();
    o.type=k===1?'sine':'triangle';o.frequency.setValueAtTime(f*k,t);o.frequency.exponentialRampToValueAtTime(f*k*.54,t+d);
    gain.gain.setValueAtTime(.13*(kind==='pot'?1:clamp(v/720,.06,1))/k,t);gain.gain.exponentialRampToValueAtTime(.0001,t+d);
    o.connect(gain).connect(ac.destination);o.start(t);o.stop(t+d);
  }
}
document.addEventListener('pointerdown',resumeAudio,{passive:true});
function layout(){
  const css=getComputedStyle(document.documentElement);
  port=+css.getPropertyValue('--port')===1;mini=+css.getPropertyValue('--mini')===1;
  const bar=$('#viewBar'),barSpace=getComputedStyle(bar).position==='absolute'?0:bar.offsetHeight+7;
  const w=$('main').clientWidth,h=$('main').clientHeight-$('#score').offsetHeight-$('footer').offsetHeight-barSpace;
  if(view!=='top'){
    document.body.style.setProperty('--tw',Math.max(1,w-(document.body.classList.contains('focusPlay')?0:mini?4:port?12:32))+'px');
    document.body.style.setProperty('--th',Math.max(1,h)+'px');
    club.size();draw();return;
  }
  const ratio=Table.width/Table.height;
  const room=port?12:2*($('#control').offsetWidth+(parseFloat(getComputedStyle($('#control')).left)-$('#stage').offsetWidth||15)+6);
  const cw=port?Math.min(h,(w-room)*ratio):Math.min(w-room,h*ratio,1510);
  const ch=cw/ratio;
  Object.entries({cw,ch,tw:port?ch:cw,th:port?cw:ch}).forEach(([k,v])=>document.body.style.setProperty('--'+k,Math.max(1,v)+'px'));
  Table.size();draw();
}
function canAct(){return !pending&&!anim&&g.winner===null&&(mode!=='online'||(online?.ready.every(Boolean)&&session?.seat===g.turn&&!online.move));}
const aim=()=>({angle,power,side,top,...(g.hand?(place||{x:g.balls[0].x,y:g.balls[0].y}):{})});
function draw(){
  let a=aim();
  if(mode==='online'&&session?.seat!==g.turn)a=remote||{angle:openingAngle,power:openingPower};
  if(anim)a=anim.move;
  let balls=g.balls;
  if(g.hand&&Number.isFinite(a.x))balls=[{...balls[0],x:a.x,y:a.y},...balls.slice(1)];
  const cue=anim?.cue??playingCue();
  $('#rack').style.setProperty('--tint',Cues.styles[equipped[owner()]][2]);
  gameCanvas.dataset.cue=String(cue);
  const now=performance.now(),elapsed=anim?now-anim.start:null;
  const wind=anim&&elapsed<0;
  const contact=(view==='top'?5:23-P.R)+a.power*(view==='top'?.075:.08)+(view==='top'?0:2);
  const stroke=!anim?0:wind?(elapsed<-72?(elapsed+P.strokeMs)/(P.strokeMs-72)*49:49-(elapsed+72)/72*(49+contact)):
    -contact+Math.min(1,elapsed/420)*65;
  const values=anim?anim.s.balls:balls;
  if(view==='top'){
    Table.draw(values,g.winner===null&&(!anim||wind)?{...a,cue,stroke}:null,g.hand&&!anim,phase,anim?sinking:[]);
    return;
  }
  const cues=mode==='online'?[...(online?.cues||[0,0])]:equipped.slice();
  if(session)cues[session.seat]=equipped[0];
  cues[g.turn]=cue;
  club.render({view,values,aim:a,origin:balls[0],active:g.turn,cues,stroke,phase,pots:anim?sinking:[],elapsed,action,now});
}
const names=i=>mode==='online'?i===session?.seat?'我':'对手':'玩家 '+(i+1);
function spinUI(){
  for(const b of $$('.cueball i')){b.style.left=(50+side*39)+'%';b.style.top=(50-top*39)+'%';}
  const name=(side<-.15?'左':side>.15?'右':'')+(top<-.15?'低杆':top>.15?'高杆':Math.abs(side)>.15?'塞':'中杆');
  $('#spinName').textContent=name;
  const strength=Math.hypot(side,top),deg=(Math.atan2(side,top)*180/Math.PI+360)%360;
  const readout=$('#spinReadout');
  if(readout)readout.textContent=strength<.01?'中杆 · 无旋转':`旋转角度 ${Math.round(deg)}°（${name}）· 强度 ${Math.round(strength*100)}%`;
  const angleEl=$('#spinAngle'),strengthEl=$('#spinStrength');
  if(angleEl&&document.activeElement!==angleEl)angleEl.value=Math.round(deg);
  if(strengthEl&&document.activeElement!==strengthEl)strengthEl.value=Math.round(strength*100);
  const arrow=$('#spinArrow');
  if(arrow){arrow.style.transform=`rotate(${deg}deg)`;arrow.style.opacity=strength<.01?0:1;}
}
function meter(){
  $('#powerNum').innerHTML=power+'<small>%</small>';$('#power').style.setProperty('--v',power+'%');
  $('#power').setAttribute('aria-valuenow',power);
}
function ballRow(i){
  const el=$('#p'+i),t=g.groups[i]||(i?'stripe':'solid'),active=g.turn===i&&g.winner==null;
  el.classList.toggle('turn',active);
  el.querySelector('strong').textContent=names(i);
  const label=el.querySelector('em');
  label.textContent=active?(anim?'击球中':g.hand?'自由球':g.shots===0?'开球':g.groups[i]&&!P.left(g,t)?'黑八':'击球中'):'';
  const box=el.querySelector('.balls');box.replaceChildren();
  box.title=g.groups[i]?t==='stripe'?'花色球':'全色球':'未分球';
  for(let n=t==='stripe'?9:1;n<=(t==='stripe'?15:7);n++){
    const img=new Image();img.src=Table.sprite(n).toDataURL();img.alt=n;
    if(g.balls[n].down)img.className='potted';
    box.append(img);
  }
}
function refresh(){
  // Borrow the wide camera on the other player's turn. A manual choice wins.
  if(watching&&(mode!=='online'||session?.seat===g.turn)){
    watching=false;
    if(view==='room')return setView('first',false);
  }
  document.body.classList.toggle('online',mode==='online');document.body.classList.toggle('practice',g.practice);
  document.body.classList.toggle('locked',!canAct());
  for(const b of $$('[data-mode]'))b.classList.toggle('active',b.dataset.mode===mode);
  $('#modeMenu span').textContent=$('nav .active').textContent;
  $('#restart use').setAttribute('href',mode==='online'?'#exit':'#reset');
  $('#restart').title=mode==='online'?'离开房间':'重新开局';
  $('#restart').setAttribute('aria-label',$('#restart').title);
  $('#shoot').disabled=!canAct();
  $('#chalk').disabled=!!anim||pending||!!action||g.winner!==null||mode==='online'&&!online?.ready.every(Boolean);
  $('#placeBall').hidden=!g.hand||!canAct()||view==='top'&&!placing;
  $('#viewBar').classList.toggle('withPlace',!$('#placeBall').hidden);
  $('#placeBall').textContent=placing?'完成摆球':'摆白球';
  for(let i=0;i<2;i++){ballRow(i);$$('#points span')[i].textContent=g.score[i];}
  $('#round').textContent=mode==='online'?'房间 '+session.code:'第 '+g.round+' 局';
  $('#training').innerHTML='自由练习　·　进球 <b>'+g.balls.slice(1).filter(b=>b.down).length+'</b> / 15　·　'+g.shots+' 杆';
  let status='';
  if(g.hand)status=view==='top'?'自由球 · 拖动白球摆放位置':'自由球 · 点「摆白球」调整位置';
  if(mode==='online'&&!online?.ready.every(Boolean))status='等待对方连接 · 点击房间号邀请';
  if(mode==='online'&&online?.ready.every(Boolean)&&session.seat!==g.turn)status='等待对方击球';
  $('footer').classList.toggle('hasStatus',!!status);$('#status').textContent=status;
  meter();spinUI();draw();
}
function resetAim(){
  side=top=0;place=null;remote=null;
  if(!g.shots){power=openingPower;angle=openingAngle;}
}
function newLocal(next,again=false){
  stopAction();finishPlacement();
  clearCheer();
  mode=next;anim=null;pending=false;phase=[];sinking=[];g=P.newGame(next==='practice',again?g:null);
  club?.resetBalls();applyFaces();resetAim();hide();refresh();
}
function endShot(next){
  const past=g,cue=anim?.cue??playingCue();
  anim=null;pending=false;g=next;phase=[];resetAim();refresh();
  const cheered=celebrate(past,g,cue);
  if(g.winner!==null){resultDialog();return;}
  if(dialog||cheered)return;
  if(g.practice){if(g.note)toast(g.note);return;}
  if(g.hand)toast(g.note+' · '+names(g.turn)+'自由球'+(canAct()?(view==='top'?'\n拖动白球可重新摆放':'\n点「摆白球」调整位置'):''),2400);
  else if(past.groups[0]!==g.groups[0])toast(names(g.turn)+'继续 · '+(g.groups[g.turn]==='solid'?'全色球':'花色球'));
  else if(g.note)toast(g.note);
  else if(g.turn!==past.turn)toast('轮到'+names(g.turn)+'击球',1300);
  else if(g.last.length)toast('进球 · 继续击球',1150);
}
function begin(move,elapsed=0){
  stopAction();finishPlacement();
  pending=false;clearCheer();$('#toast').classList.remove('show');
  const s=P.start(g,move);anim={s,start:performance.now()-elapsed+P.strokeMs,cue:playingCue(),move};
  sinking=[];phase=[];
  refresh();
  const frame=anim;
  function run(now){
    if(anim!==frame)return;
    const goal=Math.floor((now-frame.start)*P.HZ/1000);
    if(!s.step&&goal>=0&&!frame.struck){
      frame.struck=true;
      if(goal<50){playSound('shot',move.power*8);if(apk&&canFeel()&&(!session||session.seat===g.turn))NativePool.pulse();}
    }
    let strongest=0,kind;
    while(s.step<goal&&!s.done){
      P.tick(s);
      if(club)club.roll(s.balls,P.DT);
      for(const b of s.balls) if(!b.down)phase[b.n]=((phase[b.n]||0)+Math.hypot(b.vx,b.vy)*P.DT*24/(2*Math.PI*P.R))%24;
      for(const [k,v,x,y,lip,vx,vy]of s.events){
        if(goal-s.step>30)continue;
        if(k==='pot'){sinking.push({n:v,x,y,lip,vx,vy,time:now});playSound('pot',800);}
        else if(v>strongest){strongest=v;kind=k;}
      }
      s.events.length=0;
    }
    if(strongest)playSound(kind,strongest);
    draw();
    if(!s.done||sinking.some(p=>now-p.time<166)){requestAnimationFrame(run);return;}
    if(mode!=='online')endShot(P.settle(g,s));
  }
  requestAnimationFrame(run);
}
async function shoot(){
  if(!canAct()||dialog)return;resumeAudio();
  stopAction();finishPlacement();
  const move=aim();if(!P.checkInput(g,move)){toast('请把白球放在空位');return;}
  if(mode==='online'){
    const current=session;pending=true;clearTimeout(aimTimer);refresh();
    try{await api('shoot',{move});}
    catch(e){if(session===current){pending=false;toast(e.message);refresh();}}
  }else begin(move);
}
function changed(){
  if(action&&!action.inset)stopAction();
  clearCheer();draw();syncAim();
}
function syncAim(){
  if(mode!=='online'||!canAct())return;
  clearTimeout(aimTimer);
  aimTimer=setTimeout(()=>{
    if(!canAct()||mode!=='online')return;
    lastAim=performance.now();api('aim',{move:aim()}).catch(()=>{});
  },Math.max(0,70-performance.now()+lastAim));
}
function tableXY(e){
  const r=gameCanvas.getBoundingClientRect();
  const u=(e.clientX-r.left)/r.width,v=(e.clientY-r.top)/r.height;
  return {x:(port?1-v:u)*Table.width-Table.pad,y:(port?u:v)*Table.height-Table.pad};
}
function drag(el,down,moving,up){
  let id=null,ctx;
  el.onpointerdown=e=>{
    if(id!==null||e.button!==0)return;
    const value=down(e);if(!value)return;
    ctx=value;id=e.pointerId;el.setPointerCapture(id);e.preventDefault();
  };
  el.onpointermove=e=>{if(e.pointerId===id)moving(e,ctx);};
  el.onlostpointercapture=el.onpointerup=el.onpointercancel=e=>{
    if(e.pointerId!==id)return;id=null;if(up)up(e,ctx);
  };
}
function polar(p,b){return Math.atan2(p.y-b.y,p.x-b.x);}
drag(gameCanvas,e=>{
  if(!canAct())return;
  const p=tableXY(e),b=place||g.balls[0],dist=Math.hypot(p.x-b.x,p.y-b.y);
  return {p,b,x:e.clientX,y:e.clientY,move:g.hand&&dist<49,origin:angle,near:dist<39};
},(e,d)=>{
  if(!canAct())return;
  const p=tableXY(e);
  if(Math.hypot(e.clientX-d.x,e.clientY-d.y)>3)d.dragged=true;
  if(!d.dragged)return;
  if(d.move){
    const x=clamp(p.x,P.R,P.W-P.R),y=clamp(p.y,P.R,P.H-P.R);
    if(P.validPlace(g.balls,x,y))place={x,y};
  }else{
    angle=d.near?polar(p,d.b):clean(d.origin+polar(p,d.b)-polar(d.p,d.b));
  }
  changed();
},(e,d)=>{
  if(!canAct()||e.type!=='pointerup'||d.dragged||d.move||d.near)return;
  angle=polar(tableXY(e),d.b);changed();
});
function setPower(e){
  if(!canAct())return;
  const r=$('#track').getBoundingClientRect();
  power=clamp(Math.round(100*(port?(e.clientX-r.left)/r.width:(r.bottom-e.clientY)/r.height)),1,100);
  meter();changed();return true;
}
drag($('#power'),setPower,setPower);
function adjust(d){if(canAct()){angle=clean(angle+d);changed();}}
drag($('#wheel'),e=>canAct()&&{x:port?e.clientX:e.clientY,a:angle},(e,d)=>{
  if(!canAct())return;
  const delta=(port?e.clientX:e.clientY)-d.x;
  angle=clean(d.a+delta*.0009);$('#wheel').style.setProperty('--offset',delta%7+'px');changed();
});
for(const [id,sign]of [['#plus',-1],['#minus',1]]){
  let delay,repeat;
  drag($(id),()=>{
    adjust(sign*.0014);
    delay=setTimeout(()=>{repeat=setInterval(()=>adjust(sign*.0025),35);},300);
    return true;
  },()=>{},()=>{clearTimeout(delay);clearInterval(repeat);});
}
$('#shoot').onclick=shoot;
function modal(type,title,html,closable=true){
  $('#dialog').dataset.view=type;
  dialog=type;$('#shade').hidden=false;$('#heading').textContent=title;$('#contents').innerHTML=html;
  $('#closeDialog').hidden=!closable;$('#dialog').scrollTop=0;
}
function hide(){dialog='';$('#shade').hidden=true;$('#contents').replaceChildren();}
function closeModal(){
  if($('#closeDialog').hidden)return;
  hide();
  if(g.winner!==null)resultDialog();
}
$('#closeDialog').onclick=closeModal;
$('#shade').onclick=e=>{if(e.target===$('#shade'))closeModal();};
const makeButton=(id,title,style='')=>'<button class="action '+style+'" id="'+id+'">'+title+'</button>';
function cueMenu(){
  const index=owner(),id=equipped[index];
  const cards=Cues.styles.map(([name,detail,tint],i)=>
    '<button class="cueChoice" data-cue="'+i+'" style="--tint:'+tint+'" aria-pressed="'+(i===id)+'">'+
    '<span><b>'+name+'</b><small>'+detail+'</small></span><canvas aria-hidden="true"></canvas><em>'+(i===id?'✓':'')+'</em></button>').join('');
  modal('cues',mode==='local'?names(index)+' 的球杆':'我的球杆',
    '<p class="caption">轻点即可装备。所有球杆的力度、旋转和精度相同。</p><div id="cueList">'+cards+
    '</div><label id="effects"><input type="checkbox" '+(feedback?'checked':'')+'>进球庆祝与连杆提示</label>');
  for(const el of $$('.cueChoice')){
    const i=+el.dataset.cue;Cues.preview(el.querySelector('canvas'),i);
    el.onclick=()=>{
      saveChoice(index,i);hide();draw();toast('已装备 · '+Cues.styles[i][0],950);
    };
  }
  $('#effects input').onchange=e=>{
    feedback=e.target.checked;if(!feedback)clearCheer();
    try{localStorage.setItem('pool-celebrate',feedback?'on':'off');}catch{}
  };
}
$('#rack').onclick=cueMenu;
function resultDialog(){
  const bonus=g.run&&feedback?'<div class="victory"><strong>'+(g.practice?'漂亮清台！':'一杆制胜！')+'</strong>'+(g.run>1?g.run+' 连杆':'')+'</div>':'';
  modal('result',g.practice?'清台成功':names(g.winner)+'获胜',
    bonus+'<p>'+g.note+' · 本局共 '+g.shots+' 杆</p>'+makeButton('again','再来一局','add')+makeButton('done',mode==='online'?'离开房间':'选择模式'),false);
  if(mode==='online'&&online.again[session.seat]){$('#again').textContent='等待对方确认';$('#again').disabled=true;}
  $('#again').onclick=async()=>{
    if(mode!=='online')return newLocal(mode,true);
    try{await api('again');}catch(e){toast(e.message);}
  };
  $('#done').onclick=()=>mode==='online'?leave():menu();
}
function menu(){
  modal('menu','选择模式',Array.from($$('nav button'),b=>makeButton('go'+b.dataset.mode,b.innerHTML,mode===b.dataset.mode?'active':'')).join(''));
  for(const b of $$('nav button'))$('#go'+b.dataset.mode).onclick=()=>choose(b.dataset.mode);
}
function choose(next){
  if(mode==='online'&&next!=='online')return confirmLeave(next);
  if(next==='online')return session?roomDialog():lobby();
  if(next===mode&&g.winner===null)return hide();
  if(g.shots&&g.winner===null||anim)return confirmReset(next);
  newLocal(next);
}
function confirmReset(next){
  modal('reset',next===mode?'重新开局？':'切换模式？','<p>当前球局的进度将清空。</p>'+makeButton('ok','确认','add')+makeButton('cancel','继续对局'));
  $('#ok').onclick=()=>newLocal(next);$('#cancel').onclick=hide;
}
$('#modeMenu').onclick=$('#brand').onclick=menu;
for(const b of $$('nav button'))b.onclick=()=>choose(b.dataset.mode);
$('#center').onclick=()=>session&&roomDialog();
$('#restart').onclick=()=>session?confirmLeave('local'):confirmReset(mode);
$('#sound').onclick=()=>{
  sound=!sound;$('#sound use').setAttribute('href',sound?'#volume':'#mute');if(sound)resumeAudio();
  toast(sound?'音效已开启':'音效已关闭',950);
};
function fullUI(on){
  document.body.classList.toggle('focusPlay',on);
  $('#fullscreen').setAttribute('aria-pressed',on);
  $('#fullscreen use').setAttribute('href',on?'#restore':'#full');
  $('#fullscreen').title=on?'退出全屏':'全屏';
  $('#fullscreen').setAttribute('aria-label',$('#fullscreen').title);
  requestAnimationFrame(layout);
}
for(const e of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(e,()=>fullUI(!!(document.fullscreenElement||document.webkitFullscreenElement)));
$('#fullscreen').onclick=async()=>{
  const el=document.documentElement;
  try{
    if(document.fullscreenElement||document.webkitFullscreenElement)await (document.exitFullscreen||document.webkitExitFullscreen).call(document);
    else if(document.body.classList.contains('focusPlay'))fullUI(false);
    else if(!apk&&(el.requestFullscreen||el.webkitRequestFullscreen))await (el.requestFullscreen||el.webkitRequestFullscreen).call(el);
    else{fullUI(true);if(!apk)toast('已精简界面，浏览器不支持原生全屏');}
  }catch{fullUI(true);toast('浏览器限制全屏，已精简界面');}
};
$('#rules').onclick=()=>modal('help','玩法说明',
  '<p><b>视角</b>　第一人称左右滑动转杆，上下滑动调整视线。全景拖动环绕球桌，再点一次全景可拉近观察球手。联机使用第一人称时，对方回合自动切到全景，轮到你时切回。点台布调方向。自由球可点「摆白球」切到俯视，拖好后点「完成摆球」。</p>'+
  '<p><b>巧克</b>　点「擦巧克」展示动作，对手也能看到。擦巧克不会改变击球精度。点右上角全屏图标精简界面，再点退出。</p>'+
  '<p><b>转杆</b>　轻点球桌，球杆朝向触点。绕白球拖动可转杆，滑动滚轮或点两端箭头微调。球桌没有瞄准线，也不会自动吸附。</p>'+
  '<p><b>出杆</b>　滑动力度条，点小白球选择高杆、低杆或侧旋，最后点「击球」。</p>'+
  '<p><b>黑八</b>　首颗合法落袋的色球决定分组，开球也算。未分组时两排球仅展示颜色。打进己方球可连杆，清完本组后下一杆打进黑八获胜。提前进黑八或进黑八时犯规判负，开球进黑八则重摆黑八。</p>'+
  '<p><b>自由球</b>　白球落袋、未先碰合法目标、碰球后既没球落袋也没球碰库，均换对手自由球。拖动白球即可摆放。</p>'+
  '<p><b>练习</b>　可任意击球，白球落袋会自动复位。</p>');
$('#spin').onclick=()=>{
  if(!canAct())return;
  modal('spin','旋转球角度调节','<p class="caption">在白球上拖动任意位置设置击球点，或用滑杆精细调节旋转角度与强度。0°为正上高杆，顺时针增大。</p><div id="ballPad" class="cueball"><span id="spinArrow">↑</span><i></i></div><p id="spinReadout" class="caption"></p><label class="spinSlider">角度 <input id="spinAngle" type="range" min="0" max="359" step="1" value="0"></label><label class="spinSlider">强度 <input id="spinStrength" type="range" min="0" max="100" step="1" value="0"></label><div class="row">'+makeButton('middle','恢复中杆')+makeButton('apply','确定','add')+'</div>');
  function set(e){
    const r=$('#ballPad').getBoundingClientRect();
    const x=((e.clientX-r.left)/r.width-.5)/.39,y=(.5-(e.clientY-r.top)/r.height)/.39;
    const l=Math.max(1,Math.hypot(x,y));side=x/l;top=y/l;spinUI();changed();return true;
  }
  drag($('#ballPad'),set,set);
  function fromSliders(){
    const deg=+$('#spinAngle').value*Math.PI/180,strength=+$('#spinStrength').value/100;
    side=Math.sin(deg)*strength;top=Math.cos(deg)*strength;spinUI();changed();
  }
  $('#spinAngle').addEventListener('input',fromSliders);
  $('#spinStrength').addEventListener('input',fromSliders);
  spinUI();
  $('#middle').onclick=()=>{top=side=0;spinUI();changed();};$('#apply').onclick=hide;
};
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){if(dialog)closeModal();else if(document.body.classList.contains('focusPlay'))fullUI(false);return;}
  if(dialog||!canAct())return;
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)shoot();}
  else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();
    if(e.key==='ArrowLeft'||e.key==='ArrowRight')adjust((e.key==='ArrowLeft'?-1:1)*.0015);
    else{power=clamp(power+(e.key==='ArrowUp'?1:-1),1,100);meter();changed();}
  }
});
window.goBack=()=>{if(dialog)closeModal();else if(document.body.classList.contains('focusPlay'))fullUI(false);else if(session)confirmLeave('local');else if(apk&&web)NativePool.goHome();else if(apk)NativePool.minimize();};
// Network rooms use authoritative snapshots, with local replay for smooth movement.
function messageFor(error){return error.name==='TypeError'?'网络连接失败，请检查网络':error.message;}
async function api(op,extra={}){
  const body={code:session?.code,token:session?.token,seq,...extra};
  if(android)return LAN.request(op,body);
  const r=await fetch('api/'+op,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const msg=await r.json();if(!r.ok)throw Error(msg.error);return msg;
}
function incoming(m){
  if(!session||m.type==='ping')return;
  if(m.type==='closed'){leave('local',false);toast(m.msg);return;}
  if(m.type==='aim'){if(m.seq===seq&&!anim){remote=m.move;draw();}return;}
  if(m.type==='chalk'){if(m.seq===seq&&!anim&&!action)showChalk(m.seat);return;}
  if(m.type==='taunt'){if(m.seq===seq)showTaunt(m.seat,m.taunt);return;}
  if(m.type!=='state')return;
  const prev=seq,was=online?.ready.every(Boolean);
  online=m;seq=m.seq;
  applyFaces();
  if(prev===-1&&m.cues?.[session.seat]!==equipped[0])api('cue',{cue:equipped[0]}).catch(()=>{});
  if(prev===-1&&myFace&&(m.faces?.[session.seat]||null)!==myFace)api('face',{face:myFace}).catch(()=>{});
  if(m.ready.every(Boolean)&&!was){
    if(dialog==='room')hide();
    toast(prev<0?'连接成功 · '+names(m.game.turn)+'击球':m.game.shots?'已恢复连接':'对手已加入 · '+names(m.game.turn)+'开球');
  }
  if(!m.ready.every(Boolean)&&was)toast('对方已离线，保留座位 2 分钟',3500);
  if(prev!==seq||prev===-1){
    if(m.move){
      g=m.game;begin(m.move,m.at);
    }else if(prev>=0&&g.round===m.game.round&&g.shots<m.game.shots){
      endShot(m.game);
    }else{
      if(g.round!==m.game.round)club?.resetBalls();
      g=m.game;anim=null;phase=[];pending=false;resetAim();remote=m.aim;
      if(dialog==='result'&&g.winner===null)hide();
    }
  }
  if(!m.ready.every(Boolean)&&prev===-1)roomDialog();
  if(g.winner!==null&&!m.move)resultDialog();
  refresh();
  if((prev!==seq||!was)&&!m.move&&session.seat!==g.turn&&view==='first'&&!action&&m.ready.every(Boolean)){
    watching=true;setView('room',false);
  }
  if(prev!==seq||!was)syncAim();
}
async function listen(active){
  stream?.abort();
  const ctrl=new AbortController();stream=ctrl;
  const current=()=>stream===ctrl&&active===session;
  if(android){LAN.subscribe(incoming);return;}
  while(current()){
    let timeout;
    try{
      const readCtrl=new AbortController();
      ctrl.signal.onabort=()=>readCtrl.abort();
      const monitor=()=>{clearTimeout(timeout);timeout=setTimeout(()=>readCtrl.abort(),30000);};
      monitor();
      const response=await fetch('api/stream',{method:'POST',signal:readCtrl.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({code:active.code,token:active.token})});
      if(!current())return;
      if([403,404].includes(response.status)){leave('local',false);toast('房间已关闭');return;}
      if(!response.ok)throw Error();
      const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
      while(current()){
        const {value,done}=await reader.read();if(done||!current())break;
        monitor();buffer+=decoder.decode(value,{stream:true});
        const lines=buffer.split('\n');buffer=lines.pop();
        for(const line of lines)if(line)incoming(JSON.parse(line));
      }
    }catch{}finally{clearTimeout(timeout);}
    if(!current())return;
    if(online)online.ready=[false,false];
    pending=false;refresh();toast('连接中断，正在重连…');
    await new Promise(r=>setTimeout(r,1700));
  }
}
function connect(info){
  stopAction();finishPlacement();
  clearCheer();
  anim=null;mode='online';session=info;seq=-1;online=null;pending=false;phase=[];g=P.newGame();
  if(!android)save('poolSession',JSON.stringify(info));
  club?.resetBalls();applyFaces();hide();resetAim();refresh();listen(info);
}
function leave(next='local',notify=true){
  if(notify&&session)api('leave').catch(()=>{});
  stream?.abort();stream=null;session=null;online=null;save('poolSession',null);seq=-1;
  newLocal(next);
}
function confirmLeave(next){
  modal('leave','离开房间？','<p>离开后双方的本局对战将结束。</p>'+makeButton('leaveRoom','离开房间','exit')+makeButton('back','继续对战'));
  $('#leaveRoom').onclick=()=>leave(next);$('#back').onclick=hide;
}
async function startRoom(op,code){
  const btn=$('#'+op);if(!btn||btn.disabled)return;
  if(op==='join'&&!/^\d{6}$/.test(code)){toast('请输入 6 位房间号');return;}
  for(const el of $$('#contents button'))el.disabled=true;
  const old=btn.textContent;btn.textContent='正在连接…';
  try{
    const info=await api(op,{code});
    connect(info);
  }catch(e){
    toast(messageFor(e));
    for(const el of $$('#contents button'))el.disabled=false;
    btn.textContent=old;
  }
}
function lobby(code=''){
  if(!web&&!android){
    modal('lobby','联机对战','<p>当前是离线文件。请通过安卓应用或游戏服务器打开联机模式。</p>');return;
  }
  const subtitle=android?'公网联机不同网络也能打；局域网联机需同一 Wi-Fi，好友用浏览器打开邀请链接加入。':'和好友打开同一个游戏网址，创建房间或输入对方的房间号。';
  modal('lobby','联机对战','<p>'+subtitle+'</p>'+
    (android?makeButton('online','🌐 公网联机 · 创建/加入房间','add'):'')+
    (android||!code?makeButton('create',android?'创建局域网房间':'创建房间',android?'':'add'):'')+
    (android?'<p class="caption">也可以打开好友的邀请链接或已部署的服务器网址。</p><div class="row"><input type="url" id="remote" placeholder="粘贴链接或输入主机地址">'+makeButton('visit','打开')+'</div>':
    '<div class="row"><input id="code" autocomplete="off" inputmode="numeric" class="codeInput" maxlength="6" placeholder="6 位房间号">'+makeButton('join','加入房间',code?'add':'')+'</div>'+
    (apk?makeButton('goHome','返回本地游戏') :''))+
    (g.shots||anim?'<p class="caption">连接成功后，当前本地对局将结束。</p>':''));
  if($('#create'))$('#create').onclick=()=>startRoom('create');
  if($('#online'))$('#online').onclick=()=>{if(NativePool.openOnline)NativePool.openOnline();};
  if($('#goHome'))$('#goHome').onclick=()=>NativePool.goHome();
  if(android){
    $('#visit').onclick=()=>{
      let text=$('#remote').value.trim();
      if(!text)return toast('请粘贴邀请链接或输入主机地址');
      if(!/^https?:\/\//i.test(text))text='http://'+text;
      try{
        const url=new URL(text);
        if(!/^https?:$/.test(url.protocol)||url.username||url.password)throw Error();
        NativePool.visit(url.href);
      }catch{toast('请检查游戏网址');}
    };
  }else{
    $('#code').value=code;$('#join').onclick=()=>startRoom('join',$('#code').value.trim());
    $('#code').onkeydown=e=>{if(e.key==='Enter')$('#join').click();};
  }
}
function roomDialog(){
  if(!session)return;
  const u=new URL(session.url||location.href);
  if(session.ip)u.hostname=session.ip;
  u.search='?room='+session.code;u.hash='';
  modal('room',online?.ready.every(Boolean)?'联机对战':'等待好友加入',
    '<p>房间号</p><strong class="bigcode">'+session.code+'</strong><input id="invite" readonly>'+
    '<p class="caption">'+(android?'请保持游戏在前台。好友连上相同 Wi-Fi 后，用浏览器打开链接。':'将链接分享给好友，或请好友在同一服务器输入房间号。')+'</p>'+
    makeButton('copy','复制邀请链接','add')+makeButton('quit','离开房间','exit'));
  const field=$('#invite');field.value=u.href;
  $('#copy').onclick=async()=>{
    try{
      if(apk)NativePool.copyLink(u.href);
      else if(navigator.clipboard&&window.isSecureContext)await navigator.clipboard.writeText(u.href);
      else{field.select();if(!document.execCommand('copy'))throw Error();}
      toast('邀请链接已复制');
    }catch{field.select();toast('长按链接即可复制');}
  };
  $('#quit').onclick=()=>confirmLeave('local');
}
function setView(next,persist=true){
  if(next!=='top'&&!club){
    try{club=Club.create(screen3D);applyFaces();}
    catch(e){console.warn('WebGL unavailable',e);next='top';toast('设备无法开启 3D，已切换俯视');}
  }
  if(next==='room'&&view!=='room')club.magnify(1);
  view=next;
  document.body.dataset.view=view;
  document.body.classList.toggle('three',view!=='top');
  screen3D.hidden=view==='top';
  for(const b of $$('#views button'))b.setAttribute('aria-pressed',b.dataset.view===view);
  $('footer').dataset.note=view==='first'?'左右滑动转杆　·　上下滑动调整视线　·　滚轮微调':'拖动环绕球桌　·　轻点台布转杆　·　再点全景切换远近';
  if(persist)try{localStorage.setItem('pool-view',view);}catch{}
  layout();refresh();
}
for(const b of $$('#views button'))b.onclick=()=>{
  placing=false;watching=false;oldView=null;clearCheer();
  if(view==='room'&&b.dataset.view==='room')club.magnify(club.pose().zoom<1?1:.69);
  setView(b.dataset.view);
};
screen3D.addEventListener('webglcontextlost',e=>{
  e.preventDefault();club=null;oldView=null;setView('top',false);stopAction();toast('3D 暂不可用，已切换俯视');
});
function finishPlacement(){
  if(!placing)return;
  placing=false;setView(previousView,false);
}
$('#placeBall').onclick=()=>{
  if(placing)return finishPlacement();
  if(!g.hand||!canAct())return;
  stopAction();placing=true;previousView=view;setView('top',false);
  toast('拖动白球，摆好后点「完成摆球」',1500);
};
drag(screen3D,e=>{
  if(view==='top')return;
  if(action&&!action.inset)stopAction();
  return {x:e.clientX,y:e.clientY,a:angle,...club.pose()};
},(e,d)=>{
  if(view==='top')return;
  const dx=e.clientX-d.x,dy=e.clientY-d.y;
  if(Math.hypot(dx,dy)<3&&!d.moving)return;
  d.moving=true;
  if(view==='room'){
    club.orbit(d.azimuth-dx*.006,d.elev+dy*.004);draw();
  }else{
    club.tilt(d.pitch+dy*.0036);
    if(canAct()){angle=clean(d.a+dx*.0046);changed();}else draw();
  }
},(e,d)=>{
  if(!canAct()||d.moving||e.type!=='pointerup'||view==='top')return;
  const r=screen3D.getBoundingClientRect();
  const p=club.pointer((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height),b=place||g.balls[0];
  if(!p||p.x<0||p.y<0||p.x>P.W||p.y>P.H||Math.hypot(p.x-b.x,p.y-b.y)<P.R)return;
  angle=polar(p,b);changed();
});
const canFeel=()=>feedback&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
function chalkSound(){
  if(!sound||ac?.state!=='running')return;
  const rate=ac.sampleRate,buffer=ac.createBuffer(1,Math.floor(rate*1.5),rate),data=buffer.getChannelData(0);
  for(let j=0;j<data.length;j++){
    const t=j/data.length;
    data[j]=(Math.random()*2-1)*.085*Math.sin(t*Math.PI)*Math.sin(5*t*Math.PI)**4;
  }
  const src=ac.createBufferSource(),filter=ac.createBiquadFilter();
  filter.type='bandpass';filter.frequency.value=4150;filter.Q.value=1.1;
  src.buffer=buffer;src.connect(filter).connect(ac.destination);src.start(ac.currentTime+.21);chalkAudio=src;
}
function stopAction(){
  if(!action)return;
  if(chalkAudio){chalkAudio.stop();chalkAudio=null;}
  action=null;$('#chalk').classList.remove('busy');$('#chalk').disabled=false;
  const last=oldView;oldView=null;
  if(last)setView(last,false);else refresh();
}
function showChalk(seat){
  if(action||anim)return;
  const inset=!!session&&seat!==session.seat;
  if(view==='top'&&!placing&&!inset){oldView='top';setView('first',false);}
  const start=performance.now(),event=action={seat,time:.001,inset};
  $('#chalk').classList.add('busy');$('#chalk').disabled=true;
  chalkSound();
  if(!club||view==='top')toast(names(seat)+'正在擦巧克',1200);
  const step=now=>{
    if(action!==event)return;
    if(now-start>=P.chalkMs){stopAction();return;}
    event.time=Math.max(.001,(now-start)/P.chalkMs);
    draw();requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
$('#chalk').onclick=async()=>{
  if(anim||action||pending)return;
  resumeAudio();clearCheer();finishPlacement();
  const seat=session?.seat??g.turn;
  const res=session?api('chalk'):null;
  showChalk(seat);
  if(res)try{await res;}catch(e){toast(e.message);}
};

// Custom face sticker: upload, drag/pinch crop in an ellipse, compress, sync.
function saveFace(target,value){
  if(target==='me'||target===0){
    myFace=value;customFaces[0]=value;
    try{
      if(value){localStorage.setItem('pool-face-me',value);localStorage.setItem('pool-face-0',value);}
      else{localStorage.removeItem('pool-face-me');localStorage.removeItem('pool-face-0');}
    }catch{}
  }else{
    customFaces[1]=value;
    try{if(value)localStorage.setItem('pool-face-1',value);else localStorage.removeItem('pool-face-1');}catch{}
  }
  applyFaces();draw();
  if(mode==='online'&&session)api('face',{face:myFace}).catch(e=>toast('贴图同步失败：'+e.message));
}
function faceMenu(){
  const onlineMode=mode==='online'&&session;
  let target=onlineMode?'me':0;
  modal('face','😀 自定义贴图换脸',
    (onlineMode?'<p class="caption">贴到你的角色脸上，对手也能看到。</p>':
      '<div class="faceTargets"><button class="action active" data-face-target="0">玩家 1</button><button class="action" data-face-target="1">玩家 2</button></div>')+
    '<div id="faceStage"><canvas id="faceCanvas" width="450" height="512"></canvas><div class="faceHint">点下方「上传图片」<br>选一张照片贴到脸上</div></div>'+
    '<label class="faceZoom">缩放 <input id="faceZoom" type="range" min="100" max="400" step="1" value="100"></label>'+
    '<p class="caption">拖动调整位置，双指捏合或滑杆缩放。图片只保存在本机；联机时对手也能看到这张图，请勿上传隐私图片。</p>'+
    '<input id="faceFile" type="file" accept="image/*" hidden>'+
    '<div class="row">'+makeButton('faceUpload','上传图片')+makeButton('faceReset','恢复默认脸')+'</div>'+
    makeButton('faceApply','确定贴上','add'));
  const stage=$('#faceStage'),cv=$('#faceCanvas'),ctx=cv.getContext('2d'),zoomEl=$('#faceZoom');
  let img=null,scale=1,minScale=1,ox=0,oy=0;
  const clampOffset=()=>{
    if(!img)return;
    ox=clamp(ox,450-img.width*scale,0);oy=clamp(oy,512-img.height*scale,0);
  };
  const paint=()=>{
    ctx.fillStyle='#22303a';ctx.fillRect(0,0,450,512);
    if(img)ctx.drawImage(img,ox,oy,img.width*scale,img.height*scale);
    stage.classList.toggle('hasImg',!!img);
    $('#faceApply').disabled=!img;
  };
  const setZoom=(z,cx=225,cy=256)=>{
    if(!img)return;
    const next=minScale*clamp(z,1,4),ratio=next/scale;
    ox=cx-(cx-ox)*ratio;oy=cy-(cy-oy)*ratio;scale=next;clampOffset();
    zoomEl.value=Math.round(scale/minScale*100);paint();
  };
  const loadSource=src=>{
    img=null;paint();
    if(!src)return;
    const image=new Image();
    image.onload=()=>{
      img=image;minScale=Math.max(450/img.width,512/img.height);scale=minScale;
      ox=(450-img.width*scale)/2;oy=(512-img.height*scale)/2;zoomEl.value=100;paint();
    };
    image.src=src;
  };
  const currentFace=()=>target==='me'?myFace:customFaces[target];
  loadSource(currentFace());
  for(const b of $$('[data-face-target]'))b.onclick=()=>{
    target=+b.dataset.faceTarget;
    for(const el of $$('[data-face-target]'))el.classList.toggle('active',el===b);
    loadSource(currentFace());
  };
  $('#faceUpload').onclick=()=>$('#faceFile').click();
  $('#faceFile').onchange=async e=>{
    const file=e.target.files?.[0];e.target.value='';
    if(!file)return;
    if(!file.type.startsWith('image/'))return toast('请选择图片文件');
    if(file.size>15*1024*1024)return toast('图片太大了，换一张小一点的');
    try{
      let bitmap=null;
      try{bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});}catch{}
      if(bitmap){
        img=bitmap;minScale=Math.max(450/img.width,512/img.height);scale=minScale;
        ox=(450-img.width*scale)/2;oy=(512-img.height*scale)/2;zoomEl.value=100;paint();
      }else loadSource(URL.createObjectURL(file));
    }catch{toast('这张图片读不出来，换一张试试');}
  };
  const pointers=new Map();let pinchDist=0;
  stage.addEventListener('pointerdown',e=>{
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});pinchDist=0;
  });
  stage.addEventListener('pointermove',e=>{
    if(!img||!pointers.has(e.pointerId))return;
    const prev=pointers.get(e.pointerId),rect=stage.getBoundingClientRect();
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){
      const [a,b]=[...pointers.values()],dist=Math.hypot(a.x-b.x,a.y-b.y);
      if(pinchDist>0)setZoom(scale/minScale*dist/pinchDist,
        ((a.x+b.x)/2-rect.left)/rect.width*450,((a.y+b.y)/2-rect.top)/rect.height*512);
      pinchDist=dist;
    }else{
      ox+=(e.clientX-prev.x)/rect.width*450;oy+=(e.clientY-prev.y)/rect.height*512;
      clampOffset();paint();
    }
  });
  const release=e=>{pointers.delete(e.pointerId);pinchDist=0;};
  stage.addEventListener('pointerup',release);stage.addEventListener('pointercancel',release);
  stage.addEventListener('wheel',e=>{e.preventDefault();setZoom(scale/minScale*(e.deltaY<0?1.08:.93));},{passive:false});
  zoomEl.addEventListener('input',()=>setZoom(+zoomEl.value/100));
  $('#faceReset').onclick=()=>{
    saveFace(target,null);loadSource(null);toast('已恢复默认脸');
  };
  $('#faceApply').onclick=()=>{
    if(!img)return;
    let data=null;
    for(const size of [256,224,192,160]){
      const out=document.createElement('canvas');out.width=out.height=size;
      out.getContext('2d').drawImage(cv,0,0,450,512,0,0,size,size);
      for(const q of [.85,.75,.65,.55,.45]){
        data=out.toDataURL('image/jpeg',q);
        if(data.length<=60000)break;
      }
      if(data.length<=60000)break;
    }
    if(!data||data.length>60000)return toast('图片压缩失败，换一张试试');
    saveFace(target,data);hide();toast('贴上了！😀');
  };
}
$('#faceBtn').onclick=faceMenu;

// Taunt voice pack: preset lines, speech bubble + Chinese TTS, synced online.
const TAUNTS=['免不免这把？','就这？','这杆我闭眼打','别慌，慢慢来','好球！','运气也是实力','下一把让你先开','手别抖啊','这把稳了','再来一杆？'];
let tauntCooldownUntil=0,tauntBubbleTimer=null;
function speakTaunt(text){
  try{
    if(!('speechSynthesis' in window))return;
    speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(text);
    u.lang='zh-CN';u.rate=1.05;u.pitch=1.1;
    const voice=speechSynthesis.getVoices().find(v=>v.lang&&v.lang.startsWith('zh'));
    if(voice)u.voice=voice;
    speechSynthesis.speak(u);
  }catch{}
}
function showTaunt(seat,id){
  const text=TAUNTS[id];if(!text)return;
  const bubble=$('#tauntBubble');
  bubble.textContent=names(seat)+'：'+text;
  bubble.hidden=false;
  clearTimeout(tauntBubbleTimer);
  tauntBubbleTimer=setTimeout(()=>{bubble.hidden=true;},2600);
  speakTaunt(text);
  if(!action&&!anim){
    const start=performance.now(),event=action={seat,time:.001,inset:!!session&&seat!==session.seat,kind:'taunt'};
    const step=now=>{
      if(action!==event)return;
      if(now-start>=2200){action=null;refresh();return;}
      event.time=Math.max(.001,(now-start)/2200);
      draw();requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
}
$('#tauntBtn').onclick=()=>{
  const buttons=TAUNTS.map((t,i)=>'<button class="action tauntLine" data-taunt="'+i+'">🗣 '+t+'</button>').join('');
  modal('taunt','挑衅语音包','<p class="caption">点一句喊出去，对方也能听到。3 秒冷却，别刷屏。</p><div class="tauntGrid">'+buttons+'</div>');
  for(const b of $$('.tauntLine'))b.onclick=async()=>{
    const now=Date.now();
    if(now<tauntCooldownUntil){toast('语音冷却中');return;}
    tauntCooldownUntil=now+3000;
    hide();
    const seat=session?.seat??g.turn,id=+b.dataset.taunt;
    showTaunt(seat,id);
    if(session)try{await api('taunt',{taunt:id});}catch(e){toast(e.message);}
  };
};

window.addEventListener('resize',layout);
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden){layout();if(session&&!android&&(!online||!online.ready[session.seat]))listen(session);}
});
setView(view,false);
requestAnimationFrame(()=>{layout();$('#opening').remove();});
const room=new URLSearchParams(location.search).get('room');
let info=null;
try{info=JSON.parse(stored('poolSession'));}catch{}
if(web&&info&&(!room||room===info.code))connect(info);
else if(web&&/^\d{6}$/.test(room))lobby(room);
else if(web&&new URLSearchParams(location.search).get('lobby'))lobby();
})();
