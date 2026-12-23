import * as T from 'three';

const TAU = Math.PI * 2;
const sat = (x) => T.MathUtils.clamp(x, 0, 1);
const color = (hex) => new T.Color(hex);
const palette = [0x14213f, 0x254a75, 0x6677af, 0xb9b8df, 0x48e6e0, 0x91a5ff, 0xe744bb, 0xf284ce]
  .map(color);

function gridGeometry(rows, cols, sample) {
  const positions = [], colors = [], indices = [], uvs = [];
  for (let i = 0; i <= rows; i++) {
    const u = i / rows;
    for (let j = 0; j <= cols; j++) {
      const v = j / cols;
      const [p, c] = sample(u, v);
      positions.push(p.x, p.y, p.z);
      colors.push(c.r, c.g, c.b);
      uvs.push(v, u);
      if (i < rows && j < cols) {
        const a = i * (cols + 1) + j, b = a + cols + 1;
        indices.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function tubeNetwork(paths, radial = 5, segments = 18) {
  const positions = [], colors = [], indices = [];
  for (const path of paths) {
    const curve = new T.CatmullRomCurve3(path.points, false, 'centripetal', 0.5);
    const frames = curve.computeFrenetFrames(segments, false);
    const base = positions.length / 3;
    for (let i = 0; i <= segments; i++) {
      const u = i / segments, center = curve.getPointAt(u);
      const taper = path.taper ? Math.max(0.035, (1 - u) ** 0.78) : 1;
      const radius = path.radius * taper;
      for (let j = 0; j <= radial; j++) {
        const a = TAU * (j % radial) / radial;
        const x = Math.cos(a), y = Math.sin(a);
        positions.push(center.x + radius * (x * frames.normals[i].x + y * frames.binormals[i].x),
          center.y + radius * (x * frames.normals[i].y + y * frames.binormals[i].y),
          center.z + radius * (x * frames.normals[i].z + y * frames.binormals[i].z));
        const c = path.tint || palette[(Math.floor(u * 6) + path.band) % palette.length];
        const light = 0.72 + 0.28 * Math.sin(u * Math.PI);
        colors.push(c.r * light, c.g * light, c.b * light);
        if (i < segments && j < radial) {
          const k = base + i * (radial + 1) + j, n = radial + 1;
          indices.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createTendrils(strands) {
  const sides = 8, segments = 34, positions = [], colors = [], indices = [];
  for (const [index, strand] of strands.entries()) {
    const base = positions.length / 3;
    for (let j = 0; j <= segments; j++) {
      const s = j / segments;
      for (let k = 0; k <= sides; k++) {
        positions.push(0, strand.y - strand.length * s, 0);
        const c = palette[(index * 2 + Math.floor(s * 6) + Math.floor((k % sides) / 2)) % palette.length];
        const glow = 0.6 + 0.4 * Math.max(0, Math.sin(s * Math.PI * 8 + index));
        colors.push(c.r * glow, c.g * glow, c.b * glow);
        if (j < segments && k < sides) {
          const a = base + j * (sides + 1) + k, b = a + sides + 1;
          indices.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return {geometry, sides, segments};
}

function put(mesh, name, parent, position, scale) {
  mesh.name = name;
  if (position) mesh.position.set(...position);
  if (scale) mesh.scale.set(...scale);
  parent.add(mesh);
  return mesh;
}

/** Build the original RIFTWAKE biomechanical lunar-eater. Its optic faces +Z. */
export function makeMedusa() {
  const root = new T.Group();
  root.name = 'RIFTWAKE / 蚀月水母';
  // Raise the complete anatomical mass slightly so its world-space visual center is the origin.
  const body = new T.Group();
  body.name = 'Body / center-balanced anatomy';
  body.position.set(0, 0.84, -0.45);
  root.add(body);

  const shell = new T.MeshPhysicalMaterial({ name: 'Abyssal nacre / obsidian alloy',
    color: 0xffffff, vertexColors: true, metalness: 0.43, roughness: 0.265,
    clearcoat: 0.92, clearcoatRoughness: 0.14,
    emissive: 0x1b0e36, emissiveIntensity: 0.34, side: T.DoubleSide });
  const membrane = new T.MeshPhysicalMaterial({ name: 'Lunar-moth opaline wing membrane',
    color: 0xffffff, vertexColors: true, metalness: 0.19, roughness: 0.27,
    clearcoat: 0.9, clearcoatRoughness: 0.16, emissive: 0x20113c,
    emissiveIntensity: 0.37, transparent: true, opacity: 0.84,
    depthWrite: false, forceSinglePass: true, side: T.DoubleSide });
  const filament = new T.MeshStandardMaterial({ name: 'Iridescent bioluminescent filaments',
    vertexColors: true, metalness: 0.26, roughness: 0.24,
    emissive: 0x352070, emissiveIntensity: 0.92, side: T.DoubleSide });
  const etching = new T.MeshStandardMaterial({ name: 'Moon-silver electrum inlay',
    vertexColors: true, metalness: 0.58, roughness: 0.24,
    emissive: 0x185275, emissiveIntensity: 0.46 });
  const skirting = new T.MeshPhysicalMaterial({ name: 'Living translucent bell fringe',
    color: 0xffffff, vertexColors: true, metalness: 0.2, roughness: 0.24,
    clearcoat: 1, emissive: 0x231556, emissiveIntensity: 0.45,
    transparent: true, opacity: 0.62, depthWrite: false, forceSinglePass: true, side: T.DoubleSide });
  const bronze = new T.MeshStandardMaterial({ name: 'Palladium-gold iris bezel',
    color: 0xeff5ff, metalness: 0.77, roughness: 0.2,
    emissive: 0x286970, emissiveIntensity: 0.78 });
  const shadow = new T.MeshPhysicalMaterial({ name: 'Eye socket / violet enamel',
    color: 0x17102c, metalness: 0.52, roughness: 0.19,
    clearcoat: 1, clearcoatRoughness: 0.11,
    emissive: 0x280d46, emissiveIntensity: 0.6 });
  const iris = new T.MeshPhysicalMaterial({ name: 'Predatory amethyst iris',
    color: 0xb944f2, metalness: 0.3, roughness: 0.2,
    clearcoat: 1, emissive: 0x8c22df, emissiveIntensity: 1.15 });
  const pupilMat = new T.MeshBasicMaterial({ name: 'Lightless vertical pupil',
    color: 0x100719, toneMapped: false });
  const live = new T.MeshBasicMaterial({ name: 'Cold cyan living light',
    color: 0x53fff0, toneMapped: false });
  const darkLive = new T.MeshStandardMaterial({ name: 'Core containment bands',
    color: 0x9aa8ff, metalness: 0.58, roughness: 0.18,
    emissive: 0x812dec, emissiveIntensity: 1.1 });

  // A single continuous 96 x 18 radial crown: twelve armored lobes gather
  // around the raised central keel and fall away into the scalloped rim.
  const crownGeometry = gridGeometry(22, 96, (u, v) => {
    const a = v * TAU, lobe = Math.cos(12 * a + 0.12);
    const r = 13.85 * u * (1 + 0.027 * lobe * u * u);
    const y = 2.45 + 8.75 * Math.sqrt(Math.max(0, 1 - u * u)) + 0.48 * lobe * u ** 5;
    const x = r * Math.cos(a), z = r * Math.sin(a) * 0.79;
    const band = 0.5 + 0.5 * Math.cos(a * 6 + 0.38);
    const tone = Math.max(0, Math.min(6.98, 0.22 + u * 2.9 + band * 1.8 + 0.17 * Math.sin(a * 19)));
    const index = Math.floor(tone), blend = tone - index;
    return [new T.Vector3(x, y, z), palette[index].clone().lerp(palette[Math.min(index + 1, 7)], blend)];
  });
  put(new T.Mesh(crownGeometry, shell), '01 · Twelve-lobed nacre carapace', body);

  // Fine translucent webbing runs beneath the exposed, scalloped hard shell.
  const fringeGeometry = gridGeometry(8, 96, (u, v) => {
    const a = v * TAU, s = 0.77 + 0.29 * u;
    const scallop = Math.cos(12 * a + 0.12);
    const r = 13.4 * s * (1 + 0.028 * scallop * s);
    const y = 2.5 - 1.96 * u + 0.38 * scallop * u * (1 - u * 0.4);
    const tone = 0.5 + 0.5 * Math.sin(a * 3.1 + u * 5.5);
    return [new T.Vector3(r * Math.cos(a), y, r * Math.sin(a) * 0.79),
      palette[tone > 0.5 ? 5 : 6].clone().lerp(palette[tone > 0.5 ? 4 : 7], 0.26 + 0.5 * u)];
  });
  put(new T.Mesh(fringeGeometry, skirting), '02 · Glazed lower bell / luminous pleats', body);
  const rim = new T.Mesh(new T.TorusGeometry(1, 0.06, 8, 112), bronze);
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(14.02, 11.05, 1);
  put(rim, '03 · Orbital electrum bell lip', body, [0, 2.29, 0]);

  // The wings are two arched, scallop-cut, genuinely three-dimensional vanes.
  const wingSample = (u, v) => {
    // Front-visible moth vanes: the membrane has real vertical height, a swept
    // leading edge and a shallow depth bow instead of collapsing to a wire.
    const span = Math.sin(Math.PI * u) ** 0.58;
    const centerY = 3.25 + 2.25 * u + 0.42 * Math.sin(Math.PI * u);
    const height = (5.45 - 2.95 * u) * (0.89 + 0.11 * span);
    const y = centerY + (0.5 - v) * height + 0.24 * Math.sin(5.5 * Math.PI * u + v * 2.4);
    const depth = 0.72 + 1.56 * span;
    const z = -0.92 + (0.5 - v) * depth + 0.18 * Math.sin(Math.PI * u);
    const hue = 0.5 + 0.5 * Math.sin(u * 5.7 - v * 2.5 + 0.6);
    const c = palette[4].clone().lerp(palette[6], hue).lerp(palette[5], 0.22 + u * 0.26);
    c.multiplyScalar(0.76 + 0.24 * Math.sin(v * Math.PI));
    return [new T.Vector3(22.6 * u, y, z), c];
  };
  const wingGeometry = gridGeometry(26, 14, wingSample);
  const wingRibs = [];
  for (let k = 0; k < 7; k++) {
    const v = 0.09 + 0.135 * k;
    const points = [];
    for (let i = 0; i <= 9; i++) points.push(wingSample(0.07 + 0.86 * i / 9, v)[0]);
    wingRibs.push({points, radius: k % 3 === 0 ? 0.085 : 0.048, band: k % 2 ? 4 : 5});
  }
  for (let k = 1; k <= 6; k++) {
    const u = 0.08 + k * 0.126;
    wingRibs.push({points: [wingSample(u, 0.09)[0], wingSample(u, 0.31)[0],
      wingSample(u, 0.56)[0], wingSample(u, 0.78)[0], wingSample(u, 0.91)[0]],
      radius: 0.045, band: k % 2 ? 6 : 4});
  }
  const ribGeometry = tubeNetwork(wingRibs, 4, 16);
  const wings = [];
  for (const [name, side] of [['Port', -1], ['Starboard', 1]]) {
    const wing = new T.Group();
    wing.name = `${name} / moon-moth pinion`;
    wing.position.set(side * 7.15, 0, 0);
    wing.scale.x = side;
    body.add(wing);
    put(new T.Mesh(wingGeometry, membrane), `${name} · opaline vane`, wing);
    put(new T.Mesh(ribGeometry, etching), `${name} · structural spectral ribs`, wing);
    wings.push(wing);
  }

  // Raised electrum tracery sketches the six-beat geometry across the crown.
  const crownLines = [];
  for (let k = 0; k < 14; k++) {
    const a = TAU * k / 14;
    const points = [];
    for (let j = 0; j <= 12; j++) {
      const u = 0.23 + 0.73 * j / 12, theta = a + 0.035 * Math.sin(u * 13 + a * 3);
      const r = 13.85 * u * (1 + 0.027 * Math.cos(12 * theta + 0.12) * u * u);
      points.push(new T.Vector3(r * Math.cos(theta),
        2.45 + 8.75 * Math.sqrt(Math.max(0, 1 - u * u)) + 0.48 * Math.cos(12 * theta + 0.12) * u ** 5 + 0.075,
        r * Math.sin(theta) * 0.79));
    }
    crownLines.push({points, radius: k % 2 ? 0.052 : 0.083, band: k % 3 ? 4 : 5});
  }
  for (const u of [0.44, 0.65, 0.83]) {
    const points = [];
    for (let j = 0; j <= 36; j++) {
      const theta = j / 36 * TAU, r = 13.85 * u * (1 + 0.027 * Math.cos(12 * theta + 0.12) * u * u);
      points.push(new T.Vector3(r * Math.cos(theta),
        2.45 + 8.75 * Math.sqrt(1 - u * u) + 0.48 * Math.cos(12 * theta + 0.12) * u ** 5 + 0.07,
        r * Math.sin(theta) * 0.79));
    }
    crownLines.push({points, radius: 0.052, band: 5});
  }
  const tracing = put(new T.Mesh(tubeNetwork(crownLines, 4, 12), etching),
    '04 · Radial circuitry / twelve filigree ribs', body);

  // A small forest of tapered recurved crown-prongs breaks the upper silhouette.
  const spines = [];
  for (let k = 0; k < 9; k++) {
    const a = TAU * k / 9 + 0.1;
    const x = 5.4 * Math.cos(a), z = 5.4 * Math.sin(a);
    const height = k === 0 ? 5.1 : 3.7 + 0.85 * (0.5 + 0.5 * Math.sin(2 * a));
    spines.push({points: [new T.Vector3(x * 0.5, 8.9, z * 0.5),
      new T.Vector3(x * 0.83, 11.4, z * 0.79),
      new T.Vector3(x, 12.1 + height * 0.55, z + 0.28),
      new T.Vector3(x * 1.12, 12.1 + height, z + 0.7)],
      radius: k % 3 === 0 ? 0.58 : 0.4, taper: true, band: k % 2 ? 3 : 4});
  }
  put(new T.Mesh(tubeNetwork(spines, 7, 14), shell), '05 · Crown of recurved moon-spines', body);

  // Ten physically swept, individual tubes share one dynamic vertex buffer.
  const specs = [
    [0, 0.25, 18.8, 0.58], [-2.55, 0.1, 19.6, 0.47], [2.55, 0.1, 19.1, 0.47],
    [-5.15, -0.55, 16.1, 0.4], [5.15, -0.55, 16.4, 0.4],
    [-7.3, -1.65, 13.0, 0.31], [7.3, -1.65, 13.3, 0.31],
    [-3.0, 4.35, 14.2, 0.38], [3.0, 4.35, 14.5, 0.38], [0, -6.0, 17.0, 0.39],
  ];
  const strands = specs.map(([x, z, length, thick], i) => ({x, z, y: 0.45, length, thick,
    phase: i * 2.399 + 0.3, sway: 0.42 + 0.075 * (i % 4)}));
  const tentacleData = createTendrils(strands);
  const tentacleMaterial = filament;
  const tendrils = put(new T.Mesh(tentacleData.geometry, tentacleMaterial),
    '06 · Ten bioluminescent siphon-tentacles', body);
  tendrils.frustumCulled = false;

  // Underside: overlapping armor, luminous socket studs, a detached organ and rings.
  const belly = put(new T.Mesh(new T.SphereGeometry(1, 32, 20), shadow),
    '07 · Recessed ventral keel', body, [0, 0.35, -0.15], [6.8, 1.72, 5.25]);
  const studGeometry = new T.SphereGeometry(1, 6, 4);
  const studMaterial = new T.MeshStandardMaterial({color: 0xffffff, metalness: 0.45,
    roughness: 0.22, emissive: 0x174957, emissiveIntensity: 0.75});
  const studs = new T.InstancedMesh(studGeometry, studMaterial, 20);
  studs.name = 'Ventral socket / twenty violet seed-lights';
  const tempObject = new T.Object3D();
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * TAU, x = 6.45 * Math.cos(a), z = 4.95 * Math.sin(a);
    tempObject.position.set(x, 0.15 + 0.18 * Math.sin(a * 3), z);
    tempObject.scale.set(0.31 + 0.045 * (i % 3), 0.31, 0.31);
    tempObject.rotation.set(0, -a, 0);
    tempObject.updateMatrix();
    studs.setMatrixAt(i, tempObject.matrix);
    studs.setColorAt(i, palette[(i * 3 + 1) % palette.length]);
  }
  studs.instanceMatrix.needsUpdate = true;
  if (studs.instanceColor) studs.instanceColor.needsUpdate = true;
  body.add(studs);

  // Jewel rivets break up the shell into readable, hand-cut nacre plates.
  const rivetGeometry = new T.OctahedronGeometry(1);
  const rivetMaterial = new T.MeshStandardMaterial({color: 0xffffff, metalness: 0.68,
    roughness: 0.21, emissive: 0x1c355c, emissiveIntensity: 0.42});
  const rivets = new T.InstancedMesh(rivetGeometry, rivetMaterial, 42);
  rivets.name = 'Forty-two inlaid pearl rivets';
  let instance = 0;
  for (const u of [0.49, 0.72, 0.88]) {
    const count = u === 0.49 ? 12 : 15;
    for (let k = 0; k < count; k++) {
      const a = TAU * (k + (u === 0.72 ? 0.5 : 0)) / count;
      const r = 13.85 * u * (1 + 0.027 * Math.cos(12 * a + 0.12) * u * u);
      tempObject.position.set(r * Math.cos(a),
        2.45 + 8.75 * Math.sqrt(1 - u * u) + 0.48 * Math.cos(12 * a + 0.12) * u ** 5 + 0.09,
        r * Math.sin(a) * 0.79);
      tempObject.scale.setScalar(0.13 + 0.035 * ((k + count) % 3));
      tempObject.rotation.set(0, a, 0);
      tempObject.updateMatrix();
      rivets.setMatrixAt(instance, tempObject.matrix);
      rivets.setColorAt(instance, palette[(k + Math.round(u * 10)) % palette.length]);
      instance++;
    }
  }
  rivets.instanceMatrix.needsUpdate = true;
  if (rivets.instanceColor) rivets.instanceColor.needsUpdate = true;
  body.add(rivets);

  // One unmistakable front-facing eye: plated sockets, radial vitreous iris,
  // blade pupil and an opal catch-light. The +Z-facing silhouette is the boss's sign.
  const eyePosition = [0, 5.25, 11.35];
  put(new T.Mesh(new T.SphereGeometry(1, 28, 16), shadow), '08 · Hollow ocular socket', body,
    [0, eyePosition[1], eyePosition[2] - 0.08], [2.92, 2.42, 0.76]);
  const bezel = new T.Mesh(new T.TorusGeometry(2.53, 0.235, 12, 72), bronze);
  put(bezel, '09 · Electrum orbital bezel', body, [0, eyePosition[1], eyePosition[2] + 0.52]);
  const innerRing = new T.Mesh(new T.TorusGeometry(2.07, 0.095, 9, 64), darkLive);
  put(innerRing, '10 · Annular mint-gas seal', body,
    [0, eyePosition[1], eyePosition[2] + 0.71]);
  put(new T.Mesh(new T.SphereGeometry(1, 26, 16), iris), '11 · Deep violet glass / eye', body,
    [0, eyePosition[1], eyePosition[2] + 0.48], [1.84, 1.55, 0.51]);
  put(new T.Mesh(new T.SphereGeometry(1, 24, 18), pupilMat), '12 · Obsidian vertical eye-slit', body,
    [0, eyePosition[1], eyePosition[2] + 0.9], [0.53, 1.27, 0.24]);
  const eyeFlare = put(new T.Mesh(new T.SphereGeometry(1, 20, 14), live),
    '13 · Cyan blade in the pupil', body,
    [0.025, eyePosition[1] - 0.03, eyePosition[2] + 1.13], [0.105, 0.78, 0.105]);
  put(new T.Mesh(new T.SphereGeometry(1, 12, 9), new T.MeshBasicMaterial({
    color: 0xffffff, toneMapped: false})), '14 · Icy corneal glint', body,
    [-0.68, eyePosition[1] + 0.72, eyePosition[2] + 1.17], [0.13, 0.18, 0.09]);

  const browPaths = [];
  for (const side of [-1, 1]) {
    browPaths.push({points: [new T.Vector3(side * 2.72, 6.48, 10.12),
      new T.Vector3(side * 2.30, 8.22, 10.1), new T.Vector3(side * 1.4, 8.52, 9.99),
      new T.Vector3(side * 0.65, 8.08, 10.2)], radius: 0.37, band: side < 0 ? 6 : 5});
    browPaths.push({points: [new T.Vector3(side * 2.3, 5.45, 10.25),
      new T.Vector3(side * 1.8, 4.48, 10.31), new T.Vector3(side * 0.8, 4.21, 10.27)],
      radius: 0.18, band: 4});
  }
  put(new T.Mesh(tubeNetwork(browPaths, 8, 15), shell),
    '15 · Hooked scythe-brows / lower eyelids', body);

  // The free-hanging ion pearl dilates and spins its three restraint hoops to warn.
  const coreMaterial = new T.MeshPhysicalMaterial({name: 'Captive moon / living plasma',
    color: 0x92dfff, emissive: 0x30caff, emissiveIntensity: 2.2,
    metalness: 0.16, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08});
  const corePosition = [0, -2.42, 0.3];
  const core = put(new T.Mesh(new T.SphereGeometry(1, 32, 22), coreMaterial),
    '16 · Heart of the eclipse', body, corePosition, [1.28, 1.53, 1.16]);
  const hoops = [];
  for (const [axis, tilt] of [['y', 0.26], ['x', 1.22], ['z', 0.86]]) {
    const hoop = put(new T.Mesh(new T.TorusGeometry(1.76, 0.075, 8, 44), darkLive),
      `17 · Containment gyre / ${axis}`, body, corePosition);
    hoop.scale.set(1, 1.17, 0.92);
    if (axis === 'x') hoop.rotation.x = tilt;
    if (axis === 'y') hoop.rotation.y = tilt;
    if (axis === 'z') hoop.rotation.z = tilt;
    hoops.push(hoop);
  }
  const heartHalo = new T.Mesh(new T.SphereGeometry(1, 20, 14), new T.MeshBasicMaterial({
    color: 0x4925d9, transparent: true, opacity: 0.14, depthWrite: false,
    blending: T.AdditiveBlending, side: T.FrontSide, toneMapped: false}));
  put(heartHalo, '18 · Pre-attack corona', body, corePosition, [2.28, 2.54, 2.12]);

  // Critical mutable state is per boss; no shared material/geometry is animated.
  const fringeGlow = color(0x231556), damageGlow = color(0xff1848);
  root.userData.anim = (t = 0, charge01 = 0, hp01 = 1) => {
    t = Number.isFinite(t) ? t : 0;
    const charge = sat(Number.isFinite(charge01) ? charge01 : 0);
    const hp = sat(Number.isFinite(hp01) ? hp01 : 1);
    const wound = 1 - hp;
    const heartbeat = 0.5 + 0.5 * Math.sin(t * (4.2 + wound * 8.6) + charge * 2.4);
    body.position.y = 0.84 + 0.26 * Math.sin(t * 0.69) + 0.12 * Math.sin(t * 1.41 + 0.7);
    body.rotation.y = 0.025 * Math.sin(t * 0.31);
    body.rotation.z = 0.012 * Math.sin(t * 0.48 + 1.2);

    for (let i = 0; i < wings.length; i++) {
      const wing = wings[i];
      wing.rotation.z = 0.038 * Math.sin(t * 0.92 + i * 0.12) + 0.035 * charge;
      wing.rotation.y = (i ? 1 : -1) * (0.025 * Math.sin(t * 0.64 + 0.7) + 0.055 * charge);
    }

    const pos = tentacleData.geometry.attributes.position;
    let vertex = 0;
    for (const strand of strands) {
      for (let j = 0; j <= tentacleData.segments; j++) {
        const s = j / tentacleData.segments;
        const phase = t * (0.86 + 0.035 * (strand.phase % 4)) + strand.phase;
        const coil = charge * s * s;
        const centerX = strand.x + s * (strand.sway * Math.sin(phase + s * 4.7)
          + 0.22 * Math.sin(t * 0.47 + strand.phase)) * (1 - 0.3 * charge)
          + coil * 1.05 * Math.sin(phase * 1.65 + s * 7.0);
        const centerZ = strand.z + s * (0.46 * Math.cos(phase * 0.82 + s * 5.5)
          + 0.21 * Math.sin(phase + s * 2.2)) + coil * 0.92 * Math.cos(phase * 1.48 + s * 6.2);
        const radius = strand.thick * (1 - 0.91 * s) * (0.83 + 0.17 * Math.sin(s * Math.PI));
        for (let k = 0; k <= tentacleData.sides; k++) {
          const a = TAU * (k % tentacleData.sides) / tentacleData.sides + strand.phase;
          pos.setXYZ(vertex++, centerX + Math.cos(a) * radius,
            strand.y - strand.length * s + 0.18 * Math.sin(phase + s * 4) * s,
            centerZ + Math.sin(a) * radius);
        }
      }
    }
    pos.needsUpdate = true;
    tentacleData.geometry.computeVertexNormals();

    const throb = 0.78 + 0.22 * Math.sin(t * 5.3);
    shell.emissive.setRGB(0.13 + wound * 0.45, 0.055 + charge * 0.12, 0.25 - wound * 0.14);
    shell.emissiveIntensity = 0.34 + wound * 0.94 + charge * 0.15;
    shell.color.setRGB(1, 1 - wound * 0.12, 1 - wound * 0.18);
    membrane.emissive.setRGB(0.12 + wound * 0.48, 0.045 + charge * 0.16, 0.24 - wound * 0.16);
    membrane.opacity = 0.8 + charge * 0.1;
    skirting.emissive.lerpColors(fringeGlow, damageGlow, wound * 0.74);
    skirting.emissiveIntensity = 0.45 + charge * 0.47 + wound * 0.42;
    filament.emissive.setRGB(0.2 + wound * 0.7, 0.05 + charge * 0.22, 0.43 - wound * 0.28);
    tentacleMaterial.emissiveIntensity = 0.78 + charge * 1.65 + 0.24 * throb + wound * 0.64;
    tracing.material.emissiveIntensity = 0.42 + charge * 1.35 + 0.24 * throb;
    bronze.emissiveIntensity = 0.62 + charge * 1.05 + wound * 0.6;
    iris.emissiveIntensity = 0.92 + charge * 1.65 + wound * 0.75;
    eyeFlare.scale.set(0.105 + 0.075 * charge, 0.68 + 0.35 * charge + heartbeat * 0.09, 0.105);
    darkLive.emissiveIntensity = 0.9 + charge * 2.1 + wound * 0.8;
    coreMaterial.emissive.setRGB(0.12 + charge * 0.42, 0.58 + charge * 0.38 - wound * 0.2,
      1 + charge * 0.28 - wound * 0.68);
    coreMaterial.emissiveIntensity = (1.65 + charge * 5.5 + wound * 1.4) * (0.88 + heartbeat * 0.22);
    core.scale.set(1.28 * (1 + 0.16 * charge + heartbeat * 0.035),
      1.53 * (1 + 0.21 * charge + heartbeat * 0.04), 1.16 * (1 + 0.16 * charge));
    core.rotation.y = t * (0.23 + charge * 1.85);
    core.rotation.z = 0.15 * Math.sin(t * 0.61);
    for (let i = 0; i < hoops.length; i++) {
      const phase = t * (0.45 + i * 0.12) * (1 + charge * 3.8) + i * 1.73;
      hoops[i].rotation.set(i === 0 ? 0.26 : i === 1 ? 1.22 : 0,
        i === 0 ? phase : i === 1 ? 0.16 * Math.sin(phase) : 0,
        i === 2 ? phase : i === 1 ? 0.86 : 0);
    }
    heartHalo.material.opacity = 0.12 + charge * 0.3 + heartbeat * 0.06;
    heartHalo.scale.setScalar(1 + charge * 0.29 + heartbeat * 0.045);
    belly.material.emissive.setRGB(
      0.1 + wound * 0.48, 0.04 + charge * 0.13, 0.17 + charge * 0.25);
  };
  root.userData.anim(0, 0, 1);
  return root;
}