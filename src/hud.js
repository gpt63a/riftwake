import {mix,sat,TAU,random} from './world.js';
import {sectors,ROLL_TIME} from './mission.mjs';

const cx='#75efff',snow='#f3fbff',orange='#ff5829',gold='#ffcd77',red='#ff4529';
const ui='"Microsoft YaHei","PingFang SC",sans-serif';
const num='Bahnschrift,"Arial Narrow",Arial,sans-serif';
const smooth=u=>sat(u)**2*(3-2*sat(u));
export function createHUD(canvas){
  const g=canvas.getContext('2d',{alpha:true,desynchronized:false});
  let w=0,h=0,small=false,phone=false,scale=1,ratio=1;
  let particles=[],impacts=[],tracers=[],trails=[[],[]],pulse=0,takeoff=0;
  const rng=random(12776);
  const flecks=Array.from({length:128},()=>[rng(),rng(),rng(),rng()]);
  function resize(width,height,pixel){
    w=width;h=height;phone=w/h<.9;small=h<570;ratio=pixel;
    canvas.width=Math.round(w*pixel);canvas.height=Math.round(h*pixel);
    scale=phone?Math.min(1.24,Math.max(.84,w/419)):Math.min(1.45,Math.max(.72,Math.min(w/1230,h/675)));
    g.setTransform(pixel,0,0,pixel,0,0);reset();
  }
  function reset(){particles=[];impacts=[];tracers=[];trails=[[],[]];pulse=0;}
  function text(str,x,y,size,color=snow,align='center',font=ui,weight=700,shadow=true){
    g.save();g.font=`${weight} ${Math.max(9,size)}px ${font}`;g.fillStyle=color;
    g.textBaseline='middle';g.textAlign=align;
    if(shadow){g.shadowColor='rgba(0,9,24,.92)';g.shadowBlur=4;g.shadowOffsetY=1;}
    g.fillText(str,x,y);g.restore();
  }
  function line(x,y,a,b,color,width=1){
    g.beginPath();g.moveTo(x,y);g.lineTo(a,b);g.lineWidth=width;g.strokeStyle=color;g.stroke();
  }
  function circle(x,y,r,color,weight=1,a=0,b=TAU){
    if(r<=0)return;g.strokeStyle=color;g.lineWidth=weight;g.beginPath();g.arc(x,y,r,a,b);g.stroke();
  }
  function box(x,y,width,height,color){g.fillStyle=color;g.fillRect(x,y,width,height);}
  function glow(x,y,rgb,r,alpha=1,aspect=1){
    if(r<.15||alpha<=.003)return;
    g.save();g.translate(x,y);g.scale(1,aspect);
    const G=g.createRadialGradient(0,0,0,0,0,r);
    G.addColorStop(0,`rgba(${rgb},${alpha})`);G.addColorStop(.16,`rgba(${rgb},${alpha*.67})`);
    G.addColorStop(.48,`rgba(${rgb},${alpha*.22})`);G.addColorStop(1,`rgba(${rgb},0)`);
    g.fillStyle=G;g.fillRect(-r,-r,r*2,r*2);g.restore();
  }
  function brackets(x,y,r,tint,len=5){
    g.save();g.translate(x,y);g.beginPath();
    for(let i=0;i<4;i++){g.moveTo(r-len,r);g.lineTo(r,r);g.lineTo(r,r-len);g.rotate(Math.PI/2);}
    g.strokeStyle='#041423a1';g.lineWidth=3;g.stroke();g.strokeStyle=tint;g.lineWidth=1.35;g.stroke();g.restore();
  }
  function explosion(x,y,r,points=0,big=false){
    r=Math.max(16,r);
    impacts.push({x,y,r,points,big,age:0,ttl:big?2.85:1.15});
    for(let i=0;i<(big?152:34);i++){
      const a=rng()*TAU,v=(.16+rng()**2)*r*(big?1.7:3.22);
      particles.push({x,y,dx:v*Math.cos(a),dy:v*Math.sin(a)*.83,age:0,
        ttl:(.22+rng()*.9)*(big?2:1),r:r*(.012+rng()*.045),type:i%6});
    }
  }
  function receive(events,s,v){
    for(const event of events){
      const e=event.e;
      if(event.kind==='fire'){
        const p=v.markers.get(e.id)||v.location(e),target={x:p.x+(rng()-.5)*8,y:p.y+(rng()-.5)*6};
        tracers.push({target,age:0,side:event.side});
      }
      if(event.kind==='kill'||event.kind==='explode'){
        const p=v.location(e);explosion(p.x,p.y,e.boss?Math.min(w*.28,h*.41):Math.min(w*.062,78*scale),event.award,e.boss);
        if(e.boss)pulse=1;
      }
      if(event.kind==='crash'){explosion(v.center.x,v.center.y,Math.min(w,h)*.2,0,true);pulse=.88;}
      if(event.kind==='burst')pulse=.63;
      if(event.kind==='stage')takeoff=1;
    }
  }
  function showEffects(v,dt){
    g.save();g.globalCompositeOperation='lighter';
    for(const f of tracers){
      const from=v.guns[f.side],to=f.target;
      const a=sat(f.age/.105),b=sat(.28+f.age/.095);
      const x=mix(from.x,to.x,a),y=mix(from.y,to.y,a),x2=mix(from.x,to.x,b),y2=mix(from.y,to.y,b);
      g.globalAlpha=1-smooth((f.age-.08)/.08);
      line(x,y,x2,y2,'#23acff6b',6*scale);line(x,y,x2,y2,'#cafaff',1.75*scale);
      glow(from.x,from.y,'58,196,255',29*scale,1-sat(f.age/.083));
      glow(to.x,to.y,'240,151,68',19*scale,sat(f.age/.09));f.age+=dt;
    }
    tracers=tracers.filter(f=>f.age<.17);
    for(const p of impacts){
      const u=p.age/p.ttl,f=1-u,r=p.r*(.14+smooth(u*3)*1.4);
      g.globalAlpha=f*f;
      glow(p.x,p.y,'255,59,9',r*1.83,.95);glow(p.x,p.y,'255,185,59',r*.98,1);
      glow(p.x,p.y,'255,240,177',r*3,.85,.048);
      circle(p.x,p.y,Math.pow(u,.56)*p.r*2.6,'#ffbea4bf',1.7*scale);
      for(let i=0;i<12;i++){
        const a=i*2.397+.3*u,q=(.24+Math.sin(i)*.14)*r*1.67;
        glow(p.x+Math.sin(a)*q,p.y+Math.cos(a)*q,'255,113,35',r*(.17+.10*Math.sin(i*35+u*3)),.98);
      }
      p.age+=dt;
    }
    for(const p of particles){
      const u=p.age/p.ttl,k=1-u;
      g.globalAlpha=sat(k*1.5);
      if(p.type===0){g.globalCompositeOperation='source-over';glow(p.x,p.y,'23,28,37',p.r*(3+u*19),Math.min(.59,u*1.85));g.globalCompositeOperation='lighter';}
      else if(p.type<3)glow(p.x,p.y,p.type===1?'255,167,24':'255,68,19',p.r*(3+k*2.3),.93*k);
      else line(p.x,p.y,p.x-p.dx*.069,p.y-p.dy*.069,p.type===3?'#fff8bf':'#ff8338',Math.max(.6,p.r*.63*k));
      p.x+=p.dx*dt;p.y+=p.dy*dt;p.dx*=Math.exp(-dt*1.49);p.dy=p.dy*Math.exp(-dt*.9)+dt*56;p.age+=dt;
    }
    g.restore();
    for(const p of impacts)if(p.points>0){g.globalAlpha=sat((p.ttl-p.age)*2);text('+'+p.points,p.x,p.y-p.r*.44-33*p.age,18*scale,gold,'center',num,800);}
    g.globalAlpha=1;
    impacts=impacts.filter(f=>f.age<f.ttl);particles=particles.filter(p=>p.age<p.ttl);
  }
  function wakes(v,t,s,dt,title,reduced){
    const k=scale;
    const speed=title?.5:1+(s.roll>0?2.35:0);
    g.save();g.globalCompositeOperation='lighter';
    const flare=v.sun;
    if(!reduced&&flare.x<w+130){
      const night=title?0:s.night;
      glow(flare.x,flare.y,'255,147,54',h*.26,.25*(1-night));
      const dx=w*.5-flare.x,dy=h*.5-flare.y;
      for(const [f,a,c] of [[.31,.019,'240,94,40'],[.93,.058,'51,138,177'],[1.25,.012,'52,211,180'],[1.52,.069,'219,98,44'],[1.84,.136,'30,142,187']])
        glow(flare.x+dx*f,flare.y+dy*f,c,a*h,(1-night)*.091);
    }
    if(!reduced)for(const [phase,u,size,q] of flecks){
      const a=TAU*u,d=((t*(.22+size*.36)+phase)%1)**2;
      const x=w*(.5+.78*d*Math.cos(a)),y=h*(.49+1.16*d*Math.sin(a));
      if(x<0||y<0||x>w||y>h||d<.26)continue;
      const length=(3+22*q)*d*speed;
      g.globalAlpha=Math.min(.42,(d-.26)*(.34+.41*q)*speed);
      line(x,y,x+Math.cos(a)*length,y+Math.sin(a)*length,'#c3edff',Math.max(.5,k*.83));
    }
    g.globalAlpha=1;
    if(title){
      const dx=(v.jets[0].x+v.jets[1].x)*.5-v.forward.x,dy=(v.jets[0].y+v.jets[1].y)*.5-v.forward.y;
      for(const p of v.jets){
        let x=p.x+dx*.081,y=p.y+dy*.081;
        const trail=g.createLinearGradient(p.x,p.y,p.x+dx*.63,p.y+dy*.63);
        trail.addColorStop(0,'#46cbff96');trail.addColorStop(.17,'#23acfa57');trail.addColorStop(.75,'#bbd8ff24');trail.addColorStop(1,'#bddfff00');
        line(x,y,p.x+dx*.62,p.y+dy*.62,trail,4.2*k);
        glow(x,y,'39,150,243',56*k,.34);
      }
      g.restore();return;
    }
    if(s.state==='crash'||s.state==='lost'){g.restore();return;}
    for(let i=0;i<2;i++){
      const p=v.jets[i],r=31*k*(1+.05*Math.sin(t*37));
      glow(p.x,p.y,'6,134,255',r,.99);glow(p.x,p.y,'121,245,255',r*.47,.98);
      glow(p.x,p.y,'27,105,246',r*2.5,.44,.05);
      const tip=v.tips[i],trail=trails[i];
      trail.unshift({x:tip.x,y:tip.y,t:0});
      let last=tip;
      for(const pt of trail){
        const a=pt.t/.55;
        g.globalAlpha=.47*(1-a);
        line(last.x,last.y,pt.x,pt.y,s.roll>0?'#5cf5ff':'#dffcff',(.85+a*3)*k);
        last=pt;pt.y+=dt*(h*.96);pt.x+=(pt.x-w*.5)*dt*2.3;pt.t+=dt;
      }
      while(trail.length>1&&(trail.at(-1).t>.55||trail.length>52))trail.pop();
    }
    g.restore();
  }
  function adversaries(s,v,t){
    const k=scale;
    for(const e of s.enemies){
      const p=v.markers.get(e.id);if(!p)continue;
      const focus=s.target===e;
      let r=Math.max(p.radius,10*k);
      if(!e.boss){
        if(focus)brackets(p.x,p.y,r*.93,e.type==='wraith'?'#d78cff':e.type==='juggernaut'?'#ffc15d':cx,8*k);
        const y=p.y-r*.66-(focus?14:8)*k;
        const tint=e.type==='wraith'?'#d78cff':e.type==='juggernaut'?'#ffb45a':'#ff5739';
        box(p.x-r*.44,y,r*.88,3*k,'#071727bb');box(p.x-r*.44,y,r*.88*e.hp/e.max,2.5*k,focus?cx:tint);
        if(focus&&r>17*k)text(e.name||'锁定',p.x,y-11*k,11*k,focus?cx:tint);
      }
      g.save();g.globalCompositeOperation='lighter';
      const rr=e.boss?Math.min(88*k,r*.22):r*.83;
      const aura=e.boss?(e.bossKind==='medusa'?'198,83,255':'255,35,3'):e.type==='wraith'?'171,75,255':e.type==='juggernaut'?'255,125,30':'255,35,3';
      glow(p.x,p.y,aura,rr*(.53+e.charge),.55+e.charge*.32);
      if(e.hit>.1)glow(p.x,p.y,'255,162,72',rr,e.hit*.85);g.restore();
    }
    for(const d of s.drops){
      const p=v.projected(d),u=smooth((d.total-d.life)/.7);
      const x=p.x,y=p.y-(1-u)*h*.29;
      const r=(13+1.4*Math.sin(t*6))*k;
      const upgrade=d.kind==='upgrade';
      const tint=upgrade?'255,176,54':'7,255,195',edge=upgrade?'#ffd06a':'#7effdd';
      g.save();g.globalAlpha=sat(d.life*3);glow(x,y,tint,r*2.6,.79);
      g.translate(x,y);g.rotate(Math.PI/4);box(-r,-r,r*2,r*2,upgrade?'#5b2d0cbe':'#024237be');brackets(0,0,r,edge,r);
      g.rotate(-Math.PI/4);
      if(upgrade){box(-.53*r,-.13*r,1.06*r,r*.26,'#fff4cf');box(-.13*r,-.53*r,r*.26,1.06*r,'#fff4cf');box(-.19*r,-.19*r,.38*r,.38*r,'#ff7a22');}
      else{box(-.53*r,-.13*r,1.06*r,r*.26,'white');box(-.13*r,-.53*r,r*.26,1.06*r,'white');}
      g.restore();
    }
  }
  function danger(s,v,t){
    const k=scale;
    for(const threat of s.threats){
      const d=v.projected(threat),target=v.markers.get(threat.source);
      const u=sat(1-threat.life/threat.total),hot=threat.kind==='missile';
      const start=threat.start||(threat.start={x:(target?.x??w*(.5+.37*threat.fromX))/w,y:(target?.y??h*(.41-.21*threat.fromY))/h});
      const x=start.x*w,y=start.y*h;
      const dx=mix(x,d.x,u**1.55),dy=mix(y,d.y,u**1.55)-Math.sin(u*Math.PI)*h*.047;
      const rad=Math.max(12*k,Math.min(w*.078,threat.rad*w*v.geo.spanX*.49));
      const tint=hot?'#ff3329':'#ff6e28';
      circle(d.x,d.y,rad,'#ff442782',1.5*k);circle(d.x,d.y,rad*(1+.65*(1-u)),tint,2.1*k,-Math.PI/2,TAU*u-Math.PI/2);
      if(u>.42){glow(d.x,d.y,'255,45,6',rad*1.4,.18+.22*u);circle(d.x,d.y,rad*.43,'#ff65497d',1*k);}
      const l=.14;
      const tailX=mix(x,d.x,Math.max(0,u-l)**1.55),tailY=mix(y,d.y,Math.max(0,u-l)**1.55)-Math.sin(Math.max(0,u-l)*Math.PI)*h*.047;
      line(dx,dy,tailX,tailY,'#b1251559',6*k);line(dx,dy,tailX,tailY,tint,2*k);
      glow(dx,dy,'255,42,2',(14+u*18)*k,.88);glow(dx,dy,'255,215,112',(4+8*u)*k,.99);
    }
    if(s.beam){
      const b=s.beam,boss=s.enemies.find(e=>e.boss),p=boss&&v.markers.get(boss.id);
      if(!p)return;
      const x=(1+b.x*v.geo.spanX)*.5*w,width=b.width*v.geo.spanX*w*.5,live=b.fired;
      const strength=live?1:1-b.left/b.total;
      g.save();g.globalAlpha=live?1:.68+.29*Math.sin(t*17);
      const y=h*.97;
      g.beginPath();g.moveTo(p.x,p.y);g.lineTo(x-width,h*.5);g.lineTo(x-width*1.27,y);g.lineTo(x+width*1.27,y);g.lineTo(x+width,h*.5);g.closePath();
      g.fillStyle=live?'#ff632ce8':'#ff2d284b';g.fill();g.strokeStyle=live?'#ffc67e':'#ff5a35';g.lineWidth=2*k;g.stroke();
      if(live){g.globalCompositeOperation='lighter';line(p.x,p.y,x,y,'#ffecb4',width*.74);glow(p.x,p.y,'255,104,26',h*.24,.95);glow(x,h*.7,'255,144,40',width*1.9,.97,3);}
      else{for(let j=0;j<6;j++){const y=h*(.48+.43*((t*.85+j/6)%1));line(x-width*.42,y,x,y+8*k,'#ff5a31',2*k);line(x,y+8*k,x+width*.42,y,'#ff5a31',2*k);}text('移出红区',x,h*.46,15*k,'#fff5df');}
      g.restore();
    }
  }
  function strip(s,v,t,touch){
    const k=scale,unit=sectors[s.stage],x=Math.max(17,w*.036),y=Math.max(19,h*.04);
    const a=phone?Math.min(.51*w,225*k):235*k;
    const hp=s.hull/100;
    const pad=phone?16*k:14*k;
    const grd=g.createLinearGradient(0,0,0,y+104*k);grd.addColorStop(0,'#00122ab5');grd.addColorStop(1,'#00122a00');box(0,0,w,y+104*k,grd);
    text('机体',x,y+pad*.56,14*k,snow,'left');text(`${s.hull}`,x+44*k,y+pad*.56,23*k,hp<.33?'#ffa079':snow,'left',num,700);
    text('击落 '+String(s.kills).padStart(2,'0'),x+a,y+pad*.56,13*k,'#edf7ff','right');
    g.save();g.translate(x,y+pad+8*k);g.transform(1,0,-.28,1,0,0);
    for(let i=0;i<10;i++){const b=a*.1;box(i*b,0,b-2,7*k,'#071526cc');box(i*b,0,(b-2)*sat(hp*10-i),7*k,hp<.33?'#ff5834':'#74f4fb');}
    g.restore();
    text(String(s.score).padStart(6,'0'),x,y+51*k,22*k,snow,'left',num,700);
    if(s.combo>1&&s.chainTime>0)text(`${s.combo} 连击`,x+98*k,y+50*k,14*k,gold,'left');
    if(!phone)text(`火力 L${s.weapon||1}`,x,y+78*k,12*k,'#ffc875','left',num,700);
    const b=s.enemies.find(e=>e.boss);
    const tx=phone?x:w/2,ty=phone?y+83*k:y+13*k;
    const align=phone?'left':'center';
    if(b){
      const width=phone?w*.74:w*.29;
      const f=b.hp/b.max;
      text(`${b.name||'深海王冠'}　${Math.ceil(100*f)}%`,w/2,ty,15*k);
      box(w/2-width/2,ty+14*k,width,6*k,'#0414269c');box(w/2-width/2,ty+14*k,width*f,6*k,'#ff512c');
    }else if(!phone||s.intro<=0){
      text('0'+(s.stage+1)+'  /  '+unit.name,tx,ty,16*k,snow,align);
      if(s.wave>0&&s.stage<4)text(`第 ${s.wave} / ${unit.waves.length} 波`,tx,ty+24*k,12*k,'#e8faff',align);
    }
    if(s.intro>0){
      const fade=sat((2.95-s.intro)*3.5)*sat(s.intro*1.65);
      g.save();g.globalAlpha=fade;
      const cy=h*(phone?.307:.286);
      text('第 '+['一','二','三','四','五'][s.stage]+' 空 域',w*.5,cy-32*k,13*k,cx);
      text(unit.name,w*.5,cy+2*k,34*k,snow,'center',ui,900);
      text(unit.mission,w*.5,cy+38*k,15*k);g.restore();
    }
    if(s.messageTime>0&&s.intro<=0){
      g.save();g.globalAlpha=sat(s.messageTime*3.4);text(s.message,w/2,h*(phone?.33:.22),16*k,gold);g.restore();
    }
    if(s.state!=='combat')return;
    let hint='';
    if(s.time<7)hint=touch?'拖动战机，自动开火':'移动鼠标或按方向键，自动开火';
    else if(s.time<12)hint='躲开红圈，接住绿色补给';
    else if(s.energy>=100)hint=touch?'点击「脉冲」清除来袭炮火':'脉冲就绪　·　按 E 清屏';
    else if(s.hull<=32)hint='机体受损　·　寻找绿色补给';
    if(hint){
      const left=phone&&s.time>=7;
      const cy=phone?h*.795:h*.905;
      text(hint,w*.5,cy,(left?13.8:15)*k,s.energy>=100?gold:snow);
    }
    if(s.roll>0){circle(v.center.x,v.center.y,(39+32*(1-s.roll/ROLL_TIME))*k,'#80eaff99',2.4*k);}
    if(!phone&&!small){const baseline=h*.922;text(`${Math.round(756+s.stage*56+Math.abs(s.dx)*82+s.roll*266)}`,x,baseline,25*k,snow,'left',num);text('KM/H',x+50*k,baseline+2*k,11*k,'#b7e3f5','left',num);line(x,baseline-20*k,x+86*k,baseline-20*k,'#b6edfd94',1);}
    if(phone){text('VF - 07',x,h*.903,14*k,snow,'left',num);text(`自动开火　·　火力 L${s.weapon||1}`,x,h*.903+19*k,12*k,cx,'left');}
  }
  function paint({s,view,t,dt,touch,reduced},v,events){
    g.clearRect(0,0,w,h);
    if(view==='fleet')return;
    const title=view==='menu'||view==='info';
    wakes(v,t,s,dt,title,reduced);if(title)return;
    receive(events,s,v);
    adversaries(s,v,t);danger(s,v,t);showEffects(v,dt);
    if(s.flare>.025){const r=g.createRadialGradient(w*.5,h*.5,h*.22,w*.5,h*.5,Math.max(w,h)*.6);r.addColorStop(0,'#ae000000');r.addColorStop(1,`rgba(255,49,5,${s.flare*.65})`);box(0,0,w,h,r);}
    if(s.blast>.045){
      g.save();const a=1-s.blast;g.globalAlpha=s.blast;const r=1.1*Math.max(w,h)*a;
      circle(v.center.x,v.center.y,r,'#82faff',4*scale);circle(v.center.x,v.center.y,r*.83,'#d2f7ff',2*scale);glow(v.center.x,v.center.y,'64,234,255',r,.51);g.restore();
    }
    if(pulse>.01){box(0,0,w,h,`rgba(255,232,191,${pulse*(reduced?.13:.55)})`);pulse*=Math.exp(-dt*5.6);}
    if(takeoff>.01){glow(w/2,h*.4,'165,227,255',w*.9,.45*takeoff);takeoff*=Math.exp(-dt*5);}
    if(s.state==='combat')strip(s,v,t,touch);
  }
  return {paint,resize,reset};
}
