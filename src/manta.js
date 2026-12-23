import * as T from 'three';

const V = (x, y, z) => new T.Vector3(x, y, z);
const TAU = Math.PI * 2;
const lerp = T.MathUtils.lerp;
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const cut = (x, y, w, h, b) => [
  [x + b, y], [x + w - b, y], [x + w, y + b], [x + w, y + h - b],
  [x + w - b, y + h], [x + b, y + h], [x, y + h - b], [x, y + b],
];

// Offset an armour plate in its own drawing plane. Limit acute mitres at knife edges.
function inset(path, width) {
  const pts = path.map(([x, y]) => new T.Vector2(x, y));
  const k = T.ShapeUtils.isClockWise(pts) ? -1 : 1;
  return pts.map((p, i) => {
    const a = p.clone().sub(pts[(i + pts.length - 1) % pts.length]);
    const b = pts[(i + 1) % pts.length].clone().sub(p);
    const limit = .42 * Math.min(a.length(), b.length());
    a.normalize(); b.normalize();
    const d = a.clone().add(b).multiplyScalar(width * k / Math.max(.01, 1 + a.dot(b)));
    d.clampLength(0, limit);
    return [p.x - d.y, p.y + d.x];
  });
}

/** RIFTWAKE • Manta, airframe 07. One unit = 1/8 span. All sockets are root-local. */
export function makeManta() {
  const root = new T.Group();
  root.name = 'RIFTWAKE / MANTA 07';
  const jets = [], tips = [], guns = [];
  const batches = new Map();
  function finish(name, metalness, roughness, options = {}) {
    return new T.MeshStandardMaterial({ name, metalness, roughness, vertexColors: true,
      side: T.DoubleSide, ...options });
  }
  const ceramic = new T.MeshPhysicalMaterial({ name: 'Pearlescent flight enamel',
    metalness: .21, roughness: .385, clearcoat: .32, clearcoatRoughness: .178,
    vertexColors: true, side: T.DoubleSide });
  const alloy = finish('Blued titanium', .62, .39);
  const nickel = finish('Milled nickel', .78, .27);
  const carbon = finish('Carbon ceramic', .18, .58);
  const ink = finish('Airframe stencils', .18, .46, {
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  });
  // White silkscreen is a separate non-metallic pass: its keylines must remain
  // legible even when the flight enamel is resprayed in the hangar.
  const silkscreen = new T.MeshLambertMaterial({ name: 'Squadron transfers',
    vertexColors: true, side: T.DoubleSide });
  const light = new T.MeshBasicMaterial({ name: 'Plasma and position lights', vertexColors: true,
    side: T.DoubleSide, toneMapped: false });
  const corona = new T.MeshBasicMaterial({ name: 'Throat ionisation', vertexColors: true,
    transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glass = new T.MeshPhysicalMaterial({ name: 'Polarised sapphire laminate', vertexColors: true,
    metalness: .33, roughness: .105, clearcoat: 1, clearcoatRoughness: .09,
    transparent: true, opacity: .853, depthWrite: false, side: T.FrontSide,
    specularIntensity: 1.45, envMapIntensity: 1.25 });
  const paint = (material, rgb) => ({ material, rgb: new T.Color(rgb) });
  const tint = (c, k) => ({ material: c.material, rgb: c.rgb.clone().multiplyScalar(k) });
  const pearl = paint(ceramic, 0xe4e5dc), ice = paint(ceramic, 0xbac9d0);
  const white = paint(ceramic, 0xecefe8), grey = paint(ceramic, 0x8496a5);
  const red = paint(ceramic, 0xff3614), flame = paint(ceramic, 0xff5622);
  const oxblood = paint(ceramic, 0x982019), blue = paint(ceramic, 0x192c43);
  const night = paint(alloy, 0x111d2a), navy = paint(alloy, 0x29394b);
  const iron = paint(alloy, 0x526475), steel = paint(nickel, 0x91a2ae);
  const silver = paint(nickel, 0xced5d8), bronze = paint(nickel, 0xa67250);
  const seam = paint(carbon, 0x121d2c), voids = paint(carbon, 0x030a12);
  const soot = paint(ink, 0x142434), chalk = paint(silkscreen, 0xe9efed);
  const orange = paint(ink, 0xffae36), vermilion = paint(ink, 0xf3411a);
  const cyan = paint(light, 0x39eaff), arc = paint(light, 0xd7fcff);
  const azure = paint(light, 0x119bdd), indigo = paint(light, 0x063669);
  const ember = paint(light, 0xff7031);

  // Soft contact values baked into the paint, including where a shadow map cannot
  // resolve a sub-centimetre reveal. Coordinates are in the airframe, not the world.
  const clamp = x => Math.max(0, Math.min(1, x));
  function ambient(p) {
    const x=Math.abs(p.x), y=p.y, z=p.z;
    let ao=1;
    if(z<-.38) {
      // Glazing seals, the recessed floor of the inlets and their inboard splines.
      const cockpit=clamp((z+2.92)*1.65)*clamp((-z-.04)*1.5);
      ao-=cockpit*.34*clamp((.64-x)*5)*clamp((.39-y)*7);
      ao-=.49*clamp((z+2.4)*1.43)*clamp((1.7-x)*3)*clamp((.18-y)*4);
    }
    if(z>-.76) {
      const fore=clamp((z+.76)*1.7);
      const duct=clamp((3.46-z)*1.2)*fore;
      // Broad shadow on the wing roots; contact valleys between the spines.
      if(x>=1.34) ao-=.48*duct*clamp((2.32-x)*1.67)*clamp((.42-y)*4.1);
      if(x<1.0) ao-=.53*duct*clamp(1.13-Math.abs(x-.54)*3.2)*clamp((.546-y)*6.3);
      if(x>1.0) ao-=.22*clamp((z-.98)*3)*clamp((3.28-z)*2)*clamp((.71-y)*5)*clamp((1.6-x)*2.5);
    }
    if(z>2.73) ao-=.33*clamp(1.4-Math.abs(z-3.16)*3.1)*clamp((.48-y)*4)*clamp((1.95-x)*3);
    return Math.max(.36,ao);
  }
  // Emit triangles directly into material buckets. No CSG, canvas, loads or per-part meshes.
  const ab = V(), ac = V(), flat = V();
  function tri(c, a, b, d, na, nb, nd, ca, cb, cd) {
    flat.crossVectors(ab.subVectors(b, a), ac.subVectors(d, a));
    if (flat.lengthSq() < 1e-19) return;
    let batch = batches.get(c.material);
    if (!batch) {
      batch = { p: [], n: [], c: [] };
      batches.set(c.material, batch);
    }
    if (!na) na = nb = nd = flat.normalize();
    if (!ca) {
      const r=c.rgb;
      if (c.material===light || c.material===ink || c.material===silkscreen) ca=cb=cd=r;
      else {
        const ka=ambient(a), kb=ambient(b), kd=ambient(d);
        batch.c.push(r.r*ka,r.g*ka,r.b*ka, r.r*kb,r.g*kb,r.b*kb, r.r*kd,r.g*kd,r.b*kd);
      }
    }
    batch.p.push(a.x, a.y, a.z, b.x, b.y, b.z, d.x, d.y, d.z);
    batch.n.push(na.x, na.y, na.z, nb.x, nb.y, nb.z, nd.x, nd.y, nd.z);
    if(ca) batch.c.push(ca.r,ca.g,ca.b, cb.r,cb.g,cb.b, cd.r,cd.g,cd.b);
  }
  function quad(c, a, b, d, e) {
    tri(c, a, b, d); tri(c, a, d, e);
  }
  function bridge(a, b, c, closed = true) {
    for (let i = 0; i < a.length - (closed ? 0 : 1); i++) {
      const j = (i + 1) % a.length;
      quad(typeof c === 'function' ? c(i) : c, a[i], a[j], b[j], b[i]);
    }
  }
  // Surface charts F(u,v,h) let paint, engraving and bevels share the parent plane.
  function patch(F, path, c, h = 0) {
    const p = path.map(([u, v]) => F(u, v, h));
    if (p.length === 3) { tri(c, p[0], p[1], p[2]); return; }
    const indices = T.ShapeUtils.triangulateShape(path.map(([x,y]) => new T.Vector2(x,y)), []);
    for (const [i, j, k] of indices) tri(c, p[i], p[j], p[k]);
  }
  function slab(F, path, c, h, thick, bevel, wall, rim) {
    const lip = inset(path, bevel);
    const bottom = path.map(([u,v]) => F(u,v,h-thick));
    const radius = Math.min(bevel,thick*.72);
    const arc = (t, rise) => path.map(([u,v],i) => F(lerp(u,lip[i][0],t),lerp(v,lip[i][1],t),h-radius*(1-rise)));
    const waist=arc(0,0), knee=arc(.134,.5), crown=arc(.5,.866);
    bridge(bottom, waist, wall || tint(c, .48));
    const edge=rim || c;
    bridge(waist, knee, tint(edge,.75));
    bridge(knee, crown, edge);
    bridge(crown, arc(1,1), tint(edge,1.13));
    patch(F, lip, c, h);
    patch(F, path, wall || tint(c, .42), h-thick);
  }
  function line(F, a, b, w, c, h) {
    const x = b[0]-a[0], y = b[1]-a[1], k = .5*w / Math.hypot(x,y);
    quad(c, F(a[0]-y*k,a[1]+x*k,h), F(a[0]+y*k,a[1]-x*k,h),
      F(b[0]+y*k,b[1]-x*k,h), F(b[0]-y*k,b[1]+x*k,h));
  }
  function trace(F, path, w, c, h, closed = false) {
    for (let i=1; i<path.length; i++) line(F, path[i-1], path[i], w, c, h);
    if (closed) line(F, path[path.length-1], path[0], w, c, h);
  }
  function dot(F, x, y, r, c, h, n = 8) {
    const ring = Array.from({length:n}, (_,i) => F(x+r*Math.cos(TAU*i/n),y+r*Math.sin(TAU*i/n),h));
    for (let i=1; i<n-1; i++) tri(c, ring[0], ring[i], ring[i+1]);
  }
  function fasteners(F, a, b, n, h, r = .012) {
    for(let i=0; i<n; i++) {
      const t=(i+.5)/n, x=lerp(a[0],b[0],t), y=lerp(a[1],b[1],t);
      dot(F,x,y,r,navy,h,6); dot(F,x,y,r*.53,steel,h+.001,6);
    }
  }
  function hatch(F, x, y, w, l, h, c = navy) {
    trace(F, cut(x,y,w,l,Math.min(w,l)*.19), .009, c, h, true);
    line(F,[x+.29*w,y+.19*l],[x+.71*w,y+.19*l],.015,c,h);
    line(F,[x+.29*w,y+.25*l],[x+.53*w,y+.25*l],.006,c,h);
  }
  // Split-kite squadron insignia and oblique stencil numerals; never texture-mirrored.
  function kite(F, x, y, size, h, c, accent) {
    const draw = (p, color) => {
      const points=p.map(([u,v]) => [x+u*size, y+v*size]);
      if(c===soot && color===soot) patch(F,inset(points,-.011*size),chalk,h-.004);
      patch(F,points,color,h);
    };
    for(const s of [-1,1]) {
      draw([[0,-.54],[s*.51,.25],[s*.16,.14],[s*.086,.012],[s*.27,.075]],c);
      draw([[s*.087,.176],[s*.443,.3],[s*.174,.312]],c);
    }
    draw([[0,-.19],[.082,.073],[0,.476],[-.082,.073]],accent);
  }
  function serial(F, x, y, size, h, c) {
    const draw = p => {
      const points=p.map(([u,v]) => [x+(u-.16*v)*size,y+v*size]);
      if(c===soot) patch(F,inset(points,-.017*size),chalk,h-.004);
      patch(F,points,c,h);
    };
    draw([[-.62,.034],[-.62,-.34],[-.47,-.5],[-.13,-.5],[-.015,-.377],[-.015,-.08],
      [-.178,-.08],[-.178,-.296],[-.224,-.343],[-.401,-.343],[-.453,-.291],[-.453,.034]]);
    draw([[-.62,.089],[-.453,.089],[-.453,.288],[-.399,.34],[-.238,.34],[-.178,.283],[-.178,-.026],
      [-.015,-.026],[-.015,.346],[-.156,.5],[-.484,.5],[-.62,.359]]);
    draw([[.082,-.5],[.66,-.5],[.66,-.33],[.344,.5],[.143,.5],[.462,-.334],[.082,-.334]]);
  }
  function label(F, x, y, s, h, c) {
    const widths = [1.0,.79,.93,.53];
    for(let i=0; i<4; i++) patch(F,rect(x,y+i*.127*s,widths[i]*s,i===0?.075*s:.036*s),c,h);
  }
  function warning(F, x, y, s, h, c) {
    trace(F,[[x,y-s*.48],[x+s*.53,y+s*.44],[x-s*.53,y+s*.44]],s*.103,c,h,true);
    line(F,[x,y-s*.16],[x,y+s*.14],s*.098,c,h);
    dot(F,x,y+s*.26,s*.055,c,h,5);
  }
  function gills(F, x, y, w, l, h, n, c = iron) {
    const b = Math.min(w,l)*.1;
    patch(F,cut(x,y,w,l,b),voids,h);
    trace(F,cut(x,y,w,l,b),.012,navy,h+.002,true);
    for (let i=0; i<n; i++) {
      const z=y+(i+.16)*l/n, d=l/n*.60;
      quad(c,F(x+b,z,h+.003),F(x+w-b,z,h+.003),F(x+w-b,z+d,h+.024),F(x+b,z+d,h+.024));
      line(F,[x+b,z+d],[x+w-b,z+d],.008,steel,h+.025);
    }
  }

  // Interpolate transverse bulkheads. Each has z, x, waterline, half-beam, crown, keel,
  // and optional inlet rake. The profile lists hard chines from top centre to keel.
  function loft(stations, profile, handed = 1) {
    function point(side, face, z, h = 0) {
      let i=1;
      while (i < stations.length-1 && z>stations[i][0]) i++;
      const a=stations[i-1], b=stations[i], t=(z-a[0])/(b[0]-a[0]);
      const at = k => lerp(a[k] || 0,b[k] || 0,t);
      const j=Math.min(profile.length-2,Math.floor(face)), f=face-j;
      const u=lerp(profile[j][0],profile[j+1][0],f), v=lerp(profile[j][1],profile[j+1][1],f);
      return V(handed*(at(1)+side*u*(at(3)+h)),at(2)+v*(at(v>=0?4:5)+h),z+at(6)*(.55*side*u-.52*v));
    }
    function skin(z0,z1,choose,h0=0,h1=h0) {
      for(const side of [-1,1]) {
        for(let j=0;j<profile.length-1;j++) {
          const c=typeof choose==='function'?choose(j,side):choose;
          if(c) quad(c,point(side,j,z0,h0),point(side,j+1,z0,h0),point(side,j+1,z1,h1),point(side,j,z1,h1));
        }
      }
    }
    function cap(z,c,h=0) {
      for(const s of [-1,1]) {
        const ctr=point(s,0,z,h).lerp(point(s,profile.length-1,z,h),.5);
        for(let j=0;j<profile.length-1;j++) tri(c,ctr,point(s,j,z,h),point(s,j+1,z,h));
      }
    }
    return {point,skin,cap};
  }

  // Forward lifting body. The lower shell carries on beneath both bypass ducts.
  const keel = [
    [-4.76,0,-.105,.016,.019,.016],[-4.59,0,-.088,.086,.049,.055],
    [-4.14,0,-.061,.194,.113,.127],[-3.96,0,-.05,.225,.139,.158],
    [-3.12,0,-.006,.373,.235,.252],[-2.66,0,.009,.443,.27,.306],
    [-1.88,0,.03,.532,.294,.37],[-1.09,0,.059,.631,.321,.434],
    [-.38,0,.073,.703,.387,.499],[.08,0,.075,.726,.443,.538],
    [.84,0,.067,.716,.422,.55],[1.59,0,.047,.663,.364,.522],
    [2.31,0,.022,.56,.311,.413],[3.07,0,.006,.429,.228,.303],
    [3.49,0,-.011,.253,.147,.196],[3.82,0,-.043,.08,.078,.081],
  ];
  const hull = loft(keel,[[0,1],[.435,.951],[.53,.88],[.864,.48],[.94,.345],[1,.09],
    [1,-.16],[.93,-.371],[.56,-.877],[.426,-.957],[0,-1]]);
  for(let i=1; i<keel.length; i++) {
    const a=keel[i-1][0], b=keel[i][0];
    let skin=[pearl,white,pearl,ice,blue,night,iron,ice,grey,navy];
    if(i<=2) skin=[red,flame,red,oxblood,night,iron,iron,navy,night,night];
    if(i===3) skin=[night,iron,navy,iron,navy,night,iron,navy,night,night];
    if(i>=7) skin=[navy,ice,pearl,grey,blue,night,night,grey,navy,night];
    if(i>=10) skin=[ice,pearl,grey,iron,navy,night,iron,navy,night,night];
    if(i>=14) skin=[navy,iron,night,iron,steel,night,iron,navy,night,night];
    hull.skin(a,b,j=>skin[j]);
  }
  hull.cap(-4.76,steel); hull.cap(3.82,night);
  const stinger=(x,y,h)=>V(x,y-.043,3.82+h);
  dot(stinger,0,0,.069,steel,.003,10);
  dot(stinger,0,0,.057,voids,.006,10);
  dot(stinger,0,0,.033,azure,.009,10);
  dot(stinger,0,0,.019,arc,.012,10);
  for(const z of [-4.59,-4.145,-3.94,-3.235,-2.665,-1.875,.087,.84,1.59,2.31,3.069,3.49]) {
    hull.skin(z,z+.015,seam,.0035);
    hull.skin(z+.015,z+.022,z<-.4?steel:iron,.004);
  }
  hull.skin(-4.095,-4.053,white,.005);
  hull.skin(-3.907,-3.85,j=>j<4?red:undefined,.007);
  for(const s of [-1,1]) {
    const body = (u,v,h) => hull.point(s,u,v,h);
    patch(body,[[0,-3.81],[.29,-3.62],[.99,-3.14],[0,-3.14]],blue,.006);
    patch(body,[[0,-3.14],[.99,-3.14],[1,-2.64],[0,-2.64]],night,.008);
    patch(body,[[2.05,-3.11],[2.31,-3.11],[2.96,-2.79],[2.96,-2.63]],red,.006);
    for(const [a,b] of [[-3.87,-3.26],[-3.2,-2.69],[-2.63,-1.92],[-1.83,-1.11]]) {
      line(body,[2.89,a],[2.89,b],.029,navy,.007);
      patch(body,rect(4.06,a,.27,b-a),ice,.012);
    }
    for(const a of [-3.70,-3.57,-3.44]) patch(body,[[2.14,a],[2.6,a+.066],[2.6,a+.114],[2.14,a+.046]],navy,.007);
    const sensor=(x,z,h)=>body(2.029+x*6.4,z,h);
    patch(sensor,[[.014,-3.185],[.141,-3.111],[.141,-3.07],[.014,-3.139]],soot,.014);
    patch(sensor,rect(.016,-3.043,.059,.014),soot,.013);
    patch(sensor,rect(.086,-3.007,.053,.016),soot,.013);
    patch(body,rect(4.57,-3.22,.205,.395),cyan,.012);
    patch(body,rect(4.57,-2.79,.205,.071),arc,.012);
    for(const [a,b] of [[-2.57,-1.935],[-1.817,-1.19]]) {
      patch(body,[[3.965,a],[4.05,a+.056],[4.06,b],[3.947,b]],red,.009);
    }
    // Multi-facet belly keel with inset latches, visible when banking.
    for (const [a,b] of [[-2.63,-1.92],[-1.81,-1.15],[-1.01,-.46],[.16,.77],[.91,1.49],[1.68,2.24]]) {
      patch(body,[[9.05,a],[9.91,a],[9.91,b],[9.3,b],[9.05,b-.08]],a<0?ice:iron,.016);
      line(body,[9.32,a+.087],[9.8,a+.087],.021,night,.02);
    }
  }

  // Two-piece blown canopy. Analytic longitudinal sections, smooth normals only on glass.
  const dome = (angle, t, h=0) => {
    const arch=Math.max(0,Math.sin(Math.PI*t)), w=.038+(.308+.14*t)*arch**.69;
    const roof=.258+.295*t+.429*arch**1.24;
    const sill=.155+.151*t+(.082+.144*t)*(2*t-1)**4;
    const depth=Math.max(.025,roof-sill);
    const a=angle*1.312;
    return V((w+h)*Math.sin(a),roof+h-(depth+h)*(1-Math.cos(a))/.744,-2.99+3.09*t);
  };
  const glassBlue = paint(glass,0x0c426c);
  const canopy=[];
  for(let j=0;j<=40;j++) {
    const row=[], t=j/40;
    for(let i=0;i<=32;i++) {
      const u=i/16-1;
      const n=dome(u,t+.0001).sub(dome(u,t-.0001))
        .cross(dome(u+.0001,t).sub(dome(u-.0001,t))).normalize();
      const sheen = Math.max(0,1-u*u), sky = .48+.52*Math.sin(Math.PI*t);
      const c = new T.Color(0x03122a).lerp(glassBlue.rgb,sky*sheen**1.8);
      c.lerp(new T.Color(0x061124),.66*Math.exp(-((t-.71)**2)*43));
      c.lerp(new T.Color(0x1680ac),.36*sheen**3*Math.exp(-((t-.32)**2)*17));
      row.push({p:dome(u,t), n, c});
    }
    canopy.push(row);
  }
  function glaze(a,b,c) { tri(glassBlue,a.p,b.p,c.p,a.n,b.n,c.n,a.c,b.c,c.c); }
  for(let j=0;j<40;j++) for(let i=0;i<32;i++) {
    const a=canopy[j], b=canopy[j+1];
    glaze(a[i],b[i],b[i+1]); glaze(a[i],b[i+1],a[i+1]);
  }
  function hoop(t, w, h, c) {
    const section=(v,r)=>Array.from({length:33},(_,i)=>dome(i/16-1,v,r));
    const a=section(t-w,-.012), b=section(t-w*.64,h), d=section(t+w*.64,h), e=section(t+w,-.012);
    bridge(a,b,iron,false); bridge(b,d,c,false); bridge(d,e,night,false);
  }
  hoop(.05,.046,.011,night); hoop(.096,.004,.021,steel);
  hoop(.709,.012,.02,night); hoop(.705,.0022,.024,steel);
  hoop(.898,.021,.016,night); hoop(.914,.009,.021,steel);
  for(const s of [-1,1]) {
    for(let i=0;i<40;i++) {
      const sill=t=>{
        const p=dome(s,t,.006), q=dome(s*.91,t,.011);
        const d=.022+.061*Math.sin(t*Math.PI);
        return [dome(s*.865,t,.009),q,p,p.clone().add(V(s*d*.6,.013,0)),
          p.clone().add(V(s*d,.001,0)),p.clone().add(V(s*d,-.044,0)),p.clone().add(V(0,-.111,0))];
      };
      bridge(sill(i/40),sill((i+1)/40),j=>[night,navy,steel,pearl,ice,blue][j],false);
      if(i>7 && i<20 && i!==11) {
        const a=i/40,b=(i+1)/40;
        quad(cyan,dome(s*.917,a,.018),dome(s*.94,a,.018),dome(s*.94,b,.018),dome(s*.917,b,.018));
      }
    }
  }
  // Cockpit tub, headrest, combiner and instrument key lights under the laminate.
  const deck = (x,z,h) => V(x,.33+.094*(z+1.88)+h,z);
  slab(deck,[[0,-2.69],[.216,-2.18],[.369,-1.35],[.338,-.63],[.17,-.2],[-.17,-.2],
    [-.338,-.63],[-.369,-1.35],[-.216,-2.18]],voids,.036,.14,.022);
  slab(deck,cut(-.225,-1.08,.45,.57,.085),night,.115,.12,.028);
  slab(deck,cut(-.149,-1.03,.298,.285,.05),navy,.238,.14,.043);
  slab(deck,cut(-.088,-1.045,.176,.21,.025),seam,.262,.048,.016);
  slab(deck,cut(-.209,-2.255,.418,.27,.07),navy,.097,.09,.026);
  for(const s of [-1,1]) {
    line(deck,[s*.146,-2.072],[s*.035,-2.072],.032,cyan,.1);
    line(deck,[s*.195,-1.035],[s*.195,-.91],.028,orange,.12);
  }
  const combiner=(x,y,h)=>V(x,.45+y,-2.125+.46*y+h);
  trace(combiner,[[-.13,.018],[-.115,.106],[-.077,.126],[.077,.126],[.115,.106],[.13,.018]],.008,cyan,0);

  const reticle=(x,y,h)=>combiner(x,y,h+.003);
  line(reticle,[-.083,.074],[-.023,.074],.005,cyan,0);
  line(reticle,[.083,.074],[.023,.074],.005,cyan,0);
  dot(reticle,0,.074,.009,arc,0);

  // Dorsal electronics bay, ram-air brake and the stinger between the turbine cans.
  const spine=loft([[-.401,0,.385,.205,.222,.123],[-.1,0,.436,.309,.159,.137],
    [.35,0,.444,.354,.149,.132],[1.58,0,.366,.331,.148,.14],
    [2.37,0,.25,.28,.154,.146],[3.12,0,.153,.205,.121,.116],
    [3.57,0,.086,.077,.082,.084]],[[0,1],[.61,.96],[.735,.835],[1,.03],[1,-.54],[.78,-1],[0,-1]]);
  const spineZ=[-.401,-.1,.35,1.58,2.37,3.12,3.57];
  const spineC=[pearl,white,ice,navy,night,night];
  spine.cap(-.401,night); spine.cap(3.57,iron);
  for(let i=1;i<spineZ.length;i++) {
    const z=spineZ[i];
    spine.skin(spineZ[i-1],z,j=>i===6?navy:spineC[j]);
    spine.skin(z-.024,z,seam,.004);
  }
  for(const s of [-1,1]) {
    const S=(x,z,h)=>spine.point(s,x,z,h);
    patch(S,[[0,-.084],[.74,-.084],[.729,.31],[0,.31]],red,.006);
    patch(S,[[0,.38],[.71,.38],[0,.812]],red,.014);
    patch(S,[[2.05,.4],[2.4,.4],[2.9,.9],[2.9,1.449],[2.49,1.28]],blue,.008);
    patch(S,rect(2.16,1.73,.55,.529),navy,.009);
    for(let j=0;j<6;j++) patch(S,rect(2.23,1.753+j*.084,.422,.021),steel,.015);
    patch(S,rect(2.18,2.43,.246,.49),cyan,.016);
  }
  const dorsal=(x,z,h)=>V(x,.609-.064*(z-.35)+h,z);
  gills(dorsal,-.154,.828,.308,.59,.003,7,navy);
  const endBay=(x,z,h)=>V(x,.513-.14*(z-1.58)+h,z);
  slab(endBay,cut(-.156,1.671,.312,.593,.046),blue,.019,.027,.014);
  kite(endBay,0,1.94,.232,.022,chalk,vermilion);
  for(const s of [-1,1]) {
    const fin=(x,z,h)=>V(s*x,-.319+.094*(z-2.87)-.234*(x-.386)-h,z);
    slab(fin,[[.218,2.24],[.543,2.065],[.578,2.945],[.315,3.392],[.208,3.242]],navy,.02,.127,.019);
  }

  // Cranked mainplanes: a continuous black spar shows through the separate flying skins.
  function mainplane(s) {
    const W=(x,z,h=0)=>V(s*x,.117-.063*(x-1.53)-.017*(z-.44)+h*(1.11-.194*(x-1.36)),z);
    const outline=[[.463,-.641],[1.335,-.537],[1.478,-1.067],[1.94,-.528],[3.872,1.46],
      [3.975,1.65],[3.975,2.437],[3.83,2.485],[3.415,2.286],[3.225,2.312],
      [3.14,2.435],[1.848,2.72],[1.575,2.582],[.59,2.775]];
    slab(W,outline,night,-.022,.151,.043,navy,steel);
    const skin=[[.488,-.588],[1.372,-.481],[1.475,-1.006],[1.945,-.478],[3.81,1.447],[3.903,1.61],
      [3.902,2.331],[3.772,2.357],[3.356,2.211],[3.14,2.251],[3.074,2.376],
      [1.862,2.629],[1.527,2.442],[.57,2.66]];
    slab(W,skin,navy,.02,.079,.028,iron);
    // Leading-edge flaps and lightning slash.
    slab(W,[[1.501,-.995],[1.89,-.533],[2.272,-.139],[2.135,.084],[1.515,-.518]],pearl,.084,.088,.023);
    slab(W,[[2.291,-.118],[2.816,.422],[2.677,.634],[2.159,.104]],ice,.079,.077,.017);
    slab(W,[[2.833,.44],[3.838,1.478],[3.745,1.757],[2.699,.656]],red,.077,.081,.022,oxblood,flame);
    line(W,[2.813,.734],[2.934,.587],.041,chalk,.082);
    line(W,[2.892,.816],[3.013,.662],.014,chalk,.082);
    line(W,[2.335,-.011],[2.695,.364],.012,soot,.084);
    for(let i=0;i<3;i++) {
      const x=2.297+i*.071;
      line(W,[x+.013,x-2.198],[x+.073,x-2.284],.026,soot,.085);
    }
    const p=[[1.64,-.329],[2.111,.128],[2.139,.128],[2.652,.657],[2.992,1.018],
      [2.684,1.986],[1.857,2.163],[1.659,1.911]];
    slab(W,p,pearl,.079,.095,.019,grey,ice);
    // Recessed flying-surface joint and edge solenoid perforations.
    trace(W,[[1.833,.272],[2.026,.474],[2.29,.415],[2.412,.56]],.008,ice,.088);
    fasteners(W,[2.232,.26],[2.555,.587],5,.088,.011);
    line(W,[1.867,.517],[1.992,.551],.023,soot,.089);
    slab(W,[[3.02,1.036],[3.72,1.763],[3.575,1.841],[2.716,1.984]],red,.079,.073,.016,oxblood,flame);
    patch(W,[[2.914,1.017],[2.964,1.059],[2.678,1.942],[2.605,1.956]],vermilion,.083);
    patch(W,[[3.505,1.593],[3.615,1.708],[3.564,1.805],[3.416,1.837]],chalk,.083);
    trace(W,[[1.836,.362],[1.966,.521],[2.267,.46],[2.475,.681],[2.596,.658]],.009,grey,.086);
    line(W,[2.281,.491],[2.455,.675],.011,white,.088);
    fasteners(W,[2.024,2.075],[2.574,1.955],6,.083,.009);
    fasteners(W,[2.998,1.918],[3.382,1.847],4,.085,.01);
    hatch(W,1.867,.636,.138,.246,.085,iron);
    label(W,1.875,.927,.081,.086,soot);
    warning(W,2.129,.39,.107,.09,vermilion);
    if(s>0) {
      // Read from the starboard boarding side, with the baseline following the sweep.
      const number=(u,v,h)=>W(2.344-.44*u+.899*v,1.267-.899*u-.44*v,h);
      serial(number,0,0,.53,.09,soot);
      label(number,-.226,.31,.157,.088,soot);
      patch(number,rect(.014,.31,.162,.034),vermilion,.087);
      patch(number,rect(.206,.31,.038,.034),soot,.087);
    } else {
      kite(W,2.355,1.16,.833,.09,soot,vermilion);
      for(let i=0;i<3;i++) line(W,[2.173+i*.156,1.703],[2.247+i*.156,1.612],.04,soot,.088);
    }
    trace(W,[[1.813,1.744],[2.027,1.936],[2.528,1.837],[2.63,1.912]],.012,grey,.086);
    // Exposed torque boxes, separate paired ailerons and actuator fairings.
    slab(W,[[1.722,2.112],[1.853,2.19],[2.703,2.014],[2.582,2.339],[1.874,2.494]],ice,.066,.094,.018);
    slab(W,[[2.735,2.021],[3.54,1.87],[3.334,2.146],[2.616,2.334]],blue,.059,.078,.017);
    gills(W,2.801,2.052,.352,.132,.065,3,navy);
    line(W,[1.92,2.402],[2.554,2.264],.04,soot,.07);
    for(let i=0;i<7;i++) {
      const x=1.85+i*.19,z=2.56-.208*(x-1.85);
      patch(W,[[x,z],[x+.105,z-.023],[x+.164,z+.004],[x+.065,z+.028]],steel,.033);
    }
    for(const [x,z] of [[1.935,2.064],[2.6,1.908],[3.242,1.836]]) {
      slab(W,[[x,z-.062],[x+.046,z-.029],[x+.05,z+.198],[x,z+.277],[x-.049,z+.211],[x-.044,z+.012]],navy,.102,.078,.018);
      line(W,[x,z],[x,z+.189],.019,steel,.109);
    }
    slab(W,[[1.827,2.627],[2.396,2.506],[2.451,2.563],[2.319,2.674],[1.933,2.746]],grey,.019,.19,.021);
    slab(W,[[2.466,2.484],[3.07,2.36],[3.105,2.404],[2.957,2.556],[2.502,2.61]],ice,.019,.18,.021);
    line(W,[2.549,2.54],[2.889,2.491],.022,soot,.026);
    // Redundant brake latches following the taper of the aft spar.
    for (const x of [2.095,2.291,2.691,2.858]) {
      const z=2.666-(x-1.84)*.216;
      const face=(u,v,h)=>W(x+u,z-.216*u+h,v);
      patch(face,rect(-.046,-.103,.092,.083),night,.049);
      patch(face,rect(-.032,-.086,.064,.034),steel,.052);
    }
    // Wingtip fences with a narrow recessed emitter and ceramic anti-flash band.
    slab(W,[[3.735,1.774],[3.865,1.421],[3.978,1.597],[3.994,2.417],[3.873,2.461],
      [3.39,2.209],[3.57,1.925]],red,.061,.139,.026,oxblood,flame);
    patch(W,[[3.723,1.99],[3.84,1.816],[3.89,1.882],[3.884,2.366],[3.669,2.24]],chalk,.067);
    line(W,[3.598,2.184],[3.741,1.873],.032,soot,.068);
    warning(W,3.384,1.709,.088,.086,chalk);
    line(W,[3.166,1.518],[3.036,1.791],.011,oxblood,.086);
    line(W,[3.298,1.531],[3.206,1.735],.009,oxblood,.086);
    slab(W,[[3.87,1.541],[3.963,1.48],[3.993,1.555],[3.993,2.507],[3.943,2.61],[3.89,2.495]],blue,.111,.255,.026,night,iron);
    line(W,[3.953,1.611],[3.953,1.912],.038,cyan,.115);
    line(W,[3.953,1.97],[3.953,2.07],.038,arc,.115);
    const tip=(z,y,h)=>W(4+h,z,y);
    patch(tip,cut(1.599,-.088,.512,.155,.033),night,-.004);
    patch(tip,cut(1.622,-.057,.424,.103,.029),cyan,0);
    patch(tip,rect(2.116,-.083,.092,.13),white,-.002);
    tips.push(W(4,1.822,.018));
    const U=(x,z,h)=>W(x,z,-.174-h);
    slab(U,[[1.696,-.658],[3.693,1.444],[3.555,1.806],[2.071,2.13],[1.712,1.724]],ice,.031,.041,.018);
    patch(U,[[2.548,.298],[3.609,1.425],[3.454,1.777],[2.984,1.871]],vermilion,.036);
    trace(U,[[1.933,.348],[2.419,.87],[2.236,1.829],[1.916,1.894]],.021,navy,.037);
    gills(U,1.817,.846,.35,.763,.049,10);
    kite(U,2.664,1.34,.53,.039,soot,vermilion);

    // Detached-looking split tailplane with a structural root under the turbine.
    const E=(x,z,h)=>V(s*x,.039-.09*(x-1.54)-.025*(z-2.43)+h*(1.04-.279*(x-1.48)),z);
    slab(E,[[1.193,1.86],[1.894,2.175],[2.182,2.656],[3.081,3.109],[3.27,3.42],
      [3.156,3.497],[2.553,3.431],[2.32,3.513],[1.661,3.495],[1.308,3.206]],night,.024,.143,.029,iron);
    slab(E,[[1.522,2.386],[1.928,2.59],[2.14,2.752],[3.023,3.161],[3.146,3.403],
      [2.517,3.315],[1.773,3.216],[1.652,3.05]],ice,.076,.082,.02);
    patch(E,[[2.153,2.815],[2.657,3.058],[2.8,3.318],[2.386,3.257]],red,.08);
    patch(E,[[2.744,3.101],[2.82,3.139],[2.928,3.337],[2.865,3.33]],soot,.081);
    line(E,[1.826,3.052],[2.204,3.108],.024,soot,.082);
    trace(E,[[1.773,2.732],[1.984,2.838],[2.051,2.991],[1.804,2.962]],.009,iron,.084,true);
    line(E,[1.865,2.919],[1.947,2.935],.017,soot,.085);
    slab(E,[[1.762,3.263],[2.515,3.375],[2.297,3.536],[1.738,3.51]],navy,.061,.1,.017);
    line(E,[1.92,3.391],[2.176,3.416],.032,cyan,.065);
    fasteners(E,[2.594,3.267],[3.042,3.354],5,.086,.011);
  }
  mainplane(-1); mainplane(1);

  function nacelle(s) {
    const frames=[[-1.385,1.009,.047,.466,.315,.313,.57],[-1.345,1.009,.047,.488,.338,.335,.57],
      [-1.12,1.022,.049,.508,.363,.359,.46],[-.858,1.039,.049,.535,.384,.382,.322],
      [-.338,1.075,.042,.571,.432,.43,.115],[.31,1.099,.025,.603,.495,.49],
      [.98,1.115,.014,.608,.526,.539],[1.77,1.115,.008,.606,.54,.558],
      [2.33,1.115,.006,.583,.526,.551],[2.955,1.115,0,.545,.505,.522],
      [3.183,1.115,0,.497,.473,.474]];
    const profile=[[0,1],[.512,.965],[.635,.888],[.934,.442],[1,.233],[1,-.39],
      [.892,-.669],[.63,-.911],[.504,-.965],[0,-1]];
    const duct=loft(frames,profile,s);
    const skin=[pearl,ice,pearl,grey,blue,navy,ice,iron,night];
    for(let i=1;i<frames.length;i++) {
      const a=frames[i-1][0], b=frames[i][0];
      duct.skin(a,b,(j,side)=> {
        if(i===1) return j<5?silver:steel;
        if(i===2) return j<4?red:blue;
        if(i===3) return j<4?red:j>6?navy:oxblood;
        if(i===4) return j<3?ice:j>5?grey:navy;
        if(i===10) return j%2?steel:night;
        if(i===9) return j<3?grey:navy;
        if(side===-1 && j>1 && j<6) return night;
        return skin[j];
      });
      if(i>1 && i<10) {
        duct.skin(b-.025,b-.006,seam,.006);
        duct.skin(b-.006,b,i>4?steel:iron,.006);
      }
    }
    duct.cap(3.183,seam);
    // Recessed, raked intake mouths with three lip steps and variable stators.
    duct.skin(-1.385,-1.389,night,0,-.036);
    duct.skin(-1.389,-1.362,steel,-.036,-.052);
    duct.skin(-1.362,-1.257,navy,-.052,-.091);
    duct.skin(-1.257,-1.232,iron,-.091,-.101);
    duct.skin(-1.232,-1.014,voids,-.101,-.154);
    duct.cap(-1.013,voids,-.151);
    const inlet=(x,y,h)=>V(s*(1.01+x),y+.047,-1.19+.615*x-.873*y-h);
    for(let i=-3;i<=3;i++) {
      const x=i*.081, dy=.187-Math.abs(i)*.009;
      const p=[[x-.024,-dy],[x+.008,dy],[x+.026,dy],[x-.007,-dy]];
      patch(inlet,p,navy,.02);
      line(inlet,p[0],p[1],.007,iron,.022);
    }
    line(inlet,[-.267,.085],[.267,.085],.046,indigo,.046);
    line(inlet,[-.23,.085],[.23,.085],.021,cyan,.049);
    line(inlet,[-.304,-.074],[.304,-.074],.018,steel,.05);
    const chine=(x,z,h)=>V(s*x,-.215-.071*(x-.5)-.014*(z+1.61)+h,z);
    slab(chine,[[.391,-2.654],[.666,-2.264],[1.398,-1.418],[1.539,-.902],[1.388,.152],[.466,.26]],navy,.028,.091,.035);
    slab(chine,[[.479,-2.364],[.681,-2.173],[1.394,-1.35],[1.467,-1.108],[1.372,-1.065],
      [1.197,-1.32],[.575,-1.971]],ice,.061,.056,.017);
    patch(chine,[[1.04,-1.718],[1.136,-1.607],[1.076,-1.492],[.972,-1.604]],vermilion,.066);
    line(chine,[.774,-1.982],[1.002,-1.73],.036,red,.068);
    const fillet=(x,z,h)=>V(s*x,.181+.088*(z+2.1)-.232*(x-.47)+h,z);
    slab(fillet,[[.38,-2.783],[.469,-2.669],[.659,-2.111],[.744,-1.538],[.698,-.77],[.48,-.597]],pearl,.053,.227,.031,blue);
    patch(fillet,[[.482,-2.551],[.527,-2.428],[.602,-1.869],[.591,-1.405],[.499,-1.549]],blue,.062);
    line(fillet,[.567,-2.234],[.65,-1.83],.025,red,.065);
    const cheek=(z,y,h)=>V(s*(.479+.313*(z+2.664)+h),y,z);
    patch(cheek,[[-2.559,.019],[-2.081,.022],[-2.151,.109],[-2.512,.127]],night,.001);
    for(let i=0;i<4;i++) {
      const z=-2.473+i*.079;
      line(cheek,[z,.045],[z+.031,.091],.021,steel,.006);
    }
    // Catch the sun on the return of the intake floor, not on the recessed vanes.
    const pan=(x,z,h)=>chine(x,z,-.065-h);
    slab(pan,[[.612,-2.204],[1.313,-1.393],[1.43,-.991],[1.301,-.564],[.68,-.651]],
      navy,.031,.053,.022,iron,steel);
    patch(pan,[[.666,-1.955],[1.155,-1.382],[1.026,-1.042],[.714,-1.114]],grey,.038);
    line(pan,[.778,-1.718],[.977,-1.474],.041,red,.043);
    gills(pan,.813,-1.012,.36,.282,.047,4,iron);
    // Conformal service panels. Coordinates run from the top centre around a chine.
    for(const side of [-1,1]) {
      const A=(u,z,h)=>duct.point(side,u,z,h);
      patch(A,[[.044,-1.086],[.864,-1.084],[.422,-.891],[.044,-.891]],oxblood,.013);
      patch(A,[[1.99,-.833],[2.4,-.83],[2.966,-.437],[2.956,-.362],[2.731,-.362]],red,.009);
      patch(A,rect(.038,-.797,.876,.144),blue,.009);
      line(A,[.055,-.57],[.648,-.57],.012,iron,.011);
      line(A,[.681,-.569],[.822,-.569],.022,soot,.011);
      for (let j=0;j<4;j++) dot(A,.136+j*.204,-.432,.015,navy,.014,6);
      for(let i=0;i<3;i++) patch(A,rect(.131+i*.249,-.777,.114,.106),steel,.012);
      for (const [a,b] of [[-.29,.267],[.343,.95],[1.023,1.728],[1.823,2.282],[2.383,2.926]]) {
        patch(A,rect(1.19,a,.19,b-a),navy,.009);
        patch(A,[[2.078,a],[2.845,a+.08],[2.846,b-.047],[2.611,b],[2.078,b]],side<0?navy:ice,.011);
        patch(A,rect(4.19,a,.573,b-a),night,.011);
        patch(A,rect(7.14,a,.42,b-a),steel,.014);
        patch(A,rect(8.092,a,.72,b-a),iron,.013);
        line(A,[8.237,a+.061],[8.73,a+.061],.023,night,.017);
      }
      const P=(u,z,h)=>A(2.05+u*3.12,z,h);
      trace(P,[[.044,.402],[.175,.446],[.197,.51],[.197,.835],[.137,.874],[.042,.874]],.009,iron,.025,true);
      label(P,.081,.711,.099,.027,soot);
      patch(P,rect(.081,.623,.041,.037),vermilion,.03);
      line(P,[.078,.522],[.162,.522],.013,soot,.03);
      for(let i=0;i<4;i++) line(P,[.066,1.143+.086*i],[.211,1.191+.086*i],.016,grey,.029);
      for(let i=0;i<5;i++) patch(A,[[2.22,-.222+i*.077],[2.8,-.102+i*.077],[2.8,-.056+i*.077],[2.22,-.186+i*.077]],navy,.022);
      patch(A,rect(4.224,2.439,.114,.404),cyan,.018);
      patch(A,rect(.034,2.427,.9,.34),night,.009);
      for(let i=0;i<4;i++) patch(A,rect(.056,2.457+i*.077,.812,.035),steel,.017);
      patch(A,rect(8.033,-.297,.911,.227),red,.017);
    }
    const shoulder=(x,z,h)=>V(s*(1.115+x),.529+.014*(z-.6)-.039*Math.abs(x)+h,z);
    slab(shoulder,[[-.305,.232],[-.171,-.098],[.218,.012],[.313,.31],[.298,.825],
      [.19,.947],[-.196,.947],[-.303,.822]],pearl,.035,.163,.031,navy,ice);
    gills(shoulder,-.214,.252,.428,.542,.043,7,navy);
    for(const x of [-.246,.246]) fasteners(shoulder,[x,.232],[x,.792],5,.047,.01);
    line(shoulder,[-.161,.158],[.102,.158],.03,soot,.051);
    line(shoulder,[.137,.158],[.2,.158],.03,orange,.051);
    slab(shoulder,[[-.261,1.011],[.139,1.011],[.178,1.374],[.064,1.708],
      [.044,2.257],[-.249,2.271],[-.301,2.092],[-.3,1.263]],ice,.03,.109,.022,iron);
    hatch(shoulder,-.204,1.123,.266,.358,.04,navy);
    warning(shoulder,-.108,1.668,.144,.04,vermilion);
    label(shoulder,-.21,1.796,.152,.038,soot);
    fasteners(shoulder,[-.238,1.186],[-.238,2.181],7,.039);
    const rear=(x,z,h)=>V(s*(1.116+x),.525-.083*(z-2.27)+h,z);
    slab(rear,[[-.367,2.18],[-.209,2.197],[-.106,2.404],[-.099,2.85],[-.153,3.131],
      [-.3,3.016],[-.37,2.691]],blue,.03,.146,.019,night,iron);
    line(rear,[-.237,2.387],[-.237,2.716],.049,cyan,.035);
    line(rear,[-.237,2.761],[-.237,2.854],.049,arc,.035);
    const channel=(x,z,h)=>V(s*x,.319-.067*(z-1.71)+h,z);
    slab(channel,[[.364,.056],[.591,.219],[.731,1.736],[.657,2.832],[.522,3.337],
      [.4,3.461],[.332,3.073]],night,.035,.244,.034,navy,iron);
    gills(channel,.468,.572,.175,1.256,.041,12,navy);
    line(channel,[.435,2.109],[.435,2.771],.038,steel,.052);
    line(channel,[.545,2.109],[.545,2.566],.024,azure,.047);
    slab(channel,[[.393,2.853],[.507,2.641],[.619,2.798],[.548,3.26],[.432,3.359]],ice,.079,.096,.025,navy);
    for(let j=0;j<3;j++) line(channel,[.446,2.951+j*.063],[.555,2.951+j*.063],.031,soot,.087);
  }
  nacelle(-1); nacelle(1);

  // Cylindrical charts for the gun bores, stepped thrust chambers and iris blades.
  function rotary(x,y,segments) {
    const point=(a,z,r)=>V(x+r*Math.cos(a),y+r*Math.sin(a),z);
    function lathe(steps) {
      let prev;
      for(const [z,r,c] of steps) {
        const ring=Array.from({length:segments},(_,i)=>point(i*TAU/segments,z,r));
        if(prev) bridge(prev,ring,c);
        prev=ring;
      }
    }
    return {point,lathe};
  }
  function cannon(s) {
    const x=1.639*s,y=.071;
    const gun=rotary(x,y,16);
    gun.lathe([[-.486,.144],[-.866,.147,navy],[-.922,.118,steel],[-.982,.118,night],
      [-1.001,.107,bronze],[-1.181,.107,iron],[-1.221,.091,silver],[-1.244,.073,night],
      [-1.551,.073,steel],[-1.58,.085,navy],[-1.641,.085,night],[-1.672,.098,iron],
      [-1.823,.098,navy],[-1.841,.089,steel],[-1.841,.059,silver],[-1.803,.052,bronze],
      [-1.673,.047,voids],[-1.672,0,night]]);
    for(let i=0;i<8;i++) {
      const a=i*TAU/8;
      patch(gun.point,rect(a-.149,-1.783,.298,.074),voids,.099);
      patch(gun.point,rect(a-.104,-1.479,.208,.206),night,.075);
    }
    guns.push(V(x,y,-1.841));
    const fairing=loft([[-.995,1.639,.073,.142,.139,.144],[-.85,1.639,.079,.175,.17,.175],
      [-.427,1.649,.095,.206,.202,.207],[.422,1.687,.092,.203,.193,.191],
      [1.114,1.716,.108,.156,.127,.152],[1.607,1.711,.122,.078,.072,.121]],
      [[0,1],[.456,.935],[.95,.34],[1,-.437],[.636,-.81],[0,-1]],s);
    fairing.skin(-.995,-.85,red); fairing.skin(-.85,-.427,j=>[ice,pearl,red,navy,iron][j]);
    fairing.skin(-.427,.422,j=>[blue,pearl,ice,navy,night][j]);
    fairing.skin(.422,1.114,j=>[blue,ice,grey,navy,iron][j]);
    fairing.skin(1.114,1.607,navy);
    fairing.cap(-.995,iron);fairing.cap(1.607,night);
    for(const z of [-.821,-.775,-.447,.398]) fairing.skin(z,z+.019,night,.004);
    const side=(u,z,h)=>fairing.point(1,u,z,h);
    for(let i=0;i<5;i++) patch(side,[[1.15,-.364+i*.077],[1.86,-.209+i*.077],
      [1.86,-.155+i*.077],[1.15,-.312+i*.077]],soot,.01);
    patch(side,rect(2.15,-.69,.336,.187),navy,.011);
    patch(side,rect(2.22,-.658,.176,.132),cyan,.015);
    const rail=(x,z,h)=>V(s*(x+1.667),.294-.013*(z+.418)+h,z);
    line(rail,[0,-.327],[0,.254],.072,night,.006);
    line(rail,[0,-.262],[0,.083],.031,cyan,.009);
    line(rail,[0,.123],[0,.18],.031,arc,.009);
  }
  function turbine(s) {
    const x=s*1.115, y=0, {point:R,lathe}=rotary(x,y,48);
    jets.push(V(x,y,4.137));
    lathe([[2.875,.483],[2.981,.527,night],[3.041,.539,steel],[3.096,.539,iron],
      [3.122,.517,night],[3.193,.514,navy],[3.211,.536,steel],[3.283,.536,iron],
      [3.308,.511,navy],[3.412,.5,night],[3.449,.523,bronze],[3.493,.523,iron],
      [3.512,.489,steel],[3.578,.488,night],[3.61,.508,iron],[3.661,.508,navy],
      [3.749,.476,night],[4.044,.417,night],[4.057,.38,steel],[4.034,.36,indigo],
      [3.936,.348,indigo],[3.923,.336,cyan],[3.911,.319,arc],[3.848,.309,indigo],
      [3.802,.304,navy],[3.785,.279,azure],[3.754,.235,arc],[3.744,.221,azure],
      [3.741,.186,indigo],[3.737,.18,cyan],[3.72,0,arc]]);
    const n=16, d=TAU/n;
    for(let i=0;i<n;i++) {
      const a=i*d+Math.PI/n, c=(i%2===0?iron:navy);
      // Individually folded petals with a dark reveal, reinforced spine and turned lip.
      function blade(z,r,w,bow=0) {
        return [R(a-w,z,r),R(a-w*.76,z+.009,r+.012),R(a,z+bow,r+.017),
          R(a+w*.76,z+.009,r+.012),R(a+w,z,r)];
      }
      const b0=blade(3.58,.5,.135), b1=blade(3.721,.505,.176,.034);
      const b2=blade(4.083,.435,.175,.056), b3=blade(4.065,.393,.175,.05);
      bridge(b0,b1,j=>j===0||j===3?steel:c,false);
      bridge(b1,b2,j=>j===0||j===3?iron:(i%4?navy:iron),false);
      bridge(b2,b3,j=>j===0||j===3?bronze:silver,false);
      bridge(b3,blade(3.954,.371,.175),night,false);
      for(const j of [0,4]) {
        const angle=a+(j===0?-.175:.175);
        quad(night,b1[j],b2[j],b3[j],R(angle,3.723,.445));
      }
      quad(night,R(a-.036,3.77,.531),R(a+.036,3.77,.531),R(a+.039,4.063,.474),R(a-.039,4.063,.474));
      quad(steel,R(a-.02,3.793,.533),R(a+.02,3.793,.533),R(a+.02,3.967,.501),R(a-.02,3.967,.501));
      patch(R,rect(a-.102,3.125,.204,.065),i%2?night:bronze,.522);
      patch(R,rect(a-.132,3.323,.264,.099),i%4?navy:iron,.517);
      patch(R,rect(a-.067,3.329,.134,.078),i%4?steel:ember,.52);
      patch(R,rect(a-.14,3.53,.28,.045),i%4?azure:cyan,.495);
      // Vanes inside the ceramic liner silhouette against the plasma rings.
      quad(indigo,R(a-.041,4.013,.346),R(a+.045,4.013,.346),R(a+.116,3.929,.328),R(a+.04,3.929,.328));
      quad(azure,R(a-.049,3.807,.278),R(a+.025,3.807,.278),R(a+.15,3.771,.227),R(a+.061,3.771,.227));
      quad(cyan,R(a-.026,4.066,.386),R(a+.026,4.066,.386),R(a+.053,4.042,.361),R(a-.053,4.042,.361));
      if (i%2) {
        const shoe=(angle,z,r)=>R(a+angle,z,r);
        slab(shoe,cut(-.098,3.024,.196,.286,.048),navy,.565,.056,.018,night,steel);
        line(shoe,[0,3.071],[0,3.251],.065,steel,.572);
      }
    }
    // Short radial falloff stays inside the iris; no plume or trail geometry here.
    const rings=[[0,0x9dffff],[.102,0x46b1e2],[.189,0x1966ad],[.323,0x062951],[.392,0x000000]];
    for(let j=1;j<rings.length;j++) {
      const [r0,c0]=rings[j-1], [r1,c1]=rings[j];
      const inner=paint(corona,c0), outer=paint(corona,c1);
      const at=(a,r)=>R(a,4.025+.048*(1-r/.392),r);
      for(let i=0;i<48;i++) {
        const a=i*TAU/48, b=(i+1)*TAU/48;
        const p=at(a,r0), q=at(a,r1), u=at(b,r1), v=at(b,r0);
        tri(inner,p,q,u,null,null,null,inner.rgb,outer.rgb,outer.rgb);
        if(j>1) tri(inner,p,u,v,null,null,null,inner.rgb,outer.rgb,inner.rgb);
      }
    }
    // Concentric ion focuser, slightly recessed to keep the aircraft's trail socket clear.
    lathe([[3.714,.134],[3.842,.137,navy],[3.866,.123,steel],[3.881,.114,azure],
      [3.91,.106,cyan],[3.929,.088,arc],[3.955,0,arc]]);
  }
  for(const s of [-1,1]) { cannon(s); turbine(s); }

  // Outward-canted fins. The rudder, leading shoe and hot-painted tips have real edges.
  for (const s of [-1,1]) {
    const tail=(z,y,h=0)=>V(s*(1.273+.615*(y-.385)+.068*(z-1.53)+h),y,z);
    const rootFairing=(x,z,h)=>V(s*x,.511-.067*(z-1.637)-.397*(x-1.32)+h,z);
    slab(rootFairing,[[1.213,.839],[1.309,1.062],[1.558,2.149],[1.606,2.861],[1.526,3.168],
      [1.307,3.038],[1.176,2.388]],blue,.062,.195,.033,navy,iron);
    const outline=[[.812,.353],[1.19,.549],[2.817,1.404],[3.423,1.404],[3.538,1.352],
      [3.481,1.137],[3.225,.609],[3.193,.292],[1.378,.25]];
    slab(tail,outline,navy,.049,.098,.024,iron,steel);
    for(const face of [-1,1]) {
      const F=(z,y,h)=>tail(z,y,face*h);
      slab(F,[[1.058,.428],[1.246,.541],[2.813,1.361],[3.29,1.357],[2.911,.577],
        [2.714,.416],[1.919,.436]],blue,.065,.039,.016,night,navy);
      patch(F,[[1.19,.467],[2.828,1.33],[2.942,1.312],[1.802,.567]],pearl,.07);
      patch(F,[[1.819,.459],[1.999,.578],[2.776,.62],[2.91,.529],[2.71,.445]],grey,.069);
      slab(F,[[2.971,.56],[3.327,1.287],[3.454,1.279],[3.403,1.118],[3.169,.616],[3.131,.432]],ice,.061,.034,.014,navy);
      line(F,[3.108,.684],[3.352,1.203],.023,soot,.066);
      patch(F,[[2.48,1.185],[2.829,1.381],[3.406,1.381],[3.497,1.338],[3.452,1.201]],red,.078);
      patch(F,[[2.399,1.139],[2.463,1.172],[3.176,1.181],[3.154,1.151]],chalk,.078);
      line(F,[2.925,1.322],[3.219,1.322],.018,soot,.083);
      line(F,[2.925,1.288],[3.112,1.288],.009,soot,.083);
      const emblem=(u,v,h)=>F(2.773-s*face*u,.851-v,h);
      kite(emblem,0,0,.524,.077,chalk,vermilion);
      serial(emblem,s*face*.431,.127,.152,.076,chalk);
      line(F,[2.288,.51],[2.638,.53],.026,soot,.078);
      fasteners(F,[2.895,.65],[3.107,1.1],6,.072,.009);
      patch(F,[[2.073,.611],[2.164,.656],[2.194,.654],[2.131,.608]],orange,.078);
      line(F,[1.463,.515],[1.897,.733],.026,cyan,.079);
    }
    const lamp=(x,z,h)=>V(s*(1.273+.615*(1.404-.385)+.068*(z-1.53)+x),1.404+h,z);
    patch(lamp,rect(-.026,3.073,.052,.274),cyan,.001);
  }

  for (const [material, {p,n,c}] of batches) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(p,3));
    geometry.setAttribute('normal',new T.Float32BufferAttribute(n,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(c,3));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    const mesh = new T.Mesh(geometry,material);
    mesh.name = material.name;
    mesh.castShadow = !material.transparent && material.isMeshStandardMaterial === true && material !== ink;
    mesh.receiveShadow = material.isMeshStandardMaterial === true || material === silkscreen;
    root.add(mesh);
  }
  return { root, jets, tips, guns };
}
