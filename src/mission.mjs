// Fixed-step arcade combat shared by desktop, touch and offline builds.
export const DT = 1 / 60;
export const sectors = [
  {name:'破晓海峡', mission:'击退先锋机群', waves:[3,4,5], music:'combat'},
  {name:'风暴回廊', mission:'突破风暴封锁', waves:[4,5,5], music:'rush'},
  {name:'极光裂谷', mission:'击溃裂谷中的活体要塞', waves:[4,5,5,1], music:'boss', boss:'medusa'},
  {name:'熔金防线', mission:'冲破敌方重装防线', waves:[5,6,6,7], music:'rush'},
  {name:'深海王冠', mission:'摧毁空中巨舰旗舰', waves:[1], music:'boss', boss:'crown'}
];
export const ROLL_TIME=.68, COOLDOWN=2.65, BOSS_HP=238;
export const RUSH_BOSSES=['medusa','crown','crown'];
export const clamp=(x,a=-1,b=1)=>Math.min(b,Math.max(a,x));
const approach=(a,b,amt)=>a+(b-a)*amt;
const distance=(ax,ay,bx,by)=>Math.hypot(ax-bx,(ay-by)*.72);
const lockQuality=(s,e)=>clamp(1-distance(s.x,s.y*.76,e.x,e.y)*1.42,0,1);
const skies=[0,.40,.91,.54,1];

export function launch(checkpoint=null,mode='story'){
  const c=checkpoint||{};
  mode=c.mode||mode;
  const stage=mode==='rush'&&checkpoint===null?2:clamp(c.stage||0,0,sectors.length-1);
  return {mode,stage,score:c.score||0,kills:c.kills||0,comboMax:c.comboMax||0,
    checkpoint:{mode,stage,score:c.score||0,kills:c.kills||0,comboMax:c.comboMax||0,weapon:c.weapon||1},
    x:0,y:0,dx:0,dy:0,time:0,t:0,trip:stage*1863,night:skies[stage],
    hull:mode==='ace'?84:100,energy:stage?70:48,weapon:Math.max(1,Math.min(4,c.weapon||1)),immune:0,roll:0,cd:0,side:1,fire:0,flare:0,
    state:'combat',id:1,shot:0,wave:0,wait:1.6,combo:0,chainTime:0,
    enemies:[],threats:[],drops:[],target:null,beam:null,barrier:0,blast:0,shake:0,
    intro:2.85,message:'',messageTime:0,award:0,final:0};
}
function notice(s,text,life=1.45){s.message=text;s.messageTime=life;}
function enemy(s,i,n,escort=false,bossKind=null,waveNo=s.wave+1){
  const boss=!!bossKind;
  let type='hunter';
  if(!escort&&!boss&&s.stage>=1&&((i+waveNo)%3===1))type='wraith';
  if(!escort&&!boss&&s.stage>=2&&((i+waveNo)%4===0||s.stage>=3&&i===n-1))type='juggernaut';
  const base=boss?(bossKind==='medusa'?188:BOSS_HP):escort?6:5+s.stage*2+Math.min(7,Math.floor(waveNo/3));
  const typeHP=type==='wraith'?.70:type==='juggernaut'?2.15:1;
  const ace=s.mode==='ace'?1.28:1;
  const endless=s.mode==='endless'?1+.085*Math.floor(waveNo/4):1;
  const rush=s.mode==='rush'?1+.18*Math.max(0,waveNo-1):1;
  const max=Math.round(base*typeHP*ace*endless*rush);
  const id=s.id++,delay=boss?0:i*.19;
  const slot=(i-(n-1)/2)/Math.max(1,(n-1)/2);
  const heavy=type==='juggernaut';
  return {id,boss,bossKind,escort,type,max,hp:max,x:slot*.75,y:.65,slot,i,n,age:-delay,charge:0,hit:0,
    approach:0,cool:boss?3.7:heavy?3.45+i*.48:type==='wraith'?2.35+i*.37:2.05+i*.62,
    period:boss?1.9:heavy?5.25:type==='wraith'?3.18+s.stage*.04:(s.stage?3.27:4.38)+.33*(id%3),
    laser:bossKind==='medusa'?5.2:5.9,volleys:0,assist:0,phase:id*2.31,
    name:bossKind==='medusa'?'蚀月水母':boss?'深海王冠':type==='juggernaut'?'攻城重甲':type==='wraith'?'裂隙幽影':'截击机'};
}
function spawn(s,events){
  const waveNo=s.wave+1;
  if(s.mode==='endless'){
    const stage=Math.min(sectors.length-1,Math.floor(s.wave/3));
    if(stage!==s.stage){s.stage=stage;s.t=0;s.night=skies[stage];s.trip+=1863;s.intro=2.1;s.hull=Math.min(100,s.hull+24);s.energy=Math.max(s.energy,66);events.push({kind:'stage',stage});}
  }
  const unit=sectors[s.stage];
  const bossKind=s.mode==='rush'?RUSH_BOSSES[s.wave]:s.mode==='endless'&&waveNo%5===0?(waveNo%10===5?'medusa':'crown'):unit.boss&&waveNo===unit.waves.length?unit.boss:null;
  const n=bossKind?1:s.mode==='endless'?Math.min(9,3+s.stage+Math.floor(waveNo/4)):unit.waves[s.wave];
  if(s.mode==='rush'&&s.wave>0){
    const rushStage=Math.min(sectors.length-1,2+Math.floor(s.wave/2));
    if(rushStage!==s.stage){s.stage=rushStage;s.t=0;s.night=skies[rushStage];s.trip+=1863;s.intro=2.1;events.push({kind:'stage',stage:rushStage});}
  }
  s.wave++;
  s.enemies=Array.from({length:n},(_,i)=>enemy(s,i,n,false,bossKind,waveNo));
  s.wait=0;events.push({kind:'wave'});
  if(bossKind){
    const rushLabel=s.mode==='rush'?'首领连战　·　'+(waveNo===1?'蚀月水母':waveNo===2?'深海王冠':'深海王冠　·　终焉回响'):'';
    notice(s,rushLabel|| (bossKind==='medusa'?'警报　·　不明生物武器出现':'警报　·　旗舰「深海王冠」逼近'),2.4);
    events.push({kind:'boss',boss:bossKind});
  }
  else if(s.wave>1)notice(s,`第 ${s.mode==='endless'?waveNo:s.wave} 波　/　${n} 架敌机`,1.48);
}
function nextSector(s,events){
  s.stage++;s.t=0;s.wait=1.85;s.wave=0;
  s.hull=s.mode==='ace'?Math.max(s.hull,78):100;s.energy=Math.max(s.energy,70);
  s.intro=2.95;s.messageTime=0;s.immune=1.35;s.cd=0;s.roll=0;
  s.combo=0;s.chainTime=0;s.threats=[];s.drops=[];s.beam=null;s.target=null;
  s.checkpoint={mode:s.mode,stage:s.stage,score:s.score,kills:s.kills,comboMax:s.comboMax,weapon:s.weapon};
  events.push({kind:'stage',stage:s.stage});
}
function move(s,input){
  const pointer=input.move;
  const vx=pointer?clamp((pointer.x-s.x)*5.5):clamp(input.x||0);
  const vy=pointer?clamp((pointer.y-s.y)*5.5):clamp(input.y||0);
  s.dx=approach(s.dx,vx,.205);s.dy=approach(s.dy,vy,.205);
  s.x=clamp(s.x+DT*s.dx*1.68);s.y=clamp(s.y+DT*s.dy*2.36);
  if(Math.abs(s.x)>=1)s.dx*=.81;
  if(Math.abs(s.y)>=1)s.dy*=.81;
}
function choreograph(s,e){
  e.age+=DT;e.hit=Math.max(0,e.hit-DT*4.6);
  if(e.age<0)return;
  const t=e.age,u=clamp(t/(e.boss?3.2:1.55),0,1);
  e.approach=1-(1-u)**3;
  const a=t*(s.stage===1?.94:s.stage>=3?1.15:.72)+e.phase;
  if(e.boss){
    e.x=e.bossKind==='medusa'?.17*Math.sin(t*.51):.34*Math.sin(t*.43);
    e.y=e.bossKind==='medusa'?.12+.20*Math.sin(t*.67+.8):.18+.28*Math.sin(t*.59+.8);
    e.charge=s.beam?clamp(1-s.beam.left/s.beam.total,0,1):0;
  }else if(e.escort){e.x=e.slot*(.76+.12*Math.cos(a));e.y=-.24+.47*Math.sin(a*1.25);
  }else if(e.type==='wraith'){
    e.x=clamp(e.slot*.6+.47*Math.sin(a*1.68),-.91,.91);
    e.y=clamp(.20+.52*Math.sin(a*1.18+e.i*1.55)+.10*Math.sin(t*2.9),-.73,.78);
    e.charge=clamp(1-e.cool/.67,0,1);
  }else if(e.type==='juggernaut'){
    e.x=clamp(e.slot*.48+.19*Math.sin(a*.47),-.79,.79);
    e.y=clamp(.16+.35*Math.cos(a*.68+e.i*.9),-.52,.62);
    e.charge=clamp(1-e.cool/1.18,0,1);
  }else{
    const mode=(s.wave+2*s.stage)%3,fly=1-e.approach;
    if(mode===1){e.x=e.slot*.67+.20*Math.sin(a*.86);e.y=.53*Math.sin(a*.84)+.1;}
    if(mode===2){e.x=e.slot*.55+.32*Math.sin(t*.88);e.y=.54*Math.cos(a)+.04;}
    if(mode===0){e.x=.80*Math.sin(t*.56+e.i*6.283/e.n);e.y=.54*Math.cos(a)+.04;}
    e.x+=fly*e.slot*.7;e.y+=fly*.78;e.charge=clamp(1-e.cool/.82,0,1);
  }
}
function threaten(s,e,events){
  const heavy=e.type==='juggernaut',phantom=e.type==='wraith',volley=e.boss;
  const speed=volley?1.14:heavy?1.3:phantom?1.16:s.stage?1.26:1.52;
  const launch=(x,y,kind)=>s.threats.push({id:s.id++,x,y,fromX:e.x,fromY:e.y,depth:e.approach,
    boss:e.boss,source:e.id,life:speed,total:speed,kind,rad:kind==='missile'?.22:heavy?.175:.15});
  const missile=volley||heavy||(s.stage>0&&e.volleys%2===0);
  launch(s.x,s.y,missile?'missile':'bolt');
  if(phantom){
    const axis=e.volleys%2?1:0;
    for(const dir of [-1,1]){
      const x=clamp(s.x+(axis?0:.38)*dir,-.95,.95),y=clamp(s.y+(axis?.48:0)*dir,-.93,.93);
      launch(x,y,'bolt');
    }
  }else if(heavy){
    for(const dir of [-1,1])launch(clamp(s.x+.34*dir,-.94,.94),clamp(s.y-.11,-.93,.93),'bolt');
  }else if(volley){
    const vertical=e.volleys%2!==0;
    for(const dir of [-1,1]){
      const x=s.x+(vertical?0:.5)*dir,y=s.y+(vertical?.66:0)*dir;
      if(Math.abs(x)<=1.06&&Math.abs(y)<=1.1)launch(x,y,'bolt');
    }
  }
  events.push({kind:missile?'missile':'warn',x:e.x});
  e.cool=e.period*(e.boss&&e.hp<(e.max*.45)?.82:1)*(s.mode==='ace'?.78:1);e.volleys++;
}
function bossAttack(s,b,events){
  b.laser-=DT;
  if(b.laser<=0&&!s.beam){
    const total=b.bossKind==='medusa'?(b.hp>b.max*.5?2.45:1.95):(b.hp>b.max*.5?2.05:1.68);
    s.beam={x:clamp(s.x,-.89,.89),left:total,total,fired:false,width:b.bossKind==='medusa'?.23:b.hp>b.max*.5?.29:.34};
    events.push({kind:'warn'});b.laser=b.bossKind==='medusa'?5.35:b.hp>b.max*.5?6.3:4.85;
  }
  if(b.assist===0&&b.hp<b.max*.66||b.assist===1&&b.hp<b.max*.29){
    b.assist++;
    const kind=b.bossKind==='medusa'&&b.assist===1?'wraith':'hunter';
    for(let i=0;i<2;i++){
      const f=enemy(s,i,2,true);if(kind==='wraith'){f.type='wraith';f.max=f.hp=7;f.name='裂隙幽影';f.period=3.5;}
      s.enemies.push(f);
    }
    notice(s,b.bossKind==='medusa'?'触须释放寄生护卫':'护航机来袭');
  }
}
function hurt(s,amount,events){
  if(s.immune>0||s.state!=='combat')return;
  s.hull=Math.max(0,s.hull-amount);s.immune=1.1;s.combo=0;s.energy=Math.min(100,s.energy+9);
  s.flare=1;s.shake=1;events.push({kind:'hurt',x:s.x});
  if(s.hull<=0){s.state='crash';s.final=1.55;s.target=null;events.push({kind:'crash'});}
}
function damage(s,e,amount,events){
  if(!e||e.hp<=0||s.state!=='combat')return;
  e.hit=1;e.hp=Math.max(0,e.hp-amount);
  if(e.hp>0)return;
  s.kills++;s.combo++;s.comboMax=Math.max(s.comboMax,s.combo);s.chainTime=5.2;
  s.award=e.boss?6500:e.type==='juggernaut'?950+100*Math.min(4,s.combo-1):e.type==='wraith'?650+100*Math.min(5,s.combo-1):500+100*Math.min(5,s.combo-1);
  s.score+=s.award;s.energy=Math.min(100,s.energy+9);
  events.push({kind:e.boss?'explode':'kill',e,x:e.x,award:s.award});
  const finalBoss=e.boss&&e.bossKind==='crown'&&s.mode!=='endless'&&(s.mode!=='rush'||s.wave>=RUSH_BOSSES.length);
  if(finalBoss){
    s.state='victory';s.final=3.45;s.score+=s.hull*24;s.shake=1.75;s.beam=null;
    s.threats=[];s.target=null;s.drops=[];s.immune=6;
    for(const f of s.enemies)if(!f.boss&&f.hp>0){f.hp=0;events.push({kind:'kill',e:f,x:f.x,award:0});}
  }else if(e.boss){
    s.beam=null;s.threats=[];s.immune=Math.max(s.immune,2);s.hull=Math.min(100,s.hull+(s.mode==='ace'?16:25));
    notice(s,s.mode==='endless'?'首领击破　·　生还继续':'首领击破　·　整备机体',2);
  }else if(s.kills%3===0){
    const upgrade=s.kills%9===0&&s.weapon<4;
    s.drops.push({id:s.id++,x:clamp(e.x*.87),y:clamp(e.y*.87),life:4,total:4,kind:upgrade?'upgrade':'repair'});
  }
}
function weapons(s,input,events){
  if(input.roll&&s.cd<=0){s.cd=COOLDOWN;s.roll=ROLL_TIME;s.immune=Math.max(s.immune,.81);s.side=Math.abs(s.dx)>.12?Math.sign(s.dx):-s.side;events.push({kind:'roll',x:s.x});}
  if(input.burst&&s.energy>=100){s.energy=0;s.immune=Math.max(s.immune,.93);s.blast=1;s.shake=.59;events.push({kind:'burst'});s.threats=[];s.beam=null;
    for(const e of s.enemies.slice())if(e.age>=0)damage(s,e,e.boss?24+4*s.weapon:e.type==='juggernaut'?14+2*s.weapon:e.type==='wraith'?9+1.5*s.weapon:8.5+1.5*s.weapon,events);}
  if(s.state!=='combat')return;
  let target=null,priority=Infinity;
  for(const e of s.enemies){if(e.hp<=0||e.age<(e.boss?1.38:.86))continue;
    const weight=distance(s.x,s.y*.76,e.x,e.y)+(s.target===e?-.23:0)+(e.boss?.33:0)+(e.type==='juggernaut'?.09:0)-e.charge*.09;
    if(weight<priority){priority=weight;target=e;}}
  s.target=target;
  if(target&&s.fire<=0){s.fire=.125;s.shot++;const aim=lockQuality(s,target),power=(.34+aim*.9)*(1+.12*(s.weapon-1))*(s.mode==='endless'?.9:1);
    events.push({kind:'fire',e:target,side:s.shot%2,x:s.x,aim});damage(s,target,power,events);}
}
function hazards(s,events){
  if(s.beam){const b=s.beam;b.left-=DT;if(b.left<0&&!b.fired){b.fired=true;events.push({kind:'beam'});s.shake=.37;}
    if(b.fired&&b.left>-.34&&Math.abs(b.x-s.x)<b.width)hurt(s,27,events);if(b.left<-.43)s.beam=null;}
  s.threats=s.threats.filter(t=>{t.life-=DT;if(t.life>0)return true;const d=distance(s.x,s.y,t.x,t.y);
    if(d<t.rad)hurt(s,t.kind==='missile'?16:12,events);else if(d<t.rad+.16&&s.immune<=0){s.score+=80;s.energy=Math.min(100,s.energy+5);events.push({kind:'near',x:s.x});}return false;});
  s.drops=s.drops.filter(d=>{d.life-=DT;if(d.life<d.total-.6&&s.state==='combat'&&distance(d.x,d.y,s.x,s.y)<.31){
    if(d.kind==='upgrade'){
      s.weapon=Math.min(4,s.weapon+1);s.score+=420;events.push({kind:'upgrade',x:s.x});notice(s,`火力芯片　·　机炮等级 ${s.weapon}`,1.55);
    }else{
      s.hull=Math.min(s.hull+(s.mode==='ace'?19:24),100);s.energy=Math.min(s.energy+(s.mode==='ace'?17:21),100);s.score+=150;
      events.push({kind:'pickup',x:s.x});notice(s,'机体修复　+ 能量补给',1.35);
    }
    return false;}return d.life>0;});
}
export function step(s,input={},events=[]){
  if(s.state==='lost'||s.state==='won')return events;
  s.time+=DT;s.t+=DT;s.trip+=DT*(s.state==='combat'?(s.stage===1?72:s.stage>=3?68:54)+s.roll*45:26);
  s.night=approach(s.night,skies[s.stage],.013);
  for(const key of ['cd','roll','fire','intro','immune','messageTime','chainTime'])s[key]=Math.max(0,s[key]-DT);
  s.flare*=.932;s.shake*=.925;s.blast*=.948;
  if(s.state==='victory'||s.state==='crash'){s.final-=DT;if(s.final<=0){s.state=s.state==='victory'?'won':'lost';events.push({kind:s.state});}return events;}
  if(s.chainTime===0)s.combo=0;
  move(s,input);s.energy=Math.min(100,s.energy+DT*(s.mode==='ace'?3.05:3.6));
  if(!s.enemies.length){s.wait-=DT;if(s.wait<=0){
    const unit=sectors[s.stage];
    if(s.mode==='rush'&&s.wave>=RUSH_BOSSES.length){s.state='victory';s.final=1.4;}
    else if(s.mode!=='endless'&&s.wave>=unit.waves.length){if(s.stage<sectors.length-1)nextSector(s,events);else {s.state='victory';s.final=1.4;}}
    else spawn(s,events);
  }}
  for(const e of s.enemies){choreograph(s,e);if(e.age<0)continue;e.cool-=DT;if(e.boss)bossAttack(s,e,events);if(e.cool<=0)threaten(s,e,events);}
  weapons(s,input,events);if(s.state==='combat')hazards(s,events);
  if(s.enemies.some(e=>e.hp<=0)){s.enemies=s.enemies.filter(e=>e.hp>0);if(s.target?.hp===0)s.target=null;
    if(s.enemies.length===0&&s.state==='combat'){
      const ending=s.mode==='rush'?s.wave>=RUSH_BOSSES.length:s.mode!=='endless'&&s.wave>=sectors[s.stage].waves.length;s.wait=ending?2.4:2.05;
      notice(s,s.wait>2.1?'空域安全　·　机体整备':'敌机已清除');
    }}
  return events;
}


