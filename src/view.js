import * as T from 'three';
import {makeManta} from './manta.js';
import {makeCitadel,makeHunter,makeWraith,makeJuggernaut} from './swarm.js';
import {makeMedusa} from './medusa.js';
import {makeWorld,random,V,mix,TAU,sat} from './world.js';
import {clamp,ROLL_TIME} from './mission.mjs';

const zAxis=V(0,0,1),forward=V(0,0,-1),rad=T.MathUtils.degToRad;
const quat=()=>new T.Quaternion(), spin=(a)=>quat().setFromAxisAngle(zAxis,a);
const ease=u=>sat(u)**2*(3-2*sat(u));
function createPlumes(manta){
  const u={clock:{value:0},wake:{value:.35}};
  const mat=new T.ShaderMaterial({uniforms:u,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st; uniform float clock,wake;void main(){
      float t=st.y, core=1.-abs(st.x*2.-1.);
      float edge=pow(core,1.16)*(1.-smoothstep(.02,1.,t));
      vec3 col=mix(vec3(.025,.33,.94),vec3(.26,.94,1.),smoothstep(.44,.98,core));
      float diamonds=pow(max(0.,cos(t*29.-.34*sin(clock*61.))),5.)*pow(core,5.);
      col+=vec3(.74,1.,1.)*(diamonds+.22)*smoothstep(.6,.99,core);
      float strength=edge*(.75+wake*.7+.1*sin(clock*49.+t*14.));
      gl_FragColor=vec4(col,strength);}`});
  mat.forceSinglePass=true;
  const jets=[];
  for(const start of manta.jets){
    const plume=new T.Group();plume.position.copy(start);manta.root.add(plume);jets.push(plume);
    for(let i=0;i<3;i++){
      const geo=new T.PlaneGeometry(1.3,1,1,6);geo.translate(0,.5,0);geo.rotateX(Math.PI*.5);
      const a=geo.attributes.position;
      for(let j=0;j<a.count;j++)a.setX(j,a.getX(j)*(1+a.getZ(j)*.54));
      const jet=new T.Mesh(geo,mat);jet.rotation.z=Math.PI/3*i;plume.add(jet);
    }
  }
  return (t,boost,garage)=>{
    u.clock.value=t;u.wake.value=boost;
    for(const jet of jets){jet.visible=!garage;jet.scale.z=2.5+boost*4.4+.17*Math.sin(t*46);}
  };
}

function livery(root){
  const base=root.children.filter(o=>o.geometry&&o.material.vertexColors&&!o.material.transparent).map(m=>[m,m.geometry.getAttribute('color').array.slice()]);
  return idx=>{
    const palettes=[[0xffffff,0xff3218],[0x202b37,0xffa425],[0x2255bd,0x35f0fe]];
    const [hull,accent]=palettes[idx].map(c=>new T.Color(c));
    for(const [mesh,ref] of base){
      const attr=mesh.geometry.attributes.color;attr.array.set(ref);
      if(idx&&mesh.material.isMeshStandardMaterial){
        const c=new T.Color();
        for(let i=0;i<attr.count;i++){
          c.fromBufferAttribute(attr,i);
          const hot=c.r>.15&&c.r>c.b*3.2&&c.r>c.g*2.8;
          if(hot)c.copy(accent).multiplyScalar(.57+.66*c.r);
          else if(c.r>.3&&c.b>.35&&c.g>.3)c.copy(hull).multiplyScalar(.35+1.12*c.b);
          else if(c.r<.14&&c.b<.2&&idx===1)c.multiplyScalar(.49);
          attr.setXYZ(i,c.r,c.g,c.b);
        }
      }
      attr.needsUpdate=true;
    }
  };
}

export async function createRenderer(canvas){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',antialias:true,alpha:false});
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(45,1,.32,3600);
  const world=await makeWorld(scene),manta=makeManta(),jet=manta.root;
  const setSkin=livery(jet),afterburn=createPlumes(manta);
  const fleet=Array.from({length:10},()=>makeHunter());
  const wraiths=Array.from({length:4},()=>makeWraith());
  const juggernauts=Array.from({length:3},()=>makeJuggernaut());
  const boss=makeCitadel(),medusa=makeMedusa();
  for(const m of [...fleet,...wraiths,...juggernauts,boss,medusa]){m.visible=false;scene.add(m);}
  scene.add(jet);
  const main=scene.children.find(c=>c.isDirectionalLight);
  // Self-shadow the hero in the hangar. Keep the light target on the fuselage;
  // distant scenery uses analytic lighting and never enters the shadow pass.
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  if(main){main.castShadow=true;main.shadow.mapSize.set(1024,1024);Object.assign(main.shadow.camera,{left:-6.5,right:6.5,bottom:-6.5,top:6.5,near:1,far:34});main.shadow.bias=-.00024;main.shadow.normalBias=.031;scene.add(main.target);}
  const sunDir=V(.56,.47,-.67).normalize();
  const formation=new T.Group();scene.add(formation);
  for(let i=0;i<3;i++){
    const wingman=new T.Group();
    const poly=new T.BufferGeometry();
    poly.setAttribute('position',new T.Float32BufferAttribute([0,0,-5, -1,.4,3, 1,.4,3, -4,0,2,4,0,2,0,1.1,1],3));poly.setIndex([0,1,5,0,5,2,0,1,3,0,2,4,1,2,5]);poly.computeVertexNormals();
    wingman.add(new T.Mesh(poly,new T.MeshBasicMaterial({color:0x344557,side:T.DoubleSide})));
    const contrail=new T.BufferGeometry();contrail.setAttribute('position',new T.Float32BufferAttribute([0,0,0,0,.6,0,-41,7,49,-41,9,49],3));contrail.setIndex([0,1,2,1,2,3]);
    wingman.add(new T.Mesh(contrail,new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,vertexShader:`varying float a;void main(){a=1.-position.z/49.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying float a;void main(){gl_FragColor=vec4(1.,.96,.89,.62*a*a);}`})));
    formation.add(wingman);
  }
  let w=0,h=0,aspect=1,portrait=false,ratio=1,r=1;
  const geo={w,h,aspect,portrait,spanX:.63,spanY:.37,base:-.34};
  function resize(width,height,scale=1){
    w=width;h=height;aspect=w/h;portrait=aspect<.9;ratio=scale;
    Object.assign(geo,{w,h,aspect,portrait,spanX:portrait?.65:.63,spanY:portrait?.37:.394,base:portrait?-.335:-.342});
    camera.aspect=aspect;camera.updateProjectionMatrix();
    renderer.setSize(Math.round(w*scale),Math.round(h*scale),false);
  }
  function at(x,y,d){return V(x*d*aspect*r,y*d*r,-d).applyMatrix4(camera.matrixWorld);}
  function project(p){const v=p.clone().project(camera);return {x:(v.x+1)*.5*w,y:(1-v.y)*.5*h,z:v.z};}
  const local=p=>project(p.clone().applyMatrix4(jet.matrixWorld));
  function plane(e){
    const raid=e.boss,med=e.bossKind==='medusa';
    const wide=Math.min(aspect,2.2),size=raid?(portrait?(med?.98:.86):(med?.74:.62)):(portrait?.175:.118);
    const depth=(raid?(med?54:64):6)/(size*wide*r*2);
    const distance=depth*(1+(1-e.approach)*(raid?(med?1.9:2.1):2.6))*(1+(raid?.05:.11)*Math.sin(.98*e.age+e.phase));
    const x=e.x*(raid?(med?.28:.39):.77),y=(raid?(med?.18:.25):.185)+e.y*(raid?(med?.29:.36):.45);
    return at(x,y,distance);
  }
  function render({view,s,t,turn,tilt,dt,reduced}){
    const menu=view==='menu'||view==='info'||view==='fleet',garage=view==='fleet';
    const night=menu?0:s.night;
    const intro=menu?0:ease(1-s.time/1.42);
    const bossDeath=!menu&&(s.state==='victory'||s.state==='won');
    const crash=!menu&&(s.state==='crash'||s.state==='lost');
    const movement=reduced?0:1;
    const shake=menu?0:s.shake*movement;
    const light=!menu&&s.stage>=1&&s.t%10>8.62?(Math.max(0,Math.sin((s.t%10-8.62)*18))**13)*.185:0;
    camera.fov=menu?45:52+intro*8+(s.roll>0?Math.sin(Math.PI*s.roll/ROLL_TIME)*3:0);
    if(!menu&&portrait)camera.fov+=6;
    camera.updateProjectionMatrix();r=Math.tan(rad(camera.fov*.5));
    if(menu){
      camera.position.set(0,39+Math.sin(t*.23)*1.6*movement,0);camera.rotation.set(.045,.01*Math.sin(t*.148)*movement,0);
    }else{
      camera.position.set(9*s.x+Math.sin(t*111)*shake*.4,56+4*s.y+Math.cos(t*84)*shake*.29,0);
      camera.rotation.set(.024+.028*s.y+shake*.007*Math.cos(t*89),-.055*s.x,-.036*s.dx*movement+.008*shake*Math.sin(t*94),'YXZ');
    }
    camera.updateMatrixWorld();
    world(t,menu?0:s.trip,night,menu,light*movement,s.stage);
    if(menu){
      const aspectFit=portrait?1:Math.min(aspect,2.14);
      const d=garage?Math.max(16.6,13.1/aspect):(portrait?12.54/aspect:21.38/aspectFit);
      const x=garage?0:(portrait?.088:.36);
      const y=garage?.11:(portrait?-.014:-.006);
      const aim=V(x*aspect*r,(y+.009*Math.sin(t*1.12)*movement)*r,-1);
      const eye=garage?V(11*Math.sin(turn)*Math.cos(tilt),11*Math.sin(tilt),11*Math.cos(turn)*Math.cos(tilt)):
        V(7.8+movement*.93*Math.sin(t*.235),5.9+movement*.46*Math.cos(t*.54),-8.17+movement*.42*Math.cos(t*.235));
      const pose=quat().setFromRotationMatrix(new T.Matrix4().lookAt(eye,V(),V(0,1,0))).invert();
      jet.position.copy(aim).multiplyScalar(d).applyMatrix4(camera.matrixWorld);
      jet.quaternion.copy(camera.quaternion).multiply(quat().setFromUnitVectors(forward,aim.normalize())).multiply(spin(garage?0:.082+movement*.028*Math.sin(t*.67))).multiply(pose);
    }else{
      let d=8/(2*r*Math.min(aspect,2.1)*(portrait?.35:.225));
      d+=8.9*intro;
      const exit=bossDeath?ease((2.9-s.final)/2.8):0;
      jet.position.copy(at(s.x*geo.spanX,geo.base+s.y*geo.spanY+.022*Math.sin(2.7*t)+exit*.76,d+exit*110));
      const roll=s.roll>0?s.side*TAU*ease(1-s.roll/ROLL_TIME):0;
      jet.quaternion.copy(camera.quaternion).multiply(quat().setFromEuler(new T.Euler(.08+s.dy*.125+exit*.43,-s.dx*.175+intro*1.41,-.53*s.dx+roll+intro*.4+exit*.62,'YXZ')));
    }
    jet.visible=!crash;jet.updateMatrixWorld(true);
    if(main){main.target.position.copy(jet.position);main.position.copy(jet.position).addScaledVector(sunDir,16);}
    afterburn(t,menu?.54:s.roll>0?1:.33,garage);
    formation.visible=menu&&!garage;
    if(formation.visible){
      formation.children.forEach((m,i)=>{
        m.position.copy(at((portrait?-.38:-.025)+.10*i+.045*Math.sin(t*.38)*movement,.69+.06*(i%2)+.04*Math.cos(t*.7+i)*movement,portrait?370:283));
        m.rotation.set(.04,-.99,-.2);m.scale.setScalar(i===1?1:.77);
      });
    }
    boss.visible=false;medusa.visible=false;
    for(const ship of [...fleet,...wraiths,...juggernauts])ship.visible=false;
    const markers=new Map();let hunterIndex=0,wraithIndex=0,juggernautIndex=0;
    if(!menu){
      for(const e of s.enemies){
        if(e.age<0)continue;
        let ship;
        if(e.boss){ship=e.bossKind==='medusa'?medusa:boss;ship.visible=true;}
        else if(e.type==='wraith'){ship=wraiths[wraithIndex++%wraiths.length];ship.visible=true;}
        else if(e.type==='juggernaut'){ship=juggernauts[juggernautIndex++%juggernauts.length];ship.visible=true;}
        else {ship=fleet[hunterIndex++%fleet.length];ship.visible=true;}
        if(!ship)continue;
        ship.position.copy(plane(e));
        const bank=e.boss?.03*Math.sin(t*1.4):e.type==='juggernaut'?.08*Math.sin(t*1.1+e.phase):.4*Math.sin(t*1.7+e.phase);
        ship.rotation.set(-.11-.055*Math.cos(e.age*1.8),-e.x*(portrait?.16:.49),bank,'YXZ');
        ship.userData.anim?.(t,e.charge,e.hp/e.max);
        const dot=project(ship.position),depth=ship.position.distanceTo(camera.position);
        markers.set(e.id,{...dot,radius:(e.boss?(e.bossKind==='medusa'?38:32):e.type==='juggernaut'?8:e.type==='wraith'?5:3)*h/(2*depth*r),obj:ship});
      }
    }
    renderer.render(scene,camera);
    const aim=V(.42944,.21335,-.8775).normalize().multiplyScalar(1700).add(camera.position);
    return {geo,light,markers,sun:project(aim),jets:manta.jets.map(local),tips:manta.tips.map(local),guns:manta.guns.map(local),
      center:project(jet.position),forward:project(V(0,0,-5).applyMatrix4(jet.matrixWorld)),
      location:e=>project(plane(e)),behind:jet.worldToLocal(camera.position.clone()).z>0,
      projected:p=>project(at(p.x*geo.spanX,geo.base+p.y*geo.spanY,32)),ratio};
  }
  return {resize,render,setSkin,geo,renderer};
}
