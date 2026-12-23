import {createRenderer} from './view.js';
import {createHUD} from './hud.js';
import {createSound} from './sound.js';
import {launch,step,DT,COOLDOWN,sectors,clamp} from './mission.mjs';

const $=id=>document.getElementById(id),screen=$('stage'),canvas=$('ocean');
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch=matchMedia('(pointer: coarse)').matches||navigator.maxTouchPoints>0;
const audio=createSound();
const svg=name=>`<svg aria-hidden="true"><use href="#${name}"/></svg>`;
const storageKey='riftwake.v1';
let prefs={muted:false,skin:0,best:0};
try{
  const data=JSON.parse(localStorage.getItem(storageKey));
  if(data){prefs.muted=!!data.muted;if([0,1,2].includes(data.skin))prefs.skin=data.skin;
    if(Number.isSafeInteger(data.best)&&data.best>0)prefs.best=data.best;}
}catch{}
function save(){try{localStorage.setItem(storageKey,JSON.stringify(prefs));}catch{}}
let view='boot',sim=launch(),renderer,hud,clock=0,turn=2.38,tilt=.47,drag=null,aim=null;
let lastTime=0,remainder=0,request=0,slow=0,quality=1,frameLag=0,actionRoll=false,actionBurst=false;
const keys=new Set();
const labels=['极昼白','黑金战隼','深海蓝'];
const activate=()=>{audio.unlock();audio.fx('click');};
function silence(){
  audio.mute(prefs.muted);$('sound').innerHTML=svg(prefs.muted?'silent':'speaker');
  $('sound').setAttribute('aria-label',prefs.muted?'开启声音':'关闭声音');
}
function dress(index){
  prefs.skin=index;renderer.setSkin(index);$('paint-name').textContent=labels[index];
  for(const btn of document.querySelectorAll('[data-skin]'))btn.setAttribute('aria-pressed',Number(btn.dataset.skin)===index?'true':'false');
}
function clear(){keys.clear();drag=aim=null;actionRoll=actionBurst=false;remainder=0;}
function show(next){
  clear();view=next;screen.dataset.view=next;$('toolbar').inert=false;
  $('panel').hidden=!['pause','info','lost','won'].includes(next);
  if(next==='menu'){
    $('record').querySelector('b').textContent=prefs.best?prefs.best.toLocaleString('en-US'):'—';
    hud.reset();audio.scene('menu');
  }else if(next==='play')audio.scene(sectors[sim.stage].music);
  else if(next==='pause')audio.scene('pause');
  else if(next==='lost'||next==='won')audio.scene(next==='won'?'win':'lose');
  lastTime=0;
  if(document.activeElement?.tagName==='BUTTON')document.activeElement.blur();
}
function start(checkpoint=null,mode='story'){
  sim=launch(checkpoint,mode);hud.reset();show('play');audio.fx('start');
}
const home=()=>{show('menu');};
function menu(eyebrow,title,markup,actions){
  $('panel-info').innerHTML=`<p class="eyebrow">${eyebrow}</p><h2 id="panel-title">${title}</h2>${markup}`;
  const container=$('choices');container.replaceChildren();
  for(const [n,[id,label,callback]] of actions.entries()){
    const button=document.createElement('button');button.id=id;button.textContent=label;
    if(n===0){button.className='primary';button.innerHTML=`<span class="play"></span>${label}${svg('next')}`;}
    button.onclick=()=>{activate();callback();};container.append(button);
  }
  $('toolbar').inert=true;container.firstElementChild.focus({preventScroll:true});
}
const row=(icon,name,desc)=>`<div class="line">${svg(icon)}<div><b>${name}</b><small>${desc}</small></div></div>`;
function selectMode(){
  show('info');
  menu('VF - 07　/　战术任务选择','选择出击方式',
    row('wings','标准战役','五片风格迥异的空域、两场首领战。整备时修复机体。')+
    row('evasion','王牌难度','敌群更快更坚硬。跨关保留伤势，补给也更少。')+
    row('pulse','无尽生还','不断升级的波次与轮番首领。挑战最高分，直到战机坠毁。')+
    row('cross','首领连战','跳过常规波次，连续迎战蚀月水母与深海王冠，最后再打一场终焉回响。'),
    [['mode-story','进入五章战役',()=>start(null,'story')],
     ['mode-ace','王牌难度',()=>start(null,'ace')],
     ['mode-endless','无尽生还',()=>start(null,'endless')],
     ['mode-rush','首领连战',()=>start(null,'rush')],
     ['exit-modes','返回主菜单',home]]);
}
function help(){
  show('info');
  menu('VF - 07  /  飞行简报','操作指南',
    row('plane','移动与射击',touch?'拖动屏幕移动。战机自动开火，靠近敌机所在方向伤害更高。':'移动鼠标，或用方向键、WASD 驾驶。自动开火，靠近敌机所在方向伤害更高。')+
    row('evasion','闪避翻滚',`离开红圈和红色光束。${touch?'点「翻滚」':'按空格'}可短暂无敌。`)+
    row('pulse','电磁脉冲',`橙色能量蓄满后${touch?'点「脉冲」':'按 E'}，清除炮火并攻击所有敌机。`)+
    row('wings','穿越五片空域','接住绿色十字修复战机。第三关会遭遇活体首领「蚀月水母」，终点是巨舰「深海王冠」。'),
    [['fly-now','开始行动',()=>start()],['exit-manual','返回主菜单',home]]);
}
function pause(){
  if(view!=='play'||sim.state!=='combat')return;
  show('pause');
  menu(`空域 0${sim.stage+1}　/　${sectors[sim.stage].name}`,'行动暂停',
    `<p>击落 ${sim.kills} 架　 ·　 得分 ${sim.score.toLocaleString('en-US')}</p>`+
    `<p>${touch?'拖动屏幕移动，点「翻滚」闪避。':'移动鼠标或用方向键驾驶，空格翻滚，E 释放脉冲。'}</p>`,
    [['resume','继续行动',()=>show('play')],['retry','重试本关',()=>start(sim.checkpoint)],['home','返回主菜单',home]]);
}
function result(){
  const won=sim.state==='won',record=sim.score>prefs.best;
  if(record){prefs.best=sim.score;save();}
  show(sim.state);
  const choices=won?[['again','再次出击',()=>start(null,sim.mode)],['home','返回主菜单',home]]:
    [['retry','重试本关',()=>start(sim.checkpoint)],['again','从头开始',()=>start(null,sim.mode)],['home','返回主菜单',home]];
  const modeName=sim.mode==='ace'?'王牌难度':sim.mode==='endless'?`无尽生还　/　第 ${sim.wave} 波`:sim.mode==='rush'?`首领连战　/　第 ${sim.wave} 场`:'标准战役';
  const failed=`已保留本关起点。${sim.hull<30?'机体严重受损。':''}躲开红圈，能量充满时释放脉冲。`;
  menu(won?`${modeName}　/　任务完成`:`第 ${sim.stage+1} 片空域　/　${sectors[sim.stage].name}`,won?'战役完成':'战机坠毁',
    `<p>${won?'「深海王冠」已坠入海中。白隼，欢迎返航。':failed}</p>`+
    `<h3>${record?'新纪录':'本次得分'}　${sim.score.toLocaleString('en-US')}</h3><p>击落 ${sim.kills} 架　 ·　 最高 ${sim.comboMax} 连击</p>`,choices);
}
function controls(){
  const bind=(id,f)=>$(id).addEventListener('click',()=>{activate();f();});
  bind('start',()=>start());bind('modes',selectMode);bind('help',help);
  bind('fleet',()=>{turn=2.31;tilt=.48;show('fleet');});bind('exit-fleet',home);
  bind('pause',pause);
  $('sound').onclick=()=>{prefs.muted=!prefs.muted;silence();if(!prefs.muted)activate();save();};
  if(!document.fullscreenEnabled)$('fullscreen').hidden=true;
  $('fullscreen').onclick=async()=>{activate();try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{}};
  document.addEventListener('fullscreenchange',()=>{
    const on=!!document.fullscreenElement;$('fullscreen').innerHTML=svg(on?'collapse':'expand');$('fullscreen').setAttribute('aria-label',on?'退出全屏':'全屏');resize();
  });
  for(const btn of document.querySelectorAll('[data-skin]'))btn.onclick=()=>{activate();dress(+btn.dataset.skin);save();};
  for(const action of ['roll','burst']){
    const f=()=>{if(view==='play'){if(action==='roll')actionRoll=true;else actionBurst=true;}};
    $(action).onpointerdown=e=>{if(e.button===0)f();};$(action).onclick=e=>{if(!e.detail)f();};
  }
  const mover=(clientX,clientY)=>{
    const {spanX,spanY,base}=renderer.geo;
    aim={x:clamp((2*clientX/innerWidth-1)/spanX),y:clamp((1-2*clientY/innerHeight-base)/spanY)};
  };
  canvas.onpointerdown=e=>{
    if(e.button!==0||drag||(view!=='play'&&view!=='fleet'))return;
    e.preventDefault();canvas.setPointerCapture(e.pointerId);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,px:sim.x,py:sim.y,turn,tilt};
    if(view==='play'&&e.pointerType==='mouse')mover(e.clientX,e.clientY);
  };
  canvas.onpointermove=e=>{
    if(drag&&drag.id!==e.pointerId)return;
    if(view==='fleet'&&drag){
      turn=drag.turn+(e.clientX-drag.x)/innerWidth*6.28;
      tilt=clamp(drag.tilt+(e.clientY-drag.y)/innerHeight*3.8,-1.47,1.47);
    }else if(view==='play'){
      if(e.pointerType==='mouse')mover(e.clientX,e.clientY);
      else if(drag)aim={x:clamp(drag.px+3.1*(e.clientX-drag.x)/innerWidth),y:clamp(drag.py-5.4*(e.clientY-drag.y)/innerHeight)};
    }
  };
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{if(drag?.id===e.pointerId)drag=null;};
  window.addEventListener('keydown',e=>{
    if(e.altKey||e.metaKey||e.ctrlKey||view==='boot')return;
    const c=e.code;
    if(c==='Tab'&&!$('panel').hidden){
      const buttons=Array.from($('choices').children);let j=buttons.indexOf(document.activeElement);j=(j+buttons.length+(e.shiftKey?-1:1))%buttons.length;buttons[j].focus();e.preventDefault();return;
    }
    if(e.repeat)return;
    if(c==='Escape'||c==='KeyP'){
      if(view==='pause')show('play');else if(view==='play')pause();else if(view!=='menu')home();return;
    }
    if(c==='KeyM'){$('sound').click();return;}
    if(c==='KeyF'&&$('panel').hidden){$('fullscreen').click();return;}
    if((c==='Enter'||c==='Space')&&view==='menu'&&document.activeElement.tagName!=='BUTTON'&&document.activeElement.tagName!=='A'){
      e.preventDefault();$('start').click();return;
    }
    if(view!=='play')return;
    if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD'].includes(c)){
      keys.add(c);aim=null;e.preventDefault();
    }
    if(c==='Space'){e.preventDefault();actionRoll=true;}
    if(c==='KeyE'){e.preventDefault();actionBurst=true;}
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>{clear();pause();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clear();pause();}lastTime=0;});
  window.addEventListener('resize',()=>{clear();resize();});
  window.addEventListener('pagehide',e=>{if(!e.persisted){audio.dispose();cancelAnimationFrame(request);renderer.renderer.dispose();}});
}
function resize(){
  const w=innerWidth,h=innerHeight;
  if(!w||!h)return;screen.dataset.refresh='1';
  renderer.resize(w,h,Math.min(devicePixelRatio,Math.sqrt(2290000/(w*h)),2)*quality);
  hud.resize(w,h,Math.min(devicePixelRatio,2,Math.sqrt(3200000/(w*h))));
}
function actionMeters(){
  for(const [id,v] of [['roll',100*(1-sim.cd/COOLDOWN)],['burst',sim.energy]]){
    const el=$(id),ready=v>=99.999;el.style.setProperty('--v',Math.floor(v));el.classList.toggle('ready',ready);
    const label=id==='roll'?'翻滚':'脉冲';
    const text=ready?label:id==='roll'?`${sim.cd.toFixed(1)}s`:`${Math.floor(v)}%`;
    const caption=el.querySelector('span');if(caption.textContent!==text)caption.textContent=text;
    el.setAttribute('aria-label',ready?label:label+' '+text);
  }
}
function play(dt,events){
  const on=(...k)=>k.some(c=>keys.has(c))?1:0;
  const input={x:on('KeyD','ArrowRight')-on('KeyA','ArrowLeft'),y:on('KeyW','ArrowUp')-on('KeyS','ArrowDown'),move:aim};
  remainder+=dt;
  while(remainder>=DT){
    input.roll=actionRoll;input.burst=actionBurst;actionRoll=actionBurst=false;
    step(sim,input,events);remainder-=DT;
  }
  for(const e of events){
    if(e.kind==='stage'){audio.scene(sectors[sim.stage].music);audio.fx('start');}
    else if(e.kind==='boss'){audio.scene('boss');audio.fx('warn');}
    else if(e.kind==='crash')audio.fx('explode');
    else if(e.kind==='wave')audio.fx('warn');
    else if(e.kind==='fire'){audio.fx('fire',e.x*.55);if(sim.shot%2===0)audio.fx('hit',e.e.x*.65);}
    else if(e.kind!=='lost'&&e.kind!=='won'&&e.kind!=='near')audio.fx(e.kind,(e.x||0)*.65);
  }
  actionMeters();
  audio.frame(.6+Math.abs(sim.dx)*.18+sim.roll*.28,Math.min(1,.16*sim.threats.length+(sim.beam?.fired?.7:0)+(1-sim.hull/100)*.4));
}
function frame(now){
  const elapsed=lastTime?(now-lastTime)/1000:0;
  const stopped=view==='pause'||view==='lost'||view==='won'||view==='info';
  const cap=(view==='menu'||view==='fleet')&&!drag?(reduced?.095:.025):0;
  if((stopped&&lastTime||document.hidden||elapsed<cap&&lastTime)&&!screen.dataset.refresh){request=requestAnimationFrame(frame);return;}
  delete screen.dataset.refresh;
  lastTime=now;
  const dt=stopped?0:Math.min(.15,Math.max(0,elapsed));clock+=dt;
  const events=[];
  if(view==='play')play(dt,events);
  if(view==='fleet'&&!drag&&!reduced)turn+=dt*.105;
  screen.dataset.sector=String(sim.stage+1);screen.dataset.wave=String(sim.wave);screen.dataset.mode=sim.mode;
  const state={s:sim,t:clock,dt,view,turn,tilt,reduced,touch};
  const screenView=renderer.render(state);
  hud.paint(state,screenView,events);
  if(view==='play'&&(sim.state==='lost'||sim.state==='won'))result();
  if(!stopped&&elapsed>0){
    frameLag=frameLag*.91+elapsed*.09;
    if(frameLag>(view==='play'?.035:.074))slow++;else slow=Math.max(slow-1,0);
    if(slow>=23&&quality>.55){quality=Math.max(.55,quality-.19);slow=0;frameLag=0;resize();}
  }
  request=requestAnimationFrame(frame);
}
function fail(e){
  console.error('Riftwake',e?.message||e);cancelAnimationFrame(request);view='boot';screen.dataset.view='boot';
  $('loading').querySelector('i').hidden=true;
  $('boot-text').textContent='3D 画面加载失败，请开启浏览器硬件加速后重试';$('reload').hidden=false;$('reload').onclick=()=>location.reload();
}
async function init(){
  if(!canvas.getContext('webgl2',{antialias:true,powerPreference:'high-performance',alpha:false}))throw new Error('WebGL 2 unavailable');
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();fail(new Error('WebGL context lost'));});
  renderer=await createRenderer(canvas);hud=createHUD($('instruments'));resize();
  dress(prefs.skin);silence();controls();show('menu');
  frame(performance.now());
}
init().catch(fail);

