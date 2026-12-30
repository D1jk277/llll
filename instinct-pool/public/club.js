// All 3D distances use the physics engine's units. Table x,y become scene x,z.
(function(){
'use strict';
function create(canvas){
 const T=window.THREE,{R}=Pool,V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
 const PI=Math.PI,tau=PI*2,up=V(0,1,0);
 const mix=(a,b,t)=>a+(b-a)*t, sat=t=>Math.max(0,Math.min(1,t)),smooth=t=>sat(t)**2*(3-2*sat(t));
 T.ColorManagement.legacyMode=false;
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
 renderer.outputEncoding=T.sRGBEncoding;
 const scene=new T.Scene(),cam=new T.PerspectiveCamera(48,1,8,7200);
 scene.background=new T.Color(0x101a22);
 scene.fog=new T.FogExp2(0x08131c,.00018);
 const materials=new Map();
 function surface(color){
   if(color.isMaterial)return color;
   if(!materials.has(color))materials.set(color,new T.MeshPhongMaterial({color,shininess:21,specular:0x151a20}));
   return materials.get(color);
 }
 const lit=color=>new T.MeshBasicMaterial({color});
 function add(p,o,x=0,y=0,z=0){p.add(o);o.position.set(x,y,z);return o;}
 const group=(p,...xyz)=>add(p,new T.Group(),...xyz);
 function mesh(p,geo,m,...xyz){return add(p,new T.Mesh(geo,surface(m)),...xyz);}
 const cube=new T.BoxGeometry(),unit=new T.SphereGeometry(1,24,16),tube=new T.CylinderGeometry(1,1,1,16);
 function box(p,m,x,y,z,w,h,d){const o=mesh(p,cube,m,x,y,z);o.scale.set(w,h,d);return o;}
 function blob(p,m,x,y,z,w,h,d){const o=mesh(p,unit,m,x,y,z);o.scale.set(w,h,d);return o;}
 function rod(p,m,a,b,r,top=r,n=16){
   const o=mesh(p,top===r&&n===16?tube:new T.CylinderGeometry(top/r,1,1,n),m);
   stretch(o,a,b,r);return o;
 }
 function stretch(o,a,b,r){
   const axis=b.clone().sub(a);o.position.copy(a).lerp(b,.5);
   o.scale.set(r,axis.length(),r);o.quaternion.setFromUnitVectors(up,axis.normalize());return o;
 }
 // Batch fixed, solid parts of an assembly into one draw call, keeping moving joints independent.
 function bake(root){
   const batches=new Map();
   root.updateWorldMatrix(true,true);
   const inv=root.matrixWorld.clone().invert();
   const remove=[];
   root.traverse(m=>{
     if(!m.isMesh||m.material.map||m.material.transparent||m.material.vertexColors)return;
     const key=m.material.isMeshBasicMaterial?'flat':'shaded';
     if(!batches.has(key))batches.set(key,{p:[],n:[],c:[],i:[]});
     const {p,n,c,i}=batches.get(key),idx=p.length/3,geo=m.geometry,attrs=geo.attributes;
     const mat=new T.Matrix4().multiplyMatrices(inv,m.matrixWorld),norm=new T.Matrix3().getNormalMatrix(mat),v=V();
     for(let j=0;j<attrs.position.count;j++){
       v.fromBufferAttribute(attrs.position,j).applyMatrix4(mat);p.push(v.x,v.y,v.z);
       v.fromBufferAttribute(attrs.normal,j).applyNormalMatrix(norm);n.push(v.x,v.y,v.z);
       c.push(m.material.color.r,m.material.color.g,m.material.color.b);
     }
     for(let j=0;j<(geo.index?.count||attrs.position.count);j++)i.push(idx+(geo.index?geo.index.getX(j):j));
     remove.push(m);
   });
   for(const m of remove)m.removeFromParent();
   for(const [key,{p,n,c,i}] of batches){
     const geo=new T.BufferGeometry();
     for(const [name,attr] of [['position',p],['normal',n],['color',c]])geo.setAttribute(name,new T.Float32BufferAttribute(attr,3));
     geo.setIndex(i);
     mesh(root,geo,key==='flat'?new T.MeshBasicMaterial({vertexColors:true}):new T.MeshPhongMaterial({vertexColors:true,shininess:24,specular:0x11161a}));
   }
   return root;
 }
 let seed=977;
 function rand(){seed=(seed*16807)%2147483647;return seed/2147483647;}
 function tex(w,h,paint){
   const c=document.createElement('canvas');c.width=w;c.height=h;paint(c.getContext('2d'),w,h);
   const map=new T.CanvasTexture(c);map.encoding=T.sRGBEncoding;
   map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return map;
 }
 function textured(map,flat=false){
   return flat?new T.MeshBasicMaterial({map}):new T.MeshPhongMaterial({map,shininess:18,specular:0x101414});
 }
 const quad=new T.PlaneGeometry();
 function ground(p,m,x,y,z,w,d){const o=mesh(p,quad,m,x,y,z);o.scale.set(w,d,1);o.rotation.x=-PI/2;return o;}
 function panel(p,m,x,y,z,w,h){const o=mesh(p,quad,m,x,y,z);o.scale.set(w,h,1);return o;}
 function grain(c,w,h,amount){
   const im=c.getImageData(0,0,w,h),d=im.data;
   for(let i=0;i<d.length;i+=4){
     const f=(rand()-.5)*amount;d[i]+=f;d[i+1]+=f;d[i+2]+=f;
   }
   c.putImageData(im,0,0);
 }
 const radial=tex(128,128,c=>{
   const g=c.createRadialGradient(64,64,0,64,64,64);
   g.addColorStop(0,'#fff');g.addColorStop(.32,'#ffffffdb');g.addColorStop(.67,'#ffffff42');g.addColorStop(1,'#fff0');
   c.fillStyle=g;c.fillRect(0,0,128,128);
 });
 function haze(color,opacity,glow=false){
   return new T.MeshBasicMaterial({map:radial,color,transparent:true,opacity,depthWrite:false,blending:glow?T.AdditiveBlending:T.NormalBlending});
 }
 const shade=haze(0x010711,.68),dark=haze(0x00100e,.9);
 scene.add(new T.HemisphereLight(0xfff7f1,0x66768c,.59));
 for(const [color,i,x,y,z] of [[0xfff2e4,.82,60,700,325],[0x9cdcff,.52,-540,280,-710],[0xffd9ac,.32,700,130,10]]){
   const l=add(scene,new T.DirectionalLight(color,i),x,y,z);
 }
 const studio=group(scene),table=group(scene),brass=0xbb8851,black=0x151820;
 const floor=tex(1024,1024,(c,w,h)=>{
   for(let j=0;j<16;j++){
     const offset=(j%3)*171;
     for(let i=-1;i<2;i++){
       const x=i*512+offset,y=j*64;
       c.fillStyle=['#342d2e','#3a3130','#453731','#3c3130','#423331'][Math.floor(rand()*5)];c.fillRect(x,y,512,64);
       for(let k=0;k<86;k++){c.fillStyle=rand()<.5?'#ffc69909':'#01031221';c.fillRect(x+rand()*198,y+rand()*63,rand()*300,.9);}
       c.strokeStyle='#171421';c.lineWidth=2;c.strokeRect(x,y,512,64);
     }
   }
   grain(c,w,h,8);
 });
 floor.wrapS=floor.wrapT=T.RepeatWrapping;floor.repeat.set(4.5,4.5);
 ground(studio,textured(floor),0,-301,0,8800,8800);floor.repeat.set(11,11);
 const rug=tex(1024,640,(c,w,h)=>{
   c.fillStyle='#172d37';c.fillRect(0,0,w,h);
   for(let x=-h;x<w;x+=23)for(let sign of [-1,1]){
     c.strokeStyle='#25404b';c.beginPath();c.moveTo(x,sign<0?h:0);c.lineTo(x+h,sign<0?0:h);c.stroke();
   }
   for(const r of [6,11,20,24]){c.strokeStyle=r===11?'#a88455':'#5c695e';c.lineWidth=r===11?3:1;c.strokeRect(r,r,w-2*r,h-2*r);}
   grain(c,w,h,14);
 });
 ground(studio,textured(rug),0,-300,0,1830,1150);
 ground(studio,shade,0,-298,0,1770,1130);
 const gold=lit(0xffd494),ice=lit(0x61eaca),glow=haze(0xff9a44,.38,true);
 const sign=tex(1536,420,(c,w,h)=>{
   c.fillStyle='#101d28';c.fillRect(0,0,w,h);
   c.textAlign='center';c.shadowColor='#4cffdc';c.shadowBlur=35;
   c.fillStyle='#baffeb';c.font='italic 1000 216px Arial';c.fillText('INSTINCT',w/2,235);
   c.shadowBlur=10;c.fillStyle='#ffd294';c.font='bold 50px Arial';c.fillText('B I L L I A R D S    C L U B',w/2,339);
   c.fillRect(165,306,188,4);c.fillRect(w-353,306,188,4);
 });
 const emblem=tex(512,512,c=>{
   c.fillStyle='#12202e';c.fillRect(0,0,512,512);
   c.shadowColor='#e49535';c.shadowBlur=22;c.strokeStyle='#ffe1a6';c.lineWidth=8;
   for(let r of [202,182]){c.beginPath();c.arc(256,256,r,0,tau);c.stroke();}
   c.fillStyle='#ffe1a6';c.font='italic 900 300px Arial';c.textAlign='center';c.fillText('8',246,357);
 });
 const lamps=group(scene),walls=[];
 for(let j=0;j<4;j++){
   const wall=group(scene);walls.push(wall);wall.rotation.y=j*PI/2;
   const z=j%2?-1580:-1320;
   box(wall,0x132331,0,180,z-24,3320,1080,36);
   for(let x=-1600;x<=1600;x+=42)box(wall,0x26333c,x,275,z,11,840,15);
   for(let h of [-245,-95,525,564])box(wall,h===525?gold:brass,0,h,z+9,3250,6,11);
   for(let x of [-1230,-865,-475,475,865,1230]){
     box(wall,0x31201f,x,130,z+17,54,840,50);
     box(wall,brass,x,130,z+44,26,780,4);
     box(wall,gold,x,200,z+49,11,465,8);
     panel(wall,glow,x,180,z+58,245,955);
   }
   box(wall,brass,0,216,z+23,748,246,26);
   box(wall,0x090f1d,0,216,z+38,738,236,9);
   panel(wall,textured(sign,true),0,216,z+45,714,195);
   for(let s of [-1,1]){
     panel(wall,textured(emblem,true),s*668,215,z+24,220,220);
     const seat=group(wall,s*640,-264,z+153);
     box(seat,0x391f1e,0,35,0,715,70,215);
     box(seat,brass,0,22,0,727,8,221);
     for(let k=-2;k<=2;k++){
       box(seat,0x663734,k*140,93,0,137,43,199);
       box(seat,0x542826,k*140,159,-82,137,164,52).rotation.x=-.11;
     }
     for(let k of [-1,1])box(seat,0x6d392c,k*356,110,-6,55,151,242);
   }
 }
 for(let x of [-315,0,315]){
   box(lamps,0x111820,x,630,0,253,34,405);
   box(lamps,brass,x,614,0,258,11,410);
   box(lamps,lit(0xfff5dd),x,606,0,232,9,387);
   for(let s of [-1,1])rod(lamps,black,V(x,644,130*s),V(x,1110,130*s),4);
 }
 bake(studio);bake(lamps);walls.forEach(bake);
 const cloth=tex(2048,1024,(c,w,h)=>{
   const g=c.createRadialGradient(990,465,90,1024,512,1170);
   g.addColorStop(0,'#10947b');g.addColorStop(.68,'#087d6b');g.addColorStop(1,'#04564c');
   c.fillStyle=g;c.fillRect(0,0,w,h);
   for(let i=0;i<4;i++){
     c.save();c.translate(w/2,h/2);c.rotate(i*PI/2);c.translate(0,-(i%2?w:h)/2);
     let a=c.createLinearGradient(0,0,0,49);a.addColorStop(0,'#001b21d7');a.addColorStop(.3,'#00241966');a.addColorStop(1,'#06242200');
     c.fillStyle=a;c.fillRect(-w/2,0,w,50);c.restore();
   }
   grain(c,w,h,17);
 });
 // Cut the six mouths out of both the felt and the slate. Shape coordinates
 // are in the XY plane before the rotation that puts them onto the table.
 const shapePoint=([x,y])=>new T.Vector2(x-500,250-y);
 const bed=new T.Shape();
 bed.moveTo(-512,-304);bed.lineTo(512,-304);
 bed.quadraticCurveTo(554,-304,554,-262);bed.lineTo(554,262);
 bed.quadraticCurveTo(554,304,512,304);bed.lineTo(-512,304);
 bed.quadraticCurveTo(-554,304,-554,262);bed.lineTo(-554,-262);
 bed.quadraticCurveTo(-554,-304,-512,-304);
 for(const well of Table.wells)bed.holes.push(new T.Path(well.hole.map(shapePoint)));
 function extrude(path,bottom,height,mat,bevel=0){
   const geo=new T.ExtrudeGeometry(path,{depth:height,bevelEnabled:!!bevel,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3});
   const o=mesh(table,geo,mat,0,bottom,0);o.rotation.x=-PI/2;return o;
 }
 const feltGeo=new T.ShapeGeometry(bed),{position,uv}=feltGeo.attributes;
 for(let i=0;i<uv.count;i++)uv.setXY(i,position.getX(i)/1000+.5,position.getY(i)/500+.5);
 const felt=mesh(table,feltGeo,textured(cloth));felt.rotation.x=-PI/2;
 // Keep the vertical cut surfaces and bottom. A second top face would
 // fight with the cloth in the depth buffer on mobile GPUs.
 const slate=extrude(bed,-92,92,0x090d10).geometry;
 const keep=[];
 for(let i=0;i<slate.attributes.normal.count;i+=3){
   if(slate.attributes.normal.getZ(i)<.99)keep.push(i,i+1,i+2);
 }
 slate.setIndex(keep);
 box(table,lit(0x010203),0,-93,0,1089,2,591);
 // Surround the back of the opening only. The front stays clear all the
 // way down so nothing projects into a ball path at cloth level.
 for(const {mid,xy,edge,arc,offset} of Table.wells){
   const outline=[];
   if(mid){
     for(const [u,v] of [[-39,0],[-39,32],[39,32],[39,0]])outline.push(xy(u,offset+v));
   }else{
     // Quarter-round corner joins the ends of the two wooden rails.
     const {depth,backCorner}=Pool.shape;
     const corner=(a,b)=>xy((a-b)*Math.SQRT1_2,offset+(backCorner-depth-a-b)*Math.SQRT1_2);
     outline.push(corner(-22,40),corner(-54,40));
     for(let k=0;k<=18;k++){
       const a=k*PI/36;
       outline.push(corner(-10-44*Math.cos(a),-10-44*Math.sin(a)));
     }
     outline.push(corner(40,-54),corner(40,-22));
   }
   const leather=new T.Shape([...edge,...outline].map(shapePoint));
   extrude(leather,0,18.6,0x251d1c,.65);
   const trim=new T.Shape([...arc(3.4),...arc(4.5).reverse()].map(shapePoint));
   extrude(trim,19.25,.22,0xb2834c);
   const padding=new T.Shape([...edge,...arc(1.2).reverse()].map(shapePoint));
   extrude(padding,-8,26.5,0x101012);
 }
 const wood=textured(tex(1024,128,(c,w,h)=>{
   c.fillStyle='#703720';c.fillRect(0,0,w,h);
   for(let i=0;i<900;i++){
     const y=rand()*h;
     c.strokeStyle=rand()<.5?'#ffad5a39':'#21031155';c.lineWidth=rand()*1.8;
     c.beginPath();c.moveTo(0,y);c.bezierCurveTo(394,y+rand()*10,674,y-rand()*15,w,y+2);c.stroke();
   }
   grain(c,w,h,7);
 }));
 for(const s of [-1,1])for(const t of [-1,1]){
   const x=s*427,z=t*197;
   rod(table,black,V(x,-298,z),V(x,-68,z),37,58,12);
   for(const [y,r] of [[-285,41],[-99,60],[-117,56]])rod(table,brass,V(x,y-6,z),V(x,y+6,z),r);
 }
 box(table,black,0,-100,0,1089,13,589);
 box(table,brass,0,-98,0,1091,5,591);
 for(let j=0;j<4;j++){
   const side=group(table);side.rotation.y=j*PI/2;
   const L=j%2?500:1000,Z=j%2?-500:-250;
   box(side,0x311919,0,-54,Z-54.5,L+21,65,3);
   box(side,brass,0,-18,Z-54.5,L+21,3,3.5);
   const split=L===1000;
   for(const s of split?[-1,1]:[0]){
     const w=split?L/2-79:L-80;
     const x=s*(w/2+39);
     box(side,wood,x,4,Z-38,w,30,32);
     for(const k of [23,52])box(side,brass,x,19.5,Z-k,w,1.4,1.7);
     box(side,0x241d1a,x,5,Z-55,w,26,3);
     for(const t of [-1,1])box(side,brass,x+t*(w/2-2.3),19.6,Z-38,4,1.35,32);
   }

   for(let x=-L/2+125;x<L/2;x+=125){
     if(!x&&L===1000)continue;
     box(side,0xffebbb,x,20,Z-37,6,1.6,6).rotation.y=PI/4;
   }
   const {corner,side:jaw,backSide,backCorner,depth}=Pool.shape;
   for(const k of (j%2?[0]:[-1,1])){
     const lo=k===1?jaw:-L/2+corner,hi=k===-1?-jaw:L/2-corner;
     const a=k===1?backSide:-L/2+backCorner,b=k===-1?-backSide:L/2-backCorner;
     const path=new T.Shape();path.moveTo(lo,0);path.lineTo(hi,0);path.lineTo(b,depth);path.lineTo(a,depth);path.closePath();
     const rail=mesh(side,new T.ExtrudeGeometry(path,{depth:15.5,bevelSize:1.8,bevelOffset:-1.8,bevelThickness:1.9,bevelSegments:4}),0x087962,0,1.84,Z);
     rail.rotation.x=-PI/2;
     box(side,0x149073,(lo+hi)/2,19.2,Z-2.9,hi-lo-3,.25,1.4);
   }
 }
 bake(table);

 const ballGeo=new T.SphereGeometry(R,44,32);
 const colors=['#fcfbef','#ffb800','#064cdd','#ed1526','#7525b8','#ff5b0b','#008157','#991639','#0a0c17'];
 function ballMaterial(n){
   const map=tex(512,256,(c,w,h)=>{
     c.fillStyle='#fff9ec';c.fillRect(0,0,w,h);
     if(!n)return;
     c.fillStyle=colors[n>8?n-8:n];c.fillRect(0,n>8?75:0,w,n>8?106:h);
     for(const x of [128,384]){
       c.beginPath();c.arc(x,128,39,0,tau);c.fillStyle='#fff9ee';c.fill();
       c.fillStyle='#090f1a';c.font='900 53px Arial';c.textAlign='center';c.fillText(n,x,146,65);
       if(n===6||n===9)c.fillRect(x-10,151,20,3);
     }
   });
   const mat=new T.MeshPhongMaterial({map,shininess:125,specular:0x30303a});
   mat.onBeforeCompile=shader=>{
     shader.fragmentShader=shader.fragmentShader.replace('#include <output_fragment>',`
       vec3 eye=normalize(vViewPosition);
       vec3 ref=reflect(-eye,normal);
       vec3 wr=inverseTransformDirection(ref,viewMatrix);
       float rim=pow(1.0-clamp(dot(eye,normal),0.0,1.0),3.0);
       vec2 spot=wr.xz/max(.02,wr.y);
       float bars=1.0-smoothstep(.117,.145,abs(mod(spot.x+.2,.4)-.2));
       float lamp=bars*(1.0-smoothstep(.61,.64,abs(spot.x)))*(1.0-smoothstep(.29,.32,abs(spot.y)))*step(0.0,wr.y);
       float band=(1.0-smoothstep(.03,.065,abs(wr.y-.18)))*smoothstep(.25,.6,abs(wr.x));
       float sky=inverseTransformDirection(normal,viewMatrix).y;
       outgoingLight*=.64+.11*normal.y;
       outgoingLight+=vec3(1.,.97,.9)*(.64*lamp+.13*band)+vec3(.07,.12,.15)*rim;
       outgoingLight*=mix(.16,1.,smoothstep(-.99,-.61,sky))*smoothstep(.0,.66,diffuse.r);
       #include <output_fragment>
     `);
   };
   return mat;
 }
 const balls=Array.from({length:16},(_,i)=>({
   body:mesh(scene,ballGeo,ballMaterial(i)),contact:ground(scene,dark,0,.42,0,41,41),soft:ground(scene,shade,0,.31,0,61,56)
 }));
 // Rolling axis follows the actual table velocity in world space.
 const axis=V(),rotation=new T.Quaternion();
 function roll(values,dt){
   for(const b of values){
     if(b.down||!b.vx&&!b.vy)continue;
     axis.set(b.vy,0,-b.vx);
     const rad=axis.length()*dt/R;
     balls[b.n].body.quaternion.premultiply(rotation.setFromAxisAngle(axis.normalize(),rad));
   }
 }
 function resetBalls(){
   balls.forEach(({body},n)=>body.rotation.set(.03,PI/2+(n%4)*.14,-.28,'ZXY'));
 }
 resetBalls();
 const shafts=[];
 function cueSkin(id){
   if(!shafts[id]){
     const map=tex(128,2048,c=>{
       c.fillStyle=Cues.styles[id][4];c.fillRect(0,0,128,2048);
       c.translate(64,0);c.scale(13,2048/561);c.rotate(PI/2);Cues.paint(c,id);
     });
     shafts[id]=new T.MeshPhongMaterial({map,shininess:68,specular:0x231c15});
   }
   return shafts[id];
 }
 function cue(){
   const p=group(scene);
   const shaft=mesh(p,new T.CylinderGeometry(2.9,6.8,561,24),cueSkin(0),0,-280.5,0);
   rod(p,0x336acb,V(0,0,0),V(0,2,0),2.95,2.8);
   return (a,b,id)=>{
     shaft.material=cueSkin(id);
     p.position.copy(a);p.quaternion.setFromUnitVectors(up,a.clone().sub(b).normalize());
     p.scale.y=a.distanceTo(b)/561;
   };
 }
 // Round sections for a tailored jacket and articulated sportswear.
 function loft(p,color,rows,sides=24){
   const pts=[],idx=[];
   for(let j=0;j<rows.length;j++){
     const [y,a,b,x=0,z=0]=rows[j];
     for(let i=0;i<sides;i++){
       const angle=tau*i/sides;
       pts.push(x+Math.cos(angle)*a,y,z+Math.sin(angle)*b);
       if(j){
         const k=(j-1)*sides+i,next=(j-1)*sides+(i+1)%sides;
         idx.push(k,k+sides,next,next,k+sides,next+sides);
       }
     }
   }
   const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.setIndex(idx);geo.computeVertexNormals();
   return mesh(p,geo,color);
 }
 function hand(p,m,bridge){
   const h=group(p);
   blob(h,m,-5,0,0,19,9,15);
   for(let i=0;i<4;i++){
     const z=(i-1.5)*7,L=[17,21,20,15][i];
     const b=V(bridge?L:10,bridge?-6:-4,z*(bridge?1.6:1));
     rod(h,m,V(3,0,z),b,4.2,3.5);
     const end=V(b.x+(bridge?10:0),bridge?-7:-14,b.z);
     rod(h,m,b,end,3.5,3.1);blob(h,m,...end.toArray(),3.2,3.3,3.2);
   }
   rod(h,m,V(-9,1,10),V(7,9,16),6,4.8);blob(h,m,8,9,16,6,5,5);
   return bake(h);
 }
 function athlete(index){
   const fox=!!index,coat=fox?0xe6e3d6:0x223344,piping=fox?0xfe5d24:0xbdff45;
   const trim=0x121d2d,fur=fox?0xea6526:0x26364c,cream=fox?0xffe2bd:0x64788e;
   const glove=0x151a25,root=group(scene),body=group(root),head=group(root);
   const shadow=ground(root,shade,0,-297,0,295,210);
   const legs=[],arms=[];
   loft(body,coat,[[-8,32,50],[8,41,60],[52,38,55],[109,52,78],[142,41,78],[154,23,38],[156,0,0]]);
   loft(body,trim,[[0,40,60],[9,42,61],[14,42,61]]);
   loft(body,piping,[[12,42,61],[16,42,61]]);
   loft(body,trim,[[140,33,49],[162,32,40],[170,29,37]]);
   loft(body,piping,[[165,31,39],[169,31,39]]);
   for(const s of [-1,1]){
     rod(body,piping,V(22,15,s*50),V(36,107,s*58),3,5);
     rod(body,trim,V(49,103,0),V(27,151,s*44),5,7);
   }
   rod(body,trim,V(39,12,0),V(39,51,0),2);
   rod(body,trim,V(39,51,0),V(53,111,0),2);
   for(let i=0;i<3;i++)box(body,piping,45,94+i*7,-32,5,4,19-i*4);
   rod(body,fur,V(0,146,0),V(5,182,0),27);
   bake(body);
   // Club mascots wearing the player's photo face, ears kept for character.
   blob(head,fur,0,0,0,48,51,54);
   for(const s of [-1,1]){
     const ear=group(head,-10,25,32*s);ear.rotation.x=s*.36;
     loft(ear,fur,[[0,23,25],[24,16,20],[fox?57:36,4,5],[fox?61:40,0,0]]);
     loft(ear,fox?0x703537:0x9fbfc6,[[7,8,15,14],[22,5,10,13],[fox?47:31,.1,.1,6]]);
     for(let k=0;k<2;k++)rod(head,k?cream:fur,V(0,-k*14,s*36),V(-18,-k*20-14,s*(65-k*6)),18,1,9);
   }
   // Curved photo face hugging the front (+x) of the head ellipsoid.
   const faceGeo=new T.PlaneGeometry(94,106,28,20);
   faceGeo.rotateY(PI/2); // width now along z, normal toward +x
   {
     const pos=faceGeo.attributes.position;
     for(let i=0;i<pos.count;i++){
       const y=pos.getY(i),z=pos.getZ(i);
       const t=Math.max(.04,1-(z/57)**2-((y+2)/55)**2);
       pos.setX(i,49*Math.sqrt(t)+1.6);
       pos.setY(i,y+7);
     }
     faceGeo.computeVertexNormals();
   }
   const faceCanvas=document.createElement('canvas');faceCanvas.width=faceCanvas.height=256;
   const faceMap=new T.CanvasTexture(faceCanvas);
   faceMap.encoding=T.sRGBEncoding;
   faceMap.minFilter=T.LinearFilter;faceMap.generateMipmaps=false;
   const defaultFace=fox?window.FACE2:window.FACE1;
   let faceSrc=null,faceToken=0;
   // Runtime face swap: custom uploads arrive as square images, so feather
   // them into the same ellipse the default photo faces already use.
   function setFace(src){
     const next=src||defaultFace;
     if(next===faceSrc)return;
     faceSrc=next;
     const token=++faceToken,faceImg=new Image();
     faceImg.onload=()=>{
       if(token!==faceToken)return;
       const c=faceCanvas.getContext('2d');
       c.clearRect(0,0,256,256);
       const s=Math.max(256/faceImg.width,256/faceImg.height);
       c.drawImage(faceImg,(256-faceImg.width*s)/2,(256-faceImg.height*s)/2,faceImg.width*s,faceImg.height*s);
       c.globalCompositeOperation='destination-in';
       c.save();c.translate(128,128);c.scale(.88,1);
       const g=c.createRadialGradient(0,0,86,0,0,128);
       g.addColorStop(0,'#fff');g.addColorStop(.82,'#fff');g.addColorStop(1,'rgba(255,255,255,0)');
       c.fillStyle=g;c.fillRect(-146,-128,292,256);
       c.restore();c.globalCompositeOperation='source-over';
       faceMap.needsUpdate=true;
     };
     faceImg.src=next;
   }
   setFace(null);
   const faceMesh=new T.Mesh(faceGeo,new T.MeshBasicMaterial({map:faceMap,transparent:true,alphaTest:.04,depthWrite:false,side:T.DoubleSide}));
   faceMesh.renderOrder=2;
   head.add(faceMesh);
   bake(head);
   for(const s of [-1,1]){
     const shoes=group(root);
     blob(shoes,0xe1e7df,5,0,0,45,9,23);blob(shoes,trim,4,7,0,44,13,22);
     blob(shoes,trim,-12,15,0,26,18,20);
     for(let h=0;h<3;h++)box(shoes,piping,5+h*9,10,0,4,14,44).rotation.z=-.5;
     bake(shoes);
     const limb=(m,r,t)=>mesh(root,new T.CylinderGeometry(t/r,1,1,16),m);
     legs.push({s,shoes,upper:limb(trim,35,26),lower:limb(trim,26,19),knee:blob(root,trim,0,0,0,27,28,27),stripe:limb(piping,3,2)});
     arms.push({s,shoulder:blob(root,coat,0,0,0,32,34,32),sleeve:limb(coat,31,23),band:limb(piping,26,24),
       elbow:blob(root,trim,0,0,0,22,22,22),arm:limb(trim,22,13),cuff:limb(piping,16,16),
       hand:hand(root,glove,s<0)});
   }
   const stick=cue(),chalk=group(root);
   const rest=group(root);
   rod(rest,brass,V(0,0,-11),V(0,21,8),2.8);
   rod(rest,brass,V(0,0,11),V(0,21,-8),2.8);
   const restHandle=rod(root,0x734326,V(),V(1,1,1),4.3);
   const handShade=ground(root,shade,0,.54,0,96,58);
   const cueShade=ground(root,haze(0x00131b,.42),0,.52,0,314,19);
   const sleeveBadge=tex(128,128,c=>{
      c.fillStyle=fox?'#ff6428':'#b4f440';c.fillRect(0,0,128,128);
      c.fillStyle='#11202b';c.font='italic 900 100px Arial';c.textAlign='center';c.fillText('8',64,99);
   });
   const emblem=panel(body,textured(sleeveBadge),49,102,28,20,20);emblem.rotation.y=1.25;
   box(chalk,0x27509d,0,1,0,22,19,22);
   box(chalk,0x82d0ff,0,-9,0,22.5,5,22.5);
   box(chalk,0xffe9bb,0,2,0,22.5,5,22.5);
   const dust=Array.from({length:19},()=>blob(root,lit(0x85d8ff),0,0,0,.9,.9,.9));
   function pose(data){
     const {anchor,angle,behind,active,action,power,stroke,id,hideBody,side,top,taunt}=data;
     const bend=active&&!action&&!taunt?1:0;
     const rise=bend&&data.elapsed!==null?smooth((data.elapsed-310)/540):0;
     root.position.copy(anchor);root.rotation.y=-angle;
     const t=action||0,rub=Math.sin(t*PI*12),lift=smooth(t*5)*smooth((1-t)*5);
     const hip=V(0,bend?-21:0,bend?-41:0);
     body.position.copy(hip);body.rotation.z=bend?-1.21+.68*rise:action?-.12:0;
     head.position.copy(V(bend?207-92*rise:action?43:9,bend?78+97*rise:201,bend?-18:0));
     head.rotation.z=bend?-.19-.16*rise:action?-.39:-.17;
     head.rotation.y=bend?-.08:action?-.11:.03;
     if(taunt){head.rotation.z=-.1+Math.sin(taunt*PI*6)*.09;head.position.y+=Math.abs(Math.sin(taunt*PI*4))*7;}
     body.visible=head.visible=!hideBody;
     shadow.visible=!hideBody;
     for(const l of legs){
       const {s,shoes,knee}=l;
       const foot=V(bend?s*-65:-s*14,-290,hip.z+s*(bend?72:53));
       const kneePos=foot.clone().lerp(hip,.49).add(V(bend&&s<0?50:15,0,s*15));
       knee.position.copy(kneePos);shoes.position.copy(foot);shoes.rotation.y=-s*.32;
       stretch(l.upper,hip.clone().add(V(0,0,s*28)),kneePos,35);
       stretch(l.lower,kneePos,foot.clone().add(V(-6,21,0)),26);
       stretch(l.stripe,hip.clone().add(V(0,0,s*60)),kneePos.clone().add(V(0,0,s*26)),3);
       for(const obj of [l.upper,l.lower,knee,shoes,l.stripe])obj.visible=!hideBody;
     }
     const pull=23+power*.08+stroke+rise*52,tip=V(behind-pull,R+pull*.073+top*8+rise*52,side*8);
     const length=Math.max(559.5,behind+82);
     const butt=tip.clone().add(V(-length,length*.073,0));
     if(!bend){
       tip.set(65+lift*52,262-lift*161,86-lift*108);
       butt.copy(tip).add(V(-64-62*lift,-555+58*lift,44+178*lift));
     }
     const bridgeX=behind-73,extended=bridgeX>380;
     handShade.visible=cueShade.visible=!!bend&&rise<.35;
     handShade.position.set(Math.min(bridgeX,380),.54,tip.z-16);
     cueShade.position.set(tip.x-139,.52,tip.z);
     rest.visible=restHandle.visible=!!bend&&extended;
     rest.position.set(bridgeX,Math.max(.7,tip.y+(tip.x-bridgeX)*.073-15),tip.z);
     if(rest.visible)stretch(restHandle,V(309,12,tip.z-15),rest.position.clone().add(V(0,7,0)),4.3);
     const world=p=>p.clone().applyQuaternion(root.quaternion).add(anchor);
     stick(world(tip),world(butt),id);
     chalk.visible=!!action&&!taunt;
     chalk.position.copy(tip).add(V(3+3*rub,13+Math.cos(t*PI*24),-6+5*Math.sin(t*PI*6)));
     chalk.rotation.set(.12*rub,t*PI*4,.14*rub);
     for(let i=0;i<dust.length;i++){
       const q=(t*4+i*.29)%1,d=dust[i];d.visible=lift>.75&&!taunt;
       if(d.visible)d.position.copy(tip).add(V(Math.sin(i*13)*q*33,-q*q*54,Math.cos(i*7)*q*25));
     }
     for(const a of arms){
       const {s}=a,bridge=s<0;
       const from=V(0,127,s*74).applyQuaternion(body.quaternion).add(hip);
       let to;
       if(bend){
         const u=bridge?Math.min(bridgeX,368)-rise*80:Math.min(behind,501)-pull-388;
         const offset=bridge&&extended?18:tip.y+(tip.x-u)*.073-(bridge?10:8);
         to=V(u,offset,tip.z+(bridge?-17:1));
       }else if(taunt&&bridge){
         to=V(28,238+Math.sin(taunt*PI*8)*26,-118+Math.cos(taunt*PI*8)*16);
       }else if(bridge){
         to=V(35,-22,-93).lerp(chalk.position.clone().add(V(-11,6,-20)),lift);
       }else to=tip.clone().lerp(butt,action?.21:.27);
       const elbow=from.clone().lerp(to,.52);
       const norm=to.clone().sub(from).normalize();
       const pole=bend?(bridge?V(-.15,-.45,-1):V(-1,1,.2)):V(-.68,-1,s*.76);
       pole.addScaledVector(norm,-pole.dot(norm)).normalize();
       elbow.addScaledVector(pole,Math.sqrt(Math.max(6,108**2-from.distanceToSquared(to)*.25)));
       a.shoulder.position.copy(from);a.elbow.position.copy(elbow);
       stretch(a.sleeve,from,elbow,31);stretch(a.band,from.clone().lerp(elbow,.73),from.clone().lerp(elbow,.86),26);
       stretch(a.arm,elbow,to,22);stretch(a.cuff,elbow.clone().lerp(to,.83),elbow.clone().lerp(to,.93),16);
       a.hand.position.copy(to);a.hand.rotation.z=bend?-.04:bridge?-.25:1.35;
       a.hand.rotation.y=bridge?(bend?.25:-.45*lift):0;
       for(const obj of [a.shoulder,a.elbow,a.sleeve,a.band,a.arm,a.cuff,a.hand])obj.visible=!hideBody||bridge;
     }
   }
   pose.setFace=setFace;
   return pose;
 }
 const players=[athlete(0),athlete(1)];

 const insetCam=new T.PerspectiveCamera(54,1,2,7200);
 const ray=new T.Raycaster(),plane=new T.Plane(up,-R);
 let pitch=.33,azimuth=-.22,elev=.31,zoom=1,detail=1;
 function size(){
   const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight);
   const scale=Math.min(Math.max(1.25,devicePixelRatio),3,Math.sqrt(3900000/(w*h)))*detail;
   const sw=Math.round(w*scale),sh=Math.round(h*scale);
   if(canvas.width!==sw||canvas.height!==sh)renderer.setSize(sw,sh,false);
   cam.aspect=w/h;cam.updateProjectionMatrix();
 }
 function pointer(u,v){
   ray.setFromCamera({x:2*u-1,y:1-2*v},cam);
   const p=ray.ray.intersectPlane(plane,V());
   return p&&{x:p.x+500,y:p.z+250};
 }
 function edge(x,z,d){
   return Math.max(0,Math.min(d.x===0?Infinity:(Math.sign(d.x)*555-x)/d.x,d.z===0?Infinity:(Math.sign(d.z)*305-z)/d.z));
 }
 function render(frame){
   const {view,values,aim,active,cues,origin,stroke,action,pots,now,elapsed}=frame;
   const fp=view==='first',wide=cam.aspect>1;
   const dir=V(Math.cos(aim.angle),0,Math.sin(aim.angle)),across=V(-dir.z,0,dir.x);
   const p=V(origin.x-500,0,origin.y-250);
   const behind=Math.max(361,edge(p.x,p.z,dir.clone().negate())+146);
   const anchor=p.clone().addScaledVector(dir,-behind);
   const wait=V(active?-756:756,0,204);
   if(wait.distanceTo(anchor)<320)wait.z=-380;
   const chalk=action&&action.seat;const taunting=action&&action.kind==='taunt'?action.seat:null;
   let focus;
   for(let i=0;i<2;i++){
     const mine=i===active,point=mine?anchor:wait;
     const angle=mine?aim.angle:Math.atan2(p.z-wait.z,p.x-wait.x);
     const rubbing=action&&chalk===i;
     players[i]({anchor:point,angle,behind,active:mine,action:rubbing?action.time:null,taunt:taunting===i?action.time:null,stroke,power:aim.power,id:cues[i],
       elapsed,hideBody:mine&&fp&&(!action||action.inset),side:aim.side||0,top:aim.top||0});
     if(rubbing)focus={point,angle};
   }
   for(const b of values){
     const {body,soft,contact}=balls[b.n],pot=b.down&&pots.find(hit=>hit.n===b.n);
     const k=pot?sat((now-pot.time)/165):0;
     body.visible=!b.down||!!pot&&k<1;
     soft.visible=contact.visible=!b.down;
     if(!body.visible)continue;
     const at=pot?Table.fall(pot,k):b;
     body.position.set(at.x-500,R-(at.drop||0),at.y-250);

     body.material.color.setScalar(pot?1-.97*smooth(k*1.35):1);
     body.material.specular.setScalar(pot?.027*(1-k):.027);
     soft.position.set(body.position.x+3,.32,body.position.z-3);
     contact.position.set(body.position.x,.5,body.position.z);
   }
   const aspect=cam.aspect;
   cam.fov=wide?48:63;
   if(focus&&!action.inset){
     const {point,angle}=focus,face=V(Math.cos(angle),0,Math.sin(angle));
     const side=V(-face.z,0,face.x);
     cam.position.copy(point).addScaledVector(face,(wide?425:312)+82*(1-smooth(action.time*5)*smooth((1-action.time)*5))).addScaledVector(side,135);
     cam.position.y=161;
     cam.lookAt(point.clone().addScaledVector(face,67).add(V(0,129,0)));
   }else if(fp){
     const rise=elapsed===null?0:smooth((elapsed-155)/670);
     const back=wide?215:193;
     cam.position.copy(p).addScaledVector(dir,-back-rise*144);
     cam.position.y=R+back*Math.tan(pitch)+rise*248;
     const tilt=pitch-(wide?.108:.155)+rise*.24;
     cam.lookAt(cam.position.clone().addScaledVector(dir,480).add(V(0,-480*Math.tan(tilt),0)));
   }else{
     // Fit the table and both athletes to the usable viewport at any orbit.
     const yaw=azimuth+(wide?0:-1.28),elevation=wide?elev:Math.min(1.23,elev+.48);
     const forward=V(Math.sin(yaw),0,Math.cos(yaw)),right=V(forward.z,0,-forward.x);
     const normal=forward.clone().multiplyScalar(Math.cos(elevation)).addScaledVector(up,Math.sin(elevation));
     const vertical=V().crossVectors(normal,right);
     const target=V(0,-38,0),tan=Math.tan(cam.fov*PI/360);
     let fit=0;
     function include(q){
       const delta=q.clone().sub(target);
       const width=Math.abs(delta.dot(right))/(aspect*(wide?.78:.94)),height=Math.abs(delta.dot(vertical))/.93;
       fit=Math.max(fit,delta.dot(normal)+Math.max(width,height)/tan);
     }
     for(const s of [-1,1])for(const k of [-1,1]){
       include(V(560*s,25,310*k));include(V(470*s,-300,245*k));
       for(const point of [anchor,wait]){
         include(point.clone().add(V(100*s,-300,110*k)));
         include(point.clone().add(V(74*s,point===anchor&&!action?180:292,91*k)));
       }
     }
     cam.position.copy(target).addScaledVector(normal,zoom*fit);
     cam.lookAt(target);
   }
   const {x,y,z}=cam.position;
   for(const [i,dist] of [-z,-x,z,x].entries())walls[i].visible=dist<(i%2?1260:1000);
   lamps.visible=y<560;
   cam.updateProjectionMatrix();cam.updateMatrixWorld();
   if(document.hidden)return;
   renderer.render(scene,cam);
   // A remote gesture must never move the aiming camera under the player's finger.
   if(focus&&action.inset){
     const {point,angle}=focus,face=V(Math.cos(angle),0,Math.sin(angle));
     const side=V(-face.z,0,face.x),{width:w,height:h}=canvas;
     const size=Math.round(Math.min(h*.45,w*(wide?.24:.35))),pad=Math.ceil(size*.055);
     const left=wide?Math.round(w*.10):pad;
     insetCam.position.copy(point).addScaledVector(face,384).addScaledVector(side,113);
     insetCam.position.y=163;
     insetCam.lookAt(point.clone().addScaledVector(face,65).add(V(0,122,0)));
     renderer.setScissorTest(true);
     renderer.setViewport(left,h-size-pad,size,size);
     renderer.setScissor(left,h-size-pad,size,size);
     renderer.render(scene,insetCam);
     renderer.setScissorTest(false);renderer.setViewport(0,0,w,h);
   }
 }
 function project(x,y){
   const v=V(x-500,15,y-250).project(cam);return [(v.x+1)*50,(1-v.y)*50];
 }
 return {size,render,pointer,project,roll,resetBalls,setFace:(i,src)=>players[i]?.setFace(src),pose:()=>({pitch,azimuth,elev,zoom}),
   tilt:(v)=>{pitch=Math.min(1.04,Math.max(.167,v));},
   orbit:(a,h)=>{azimuth=a;elev=Math.min(.87,Math.max(.13,h));},
   magnify:v=>{zoom=Math.min(1.11,Math.max(.65,v));},
   quality:v=>{detail=v;size();}};
}
window.Club={create};
})();

