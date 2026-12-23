import * as T from 'three';
import sea from '../assets/sea.webp';
import rock from '../assets/basalt.webp';
import cloud from '../assets/tempest.webp';

export const TAU=Math.PI*2, sat=x=>Math.max(0,Math.min(1,x)), mix=(a,b,x)=>a+(b-a)*x;
export function random(seed) {
  return ()=>{seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296};
}
export const V=(x,y,z)=>new T.Vector3(x,y,z);

// A small HDR environment for the metal hulls. Reflectors above/below the water line
// deliberately differ in both hue and exposure, so a roll visibly catches the sky.
function studio(){
  const w=256,h=128,data=new Float32Array(w*h*4);
  for(let i=0;i<w*h;i++){
    const a=TAU*((i%w)/w-.5),e=(Math.floor(i/w)/h-.5)*Math.PI;
    const x=Math.cos(a)*Math.cos(e),y=Math.sin(e),z=Math.sin(a)*Math.cos(e);
    const low=Math.exp(-(((y-.08)*13)**2));
    const key=9*Math.max(0,.46*x+.31*y-.831*z)**98;
    const rim=1.3*Math.max(0,-.45*x+.53*y+.718*z)**50;
    const silk=.55*Math.sin(x*13+z*3)**2*Math.cos(10*z+4*y)**2*sat(y*4);
    const base=y>0?[.14,.31,.58]:[.024,.065,.105];
    data.set([base[0]+key+silk+low*.8+rim*.62,base[1]+key*.69+silk+low*.7+rim*.82,base[2]+key*.36+silk+low*.62+rim,1],4*i);
  }
  const map=new T.DataTexture(data,w,h,T.RGBAFormat,T.FloatType);
  map.mapping=T.EquirectangularReflectionMapping;map.needsUpdate=true;return map;
}

// Camera-relative ocean. Intersection with the sea plane keeps the horizon stable
// over different aspect ratios; spatial mip levels tame high-frequency speculars.
const air=`
uniform float uNight, uClock, uTrip, uFlash, uStage;
const vec3 sun = vec3(.42944,.21335,-.8775);
vec3 stageSun(){
  if(uStage<.5)return normalize(sun);
  if(uStage<1.5)return normalize(vec3(-.52,.29,-.80));
  if(uStage<2.5)return normalize(vec3(-.27,.075,-.96));
  if(uStage<3.5)return normalize(vec3(.62,.135,-.77));
  return normalize(vec3(-.30,.10,-.95));
}
vec3 cloudsTint(vec3 c){
  float l=dot(c,vec3(.249,.615,.136));
  vec3 dusk=vec3(.095,.134,.267)*l+vec3(.88,.34,.205)*pow(max(l,0.),4.)+vec3(.025,.043,.095);
  if(uStage<.5)return mix(c,dusk,uNight)+vec3(.62,.79,1.)*uFlash*(.15+l);
  vec3 result=mix(c,dusk,uNight);
  vec3 storm=vec3(.39,.48,.56)*l+vec3(.12,.19,.26);
  vec3 aurora=vec3(.014,.045,.135)+c*vec3(.18,.31,.58);
  vec3 gold=vec3(.105,.043,.016)+c*vec3(1.06,.68,.37);
  vec3 crown=vec3(.018,.008,.035)+c*vec3(.48,.20,.29);
  vec3 staged=uStage<1.5?storm:uStage<2.5?aurora:uStage<3.5?gold:crown;
  result=mix(result,staged,uStage<1.5?.76:.94);
  return result+vec3(.62,.79,1.)*uFlash*(.15+l);
}
vec3 haze(vec3 d){
  vec3 beam=uStage<.5?sun:stageSun();
  float g=exp(-2.85*dot(d-beam,d-beam));
  if(uStage<.5)return cloudsTint(mix(vec3(.517,.702,.799),vec3(1.05,.718,.433),g));
  vec3 sky=vec3(.105,.15,.22);
  if(uStage<1.5)sky=mix(vec3(.105,.15,.22),vec3(.42,.50,.56),g*.34);
  else if(uStage<2.5)sky=vec3(.012,.031,.095)+vec3(.06,.15,.28)*g;
  else if(uStage<3.5)sky=vec3(.27,.125,.052);
  else sky=vec3(.028,.009,.035);
  return cloudsTint(mix(sky,vec3(1.05,.718,.433),g));
}
`;
const background=`
uniform sampler2D uSky,uSea;
varying vec3 ray;
${air}
float grain(vec2 co){return fract(52.982*fract(dot(co,vec2(.06711056,.00583715))))-.5;}
void main(){
  vec3 d=normalize(ray);
  float a=atan(d.x,-d.z),e=asin(d.y);
  vec3 col=vec3(0.);
  vec3 beam=uStage<.5?normalize(sun):stageSun();
  float dist=distance(d,beam);
  if(d.y>-.012){
    vec2 uv=vec2(.5+a/2.8,(e+.25)/1.4);
    uv.x+=uStage<.5?.003*sin(uClock*.029)+.002*uNight:.0015*sin(uClock*.023)*(1.-step(1.5,uStage));
    vec3 c=texture2D(uSky,uv).rgb;
    if(uStage<.5){
      c+=vec3(.23,.135,.055)*exp(-dist*6.);
      c+=vec3(.47,.36,.18)*exp(-dist*34.)+vec3(1.,.87,.52)*(1.-smoothstep(.021,.022,dist));
      float shaft=atan(d.x-beam.x,beam.y-d.y);
      c+=vec3(.104,.076,.032)*pow(max(0.,cos(shaft*13.+1.)*.32+.63+.19*sin(shaft*33.)),3.)*(1.-smoothstep(.05,.42,dist))*smoothstep(.01,.14,beam.y-d.y);
    }else if(uStage<1.5){
      c=mix(c,vec3(.105,.18,.25),.68);
      float rainHash=fract(sin(floor(gl_FragCoord.x*.31)*127.1+floor(gl_FragCoord.y*.13-uClock*118.)*311.7)*43758.5453);
      float rain=1.-smoothstep(.04,.38,abs(fract((gl_FragCoord.y-uClock*184.)*.061+rainHash)-.5));
      c+=vec3(.31,.49,.62)*rain*.30+vec3(.21,.36,.47)*exp(-dist*3.)*.12;
    }else if(uStage<2.5){
      c=vec3(.009,.023,.077)+c*vec3(.11,.19,.34);
      float arch=.31+.13*sin(a*2.15+uClock*.11)+.045*sin(a*5.1-uClock*.08);
      float fold=sin(a*7.1+e*25.+uClock*.38)*.5+.5;
      float veil=exp(-abs(e-arch)*16.)*(.32+.68*fold)*smoothstep(-.18,.04,e);
      float upper=exp(-abs(e-arch-.12)*20.)*(.27+.73*(1.-fold));
      c+=vec3(.025,.76,.72)*veil*.64+vec3(.52,.09,.91)*upper*.56;
      vec2 starCell=floor(vec2(a*101.,e*137.));
      float starHash=fract(sin(dot(starCell,vec2(127.1,311.7)))*43758.5453);
      float stars=step(.989,starHash)*smoothstep(.11,.42,e);
      c+=vec3(.43,.70,1.)*stars*(.56+.44*sin(uClock*1.7+starHash*28.));
    }else if(uStage<3.5){
      c=mix(c,vec3(.39,.155,.048),.43);
      c+=vec3(1.,.36,.085)*exp(-dist*5.)*.28+vec3(.78,.29,.07)*exp(-dist*20.)*.47;
      c+=vec3(1.,.72,.38)*(1.-smoothstep(.014,.018,dist))*.82;
    }else{
      c=vec3(.012,.006,.024)+c*vec3(.13,.065,.16);
      float horizon=exp(-abs(e+.027)*5.5);
      c+=vec3(.34,.012,.042)*horizon*.43;
      vec2 starCell=floor(vec2(a*123.,e*163.));
      float starHash=fract(sin(dot(starCell,vec2(269.5,183.3)))*43758.5453);
      float stars=step(.987,starHash)*smoothstep(.035,.24,e);
      c+=vec3(1.,.22,.17)*stars*(.54+.46*sin(uClock*1.43+starHash*34.));
    }
    col=cloudsTint(c);
  }
  if(d.y<-.001){
    float t=-cameraPosition.y/d.y;
    vec2 p=cameraPosition.xz+d.xz*t-vec2(0.,mod(uTrip,6144.));
    vec2 flow=vec2(.52,-.95)*uClock;
    vec3 w=texture2D(uSea,(p+flow)*(.015625)).rgb-.5;
    vec3 r=texture2D(uSea,(p.yx-flow*.79)/vec2(32.,64.)).rgb-.5;
    vec3 b=texture2D(uSea,(p+flow*.6)/vec2(256.,128.)).rgb-.5;
    vec3 c=texture2D(uSea,(p.yx-flow*.48)/vec2(8.,16.)).rgb-.5;
    vec2 n=(w.xy*.38+r.yx*.22+b.xy*.54+c.yx*.16);
    vec3 N=normalize(vec3(n.x,1.,n.y));
    vec3 v=reflect(d,N);
    float fres=.014+.96*pow(1.-clamp(dot(-d,N),0.,1.),4.1);
    vec3 water,reflection;
    if(uStage<.5){
      float warm=exp(-4.8*pow(abs(a-.455),1.7));
      water=mix(vec3(.013,.105,.157),vec3(.064,.394,.462),clamp((b.z*.75+w.z*.36+.42)+.57*n.y,0.,1.));
      vec3 tint=mix(vec3(.39,.654,.81),vec3(1.04,.63,.31),warm);
      reflection=mix(tint,vec3(.023,.14,.255),smoothstep(.03,.59,v.y));
      water=mix(water,reflection,fres);
      float l=max(0.,dot(v,beam));
      float glitter=pow(l,38.)*.24+pow(l,420.)*.91+pow(l,3100.)*3.5;
      water+=glitter*vec3(1.45,.85,.38);
      float foam=smoothstep(.36,.58,b.z+w.z*.63+r.z*.33+.23*c.z);
      water=mix(water,vec3(.8,.89,.92),foam*.7);
    }else{
      if(uStage<1.5){
        water=mix(vec3(.012,.045,.069),vec3(.048,.16,.20),clamp(.27+b.z*.20+w.z*.16+n.y*.14,0.,1.));
        reflection=mix(vec3(.15,.29,.37),vec3(.045,.11,.15),smoothstep(.02,.57,v.y));
      }else if(uStage<2.5){
        water=mix(vec3(.005,.024,.061),vec3(.012,.10,.19),clamp(.24+b.z*.24+w.z*.15+n.y*.13,0.,1.));
        float auroraReflection=exp(-abs(v.y-.16)*7.5)*(.48+.52*sin(a*4.5+uClock*.35));
        reflection=vec3(.035,.18,.42)+vec3(.025,.62,.55)*auroraReflection*.53+vec3(.40,.035,.68)*auroraReflection*.24;
      }else if(uStage<3.5){
        water=mix(vec3(.045,.018,.017),vec3(.20,.065,.025),clamp(.30+b.z*.28+w.z*.16+n.y*.14,0.,1.));
        float goldPath=exp(-5.3*pow(abs(a-.425),1.45));
        reflection=vec3(.13,.045,.022)+vec3(1.,.40,.10)*goldPath*.72;
      }else{
        water=mix(vec3(.008,.009,.027),vec3(.038,.017,.050),clamp(.32+b.z*.18+w.z*.11+n.y*.1,0.,1.));
        reflection=vec3(.052,.012,.044)+vec3(.52,.018,.035)*exp(-abs(a-.37)*4.4)*.45;
      }
      reflection=mix(reflection,water,smoothstep(.16,.76,v.y));
      water=mix(water,reflection,fres);
      float stageGlitter=pow(max(0.,dot(v,beam)),uStage>3.5?110.:36.);
      if(uStage<1.5)stageGlitter*=.12;
      water+=stageGlitter*(uStage>3.5?vec3(1.35,.035,.022):uStage>2.5?vec3(1.65,.67,.16):vec3(.16,.69,.91));
      float stormFoam=smoothstep(.50,.75,b.z+w.z*.66+r.z*.38+c.z*.26);
      if(uStage<1.5)water=mix(water,vec3(.40,.55,.61),stormFoam*.22);
    }
    water=cloudsTint(water);
    water=mix(water,haze(d),smoothstep(160.,2800.,t)*.92);
    col=d.y>-.012?mix(col,water,smoothstep(.001,.012,-d.y)):water;
  }
  gl_FragColor=vec4(col+grain(gl_FragCoord.xy)*.008,1.);
}`;
const cliffShader=`
${air}
uniform sampler2D uRock;
varying vec3 pos, local, norm;
varying float fissure;
void main(){
  vec3 dir=pos-cameraPosition;
  float depth=length(dir); dir/=depth;
  vec3 n=normalize(norm);
  vec2 uv=vec2(local.x+local.z*.65,local.y*.79+local.x*.13);
  vec3 r=texture2D(uRock,uv*.038).rgb;
  vec3 k=texture2D(uRock,uv.yx*.089).rgb;
  float detail=.64*r.g+.36*k.r; n=normalize(n+.57*(r-.5)+.23*(k-.5));
  float diffuse=max(0.,dot(n,sun));
  vec3 basalt=vec3(.13,.175,.209)*(.27+detail*1.05+.42*fissure);
  vec3 surface=mix(basalt,vec3(.19,.225,.195)*(.68+detail),smoothstep(.5,.86,n.y-.25*r.b));
  surface+=vec3(.37,.254,.15)*diffuse*(.15+.97*detail)*(.65+.4*fissure);
  if(uStage>.5){
    vec3 undertow=vec3(.035,.105,.20)*(detail+.35);
    vec3 fjord=vec3(.045,.085,.20)*(detail+.28);
    vec3 ember=vec3(.25,.073,.022)*(detail+.25);
    vec3 citadel=vec3(.12,.026,.067)*(detail+.27);
    if(uStage<1.5)surface=mix(undertow,vec3(.25,.36,.40),diffuse*.40+fissure*.12);
    else if(uStage<2.5)surface=mix(fjord,vec3(.19,.27,.43),diffuse*.57+fissure*.14)+vec3(.025,.12,.34)*pow(max(n.y,0.),7.);
    else if(uStage<3.5)surface=mix(ember,vec3(.56,.24,.075),diffuse*.76+fissure*.18);
    else surface=mix(citadel,vec3(.35,.055,.12),diffuse*.48+fissure*.11);
  }
  surface*=.74+.38*k.g;
  surface=mix(surface,vec3(.43,.62,.67)+.38*detail,1.-smoothstep(.1,1.5+r.r*2.5,pos.y));
  surface=cloudsTint(surface);
  float f=1.-exp(-max(0.,depth-56.)*.00225);
  float mist=(1.-smoothstep(0.,50.,pos.y))*.16;
  gl_FragColor=vec4(mix(surface,haze(dir),clamp(f+mist,0.,1.)),1.);
}`;

function archipelago(scene,shared){
  const rng=random(16432), P=[], A=[], I=[];
  // Radially sampled stacks; three superposed ridges over broken basalt columns.
  function stack(x,z,rx,rz,h,cols,rows){
    const phase=rng()*7, tilt=(rng()-.5)*.58, shear=rng()*.54-.27;
    const base=P.length/3;
    for (let i=0;i<cols;i++){
      const a=i/cols*TAU,s=Math.sin(a),c=Math.cos(a),slot=rng();
      const terrace=.77+.18*Math.sin(3*a+phase)+.083*Math.cos(8*a-phase*2)+.055*Math.sin(a*13);
      const face=1+.15*Math.cos(4*a+phase)+.11*Math.sin(9*a)+.079*slot;
      for(let j=0;j<=rows;j++){
        const u=j/rows, r=Math.pow(1-u,.84);
        const width=r*face*(.92+.18*rng()+.08*Math.sin(8*u+phase+a*4));
        const life=(1-r)**.56;
        const y=-3+h*life*(.82+(terrace-.71)*r+.18*life+.066*rng());
        const xx=x+rx*(c*width+tilt*life);P.push(Math.sign(x)*Math.max(51,Math.sign(x)*xx),y,z+rz*(s*width+shear*life)); A.push(slot*.8+rng()*.2);
        if(j===0) continue;
        let v=base+i*(rows+1)+j,b=base+((i+1)%cols)*(rows+1)+j;
        I.push(v-1,v,b-1,v,b,b-1);
      }
    }
  }
  for(let j=0;j<2;j++)for(let i=0;i<27;i++){
    const large=i%4===0;
    let z=-i*69+rng()*50,x=(j?1:-1)*(large?250+rng()*180:126+rng()*151),radius=large?100+rng()*112:35+rng()*70;
    if(Math.abs(x)-radius<48)x=Math.sign(x)*(radius+62);
    stack(x,z,radius,radius*(.68+rng()*.8),radius*(.39+rng()*.79),large?41:23,large?13:9);
    for(let k=0;k<3;k++)stack(x+radius*(.7-rng()*1.4),z+(rng()-.5)*radius*1.6,radius*.46,radius*.5,radius*(.16+rng()*.46),12,6);
  }
  
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(P,3));geo.setAttribute('cavity',new T.Float32BufferAttribute(A,1));geo.setIndex(I);geo.computeVertexNormals();
  const mat=new T.ShaderMaterial({uniforms:shared,vertexShader:`attribute float cavity; varying vec3 pos,local,norm;varying float fissure; void main(){local=position;pos=(modelMatrix*vec4(position,1.)).xyz;norm=normal;fissure=cavity;gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);}`,fragmentShader:cliffShader});
  const islands=new T.Mesh(geo,mat), second=islands.clone();scene.add(islands,second);
  return (travel,menu,stage=0)=>{const t=travel%1863;islands.visible=menu||stage===0;second.visible=!menu&&stage===0&&t>140;islands.position.z=menu?-260:t;islands.scale.set(menu?1.63:1,menu?.91:1,1);second.position.z=t-1863;};
}

// The tidal condenser array. Batch all the truss details, service platforms,
// half-submerged pylons and the broken halo into a single indexed draw.
function structures(scene,shared){
  const P=[],C=[],N=[],I=[],rnd=random(2093),box=new T.BoxGeometry(),dummy=new T.Object3D();
  const white=0xb3ada3,red=0xd83f21,grey=0x41505d,black=0x202f3d,dark=0x28303d;
  function beam(x,y,z,w,h,d,col,tilt=0,turn=0,lit=0){
    dummy.position.set(x,y,z);dummy.rotation.set(0,turn,tilt,'YXZ');dummy.scale.set(w,h,d);dummy.updateMatrix();
    const off=P.length/3, v=V(), brightness=.75+.28*rnd();
    const color=new T.Color(col).convertLinearToSRGB().multiplyScalar(brightness);
    for (let j=0;j<24;j++){
      v.fromBufferAttribute(box.attributes.position,j).applyMatrix4(dummy.matrix);P.push(v.x,v.y,v.z);
      v.fromBufferAttribute(box.attributes.normal,j).applyQuaternion(dummy.quaternion);N.push(v.x,v.y,v.z);C.push(color.r,color.g,color.b,lit);
    }
    for(const index of box.index.array)I.push(index+off);
  }
  function tower(x,z,h,w){
    beam(x,h*.37,z,w,.78*h,w,grey);
    beam(x,h*.17,z,w*1.4,h*.36,w*1.47,black);
    for(let j=0;j<7;j++){
      const y=h*(.32+j*.064);
      beam(x,y,z,w*1.09,h*.029,w*1.09,j===4?red:black);
      beam(x,y,z+w*.55,w*.62,h*.009,.24,0xff934a,0,0,j%2*.9);
    }
    for(const sign of [-1,1]){
      beam(x+w*.41*sign,h*.52,z+w*.47,w*.18,h*.63,w*.18,white);
      beam(x+w*.41*sign,h*.69,z+w*.48,w*.21,h*.096,w*.19,red);
    }
    beam(x,.81*h,z,w*1.56,h*.086,w*1.4,black);
    beam(x,.824*h,z,w*1.61,h*.008,w*1.45,white);
    beam(x,.86*h,z,w*.93,h*.049,w*.74,grey);
    for(let j=0;j<5;j++){
      const height=h*(j?.046+.18*rnd():.32),x1=x+w*(rnd()-.5);
      beam(x1,.88*h+height/2,z,w*.04,height,w*.04,grey);
      beam(x1,.88*h+height,z,w*.055,h*.013,w*.055,0xff3c1b,0,0,1.5);
    }
  }
  function ring(x,y,z,r,rotation){
    const steps=102, width=TAU*r/steps, depth=r*.108;
    const c=Math.cos(rotation),s=Math.sin(rotation);
    for(let i=0;i<steps;i++){
      const a=i/steps*TAU;
      if(y+r*Math.sin(a)<-20)continue;
      function part(da,dr,dz,w,h,d,col,lit=0){
        const t=a+da/steps*TAU,tx=(r+dr)*Math.cos(t);
        beam(x+tx*c+dz*s,y+Math.sin(t)*(r+dr),z-tx*s+dz*c,h,w,d,col,t,rotation,lit);
      }
      part(0,0,0,width*1.02,r*.079,depth,black);
      part(0,0,depth*.47,width*.976,r*.052,depth*.2,i%16<2?red:i%5?grey:white);
      part(0,r*.04,0,width*.94,r*.014,depth*.82,i%8<2?red:white);
      part(0,-r*.049,0,width*.97,r*.012,depth*.42,0x72e8ff,1.12);
      if(i%4===0){part(.5,.01*r,0,width*.24,r*.115,depth*1.27,dark); part(.5,.07*r,0,width*.24,r*.005,depth*.32,0xff6437,1.5);}
      if(i%13===0)part(.63,-r*.016,depth*.51,width*1.4,r*.021,depth*.5,black);
      if(i%2)part(0,.02*r,depth*.56,width*.51,r*.006,depth*.07,0xff9262,.78);
    }
  }
  ring(-285,48,-803,235,-.44); ring(217,21,-1525,195,.44);
  for(let i=0;i<14;i++){
    const x=(i%2?1:-1)*(67+rnd()*44),z=-115-i*128;
    tower(x,z,55+rnd()*84,8+rnd()*10);
    if(i%3===0)tower(x*.92,z-22,47+rnd()*39,7);
  }
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(P,3));geo.setAttribute('normal',new T.Float32BufferAttribute(N,3));geo.setAttribute('finish',new T.Float32BufferAttribute(C,4));geo.setIndex(I);
  const mat=new T.ShaderMaterial({uniforms:shared,vertexShader:`attribute vec4 finish;varying vec4 paint;varying vec3 norm,pos;
  void main(){paint=finish;pos=(modelMatrix*vec4(position,1.)).xyz;norm=normal;gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);}`,
  fragmentShader:`${air}
  varying vec4 paint;varying vec3 norm,pos;
  void main(){vec3 view=pos-cameraPosition;float depth=length(view);vec3 d=normalize(view);
    float sunlit=max(0.,dot(sun,norm));
    vec3 base=paint.rgb*(vec3(.34,.46,.58)+vec3(.29,.36,.46)*max(0.,norm.y)+sunlit*vec3(.58,.39,.28));
    vec3 fg=cloudsTint(base)+paint.a*paint.rgb;
    float fog=1.-exp(-.00136*max(depth-46.,0.));
    gl_FragColor=vec4(mix(fg,haze(d),fog)+vec3(.033,.021,.015)*paint.a,1.);}`});
  const gate=new T.Mesh(geo,mat),next=gate.clone();scene.add(gate,next);box.dispose();
  return (trip,menu,stage=0)=>{gate.visible=menu||stage===0;next.visible=!menu&&stage===0&&trip%1863>100;gate.position.z=trip%1863;next.position.z=gate.position.z-1863;gate.position.x=0;gate.position.z=menu?-351:gate.position.z;gate.scale.set(menu?1.3:1,menu?1.37:1,1);};
}

function chapterLandmarks(scene,shared){
  const chapters=[];
  const palettes=[
    {rock:0x193a51,steel:0x344b5c,bright:0x9ac8dc,glow:0xc1efff},
    {rock:0x182b57,steel:0x30367c,bright:0x6677cc,glow:0x62f9ef},
    {rock:0x3b2116,steel:0x57321c,bright:0xd37a32,glow:0xffc25b},
    {rock:0x241322,steel:0x301827,bright:0x774052,glow:0xff354f}
  ];
  const unit=new T.BoxGeometry(1,1,1),dummy=new T.Object3D();
  for(let stage=1;stage<=4;stage++){
    const P=[],C=[],I=[],q=random(62581+stage*971),col=palettes[stage-1];
    function block(x,y,z,w,h,d,color,glow=0,rz=0,ry=0){
      dummy.position.set(x,y,z);dummy.rotation.set(0,ry,rz,'YXZ');dummy.scale.set(w,h,d);dummy.updateMatrix();
      const off=P.length/3,v=V(),paint=new T.Color(color).convertLinearToSRGB();
      for(let j=0;j<unit.attributes.position.count;j++){v.fromBufferAttribute(unit.attributes.position,j).applyMatrix4(dummy.matrix);P.push(v.x,v.y,v.z);C.push(paint.r,paint.g,paint.b,glow);}
      for(const idx of unit.index.array)I.push(off+idx);
    }
    // Closed, faceted cones read as real basalt outcrops instead of paper-thin fans.
    function rock(x,z,rx,rz,h,n=10){
      const cc=new T.Color(col.rock).convertLinearToSRGB(),rings=[];
      for(let iy=0;iy<3;iy++){
        const up=iy/2, ring=[];
        for(let j=0;j<n;j++){
          const a=TAU*j/n, jitter=.78+.34*q(), taper=1.-up*.48;
          ring.push(P.length/3);
          P.push(x+Math.cos(a)*rx*jitter*taper, h*up*.78, z+Math.sin(a)*rz*jitter*taper);
          C.push(cc.r,cc.g,cc.b,.06);
        }
        rings.push(ring);
      }
      const bottom=P.length/3;P.push(x,0,z);C.push(cc.r,cc.g,cc.b,.06);
      const tip=P.length/3;P.push(x+(q()-.5)*rx*.42,h,z+(q()-.5)*rz*.42);C.push(cc.r,cc.g,cc.b,.06);
      for(let j=0;j<n;j++){
        const next=(j+1)%n;
        I.push(bottom,rings[0][next],rings[0][j]);
        for(let iy=0;iy<2;iy++){
          const a=rings[iy][j],b=rings[iy][next],c=rings[iy+1][j],d=rings[iy+1][next];
          I.push(a,b,c,b,d,c);
        }
        I.push(rings[2][j],rings[2][next],tip);
      }
    }
    function lightStrip(sign,x,y,z,w,d,color=col.glow,glow=.72){
      // All chapter props leave a generous open flight lane around x=0.
      block(sign*Math.max(118,Math.abs(x)),y,z,w,d,2.1,color,glow);
    }
    if(stage===1){
      // Storm corridor: broken, staggered relay masts on the shoulders; no roof over the lane.
      for(let j=0;j<18;j++){
        const sign=j%2?1:-1,x=sign*(166+q()*128),z=-100-Math.floor(j/2)*142,h=42+q()*103;
        rock(x,z,32+q()*36,50+q()*42,h,9);
        block(x,47+h*.48,z,5.5,h*.72,7,col.steel,.025);
        block(x+sign*15,50+h*.72,z,34,2.2,12,col.bright,.11,sign*.04);
        if(j%3===0){
          block(x+sign*17,71+h*.71,z-4,3.1,32,3.1,col.glow,.58);
          lightStrip(sign,x+sign*26,109+h*.37,z,24,4,col.glow,.76);
        }
      }
      for(let j=0;j<6;j++){
        const sign=j%2?1:-1,x=sign*(148+q()*58),z=-176-j*302,h=74+q()*54;
        block(x,56+h*.46,z,8,h*.82,8,col.steel,.035,sign*.04);
        block(x+sign*16,68+h*.57,z-3,4,h*.70,4,col.bright,.16,sign*.11);
        lightStrip(sign,x+sign*18,106+h*.52,z,31,3,col.glow,.87);
      }
    }else if(stage===2){
      // Aurora rift: side crystals and small drifting bells keep the center open for the boss.
      for(let j=0;j<20;j++){
        const sign=j%2?1:-1,x=sign*(148+q()*154),z=-95-Math.floor(j/2)*137,h=53+q()*144;
        rock(x,z,23+q()*34,33+q()*45,h,8);
        block(x,45+h*.57,z,2.4,h*.81,2.4,col.bright,.19,sign*.13);
        if(j%2===0)block(x+sign*5,37+h*.45,z-3,1.5,h*.66,1.5,col.glow,.67,-sign*.12);
      }
      for(let j=0;j<8;j++){
        const sign=j%2?1:-1,x=sign*(132+q()*156),z=-155-j*194,y=91+q()*50,r=8+q()*6,h=15+q()*15;
        const bellBase=P.length/3,steps=10,rings=4,bc=new T.Color(col.glow).convertLinearToSRGB();
        for(let iy=0;iy<=rings;iy++)for(let ix=0;ix<=steps;ix++){
          const a=ix/steps*TAU,up=iy/rings,rad=r*Math.sin(up*Math.PI*.5),yy=y+h*(1-up);
          P.push(x+Math.cos(a)*rad,yy,z+Math.sin(a)*rad);C.push(bc.r,bc.g,bc.b,.28+up*.42);
          if(iy<rings&&ix<steps){const v=bellBase+iy*(steps+1)+ix;I.push(v,v+steps+1,v+1,v+1,v+steps+1,v+steps+2);}
        }
        for(let k=0;k<3;k++){
          const a=(k+1)*TAU/3+q()*.35,tx=x+Math.cos(a)*r*.59,tz=z+Math.sin(a)*r*.59,th=h*(.72+q()*.48);
          block(tx,y-th*.46,tz,1.05,th,.85,k%2?col.bright:col.glow,.39+q()*.27,.08*Math.sin(a));
        }
        block(x,y+h*.94,z,r*.36,2.0,r*.36,col.glow,.93);
      }
      for(let j=0;j<6;j++){
        const sign=j%2?1:-1,x=sign*(162+q()*54),z=-245-j*294,h=76+q()*42;
        block(x,53+h*.42,z,7,h*.72,8,col.steel,.04,sign*.09);
        for(let k=0;k<3;k++)block(x+sign*(12+k*7),65+h*.58,z-2,2.1,22+k*9,2.1,col.glow,.58+k*.10,sign*.06);
      }
    }else if(stage===3){
      // Molten defense: paired extraction decks sit on each shoulder, linked only within themselves.
      for(let j=0;j<16;j++){
        const sign=j%2?1:-1,x=sign*(166+q()*144),z=-110-Math.floor(j/2)*150,h=50+q()*104;
        rock(x,z,29+q()*34,44+q()*43,h,9);
        block(x,48+h*.48,z,10,h*.68,14,col.steel,.025);
        block(x+sign*15,45+h*.73,z-4,38,4,17,col.bright,.10,sign*.045);
        for(let k=0;k<3;k++)block(x+sign*(20+k*10),72+h*.76,z-5,1.5,18+k*5,1.8,col.glow,.68,sign*.10);
      }
      for(let j=0;j<6;j++){
        const z=-132-j*286;
        for(const sign of [-1,1]){
          const x=sign*(158+(j%2)*14+q()*9),h=54+q()*58;
          rock(x,z,26+q()*17,31+q()*20,h,8);
          block(x,31,z,58,5.5,34,col.rock,.04);
          block(x+sign*4,38,z-2,50,3.2,19,col.steel,.08);
          block(x-sign*17,61+h*.34,z+4,5,h*.78,7,col.steel,.06,-sign*.08);
          block(x+sign*18,66+h*.36,z-4,5,h*.88,7,col.bright,.11,sign*.07);
          block(x+sign*23,79+h*.56,z+11,44,3.4,5,col.bright,.13,sign*.045);
          block(x+sign*4,79+h*.55,z-1,10,45,11,col.rock,.05);
          block(x+sign*11,105+h*.42,z-2,3.2,21,3.2,col.glow,.82);
          for(let k=0;k<3;k++)lightStrip(sign,x+sign*(10+k*12),73+h*.77,z+14,5,2.1,col.glow,.78);
        }
      }
    }else{
      // Deep-sea crown: two split carrier shoulders and outward fins, never a central hull wall.
      for(let j=0;j<16;j++){
        const sign=j%2?1:-1,x=sign*(180+q()*176),z=-120-Math.floor(j/2)*166,h=45+q()*112;
        rock(x,z,32+q()*38,51+q()*42,h,9);
        block(x,43+h*.59,z,6,h*.82,7,col.steel,.025);
        if(j%4===0)block(x+sign*8,52+h*.68,z,28,2,7,col.bright,.44);
      }
      for(let j=0;j<4;j++){
        const z=-460-j*386;
        for(const sign of [-1,1]){
          const x=sign*(178+(j%2)*18),h=20+(j%3)*5;
          block(x,61,z,78,20,106,col.rock,.035);
          block(x+sign*5,74,z-12,65,11,82,col.steel,.065);
          block(x+sign*10,84,z+2,50,4.5,58,col.bright,.12);
          block(x+sign*12,90,z+8,42,3,46,col.glow,.22);
          for(let k=0;k<4;k++){
            const sx=sign*(145+k*19),sy=86+k*8+h;
            block(sx,sy,z-22-k*5,5,34+k*8,6,col.glow,.66,sign*(.10+k*.035));
          }
          for(let k=-2;k<=2;k++){
            const sx=x+sign*k*12;
            block(sx,88,z+32,2.2,2.4,2.2,col.glow,1.02);
          }
        }
      }
    }
    const count=P.length/3,positions=P.slice(),colors=C.concat(C),indices=I.concat(I.map(idx=>idx+count));
    for(let i=0;i<count;i++)positions.push(P[i*3],P[i*3+1],P[i*3+2]-1863);
    const geometry=new T.BufferGeometry();geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));geometry.setAttribute('finish',new T.Float32BufferAttribute(colors,4));geometry.setIndex(indices);geometry.computeVertexNormals();
    const material=new T.ShaderMaterial({uniforms:shared,vertexShader:`attribute vec4 finish;varying vec4 paint;varying vec3 pos,norm;void main(){paint=finish;pos=(modelMatrix*vec4(position,1.)).xyz;norm=normalize((modelMatrix*vec4(normal,0.)).xyz);gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);}`,
      fragmentShader:`${air}
varying vec4 paint;varying vec3 pos,norm;
void main(){vec3 ray=pos-cameraPosition;float depth=length(ray);vec3 d=ray/max(depth,.001);float light=.29+.37*max(0.,dot(normalize(norm),stageSun()))+.18*max(norm.y,0.);vec3 fg=paint.rgb*light+paint.rgb*paint.a;float fog=1.-exp(-max(depth-115.,0.)*(uStage>3.5?.00064:.00125));gl_FragColor=vec4(mix(fg,haze(d),clamp(fog,0.,.88)),1.);}`});
    const mesh=new T.Mesh(geometry,material);mesh.visible=false;mesh.frustumCulled=false;scene.add(mesh);chapters.push(mesh);
  }
  unit.dispose();
  return (trip,menu,stage)=>{for(let i=0;i<chapters.length;i++){const active=!menu&&stage===i+1;chapters[i].visible=active;if(active)chapters[i].position.z=trip%1863;}};
}
export async function makeWorld(scene){
  const loader=new T.TextureLoader();
  const [sky,water,basalt]=await Promise.all([cloud,sea,rock].map(x=>loader.loadAsync(x)));
  for(const tex of [water,basalt]){tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=2;}
  const u={uSky:{value:sky},uSea:{value:water},uRock:{value:basalt},uClock:{value:0},uTrip:{value:0},uNight:{value:0},uFlash:{value:0},uStage:{value:0}};
  const backgroundMesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:u,vertexShader:`varying vec3 ray;
    void main(){vec2 st=position.xy;ray=vec3(st.x/projectionMatrix[0][0],st.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix);gl_Position=vec4(st,.999999,1.);}`,
    fragmentShader:background,depthTest:false,depthWrite:false}));
  backgroundMesh.frustumCulled=false;backgroundMesh.renderOrder=-100;scene.add(backgroundMesh);
  const hemi=new T.HemisphereLight(0xc2deff,0x648298,1.49);
  const main=new T.DirectionalLight(0xffe0b7,3.6);main.position.set(.56,.47,-.67);
  const fill=new T.DirectionalLight(0xdceaff,.83);fill.position.set(-.7,.4,.54);
  scene.add(hemi,main,fill);scene.environment=studio();
  const islands=archipelago(scene,u),towers=structures(scene,u),landmarks=chapterLandmarks(scene,u);
  const chapterNight=[0,.36,.8,.48,.9];
  return (t,trip,night,menu,flash,stage=0)=>{
    stage=menu?0:Math.max(0,Math.min(4,Math.trunc(stage)||0));
    const levelNight=stage===0?night:chapterNight[stage];
    u.uClock.value=t;u.uTrip.value=trip;u.uNight.value=levelNight;u.uFlash.value=flash;u.uStage.value=stage;
    if(stage===0){
      main.intensity=3.55-levelNight*.83+flash*4;hemi.intensity=1.42-levelNight*.5;fill.intensity=.8+flash*.8;
      main.color.set(0xffe0b7).lerp(new T.Color(0xff7950),levelNight);hemi.color.set(0xc2deff);hemi.groundColor.set(0x648298);fill.color.set(0xdceaff);
    }else if(stage===1){
      main.intensity=1.72+flash*2.7;hemi.intensity=1.05+flash*.2;fill.intensity=.63+flash*.6;
      main.color.set(0xa9cee2);hemi.color.set(0xbdd8ec);hemi.groundColor.set(0x273b51);fill.color.set(0x8eb5d0);
    }else if(stage===2){
      main.intensity=1.12+flash*2.5;hemi.intensity=.93+flash*.18;fill.intensity=.54+flash*.6;
      main.color.set(0x91baff);hemi.color.set(0xa7c9ff);hemi.groundColor.set(0x252044);fill.color.set(0x554a9c);
    }else if(stage===3){
      main.intensity=3.62+flash*3.2;hemi.intensity=1.22+flash*.2;fill.intensity=.70+flash*.6;
      main.color.set(0xffb86f);hemi.color.set(0xffd4a1);hemi.groundColor.set(0x503127);fill.color.set(0xd46a35);
    }else{
      main.intensity=.96+flash*2.2;hemi.intensity=.75+flash*.16;fill.intensity=.52+flash*.5;
      main.color.set(0xe87588);hemi.color.set(0x9098d0);hemi.groundColor.set(0x160b24);fill.color.set(0x57204e);
    }
    islands(trip,menu,stage);towers(trip,menu,stage);landmarks(trip,menu,stage);
  };
}
