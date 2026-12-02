// Render the site's actual Bezier petals into a smooth alternate 88×31 button.
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {execFileSync}=require('node:child_process');
(async()=>{
 const root=path.resolve(__dirname,'..');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'bunny-button-'));
 const browser=await chromium.launch({headless:true});
 try {
 const page=await browser.newPage();
 await page.goto(process.env.PREVIEW_ORIGIN || 'http://127.0.0.1:4174/');
 // Paper Mono at weight 630, single-story a (cv01), outlined for portable exports.
 const lettering=fs.readFileSync(path.join(__dirname,'hazelcaffe-wordmark.svg'),'base64');
 const frames=await page.evaluate(async lettering=>{
  const wordmark=new Image();
  wordmark.src='data:image/svg+xml;base64,'+lettering;
  await wordmark.decode();
  const wordmarkScale=12/60; // 60px source lettering, displayed at 12px.
  const labelWidth=wordmark.width*wordmarkScale;
  const labelHeight=wordmark.height*wordmarkScale;
  const canvas=document.createElement('canvas');canvas.width=528;canvas.height=186;
  const c=canvas.getContext('2d');
  const output=canvas.cloneNode();
  const composite=output.getContext('2d');
  function ellipse(x,y,rx,ry,fill,angle=0){c.beginPath();c.ellipse(x,y,rx,ry,angle,0,Math.PI*2);c.fillStyle=fill;c.fill();}
  function sticker(x,y,size,t,wink){
   c.save();c.translate(x,y);c.rotate(.22*Math.sin(t));c.scale(size,size);
   const bounce=.04*Math.sin(2*t);
   c.scale(1-bounce,1+bounce);
   const face=new Path2D('M-4 -4.5 C-4.3 -6 -7.2 -8.3 -6.1 -10.6 C-4.7 -13.2 -1.2 -12.1 -1.2 -9.4 C-1.2 -7.6 -1.9 -6.2 -1.5 -5.5 Q.1 -5.9 1.7 -5.5 C2.3 -5.8 2.7 -8.9 4.5 -10.1 C6.9 -11.7 9.4 -9.3 8.1 -7.2 C7.2 -5.6 5.5 -5.1 4.7 -4.1 C8.6 -.8 7.6 4.6 3.6 6.1 C-.3 7.6 -5.1 6.1 -6.6 3.1 C-8.2 .1 -6.9 -2.9 -4 -4.5Z');
   c.lineJoin='round';c.strokeStyle='#5944ca';c.lineWidth=.98;
   c.shadowColor='#cd76e7';c.shadowBlur=6;c.fillStyle='#ebe8ff';c.fill(face);
   c.shadowBlur=0;
   c.save();c.clip(face);
   ellipse(-5.5,2.6,2.5,2.5,'#ff9ed2');ellipse(5.6,2.4,2.5,2.5,'#ff9ed2');
   c.strokeStyle='#fffcff';c.lineWidth=.75;c.lineCap='round';
   c.stroke(new Path2D('M-3.7 -4.2 Q-.4 -6 3.4 -4.1 M-5 -10 Q-4.1 -12 -2.4 -10.5'));
   c.restore();c.stroke(face);
   c.strokeStyle='#392c48';c.lineCap='round';c.lineWidth=.65;
   for(const side of [-1,1]){
    const eye=side*2.4;
    if(wink&&side===1&&Math.sin(t)>.5){c.beginPath();c.moveTo(eye-.7,.7);c.lineTo(eye+.6,1);c.stroke();}
    else{c.beginPath();c.moveTo(eye-.6,1);c.quadraticCurveTo(eye,-.2,eye+.6,1);c.stroke();}
   }
   c.stroke(new Path2D('M-1.1 2 Q-.7 3.4 0 2.5 Q.7 3.4 1.1 2'));
   if(wink){
    c.save();c.translate(3.8,-6);c.rotate(.24);
    const bow=new Path2D('M0 0 C-2 -2.7 -3.7 -2.2 -3.2 .2 C-3 2 -1.4 1.5 0 .4 C2 2.4 3.6 1.9 3.3 -.3 C3 -2.3 1.8 -1.8 0 0Z');
    c.fillStyle='#ed9ebf';c.fill(bow);
    c.save();c.clip(bow);c.strokeStyle='#ffd9e7';c.lineWidth=.32;
    c.beginPath();for(const x of [-2.1,1.9]){c.moveTo(x,-2);c.lineTo(x,2);}
    c.moveTo(-4,-.4);c.lineTo(4,-.4);c.stroke();c.restore();
    c.strokeStyle='#a86793';c.lineWidth=.24;c.stroke(bow);
    ellipse(0,.05,.65,.72,'#f8bdd5');c.restore();
   }
   c.restore();
  }
  function heart(x,y,r){
   c.save();c.translate(x,y);c.scale(r,r);c.beginPath();c.moveTo(0,.82);c.bezierCurveTo(-.3,.82,-1.18,.16,-1.18,-.42);c.bezierCurveTo(-1.18,-1.12,-.45,-1.26,-.12,-.84);c.quadraticCurveTo(0,-.68,.12,-.84);c.bezierCurveTo(.45,-1.26,1.18,-1.12,1.18,-.42);c.bezierCurveTo(1.18,.16,.3,.82,0,.82);c.fillStyle='#eeb1d1';c.fill();c.strokeStyle='#fff4fb';c.lineWidth=.17;c.stroke();ellipse(-.48,-.48,.15,.23,'#fff4fb');c.restore();
  }
  function strawberry(t){
   c.save();
   c.translate(74,-1);
   c.rotate(-.18 + .64 * Math.cos(t));
   // Both ends stay tied while the middle trails the moving fruit.
   const bend=-.85*Math.sin(t);
   const cordX=u=>4*bend*u*(1-u);
   const cord=new Path2D();
   cord.moveTo(0,0);cord.quadraticCurveTo(2*bend,4,0,8);
   c.lineCap='round';
   c.strokeStyle='#735344';c.lineWidth=1.25;c.stroke(cord);
   c.strokeStyle='#c89d75';c.lineWidth=.85;c.stroke(cord);
   for(let y=.6;y<7.6;y+=1.5){
    c.beginPath();c.moveTo(cordX(y/8)-.34,y+.32);
    c.lineTo(cordX(y/8)+.32,y-.24);
    c.strokeStyle='#f2d2a1';c.lineWidth=.42;c.stroke();
   }
   ellipse(0,7.35,.95,.65,'#886148',-.28);
   ellipse(-.12,7.15,.71,.23,'#ddba8d',-.28);
   c.translate(0,10.8);
   const fruit=new Path2D('M0 -2.9 C2.4 -4.1 4.6 -2.8 4.1 -.3 C3.6 2 1.1 4.8 0 4.8 C-1.5 4.6 -4.1 1.5 -4.2 -.5 C-4.4 -3 -2.3 -4 0 -2.9Z');
   c.fillStyle='#ed647e';c.fill(fruit);
   c.strokeStyle='#923e60';c.lineWidth=.7;c.stroke(fruit);
   c.fillStyle='#59845c';
   c.fill(new Path2D('M0 -3.5 Q-2.2 -4.8 -3.6 -3.3 L-1.6 -2.7 -2.2 -1.4 0 -2.5 1.9 -1.4 1.4 -2.9 3.4 -3.1 Q2.4 -4.4 0 -3.5Z'));
   for(const [x,y] of [[-2,-.7],[1.7,-.4],[-.4,1.7]]) ellipse(x,y,.38,.65,'#ffe8ae',.24);
   c.restore();
  }
  function carrot(x,y,tilt){
   c.save();c.translate(x,y);c.rotate(tilt);
   const root=new Path2D('M-2.2 1 Q-2.8 -.9 0 -1 Q2.8 -1 2.2 1 Q1.6 3.3 .1 5 Q-1.2 4.1 -2.2 1Z');
   c.fillStyle='#ff9d55';c.fill(root);
   c.strokeStyle='#b36749';c.lineWidth=.45;c.stroke(root);
   c.stroke(new Path2D('M-2 .8 L-.7 1.2 M1.8 2 L.8 2.3'));
   for(const [dx,dy,angle] of [[-1,-2,-.7],[0,-2.6,.1],[1,-2,.8]]){
    ellipse(dx,dy,.65,1.7,'#588961',angle);
   }
   c.restore();
  }
  function grass(t){
   carrot(16,26.2,-.24);
   carrot(68,26.7,.29);
   c.fillStyle='#bed1ae';
   c.fill(new Path2D('M0 26.5 Q6 25.3 14 27.5 Q24 29.5 34 28.5 Q44 27.3 55 28.8 Q68 29.5 76 27.3 Q83 25.5 88 26.5 L88 31 L0 31Z'));
   for(const [root,height] of [[1,5],[6,4],[12,3.7],[18,2.5],[35,2],[42,2.6],[54,1.8],[70,3.1],[77,4.4],[86,5.5]]){
    const breeze=.55*Math.sin(t+root*.1);
    for(const [offset,lean,scale,color] of [[-1,-.65,.7,'#8ba98e'],[0,.27,1,'#769c83'],[1,.82,.62,'#a2ba91']]){
     const x=root+offset, length=(height+1.5)*scale, tip=x+length*lean+breeze;
     c.beginPath();c.moveTo(x-1,31);
     c.quadraticCurveTo(x-.9,31-length*.55,tip,31-length);
     c.quadraticCurveTo(x+.7,31-length*.38,x+1,31);
     c.fillStyle=color;c.fill();
    }
   }
  }
  const frames=[];
  for(let i=0;i<160;i++){
   const t=i/160*Math.PI*2;
   c.setTransform(6,0,0,6,0,0);c.fillStyle='#eadff2';c.fillRect(0,0,88,31);
   grass(t);
   sticker(6+Math.sin(t),17+1.6*Math.sin(t),.95,t,true);
   const nudge=Math.pow((1-Math.cos(t))/2,12);
   strawberry(t);
   sticker(81+Math.cos(t),24+1.4*Math.sin(t+1)-2*nudge,.84,t+2,false);
   sticker(58+Math.sin(t+2)*2,1+Math.cos(t)*1.4,.52,t+4,false);
   heart(23,6+Math.sin(t),2.5);heart(62,27+Math.sin(t+1),2);
   c.strokeStyle='#ac94bc';c.lineWidth=.4;c.strokeRect(.2,.2,87.6,30.6);
   composite.setTransform(1,0,0,1,0,0);
   composite.fillStyle='#eadff2';composite.fillRect(0,0,output.width,output.height);
   composite.filter='blur(2.4px)'; // 0.4 px at the embedded size.
   composite.drawImage(canvas,0,0);
   composite.filter='none';composite.setTransform(6,0,0,6,0,0);
   composite.drawImage(wordmark,(88-labelWidth)/2,(31-labelHeight)/2,labelWidth,labelHeight);
   frames.push(output.toDataURL('image/png').split(',')[1]);
  }
  return frames;
 },lettering);
 frames.forEach((data,i)=>fs.writeFileSync(path.join(tmp,`${i}.png`),Buffer.from(data,'base64')));
 execFileSync('python3',['-c',`from PIL import Image
from pathlib import Path
import sys
folder=Path(sys.argv[1]);out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
frames=[Image.open(folder/f'{i}.png').convert('RGB').resize((528,186),Image.Resampling.LANCZOS) for i in range(160)]
sheet=Image.new('RGB',(528,186*160))
for i,frame in enumerate(frames):sheet.paste(frame,(0,i*186))
palette=sheet.quantize(colors=128)
indexed=[frame.quantize(palette=palette,dither=Image.Dither.NONE) for frame in frames]
indexed[0].save(out/'qwq-bunnies.gif',save_all=True,append_images=indexed[1:],duration=40,loop=0,disposal=2,optimize=False)
frames[0].save(out/'qwq-bunnies.png')
`,tmp,path.join(root,'static/img/buttons')]);
 } finally {await browser.close();fs.rmSync(tmp,{recursive:true,force:true});}
 console.log('Rendered qwq.sh bunny meadow button.');
})().catch(e=>{console.error(e);process.exit(1)});
