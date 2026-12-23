import * as T from 'three';

// RIFTWAKE | Pelagic fleet. Y up, weapons fire along +Z. All shapes are built
// directly into material batches; a plate, a stencil and a rivet cost no nodes.
const TAU = Math.PI * 2;
const INK = 0x0b111b, VOID = 0x05080e, CARBON = 0x1c2531, IRON = 0x344050;
const BLUE = 0x233c58, NAVY = 0x14283d, SLATE = 0x405368, TITAN = 0x697b8b;
const STEEL = 0x93a2a8, NICKEL = 0xc0c8c8, GOLD = 0xffb526, OCHRE = 0xb16b16;
const BLOOD = 0xa30912, RED = 0xff1018, FIRE = 0xff3c14, HOT = 0xffac54, SUN = 0xfff1c6;
const colors = new Map();
function rgb(hex) {
  if (!colors.has(hex)) colors.set(hex, new T.Color(hex));
  return colors.get(hex);
}

// A shared, mipmapped patina. All channels are linear: scuffs affect both
// the coating and the width of the specular reflections. No asset loading.
let patina;
function weathering() {
  if (patina) return patina;
  const n = 256, data = new Uint8Array(n * n * 4);
  let seed = 907;
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const dust = Float32Array.from({ length: n * n }, rand);
  function noise(x, y) {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    const t = (a, b) => dust[(a & 255) + n * (b & 255)];
    return (1 - v) * (t(i, j) * (1 - u) + t(i + 1, j) * u) + v * (t(i, j + 1) * (1 - u) + t(i + 1, j + 1) * u);
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = x + n * y;
      const value = 138 + 40 * dust[k] + 34 * noise(x / 4, y / 21) + 61 * noise(x / 18, y / 16);
      data.fill(value, 4 * k, 4 * k + 3);
      data[4 * k + 3] = 255;
    }
  }
  for (let i = 0; i < 460; i++) {
    const x = rand() * n, y = rand() * n, slope = rand() - 0.5;
    const len = 1 + 16 * rand() ** 4, level = i % 3 === 0 ? 254 : 104;
    for (let j = 0; j < len; j++) {
      const k = 4 * (((x + slope * j) & 255) + ((y + j) & 255) * n);
      if (rand() > 0.25) data.fill(level, k, k + 3);
    }
  }
  patina = new T.DataTexture(data, n, n);
  patina.wrapS = patina.wrapT = T.RepeatWrapping;
  patina.generateMipmaps = true;
  patina.magFilter = T.LinearFilter;
  patina.minFilter = T.LinearMipmapLinearFilter;
  patina.needsUpdate = true;
  return patina;
}

class Batch {
  constructor(name, kind = 'paint') {
    this.name = name;
    this.kind = kind;
    this.xyz = [];
    this.rgb = [];
    this.indices = [];
  }

  vertex(p, color, alpha = 1) {
    const c = rgb(color);
    this.xyz.push(...p);
    this.rgb.push(c.r, c.g, c.b);
    if (this.kind === 'aura') this.rgb.push(alpha);
  }

  face(color, points) {
    const start = this.xyz.length / 3;
    if (Array.isArray(color)) points.forEach((p, i) => this.vertex(p, color[i]));
    else for (const p of points) this.vertex(p, color);
    for (let i = 2; i < points.length; i++) this.indices.push(start, start + i - 1, start + i);
  }

  geometry(scale) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb, this.kind === 'aura' ? 4 : 3));
    g.setIndex(this.indices);
    if (this.kind === 'paint' || this.kind === 'metal') {
      g.computeVertexNormals();
      const uv = new Float32Array(this.xyz.length / 3 * 2);
      for (let i = 0, k = 0; i < this.xyz.length; i += 3) {
        uv[k++] = (this.xyz[i] + 0.41 * this.xyz[i + 1]) * scale;
        uv[k++] = (this.xyz[i + 2] - 0.87 * this.xyz[i + 1]) * scale;
      }
      g.setAttribute('uv', new T.BufferAttribute(uv, 2));
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }
}

// Mirror only the new faces. Reversing winding keeps every material single-sided.
function pair(batches, drawRight) {
  const starts = batches.map(b => [b.xyz.length, b.rgb.length, b.indices.length]);
  drawRight();
  batches.forEach(({ xyz, rgb, indices }, k) => {
    const [p, c, i] = starts[k];
    const offset = (xyz.length - p) / 3;
    for (let j = p, n = xyz.length; j < n; j += 3) xyz.push(-xyz[j], xyz[j + 1], xyz[j + 2]);
    for (let j = c, n = rgb.length; j < n; j++) rgb.push(rgb[j]);
    for (let j = i, n = indices.length; j < n; j += 3) {
      indices.push(indices[j] + offset, indices[j + 2] + offset, indices[j + 1] + offset);
    }
  });
}

// Only immutable buffers are shared by a formation. Materials and moving parts
// are local to each instance, including the charge response of the optics.
function assemble(name, buffers) {
  const root = new T.Group();
  root.name = name;
  for (const { name, geometry, kind } of buffers) {
    let mat;
    if (kind === 'aura') {
      mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, fog: false,
        blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
    } else if (kind === 'lamp') {
      mat = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    } else {
      const steel = kind === 'metal', finish = weathering();
      mat = new T.MeshStandardMaterial({ vertexColors: true,
        map: finish, roughnessMap: finish, aoMap: finish,
        metalness: steel ? 0.75 : 0.54, roughness: steel ? 0.465 : 0.57 });
    }
    mat.name = name;
    const mesh = new T.Mesh(geometry, mat);
    mesh.name = name;
    root.add(mesh);
  }
  return root;
}

function bake(batches, scale) {
  return batches.map(b => ({ name: b.name, geometry: b.geometry(scale), kind: b.kind }));
}

const mix = (a, b, s) => a.map((v, i) => v + (b[i] - v) * s);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const shift = (p, d, k) => p.map((v, i) => v + d[i] * k);
function unitCross([x, y, z], [u, v, w]) {
  const a = y * w - z * v, b = z * u - x * w, c = x * v - y * u;
  const len = Math.hypot(a, b, c) || 1;
  return [a / len, b / len, c / len];
}
const normal = q => unitCross(sub(q[1], q[0]), sub(q[3], q[0]));

// A quad is also a local coordinate frame for inlaid markings and raised panels.
function patch(q, u0, v0, u1, v1, height, skew = 0) {
  const n = normal(q);
  function p(u, v) {
    return shift(mix(mix(q[0], q[1], u), mix(q[3], q[2], u), v), n, height);
  }
  return [p(u0, v0), p(u1, v0 + skew), p(u1, v1 + skew), p(u0, v1)];
}
function stripe(b, color, q, ...args) { b.face(color, patch(q, ...args)); }

function join(b, a, c, paint) {
  const sides = [];
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    const side = [a[i], a[j], c[j], c[i]];
    b.face(Array.isArray(paint) ? paint[i] : paint, side);
    sides.push(side);
  }
  return sides;
}
function tile(b, color, q, height, edge = IRON, bevel = 0.06) {
  const top = patch(q, bevel, bevel, 1 - bevel, 1 - bevel, height);
  join(b, q, top, edge);
  b.face(color, top);
  return top;
}

// Rib coordinates: [station, transverse centre, vertical centre, half widths...].
// Longitudinal ribs run along +Z, wings along +X (aft to fore), fins along +Y.
// The returned strips order the roof, port bevel, port side, ... clockwise in UV.
function hull(b, paint, rows, axis = 'z', cut = 0.68, cap = CARBON) {
  const profile = [[cut, 1], [-cut, 1], [-1, 0.34], [-1, -0.38],
    [-cut, -1], [cut, -1], [1, -0.38], [1, 0.34]];
  let prev;
  const strips = [];
  for (const [s, x, y, w, h] of rows) {
    const rib = profile.map(([u, v]) => {
      if (axis === 'x') return [s, y + h * v, x - w * u];
      if (axis === 'y') return [x + w * u, s, y - h * v];
      return [x + w * u, y + h * v, s];
    });
    if (prev) strips.push(join(b, prev, rib, paint));
    else b.face(cap, rib.slice().reverse());
    prev = rib;
  }
  b.face(cap, prev);
  return strips;
}
const skin = (top, trim = SLATE, side = NAVY, belly = CARBON) =>
  [top, trim, side, IRON, belly, IRON, side, trim];

// Turn a section in Z/radius coordinates. Ascending Z makes an exterior;
// returning down the bore makes an actual recessed interior, not a decal.
function turn(b, x, y, profile, count, start = 0, sweep = TAU) {
  let prev;
  const open = profile.length > 2 && sweep < TAU - 0.0001;
  for (let i = 0; i <= count; i++) {
    const a = start + sweep * i / count, u = Math.cos(a), v = Math.sin(a);
    const points = profile.map(([z, r]) => [x + u * r, y + v * r, z]);
    if (prev) {
      for (let j = 0; j < points.length - 1; j++) {
        const [, r, color, fade] = profile[j];
        if (color == null) continue;
        if (r === 0) b.face(color, [prev[j], points[j + 1], prev[j + 1]]);
        else if (profile[j + 1][1] === 0) b.face(color, [prev[j], points[j], points[j + 1]]);
        else b.face(fade ? [color, color, fade, fade] : color, [prev[j], points[j], points[j + 1], prev[j + 1]]);
      }
    }
    if (open && i === 0) b.face(CARBON, points);
    if (open && i === count) b.face(CARBON, points.slice().reverse());
    prev = points;
  }
}
function ring(b, color, x, y, z, outer, inner, segments = 16) {
  turn(b, x, y, [[z, outer, color], [z, inner]], segments);
}

// Vertex-alpha falloff: no textures, sprites, lights or post-processing required.
function flare(b, x, y, z, w, h, color, alpha, steps = 16) {
  const first = b.xyz.length / 3;
  b.vertex([x, y, z], color, alpha);
  for (const [r, strength] of [[0.36, 0.40], [1, 0]]) {
    const k = b.xyz.length / 3;
    for (let i = 0; i < steps; i++) {
      const a = TAU * i / steps, j = (i + 1) % steps;
      b.vertex([x + w * r * Math.cos(a), y + h * r * Math.sin(a), z], color, alpha * strength);
      if (r === 1) b.indices.push(k + i - steps, k + i, k + j, k + i - steps, k + j, k + j - steps);
      else b.indices.push(first, k + i, k + j);
    }
  }
}

// Slashed rescue-yellow paint, with small chips of exposed primer at the edge.
function warning(b, q, n, h) {
  b.face(INK, q);
  const pitch = 1 / (n + 0.65);
  for (let i = 0; i < n; i++) {
    const v = (i + 0.10) * pitch;
    stripe(b, GOLD, q, 0.04, v, 0.96, v + 0.53 * pitch, h, 0.7 * pitch);
  }
}
function scuffs(b, q, h, count) {
  // Deterministic nicks along the leading lip, never per-frame randomness.
  for (let i = 0; i < count; i++) {
    const t = (i * 0.618034 + 0.135) % 0.93;
    const nick = patch(q, 0.975 - (i % 3) * 0.012, t, 1, t + 0.016 * (1 + i % 4), h, -0.015);
    b.face(i % 3 ? TITAN : STEEL, [nick[0], nick[1], nick[2]]);
  }
}

// S-09 Needler — swept, broken gull wings, two long harpoons and one optical slit.
function buildHunter() {
  const a = new Batch('Needler / carapace');
  const m = new Batch('Needler / tungsten', 'metal');
  const l = new Batch('Needler / reticle', 'lamp');
  const f = new Batch('Needler / corona', 'aura');
  const batches = [a, m, l, f];

  const spine = hull(a, skin(BLUE, SLATE, CARBON), [
    [-2.14, 0, 0.08, 0.26, 0.14], [-1.29, 0, 0.08, 0.53, 0.30],
    [-0.28, 0, 0.04, 0.72, 0.46], [0.84, 0, 0.02, 0.63, 0.38],
    [1.42, 0, 0.01, 0.42, 0.24], [1.76, 0, 0.00, 0.16, 0.13]
  ], 'z', 0.51, INK);
  const crest = hull(a, skin(NAVY, BLUE, IRON), [
    [-1.67, 0, 0.30, 0.12, 0.035], [-0.55, 0, 0.46, 0.32, 0.115],
    [0.17, 0, 0.42, 0.29, 0.115], [1.38, 0, 0.21, 0.085, 0.047]
  ], 'z', 0.38);
  for (let i = 0; i < 4; i++) {
    stripe(m, INK, spine[0][0], 0.13, 0.16 + i * 0.18, 0.87, 0.26 + i * 0.18, 0.006);
  }
  // Vented lid over the dorsal sensor bus.
  const lid = panel(a, CARBON, patch(crest[1][0], 0.011, 0.009, 0.989, 0.963, 0.005), 0.021);
  radiator(m, patch(lid, 0.112, 0.056, 0.89, 0.69, 0.005), 6, 0.017);
  stripe(l, FIRE, lid, 0.26, 0.82, 0.74, 0.90, 0.008);
  const dart = panel(a, NAVY, patch(crest[2][0], 0.02, 0.026, 0.98, 0.91, 0.01), 0.018);
  stripe(m, STEEL, dart, 0.46, 0.14, 0.54, 0.79, 0.003);
  const skid = hull(m, skin(IRON, TITAN, INK), [
    [-1.10, 0, -0.24, 0.20, 0.12], [0.32, 0, -0.39, 0.39, 0.18],
    [1.38, 0, -0.27, 0.27, 0.085], [1.96, 0, -0.164, 0.082, 0.045]
  ], 'z', 0.34);

  for (const seg of skid) {
    const pad = panel(a, NAVY, patch(seg[4], 0.026, 0.042, 0.978, 0.953, 0.007), 0.021);
    stripe(l, RED, pad, 0.31, 0.084, 0.69, 0.83, 0.005);
    stripe(l, FIRE, pad, 0.46, 0.47, 0.54, 0.84, 0.009);
  }
  pair(batches, () => {
    // Broad first feather and raised, backward-raked wingtip.
    const wing = hull(a, [BLUE, SLATE, INK, TITAN, NAVY, CARBON, INK, IRON], [
      [0.39, -0.30, 0.045, 1.38, 0.195], [1.18, -0.39, -0.03, 1.30, 0.16],
      [2.24, -0.76, 0.10, 0.77, 0.105], [2.70, -1.11, 0.27, 0.47, 0.068],
      [3.00, -1.80, 0.54, 0.086, 0.022]
    ], 'x', 0.76);
    for (let i = 1; i <= 3; i++) {
      const [roof, bevel, wall] = wing[i];
      const plate = tile(a, i === 2 ? NAVY : BLUE, patch(roof, 0.025, 0.02, 0.98, 0.977, 0.006),
        0.029, [CARBON, TITAN, CARBON, SLATE], 0.036);
      stripe(m, IRON, plate, 0.30, 0, 0.322, 0.99, 0.005);
      stripe(l, i === 2 ? FIRE : RED, wall, 0.12, 0.055, 0.85, 0.93, 0.002);
      stripe(m, STEEL, bevel, 0.74, 0.05, 0.90, 0.94, 0.004);
      if (i === 1) {
        warning(a, patch(plate, 0.56, 0.40, 0.99, 0.95, 0.012), 4, 0.004);
        for (let j = 0; j < 5; j++) {
          const u = 0.06 + 0.045 * j;
          stripe(m, INK, plate, u, 0.18, u + 0.027, 0.68 - 0.047 * j, 0.009, 0.04);
        }
        scuffs(m, plate, 0.015, 7);
        const lock = panel(m, NAVY, patch(plate, 0.34, 0.11, 0.95, 0.344, 0.01), 0.025);
        stripe(m, STEEL, lock, 0.09, 0.15, 0.84, 0.21, 0.006);
        stripe(l, RED, lock, 0.70, 0.34, 0.84, 0.84, 0.005);
        stripe(a, INK, plate, 0.361, 0.52, 0.424, 0.94, 0.007, -0.08);
        stripe(a, NICKEL, plate, 0.437, 0.56, 0.454, 0.87, 0.007, -0.037);
        tile(m, TITAN, patch(bevel, 0.04, 0.14, 0.97, 0.24, 0.012), 0.019, IRON);
        for (let k = 0; k < 4; k++) {
          const v = 0.194 + k * 0.208;
          tile(m, CARBON, patch(wall, 0, v, 1, v + 0.037, 0.006), 0.016, TITAN);
        }
      } else if (i === 2) {
        stripe(a, GOLD, plate, 0, 0.18, 1, 0.35, 0.008, 0.14);
        stripe(m, STEEL, plate, 0.27, 0.46, 1, 0.51, 0.008, 0.14);
      }
    }
    const spur = hull(a, skin(NAVY, TITAN), [
      [1.10, -0.16, -0.10, 0.59, 0.074], [1.70, -0.12, -0.22, 0.57, 0.047],
      [2.57, -0.62, -0.15, 0.075, 0.017]
    ], 'x', 0.62);
    const blade = panel(a, BLUE, patch(wing[1][4], 0.026, 0.036, 0.963, 0.957, 0.009), 0.018);
    warning(a, patch(blade, 0.11, 0.34, 0.43, 0.84, 0.009), 4, 0.004);
    stripe(l, RED, blade, 0.56, 0.17, 0.612, 0.94, 0.007);
    stripe(l, FIRE, spur[1][2], 0, 0.12, 1, 0.87, 0.003);
    const brace = panel(m, IRON, patch(spur[1][0], 0.06, 0.025, 0.94, 0.913, 0.007), 0.018);
    stripe(a, GOLD, brace, 0.03, 0.39, 0.95, 0.52, 0.006, 0.17);
    // Armoured turbine shoulder. The dark gaps expose the silver load path.
    const pod = hull(a, skin(NAVY, BLUE, CARBON), [
      [-2.22, 0.74, 0.087, 0.245, 0.201], [-1.14, 0.78, 0.12, 0.356, 0.302],
      [-0.22, 0.83, 0.066, 0.402, 0.345], [0.72, 0.90, -0.012, 0.338, 0.268],
      [1.20, 0.97, -0.08, 0.235, 0.153]
    ], 'z', 0.63, INK);
    for (let i = 1; i < 4; i++) {
      const plate = tile(a, i === 2 ? SLATE : BLUE, patch(pod[i][0], 0.03, 0.027, 0.97, 0.95, 0.005),
        0.049, [INK, TITAN, IRON, NAVY]);
      if (i === 1) {
        radiator(m, patch(plate, 0.18, 0.044, 0.84, 0.961, 0.011), 6, 0.026);
      } else {
        stripe(m, NICKEL, plate, 0.095, 0.01, 0.16, 0.99, 0.007);
        scuffs(m, plate, 0.009, 4);
        const hatch = panel(a, i === 2 ? NAVY : BLUE, patch(plate, 0.22, 0.062, 0.9, 0.929, 0.008), 0.016);
        if (i === 2) {
          stripe(a, GOLD, hatch, 0.11, 0.20, 0.85, 0.283, 0.007, 0.09);
          stripe(m, TITAN, hatch, 0.11, 0.347, 0.65, 0.37, 0.009, 0.059);
          radiator(m, patch(hatch, 0.16, 0.495, 0.79, 0.94, 0.006), 4, 0.012);
        } else {
          stripe(a, INK, hatch, 0.15, 0.13, 0.82, 0.36, 0.008);
          stripe(l, RED, hatch, 0.22, 0.22, 0.74, 0.28, 0.012);
          for (let j = 0; j < 3; j++) stripe(m, STEEL, hatch, 0.2, 0.53 + j * 0.1, 0.52 + j * 0.11, 0.58 + j * 0.1, 0.006);
        }
      }
    }
    for (const j of [1, 2, 3]) {
      const recess = panel(a, IRON, patch(pod[j][4], 0.075, 0.048, 0.95, 0.91, 0.012), 0.029);
      if (j === 2) radiator(m, patch(recess, 0.16, 0.05, 0.87, 0.89, 0.008), 5, 0.017);
      else stripe(a, GOLD, recess, 0.65, 0.21, 0.82, 0.84, 0.01);
    }
    const duct = panel(a, NAVY, patch(pod[2][7], 0.11, 0.063, 0.953, 0.924, 0.009), 0.019);
    radiator(m, patch(duct, 0.09, 0.056, 0.783, 0.79, 0.008), 5, 0.011);
    stripe(m, STEEL, duct, 0.05, 0.863, 0.88, 0.92, 0.007);
    const intake = [[0.755, -0.18, 1.218], [1.144, -0.18, 1.218],
      [1.167, 0.026, 1.218], [0.83, 0.026, 1.218]];
    m.face(INK, intake);
    for (let i = 0; i < 3; i++) stripe(l, i ? RED : FIRE, intake, 0.07, 0.14 + 0.27 * i, 0.91, 0.269 + 0.27 * i, 0.004);
    turn(m, 0.74, 0.087, [[-2.22, 0.19, IRON], [-2.50, 0.205, TITAN],
      [-2.50, 0.235, IRON], [-2.29, 0.259, CARBON], [-2.02, 0.25]], 10);
    turn(l, 0.74, 0.087, [[-2.38, 0, HOT], [-2.38, 0.10, RED], [-2.38, 0.197]], 10);
    // Split turbine cuffs and the cooling line running outboard of the nacelle.
    for (let j = 0; j < 10; j++) {
      turn(m, 0.74, 0.087, [[-2.46, 0.237, TITAN], [-2.405, 0.256, IRON],
        [-2.32, 0.266, CARBON], [-2.27, 0.223]], 1, j * TAU / 10, 0.49);
    }
    conduit(m, IRON, [1.02, 0.026, -1.98], [1.187, 0.066, -0.16], 0.048);
    const tail = hull(a, skin(IRON, SLATE, BLUE), [
      [0.19, 0.86, -1.02, 0.128, 0.824], [0.41, 1.00, -1.28, 0.094, 0.67],
      [0.86, 1.37, -1.82, 0.043, 0.35], [0.96, 1.47, -2.07, 0.026, 0.21]
    ], 'y', 0.50, TITAN);
    for (const side of [2, 6]) {
      stripe(a, GOLD, tail[1][side], 0, 0.58, 1, 0.73, 0.004, 0.09);
      stripe(a, INK, tail[1][side], 0, 0.77, 1, 0.87, 0.004, 0.09);
    }
    const rootPlate = panel(a, NAVY, patch(tail[0][6], 0.036, 0.01, 0.955, 0.981, 0.005), 0.018);
    stripe(m, STEEL, rootPlate, 0.18, 0.44, 0.72, 0.49, 0.006, 0.19);
    stripe(a, INK, tail[1][6], 0.057, 0.17, 0.934, 0.215, 0.009, 0.121);
    stripe(l, RED, tail[2][4], 0, 0, 1, 1, 0.004);
    hull(m, skin(IRON, SLATE, NAVY), [
      [-0.65, 1.32, -1.30, 0.029, 0.17], [-0.16, 1.07, -0.79, 0.109, 0.59]
    ], 'y', 0.45);

    // Rail gun shroud and nested muzzle, separate from the engine face.
    const rail = hull(a, skin(NAVY, SLATE, CARBON), [
      [-1.39, 1.35, -0.029, 0.077, 0.077], [-0.01, 1.28, -0.08, 0.193, 0.195],
      [1.02, 1.23, -0.175, 0.166, 0.163], [1.68, 1.17, -0.25, 0.121, 0.118]
    ], 'z', 0.52);
    stripe(a, GOLD, rail[1][0], 0.08, 0.61, 0.91, 0.78, 0.006, 0.08);
    stripe(l, RED, rail[2][6], 0.17, 0.10, 0.82, 0.89, 0.005);
    radiator(m, patch(rail[1][7], 0.094, 0.09, 0.84, 0.81, 0.008), 5, 0.012);
    const runner = panel(m, IRON, patch(rail[2][0], 0.05, 0.11, 0.94, 0.93, 0.006), 0.016);
    stripe(a, GOLD, runner, 0.06, 0.68, 0.94, 0.81, 0.008);
    for (const z of [1.84, 1.98]) {
      turn(m, 1.17, -0.25, [[z, 0.077, IRON], [z + 0.009, 0.094, CARBON],
        [z + 0.042, 0.094, STEEL], [z + 0.054, 0.078]], 8);
    }
    turn(m, 1.17, -0.25, [[2.276, 0.105, OCHRE], [2.316, 0.105]], 8);
    turn(m, 1.17, -0.25, [[1.65, 0.118, STEEL], [1.75, 0.118, INK], [1.75, 0.078, TITAN],
      [2.14, 0.078, IRON], [2.18, 0.103, CARBON], [2.44, 0.103, STEEL],
      [2.50, 0.084, INK], [2.50, 0.059, CARBON], [2.46, 0.059]], 8);
    ring(l, FIRE, 1.17, -0.25, 2.47, 0.060, 0, 8);
    flare(f, 1.17, -0.25, 2.505, 0.187, 0.156, FIRE, 0.52, 8);

    // Tapered brow, with the single optical ribbon folded around both cheeks.
    const brow = hull(a, skin(BLUE, SLATE, NAVY), [
      [-0.39, 0.42, 0.30, 0.18, 0.12], [0.56, 0.41, 0.255, 0.304, 0.17],
      [1.31, 0.39, 0.214, 0.285, 0.139], [1.90, 0.128, 0.156, 0.124, 0.041]
    ], 'z', 0.42, TITAN);
    stripe(m, NICKEL, brow[1][7], 0.66, 0.035, 0.77, 0.95, 0.008);
    stripe(m, IRON, brow[1][0], 0.07, 0.67, 0.95, 0.73, 0.007, 0.06);
    stripe(l, RED, brow[2][6], 0.02, 0.07, 0.45, 0.96, 0.006);
    const temple = panel(a, NAVY, patch(brow[1][0], 0.044, 0.07, 0.951, 0.647, 0.013), 0.016);
    radiator(m, patch(temple, 0.17, 0.14, 0.85, 0.834, 0.009), 4, 0.012);
    const mask = panel(a, BLUE, patch(brow[2][7], 0.053, 0.025, 0.945, 0.958, 0.016), 0.015);
    stripe(a, INK, mask, 0.44, 0.04, 0.54, 0.87, 0.006, 0.08);
    stripe(l, FIRE, mask, 0.48, 0.19, 0.52, 0.55, 0.011, 0.042);
    scuffs(m, mask, 0.009, 4);
    const eye = [[0, -0.188, 1.986], [0.65, 0.013, 1.406], [0.65, 0.165, 1.406], [0, 0.14, 1.986]];
    a.face(VOID, eye);
    stripe(l, RED, eye, 0, 0.18, 0.94, 0.80, 0.009);
    stripe(l, HOT, eye, 0, 0.38, 0.59, 0.61, 0.016);
    for (const u of [0.684, 0.765, 0.846]) {
      stripe(m, INK, eye, u, 0.07, u + 0.034, 0.89, 0.02, 0.054);
    }
    hull(m, skin(TITAN, STEEL, IRON), [
      [0.29, 0.50, -0.18, 0.162, 0.116], [1.34, 0.51, -0.09, 0.13, 0.096],
      [1.89, 0.209, -0.17, 0.105, 0.060], [2.16, 0.15, -0.19, 0.036, 0.019]
    ], 'z', 0.46);
  });
  turn(m, 0, -0.014, [[1.768, 0.191, IRON], [1.98, 0.179, STEEL], [2.026, 0.146, INK],
    [2.026, 0.123]], 8, Math.PI / 8);
  turn(l, 0, -0.014, [[2.027, 0.127, FIRE, HOT], [2.052, 0.063, SUN], [2.065, 0]], 8, Math.PI / 8);
  flare(f, 0, -0.014, 2.09, 0.67, 0.46, RED, 0.81);
  flare(f, 0, -0.014, 2.094, 1.06, 0.059, FIRE, 0.83, 8);
  // Keep the bounding centre on the gameplay origin, not at the root of the fins.
  const buffers = bake(batches, 0.63);
  for (const part of buffers) part.geometry.translate(0, -0.157, 0);
  return buffers;
}

let hunterBuffers;
export function makeHunter() {
  const root = assemble('RIFTWAKE / S-09 Needler', hunterBuffers ??= buildHunter());
  const lamps = root.getObjectByName('Needler / reticle').material;
  const aura = root.getObjectByName('Needler / corona').material;
  root.userData.anim = (timeSeconds = 0, charge01 = 0, hp01 = 1) => {
    const pulse = hp01 * Math.sin(timeSeconds * 6) + (1 - hp01) * Math.sin(timeSeconds * 14);
    lamps.color.setRGB(1.06, 0.86 + charge01 * 1.45, 0.88 + charge01 * 0.82);
    aura.opacity = 0.75 + 0.13 * pulse + 0.64 * charge01;
  };
  root.userData.anim();
  return root;
}

// Small-scale relief. Local coordinates of a plate never depend on world axes.
function panel(a, color, q, depth, bevel = 0.044) {
  a.face(INK, q);
  return tile(a, color, patch(q, 0.018, 0.016, 0.982, 0.984, depth * 0.09), depth,
    [IRON, SLATE, TITAN, CARBON], bevel);
}
function radiator(m, q, fins, h) {
  m.face(VOID, q);
  for (let j = 0; j < fins; j++) {
    const v = (j + 0.12) / fins;
    tile(m, j % 4 === 1 ? SLATE : IRON, patch(q, 0.045, v, 0.955, v + 0.55 / fins, h * 0.14),
      h, [TITAN, IRON, INK, CARBON], 0.085);
  }
}
function conduit(b, color, a, c, r, sides = 6) {
  const dir = sub(c, a);
  const u = unitCross(dir, Math.abs(dir[1]) > Math.abs(dir[2]) ? [0, 0, 1] : [0, 1, 0]);
  const v = unitCross(dir, u);
  function rim(p) {
    return Array.from({ length: sides }, (_, i) => {
      const theta = (i + 0.5) * TAU / sides;
      return shift(shift(p, u, Math.cos(theta) * r), v, Math.sin(theta) * r);
    });
  }
  const r0 = rim(a), r1 = rim(c);
  join(b, r0, r1, color);
  b.face(IRON, r0.reverse());
  b.face(IRON, r1);
}

// AZ-01 | Crown of the Deep. The lobed coil housing, two rotors and the
// firing diaphragm are independent, but all turn about the local +Z axis.
function mainCoil({ a, m, l, f, iris, stator, rotor, plasma }) {
  turn(m, 0, 0, [
    [3.8, 4.28, IRON], [7.5, 4.63, TITAN], [8.4, 4.63, CARBON], [9.6, 4.38, INK],
    [9.95, 4.26, STEEL], [10.17, 4.10, IRON], [10.17, 3.95, CARBON], [9.84, 3.83, INK],
    [9.76, 3.51, TITAN], [10.12, 3.44, SLATE], [10.12, 3.24, VOID], [8.44, 2.67, IRON],
    [8.36, 2.58, INK], [8.24, 0]
  ], 48);
  // Armour clamps have exposed steel steps, recessed black channels and hot ends.
  for (let i = 0; i < 12; i++) {
    const t = i * TAU / 12, major = i % 3 === 0;
    const z = major ? 11.36 : 10.78, r = major ? 5.06 : 4.64;
    turn(a, 0, 0, [[6.6, r, NAVY], [9.54, r, BLUE], [z - 0.18, r - 0.24, SLATE],
      [z, 4.05, CARBON], [z - 0.12, 3.88, INK], [9.89, 3.88]], 3, t - 0.187, 0.374);
    turn(m, 0, 0, [[9.95, 4.33, TITAN], [z + 0.03, 4.14, IRON],
      [z + 0.09, 4.01, CARBON], [z - 0.02, 3.95]], 2, t - 0.083, 0.166);
    turn(l, 0, 0, [[z + 0.10, 4.12, FIRE], [z + 0.14, 4.04]], 2, t - 0.063, 0.126);
    turn(l, 0, 0, [[9.92, 3.85, RED], [10.03, 3.64, BLOOD], [10.01, 3.54]], 4, t + 0.021, 0.475);
    const p = t + 0.262;
    conduit(m, TITAN, [4.35 * Math.cos(p), 4.35 * Math.sin(p), 7.7],
      [4.19 * Math.cos(p), 4.19 * Math.sin(p), 10.02], 0.124);
  }
  ring(l, RED, 0, 0, 10.14, 3.33, 3.255, 48);
  // Heat-sink teeth turn opposite the emissive induction arcs inside the bore.
  for (let i = 0; i < 24; i++) {
    const t = i * TAU / 24, long = i % 3 === 0;
    turn(stator, 0, 0, [[9.05, 2.94, CARBON], [10.01, 3.18, long ? STEEL : IRON],
      [10.07, long ? 2.79 : 2.96, IRON], [9.0, 2.64]], 2, t, long ? 0.218 : 0.161);
    turn(rotor, 0, 0, [[9.31, 2.74, long ? FIRE : RED], [9.43, long ? 2.30 : 2.55]], 2, t, 0.19);
  }
  turn(m, 0, 0, [[8.44, 2.09, IRON], [9.18, 2.30, STEEL], [9.35, 2.28, CARBON],
    [9.35, 2.07, INK], [8.62, 1.86]], 40);
  for (let i = 0; i < 6; i++) {
    turn(iris, 0, 0, [[8.86, 2.05, BLOOD], [9.02, 1.90, FIRE], [9.27, 1.64, RED],
      [9.54, 1.39]], 5, i * TAU / 6 + 0.012, TAU / 6 - 0.055);
  }
  // The optical heart is convex and partially white-hot even at idle.
  turn(iris, 0, 0, [[8.72, 1.58, BLOOD, RED], [9.53, 1.41, RED, FIRE], [9.76, 1.02, FIRE, 0xff7428],
    [9.88, 0.74, HOT, SUN], [9.97, 0.46, SUN], [10.04, 0]], 32);
  flare(f, 0, 0, 10.35, 2.75, 2.75, FIRE, 0.52, 28);
  flare(f, 0, 0, 11.54, 5.85, 5.58, RED, 0.53, 32);
  flare(f, 0, 0, 11.57, 8.4, 0.314, FIRE, 0.77, 24);
  flare(plasma, 0, 0, 11.64, 11.24, 5.97, RED, 0.63, 28);
  flare(plasma, 0, 0, 11.67, 3.92, 3.92, HOT, 0.96, 28);
  flare(plasma, 0, 0, 11.7, 15, 0.18, SUN, 0.92, 16);
}

// The lateral drivers are fan-shaped collimators, not scaled copies of the main gun.
function driver(ship, x, y) {
  const { a, m, l, f } = ship;
  const housing = hull(a, skin(BLUE, SLATE, CARBON), [
    [-10.73, x + 1.65, y + 0.42, 1.91, 1.42], [-6.31, x + 1.03, y + 0.38, 2.89, 2.06],
    [0.21, x + 0.29, y + 0.25, 3.34, 2.87], [4.63, x, y, 2.97, 2.61],
    [6.26, x, y, 2.49, 2.32]
  ], 'z', 0.55, INK);
  for (let i = 0; i < housing.length; i++) {
    const roof = panel(a, i % 2 ? NAVY : SLATE, patch(housing[i][0], 0.04, 0.016, 0.96, 0.97, 0.036), 0.18);
    if (i < 2) radiator(m, patch(roof, 0.13, 0.06, 0.87, 0.92, 0.03), 9, 0.082);
    else {
      stripe(a, GOLD, roof, 0.1, 0, 0.19, 1, 0.022);
      stripe(m, STEEL, roof, 0.225, 0, 0.252, 1, 0.028);
      scuffs(m, roof, 0.035, 10);
    }
  }
  turn(m, x, y, [[4.86, 2.64, INK], [6.83, 2.6, TITAN], [7.53, 2.39, IRON],
    [7.53, 2.21, CARBON], [7.29, 2.12, INK], [7.31, 1.93, STEEL], [7.54, 1.83, CARBON],
    [7.44, 1.64, VOID], [6.58, 1.42, INK], [6.55, 0]], 32);
  // Each side battery has its own heat exchangers and forward running lights.
  const fairing = hull(a, skin(NAVY, BLUE, IRON), [
    [-6.74, x + 0.69, 1.84, 0.97, 0.49], [-1.47, x + 0.42, 2.34, 1.92, 0.83],
    [2.93, x + 0.29, 2.28, 1.68, 0.76], [5.74, x, 1.99, 1.38, 0.63],
    [7.13, x, 1.88, 1.04, 0.30]
  ], 'z', 0.65, INK);
  for (let j = 1; j < 4; j++) {
    const cover = panel(a, j === 1 ? BLUE : NAVY, patch(fairing[j][0], 0.03, 0.031, 0.97, 0.969, 0.027), 0.124);
    if (j === 1) radiator(m, patch(cover, 0.09, 0.07, 0.91, 0.92, 0.031), 8, 0.066);
    else {
      stripe(a, GOLD, cover, 0.17, 0.04, 0.32, 0.94, 0.02);
      stripe(m, TITAN, cover, 0.41, 0.04, 0.48, 0.94, 0.02);
    }
    for (const side of [2, 6]) gallery(ship, patch(fairing[j][side], 0.04, 0.03, 0.94, 0.97, 0.026), 7);
  }
  gallery(ship, [[x - 0.76, 2.09, 7.15], [x - 0.76, 1.75, 7.15],
    [x + 0.76, 1.75, 7.15], [x + 0.76, 2.09, 7.15]], 8);
  ring(l, RED, x, y, 7.385, 2.127, 1.956, 32);
  for (let i = 0; i < 8; i++) {
    const t = i * TAU / 8;
    turn(a, x, y, [[5.20, 2.78, i % 2 ? BLUE : NAVY], [7.25, 2.64, SLATE],
      [7.88, 2.47, IRON], [8.01, 2.26, INK], [7.25, 2.19]], 3, t - 0.319, 0.638);
    turn(m, x, y, [[6.65, 2.66, TITAN], [7.91, 2.50, CARBON],
      [7.96, 2.37]], 2, t - 0.087, 0.174);
    turn(l, x, y, [[7.12, 1.63, i % 2 ? RED : FIRE, BLOOD], [7.25, 1.31, BLOOD],
      [7.13, 1.09]], 3, t, 0.68);
    turn(m, x, y, [[7.01, 1.74, SLATE], [7.69, 1.65, TITAN], [7.47, 1.12, CARBON],
      [7.34, 0.91, INK], [7.0, 0.94]], 2, t - 0.13, 0.25);
  }
  turn(l, x, y, [[6.95, 1.14, BLOOD, RED], [7.21, 0.75, RED, FIRE], [7.37, 0.42, FIRE, HOT], [7.4, 0.24, HOT], [7.41, 0]], 24);
  ring(m, IRON, x, y, 7.44, 1.16, 0.98, 32);
  ring(l, FIRE, x, y, 7.45, 1.005, 0.952, 32);
  flare(f, x, y, 8.11, 3.41, 3.09, RED, 0.74, 20);
  flare(f, x, y, 8.15, 4.19, 0.144, FIRE, 0.84);
  turn(m, x + 1.65, y + 0.42, [[-10.5, 1.26, CARBON], [-11.47, 1.36, STEEL],
    [-11.52, 1.55, IRON], [-10.29, 1.60]], 20);
  turn(l, x + 1.65, y + 0.42, [[-11.07, 0, HOT], [-11.07, 0.38, FIRE, RED], [-11.07, 1.29]], 20);
  for (let j = 0; j < 12; j++) {
    turn(m, x + 1.65, y + 0.42, [[-11.21, 0.76, CARBON], [-11.55, 1.32, TITAN],
      [-11.69, 1.58, IRON], [-10.47, 1.72]], 2, j * TAU / 12, 0.31);
  }
}

// Recessed flight-deck lighting: dark slots, dividers, individual lit windows.
// U is the short direction of the gallery; V runs along its length.
function gallery({ a, m, l }, q, count, accent = FIRE) {
  a.face(VOID, q);
  stripe(m, TITAN, q, 0.025, 0.015, 0.112, 0.985, 0.018);
  stripe(m, IRON, q, 0.81, 0.013, 0.98, 0.987, 0.013);
  for (let j = 0; j < count; j++) {
    const v = (j + 0.1) / count;
    if (j % 6 === 0) {
      tile(m, SLATE, patch(q, 0, v, 1, v + 0.60 / count, 0.013), 0.07, CARBON);
    } else {
      stripe(l, j % 5 === 0 ? HOT : accent, q, 0.25, v, 0.53, v + 0.68 / count, 0.025);
      if (j % 3) stripe(l, BLOOD, q, 0.61, v, 0.69, v + 0.58 / count, 0.022);
    }
  }
}

// One long, broken leading edge, with armoured feathers above and below it.
function wings(ship) {
  const { a, m, l } = ship;
  const wing = hull(a, [CARBON, BLUE, INK, IRON, NAVY, CARBON, INK, SLATE], [
    [3.9, -0.94, 0.31, 9.37, 3.06], [8.65, -1.16, 0.51, 8.79, 2.59],
    [14.41, -1.47, 0.16, 7.39, 1.93], [17.67, -1.58, 0.03, 6.39, 1.53],
    [22.54, -2.18, 0.98, 4.62, 1.24], [27.24, -3.14, 2.51, 3.12, 0.84],
    [30.44, -4.62, 4.04, 1.83, 0.51], [32, -5.76, 5.49, 0.21, 0.09]
  ], 'x', 0.79);
  for (let i = 0; i < wing.length; i++) {
    const [top, nose, bay, lip, bottom, , aft] = wing[i];
    const shield = panel(a, i % 2 === 0 ? NAVY : BLUE, patch(top, 0.48, 0.016, 0.99, 0.988, 0.024),
      i < 4 ? 0.245 : 0.124);
    const flap = panel(a, i === 3 ? SLATE : BLUE, patch(top, 0.014, 0.022, 0.47, 0.975, 0.028), 0.12);
    stripe(m, TITAN, shield, 0.914, 0, 0.944, 1, 0.018);
    scuffs(m, shield, 0.033, 13);
    const belly = panel(a, NAVY, patch(bottom, 0.053, 0.027, 0.956, 0.959, 0.02), 0.116);
    if (i >= 2 && i < 6) {
      radiator(m, patch(belly, 0.57, 0.055, 0.81, 0.95, 0.032), 5, 0.056);
      stripe(m, TITAN, belly, 0.18, 0.056, 0.21, 0.97, 0.029);
      stripe(l, RED, belly, 0.47, 0.093, 0.51, 0.71, 0.023);
    }
    if (i < 2) continue;
    if (i < 6) {
      gallery(ship, patch(bay, 0.04, 0.019, 0.946, 0.986, 0.023), i === 5 ? 12 : 18);
      stripe(l, RED, aft, 0.38, 0.035, 0.67, 0.97, 0.021);
      const glacis = panel(a, i === 4 ? SLATE : BLUE, patch(nose, 0.03, 0.017, 0.97, 0.98, 0.054), 0.146);
      // Inspection hatches, lock pins and a narrow row of range-finder optics.
      const hatch = panel(a, NAVY, patch(glacis, 0.25, 0.041, 0.72, 0.56, 0.028), 0.051);
      stripe(m, TITAN, hatch, 0.17, 0.16, 0.26, 0.72, 0.017);
      for (let n = 0; n < 5; n++) {
        const v = 0.11 + 0.165 * n;
        stripe(m, n === 1 ? STEEL : INK, hatch, 0.51, v, 0.82, v + 0.105, 0.024, 0.043);
      }
      stripe(m, STEEL, glacis, 0.86, 0.009, 0.93, 0.971, 0.026);
      stripe(a, INK, glacis, 0.13, 0.14, 0.19, 0.66, 0.021);
      stripe(l, RED, glacis, 0.13, 0.18, 0.19, 0.46, 0.031);
      for (let k = 0; k < 4; k++) {
        const v = 0.033 + k * 0.241;
        const scute = tile(m, k === 2 ? TITAN : IRON, patch(lip, 0.1, v, 0.94, v + 0.218, 0.046),
          0.083, [CARBON, SLATE, INK, SLATE]);
        stripe(a, INK, scute, 0.48, 0.22, 0.65, 0.82, 0.018);
      }
      radiator(m, patch(flap, 0.095, 0.06, 0.55, 0.91, 0.041), 8, 0.077);
      if (i === 3 || i === 5) {
        warning(a, patch(shield, 0.44, 0.095, 0.9, 0.69, 0.045), 6, 0.019);
        stripe(a, GOLD, glacis, 0.025, 0.62, 0.99, 0.735, 0.041, 0.107);
        stripe(a, GOLD, glacis, 0.025, 0.766, 0.99, 0.80, 0.041, 0.107);
      } else {
        stripe(a, CARBON, shield, 0.035, 0.45, 0.86, 0.55, 0.032, -0.21);
        stripe(a, OCHRE, shield, 0.035, 0.535, 0.86, 0.58, 0.042, -0.21);
        stripe(m, NICKEL, shield, 0.47, 0.68, 0.84, 0.721, 0.028, -0.091);
      }
    } else {
      stripe(l, FIRE, bay, 0.08, 0.048, 0.87, 0.974, 0.02);
      stripe(a, GOLD, nose, 0.01, 0.37, 0.99, 0.49, 0.06, 0.042);
    }
  }

  // Negative space between these two scythes is important at player eye level.
  const lower = hull(a, [NAVY, BLUE, INK, TITAN, CARBON, IRON, INK, SLATE], [
    [10.59, 0.45, -1.69, 6.44, 1.27], [14.76, 1.12, -2.00, 5.01, 1.05],
    [18.11, 1.64, -3.29, 4.07, 0.75], [22.01, 1.30, -3.84, 2.78, 0.574],
    [26.11, -0.18, -3.11, 1.55, 0.41], [28.64, -2.02, -2.12, 0.14, 0.061]
  ], 'x', 0.74);
  const dorsal = hull(a, [BLUE, NAVY, INK, SLATE, NAVY, IRON, CARBON, TITAN], [
    [7.04, -5.43, 1.24, 4.51, 1.32], [13.95, -6.47, 2.51, 4.06, 0.94],
    [18.86, -7.53, 3.86, 3.37, 0.75], [22.67, -8.98, 5.59, 1.94, 0.39],
    [25.05, -10.49, 6.78, 0.263, 0.093]
  ], 'x', 0.74);
  for (const feather of [lower, dorsal]) {
    for (let j = 0; j < feather.length; j++) {
      const [roof, bevel, edge, , under] = feather[j];
      const tileTop = panel(a, j === 2 ? BLUE : NAVY, patch(roof, 0.041, 0.025, 0.982, 0.972, 0.026), 0.14);
      stripe(m, TITAN, tileTop, 0.74, 0.02, 0.79, 0.94, 0.024);
      stripe(m, IRON, tileTop, 0.32, 0.005, 0.352, 0.985, 0.031);
      if (j === feather.length - 2) {
        stripe(a, GOLD, tileTop, 0, 0.56, 1, 0.69, 0.039, 0.16);
        warning(a, patch(bevel, 0.05, 0.31, 0.99, 0.84, 0.057), 5, 0.023);
      }
      if (j < feather.length - 1) {
        const socket = panel(a, CARBON, patch(tileTop, 0.385, 0.079, 0.67, 0.451, 0.019), 0.062);
        radiator(m, patch(socket, 0.08, 0.08, 0.89, 0.91, 0.021), 4, 0.035);
        stripe(m, IRON, bevel, 0.28, 0.05, 0.41, 0.94, 0.056);
        for (const v of [0.04, 0.5, 0.89]) {
          tile(m, SLATE, patch(bevel, 0.05, v, 0.91, v + 0.036, 0.029), 0.077, TITAN);
        }
        stripe(l, RED, edge, 0.19, 0.04, 0.64, 0.943, 0.024);
        stripe(l, FIRE, edge, 0.34, 0.09, 0.48, 0.45, 0.032);
        for (let k = 0; k < 3; k++) {
          const v = 0.26 + k * 0.249;
          tile(m, IRON, patch(edge, 0, v, 1, v + 0.042, 0.039), 0.092, TITAN);
        }
        const inset = panel(a, BLUE, patch(under, 0.052, 0.047, 0.94, 0.936, 0.031), 0.092);
        stripe(m, TITAN, inset, 0.28, 0.05, 0.34, 0.93, 0.025);
        stripe(a, OCHRE, inset, 0.39, 0.05, 0.44, 0.69, 0.025);
        if (feather === lower) {
          gallery(ship, patch(inset, 0.052, 0.021, 0.18, 0.96, 0.029), 10, FIRE);
          radiator(m, patch(inset, 0.59, 0.093, 0.92, 0.71, 0.026), 5, 0.053);
        }
      } else stripe(l, RED, edge, 0.21, 0.037, 0.96, 0.95, 0.023);
      scuffs(m, tileTop, 0.039, 11);
    }
  }
  // Wingtip lance, and the underside hydrofoil projecting from the hinge.
  hull(m, skin(SLATE, STEEL, CARBON), [
    [-8.03, 28.72, 3.66, 0.073, 0.09], [-5.28, 28.33, 3.14, 0.37, 0.58],
    [-1.94, 27.89, 2.97, 0.296, 0.398], [0.54, 27.34, 2.61, 0.054, 0.082]
  ], 'z', 0.52);
  const fin = hull(a, skin(CARBON, TITAN, NAVY), [
    [-5.29, 18.33, -4.81, 0.097, 0.39], [-4.25, 17.42, -2.1, 0.36, 2.41],
    [-2.07, 15.66, 0.21, 0.79, 3.65]
  ], 'y', 0.44);
  stripe(l, RED, fin[1][4], 0.37, 0.048, 0.68, 0.954, 0.045);
  stripe(a, GOLD, fin[0][6], 0.04, 0.67, 0.95, 0.83, 0.031);
}

// Three stepped bridge decks and the spine of the ship. The final rib stays
// behind the primary bore even when the ship is viewed from below.
function commandDeck(ship) {
  const { a, m, l } = ship;
  const body = hull(a, skin(NAVY, BLUE, CARBON, INK), [
    [-12.38, 0, 0.07, 2.78, 1.99], [-9.83, 0, 0.19, 5.32, 3.32],
    [-3.79, 0, 0.31, 7.30, 4.00], [2.57, 0, 0, 7.04, 4.06],
    [5.56, 0, -0.14, 5.18, 3.98], [7.43, 0, 0, 4.07, 3.66]
  ], 'z', 0.63);
  const keel = hull(m, skin(IRON, TITAN, NAVY), [
    [-11.64, 0, -1.96, 0.91, 0.60], [-6.34, 0, -3.17, 2.87, 1.39],
    [1.06, 0, -3.97, 2.51, 1.75], [6.07, 0, -4.14, 1.66, 1.35],
    [9.31, 0, -4.34, 0.77, 0.66]
  ], 'z', 0.65, INK);
  radiator(m, patch(body[1][0], 0.35, 0.03, 0.65, 0.80, 0.085), 9, 0.109);
  for (let i = 1; i < 4; i++) {
    const base = panel(a, NAVY, patch(keel[i][4], 0.09, 0.04, 0.91, 0.97, 0.036), 0.13);
    stripe(l, RED, base, 0.43, 0.064, 0.57, 0.91, 0.043);
  }
  hull(m, skin(CARBON, STEEL, IRON), [
    [-7, 0, -1.01, 0.14, 0.83], [-6.16, 0, 0.84, 0.59, 3.32],
    [-5.19, 0, 0.31, 0.90, 4.96]
  ], 'y', 0.54);
  for (let i = 0; i < 3; i++) {
    const y = 3.86 + i * 0.669, w = 4.11 - i * 0.99, z = 0.32 - i * 0.86;
    const tiers = hull(a, skin(i === 1 ? BLUE : NAVY, SLATE, INK), [
      [-6.27 + i * 0.86, 0, y, w * 0.66, 0.34], [z, 0, y, w, 0.58],
      [z + 2.79, 0, y - 0.085, w * 0.57, 0.31]
    ], 'z', 0.66, CARBON);
    const end = z + 2.8, span = w * 0.51;
    gallery(ship, [[-span, y + 0.088, end], [-span, y - 0.263, end],
      [span, y - 0.263, end], [span, y + 0.088, end]], 19 - i * 4, i === 2 ? HOT : FIRE);
    for (const k of [2, 6]) gallery(ship, patch(tiers[1][k], 0.026, 0.039, 0.97, 0.969, 0.037), 11);
    if (i === 2) {
      const cap = panel(a, BLUE, patch(tiers[1][0], 0.02, 0.041, 0.975, 0.956, 0.048), 0.099);
      stripe(m, STEEL, cap, 0.42, 0.02, 0.58, 0.84, 0.029);
    }
  }
  const stern = [[-2.53, 0.73, -12.38], [2.53, 0.73, -12.38], [2.53, -0.55, -12.38], [-2.53, -0.55, -12.38]];
  radiator(m, patch(stern, 0.14, 0.017, 0.86, 0.97, 0.029), 5, 0.063);
}

// Independent, paired linear cannons. Each jacket covers a thinner piston.
function battery(ship, x, y, z, s) {
  const { a, m, l } = ship;
  const base = hull(a, skin(BLUE, SLATE, CARBON), [
    [z - 5.38 * s, x, y, s * 0.97, s * 0.55], [z - 3.97 * s, x, y, s * 1.12, s * 0.76],
    [z - 2.57 * s, x, y, s * 0.95, s * 0.46]
  ], 'z', 0.62, INK);
  stripe(a, GOLD, base[1][0], 0.06, 0.45, 0.94, 0.59, 0.025);
  for (const sign of [-1, 1]) {
    const cx = x + 0.418 * sign * s;
    turn(m, cx, y, [[-2.63, 0.37, IRON], [-2.16, 0.37, STEEL], [-2.09, 0.295, CARBON],
      [-1.74, 0.295, TITAN], [-1.74, 0.214, STEEL], [-0.83, 0.214, IRON], [-0.77, 0.266, INK],
      [-0.13, 0.266, STEEL], [0, 0.218, CARBON], [0, 0.161, INK], [-0.12, 0.161]]
      .map(([d, r, color]) => [z + d * s, r * s, color]), 10);
    ring(l, FIRE, cx, y, z - 0.10 * s, 0.166 * s, 0, 10);
  }
}

function shoulders(ship) {
  const { a, m, l, f } = ship;
  // The suspended, segmented cheek guards pull the eye toward the centre.
  const cheek = hull(a, skin(NAVY, BLUE, CARBON), [
    [-10.41, 6.31, -0.26, 1.73, 1.68], [-5.57, 6.86, -0.08, 3.58, 2.78],
    [1.54, 7.11, 0, 3.39, 3.23], [6.23, 6.78, 0.11, 2.97, 2.81],
    [8.61, 6.50, 0.21, 2.02, 2.09]
  ], 'z', 0.61, INK);
  for (let i = 0; i < 4; i++) {
    const shoulder = panel(a, i % 2 === 0 ? BLUE : NAVY, patch(cheek[i][0], 0.018, 0.013, 0.977, 0.982, 0.064), 0.231);
    radiator(m, patch(shoulder, 0.075, 0.09, 0.35, 0.89, 0.066), i === 3 ? 5 : 9, 0.087);
    stripe(a, OCHRE, shoulder, 0.375, 0.049, 0.42, 0.95, 0.042);
    scuffs(m, shoulder, 0.051, 10);
    panel(a, CARBON, patch(cheek[i][4], 0.028, 0.019, 0.98, 0.967, 0.054), 0.176);
    if (i > 1) {
      gallery(ship, patch(cheek[i][6], 0.091, 0.026, 0.46, 0.93, 0.028), 12);
      const edge = panel(a, BLUE, patch(cheek[i][7], 0.031, 0.048, 0.94, 0.941, 0.061), 0.196);
      warning(a, patch(edge, 0.07, 0.08, 0.41, 0.73, 0.025), 7, 0.019);
    }
  }
  // Canted eye sockets with layered illuminated blast doors.
  const brow = hull(a, skin(BLUE, SLATE, INK), [
    [3.68, 3.91, 2.63, 2.51, 1.06], [7.19, 4.77, 2.53, 2.98, 1.02],
    [9.34, 5.90, 2.12, 2.25, 0.79], [10.71, 5.22, 1.72, 1.29, 0.30]
  ], 'z', 0.64, IRON);
  for (const seg of brow) {
    const cap = panel(a, BLUE, patch(seg[0], 0.023, 0.029, 0.972, 0.96, 0.04), 0.119);
    stripe(m, TITAN, cap, 0.81, 0.029, 0.87, 0.95, 0.026);
    stripe(m, IRON, cap, 0.59, 0.041, 0.64, 0.97, 0.034);
    scuffs(m, cap, 0.04, 12);
  }
  const eye = [[4.06, -0.23, 10.31], [9.95, 0.21, 7.43], [9.55, 2.24, 7.49], [4.31, 1.41, 10.77]];
  a.face(VOID, eye);
  const rim = tile(m, CARBON, eye, 0.146, [SLATE, TITAN, STEEL, CARBON], 0.075);
  stripe(l, RED, rim, 0.035, 0.57, 0.967, 0.87, 0.055, 0.064);
  stripe(l, FIRE, rim, 0.035, 0.67, 0.733, 0.75, 0.065, 0.064);
  for (let j = 0; j < 11; j++) {
    const u = 0.049 + j * 0.083;
    tile(m, j % 4 === 0 ? TITAN : IRON, patch(rim, u, 0.06, u + 0.058, 0.43, 0.047, 0.051), 0.13, CARBON);
  }
  const jaw = hull(a, skin(IRON, SLATE, BLUE), [
    [-2.66, 5.28, -1.87, 2.07, 1.34], [5.69, 5.28, -2.36, 2.38, 1.53],
    [9.46, 4.76, -2.34, 1.32, 0.98], [11.93, 4.11, -1.91, 0.35, 0.246]
  ], 'z', 0.47, STEEL);
  // In flight the player can bank below the keel. Repeat the fine-scale
  // navigation lights here, in the shadow of the cheek rails.
  for (const seg of jaw) {
    const ventral = panel(a, BLUE, patch(seg[4], 0.04, 0.046, 0.96, 0.954, 0.029), 0.098);
    stripe(l, RED, ventral, 0.22, 0.061, 0.34, 0.94, 0.036);
    stripe(m, STEEL, ventral, 0.40, 0.056, 0.44, 0.90, 0.032);
    gallery(ship, patch(seg[5], 0.33, 0.021, 0.79, 0.965, 0.055), 12, FIRE);
  }
  stripe(l, RED, jaw[2][6], 0.21, 0.06, 0.55, 0.96, 0.024);
  radiator(m, patch(jaw[1][7], 0.26, 0.063, 0.79, 0.91, 0.072), 7, 0.085);
  for (let i = 0; i < 3; i++) {
    const x = 8.62 + 0.43 * i;
    conduit(m, i === 1 ? TITAN : IRON, [x, 0.04 - i * 0.34, 6.05],
      [x - 1.19, -1.63 - i * 0.31, 8.83], 0.154);
  }
  battery(ship, 6.86, -0.72, 12.50, 1.02);
  battery(ship, 17.38, -0.44, 7.69, 0.669);
  // A seated point-defence turret on the leading edge of the upper wing.
  const pedestal = hull(m, skin(IRON, SLATE, CARBON), [
    [1.48, 19.78, 1.75, 0.83, 0.82], [2.11, 19.78, 1.75, 0.66, 0.68],
    [2.32, 19.78, 1.75, 0.55, 0.59]
  ], 'y', 0.61);
  stripe(l, FIRE, pedestal[1][4], 0.19, 0.17, 0.81, 0.55, 0.024);
  battery(ship, 19.78, 2.57, 3.93, 0.56);
  flare(f, 6.86, -0.72, 12.495, 1.48, 0.45, RED, 0.26);

  // Armoured umbilical below the side battery, with exposed hydraulic rods.
  const sponson = hull(a, skin(INK, SLATE, IRON), [
    [-6.63, 10.50, -1.83, 1.11, 0.60], [-0.17, 10.39, -2.28, 1.59, 1.10],
    [4.25, 10.55, -2.35, 1.52, 1.02], [6.93, 10.74, -2.46, 0.76, 0.53]
  ], 'z', 0.62);
  for (const seg of sponson) {
    const cowl = panel(a, NAVY, patch(seg[4], 0.03, 0.018, 0.97, 0.98, 0.04), 0.156);
    radiator(m, patch(cowl, 0.11, 0.09, 0.41, 0.95, 0.042), 7, 0.071);
    stripe(a, GOLD, cowl, 0.52, 0.02, 0.61, 0.96, 0.036);
    stripe(l, RED, cowl, 0.81, 0.08, 0.93, 0.92, 0.043);
  }
  const socket = [[10.09, -2.78, 6.97], [11.39, -2.78, 6.97], [11.39, -2.21, 6.97], [10.09, -2.21, 6.97]];
  const lip = tile(m, INK, socket, 0.135, TITAN);
  for (let i = 0; i < 4; i++) stripe(l, FIRE, lip, 0.05 + i * 0.231, 0.16, 0.22 + i * 0.231, 0.83, 0.031);
  for (const dx of [-0.22, 0.26]) {
    const p = [7.09, -1.63 + dx, 8.11], q = [10.53, -2.45 + dx, 4.36];
    conduit(m, TITAN, p, q, 0.144);
    conduit(m, CARBON, mix(p, q, 0.46), q, 0.21);
  }
  // Service gantries at the waist and the stern launch bays.
  const catwalk = hull(a, skin(NAVY, SLATE, INK), [
    [-8.75, 4.86, 2.29, 1.16, 0.41], [-4.27, 4.81, 3.43, 1.40, 0.78],
    [0.62, 4.9, 3.22, 1.45, 0.77], [3.41, 5.03, 3.01, 0.98, 0.50]
  ], 'z', 0.63, INK);
  for (const tier of catwalk) {
    const berth = panel(a, NAVY, patch(tier[0], 0.054, 0.025, 0.95, 0.966, 0.036), 0.11);
    radiator(m, patch(berth, 0.41, 0.055, 0.86, 0.95, 0.031), 7, 0.063);
    stripe(a, GOLD, berth, 0.21, 0.025, 0.29, 0.975, 0.028);
    gallery(ship, patch(tier[6], 0.076, 0.045, 0.94, 0.96, 0.036), 13, RED);
  }
  const hangar = [[5.18, -1.42, -10.47], [5.18, 0.94, -10.47], [7.42, 0.94, -10.47], [7.42, -1.42, -10.47]];
  const shutter = tile(m, INK, hangar, 0.23, [TITAN, SLATE, TITAN, IRON], 0.114);
  radiator(m, patch(shutter, 0.09, 0.072, 0.74, 0.927, 0.031), 6, 0.076);
  gallery(ship, patch(shutter, 0.79, 0.041, 0.93, 0.96, 0.034), 9);
  // Rear fins / aerials: a forked crown, distinct from the upward wing tips.
  const vane = hull(a, skin(SLATE, TITAN, BLUE), [
    [1.78, 6.04, -4.39, 0.79, 3.41], [3.97, 7.33, -6.33, 0.54, 2.78],
    [5.69, 8.36, -8.52, 0.31, 1.91], [6.96, 9.47, -10.51, 0.085, 0.48]
  ], 'y', 0.54);
  for (const k of [2, 6]) {
    const rudder = panel(a, NAVY, patch(vane[1][k], 0.038, 0.052, 0.972, 0.962, 0.027), 0.075);
    stripe(m, TITAN, rudder, 0.09, 0.21, 0.92, 0.26, 0.024, 0.36);
    stripe(a, INK, rudder, 0.28, 0.12, 0.91, 0.21, 0.025, 0.249);
    stripe(a, GOLD, vane[2][k], 0, 0.05, 1, 0.25, 0.022, 0.063);
    stripe(m, INK, vane[2][k], 0, 0.33, 1, 0.38, 0.024, 0.063);
  }
  for (const seg of vane) stripe(l, RED, seg[4], 0.25, 0.025, 0.71, 0.97, 0.026);
  for (const [x, z, h] of [[1.09, -1.82, 6.97], [1.51, -2.29, 6.39], [3.46, -3.45, 5.65]]) {
    conduit(m, TITAN, [x, 3.91, z], [x + 0.30, h, z - 0.27], 0.072);
    conduit(l, FIRE, [x + 0.29, h - 0.16, z - 0.26], [x + 0.3, h, z - 0.27], 0.087);
  }
}

function buildCitadel() {
  const ship = {
    a: new Batch('Citadel / armour'), m: new Batch('Citadel / machinery', 'metal'),
    l: new Batch('Citadel / beacons', 'lamp'), f: new Batch('Citadel / corona', 'aura'),
    iris: new Batch('Citadel / diaphragm', 'lamp'), stator: new Batch('Citadel / teeth', 'metal'),
    rotor: new Batch('Citadel / inducer', 'lamp'), plasma: new Batch('Citadel / discharge', 'aura')
  };
  commandDeck(ship);
  mainCoil(ship);
  pair([ship.a, ship.m, ship.l, ship.f], () => {
    wings(ship);
    driver(ship, 12.18, -0.59);
    shoulders(ship);
  });
  return bake(Object.values(ship), 0.132);
}

let citadelBuffers;
export function makeCitadel() {
  const root = assemble('RIFTWAKE / AZ-01 Crown of the Deep', citadelBuffers ??= buildCitadel());
  const part = name => root.getObjectByName('Citadel / ' + name);
  const rotor = part('inducer'), stator = part('teeth'), iris = part('diaphragm');
  const corona = part('corona').material, plasma = part('discharge').material;
  root.userData.anim = (timeSeconds = 0, charge01 = 0, hp01 = 1) => {
    const pulse = hp01 * Math.sin(timeSeconds * 3.4) + (1 - hp01) * Math.sin(timeSeconds * 9.5);
    const charge = charge01 * charge01;
    rotor.rotation.z = timeSeconds * 0.47 + 3.9 * charge;
    stator.rotation.z = -timeSeconds * 0.21 - 2.3 * charge;
    iris.rotation.z = timeSeconds * 0.19 + 0.78 * charge;
    iris.position.z = 0.80 * charge;
    iris.material.color.setRGB(1.15, 0.90 + 3.7 * charge, 1 + 1.9 * charge);
    rotor.material.color.setRGB(1, 1 + 2.7 * charge, 1 + 0.82 * charge);
    corona.opacity = 0.83 + 0.075 * pulse + 0.28 * charge01;
    plasma.opacity = 0.04 + 0.94 * charge + (charge01 >= 0.999 ? 0.51 : 0);
  };
  root.userData.anim();
  return root;
}

// W-17 Wraith — two hollow, hinged sickles around a diamond seeker.
// The wing buffers are in hinge space. Both sides use the same castings.
function buildWraith() {
  const plum = 0x382856, violet = 0x7552ad, pearl = 0xbdb5de, arc = 0x67ebff;
  const a = new Batch('Wraith / keel');
  const l = new Batch('Wraith / seeker', 'lamp');
  const f = new Batch('Wraith / diffraction', 'aura');
  const w = new Batch('Wraith / sickle');
  const e = new Batch('Wraith / filament', 'lamp');

  const keel = hull(a, skin(plum, violet, INK), [
    [-2.43, 0, 0.23, 0.06, 0.045], [-1.13, 0, 0.09, 0.32, 0.25],
    [0.04, 0, 0, 0.66, 0.48], [1.02, 0, 0, 0.54, 0.41], [1.59, 0, 0, 0.29, 0.26]
  ], 'z', 0.41);
  for (const strip of keel) {
    stripe(a, INK, strip[0], 0.26, 0.02, 0.74, 0.98, 0.006);
    stripe(l, arc, strip[0], 0.44, 0.04, 0.56, 0.96, 0.012);
  }
  // A ventral rudder balances the high shoulders in the head-on silhouette.
  hull(a, skin(IRON, violet, plum), [
    [-0.87, 0, -0.81, 0.026, 0.12], [-0.53, 0, 0.16, 0.11, 0.74],
    [-0.23, 0, 0.33, 0.25, 1.00]
  ], 'y', 0.46);
  pair([a, l], () => {
    const vane = hull(a, skin(plum, pearl, CARBON), [
      [-2.15, 1.32, -0.17, 0.018, 0.022], [-0.79, 0.70, 0.02, 0.21, 0.14],
      [0.10, 0.49, 0, 0.30, 0.29], [1.12, 0.48, 0.04, 0.12, 0.19],
      [2.02, 0.22, 0.09, 0.022, 0.034]
    ], 'z', 0.47);
    stripe(l, arc, vane[0][7], 0.13, 0.05, 0.54, 0.94, 0.007);
    radiator(a, patch(vane[2][7], 0.13, 0.15, 0.87, 0.84, 0.008), 5, 0.015);
    stripe(l, 0xba70ff, vane[3][6], 0.12, 0.02, 0.86, 0.94, 0.006);
  });
  turn(a, 0, 0, [[1.13, 0.48, INK], [1.64, 0.46, pearl], [1.75, 0.36, VOID],
    [1.75, 0.29, violet], [1.64, 0.24]], 4);
  turn(l, 0, 0, [[1.68, 0.28, 0x735bff, arc], [1.82, 0.17, 0xe6ffff], [1.97, 0]], 4);
  flare(f, 0, 0, 2.03, 0.63, 0.62, 0x7956ff, 0.96);
  flare(f, 0, 0, 2.04, 1.32, 0.084, arc, 0.87, 12);

  // The two spars meet at the hook, leaving sky visible through the wing.
  const bow = hull(w, skin(violet, pearl, plum), [
    [0, -0.29, 0, 0.85, 0.21], [0.62, -0.41, 0.31, 0.71, 0.16],
    [1.51, -0.63, 0.61, 0.46, 0.13], [2.14, -0.38, 0.57, 0.34, 0.12],
    [2.47, 0.04, 0.28, 0.25, 0.10]
  ], 'x', 0.63);
  for (const [i, strip] of bow.entries()) {
    const plate = panel(w, i === 2 ? violet : plum, patch(strip[0], 0.03, 0.02, 0.97, 0.98, 0.006), 0.018);
    stripe(w, pearl, plate, 0.72, 0.02, 0.81, 0.98, 0.005);
    stripe(e, arc, strip[2], 0.09, 0.02, 0.90, 0.98, 0.006);
    stripe(e, 0xb563ff, strip[3], 0.32, 0.05, 0.74, 0.95, 0.006);
  }
  const tendon = hull(w, skin(CARBON, violet, INK), [
    [0, 0.22, -0.05, 0.39, 0.15], [0.89, 0.33, -0.36, 0.29, 0.11],
    [1.69, 0.35, -0.46, 0.16, 0.075], [2.43, 0.19, 0.21, 0.18, 0.11]
  ], 'x', 0.62);
  for (const strip of tendon) stripe(e, 0xb563ff, strip[2], 0.08, 0.02, 0.89, 0.98, 0.006);
  const hook = hull(w, skin(pearl, violet, plum), [
    [-0.69, 2.09, 0.58, 0.065, 0.078], [0.04, 2.40, 0.27, 0.24, 0.20],
    [0.88, 2.48, -0.09, 0.19, 0.15], [1.54, 2.31, -0.29, 0.12, 0.084],
    [2.10, 1.97, -0.39, 0.014, 0.016]
  ], 'z', 0.38);
  for (const strip of hook) {
    stripe(e, arc, strip[2], 0.05, 0.01, 0.95, 0.99, 0.005);
    stripe(w, INK, strip[7], 0.45, 0.02, 0.62, 0.98, 0.006);
  }
  return { body: bake([a, l, f], 0.68), wing: bake([w, e], 0.68) };
}

let wraithBuffers;
export function makeWraith() {
  const { body, wing } = wraithBuffers ??= buildWraith();
  const root = assemble('RIFTWAKE / W-17 Wraith', body);
  const seeker = root.getObjectByName('Wraith / seeker').material;
  const flash = root.getObjectByName('Wraith / diffraction');
  const wings = [-1, 1].map(side => {
    const pivot = assemble(side < 0 ? 'Wraith / port' : 'Wraith / starboard', wing);
    pivot.position.x = side * 0.42;
    pivot.scale.x = side;
    root.add(pivot);
    return { side, pivot, edge: pivot.getObjectByName('Wraith / filament').material };
  });
  root.userData.anim = (timeSeconds = 0, charge01 = 0, hp01 = 1) => {
    const fold = charge01 * charge01;
    const flutter = (1 - hp01) * Math.sin(17 * timeSeconds);
    const lift = 0.068 * Math.sin(3.7 * timeSeconds) + 0.15 * fold;
    for (const { side, pivot, edge } of wings) {
      pivot.rotation.z = side * lift + 0.032 * flutter;
      pivot.rotation.y = -side * (0.025 + 0.25 * fold);
      edge.color.setRGB(0.65 + 2.3 * fold, 0.65 + charge01, 1.04);
    }
    seeker.color.setRGB(0.84 + 4.2 * fold, 0.86 + charge01, 1.1);
    flash.scale.x = 1 + 0.82 * fold;
    flash.material.opacity = 0.38 + 0.09 * Math.sin(6 * timeSeconds) + 0.12 * flutter + 0.98 * fold;
  };
  root.userData.anim();
  return root;
}

// J-42 Juggernaut — two armoured rocket magazines flank a telescoping siege gun.
function buildJuggernaut() {
  const oxide = 0x973624, enamel = 0xe46825, sand = 0xdcb683;
  const a = new Batch('Juggernaut / glacis');
  const m = new Batch('Juggernaut / chassis', 'metal');
  const l = new Batch('Juggernaut / sockets', 'lamp');
  const drum = new Batch('Juggernaut / breech', 'metal');
  const coil = new Batch('Juggernaut / furnace', 'lamp');
  const f = new Batch('Juggernaut / muzzle', 'aura');

  const tank = hull(a, skin(oxide, enamel, CARBON), [
    [-2.32, 0, 0, 0.62, 0.45], [-1.41, 0, 0, 1.12, 0.72],
    [0.38, 0, 0, 1.19, 0.84], [1.21, 0, 0, 0.91, 0.73]
  ], 'z', 0.76, INK);
  radiator(m, patch(tank[0][0], 0.07, 0.07, 0.93, 0.95, 0.012), 6, 0.04);
  const hatch = panel(a, IRON, patch(tank[1][0], 0.19, 0.12, 0.81, 0.83, 0.016), 0.12);
  warning(a, patch(hatch, 0.08, 0.14, 0.28, 0.86, 0.01), 5, 0.005);
  hull(a, skin(CARBON, sand, INK), [
    [0.12, 0, 0.73, 0.72, 0.15], [0.86, 0, 0.80, 0.67, 0.18], [1.45, 0, 0.72, 0.49, 0.12]
  ], 'z', 0.72, VOID);
  stripe(l, HOT, [[-0.4, 0.66, 1.46], [0.4, 0.66, 1.46], [0.4, 0.80, 1.46], [-0.4, 0.80, 1.46]],
    0.04, 0.26, 0.96, 0.74, 0.003);

  pair([a, m, l], () => {
    const pod = hull(a, skin(enamel, sand, oxide, INK), [
      [-2.42, 1.72, 0.08, 0.44, 0.39], [-1.47, 1.77, 0.07, 0.76, 0.63],
      [-0.21, 1.85, 0.02, 0.87, 0.78], [1.02, 1.85, 0, 0.83, 0.75],
      [1.54, 1.82, 0, 0.72, 0.62]
    ], 'z', 0.74, VOID);
    radiator(m, patch(pod[1][0], 0.05, 0.08, 0.95, 0.92, 0.012), 7, 0.047);
    for (const [i, strip] of pod.entries()) {
      const skirt = panel(a, i === 2 ? enamel : oxide, patch(strip[6], 0.02, 0.03, 0.98, 0.97, 0.01), 0.09);
      stripe(m, INK, skirt, 0.13, 0.02, 0.29, 0.98, 0.009);
      stripe(l, FIRE, skirt, 0.17, 0.09, 0.24, 0.89, 0.014);
      stripe(a, CARBON, strip[7], 0.09, 0.74, 0.94, 0.91, 0.009);
    }
    const lid = panel(a, oxide, patch(pod[2][0], 0.02, 0.02, 0.98, 0.97, 0.01), 0.072);
    warning(a, patch(lid, 0.08, 0.14, 0.35, 0.92, 0.007), 4, 0.006);
    scuffs(m, lid, 0.01, 9);
    stripe(a, NICKEL, pod[3][0], 0.16, 0.04, 0.31, 0.97, 0.009);
    // Squat outriggers and a pair of skids protect the launcher faces.
    hull(a, skin(oxide, enamel, IRON), [
      [2.35, -0.66, 0.15, 1.02, 0.31], [2.79, -0.86, 0.21, 0.83, 0.21],
      [3.04, -1.08, 0.40, 0.66, 0.12]
    ], 'x', 0.77);
    const skid = hull(m, skin(IRON, TITAN, CARBON), [
      [-1.69, 1.38, -0.44, 0.17, 0.13], [-0.62, 1.44, -0.73, 0.31, 0.26],
      [0.95, 1.44, -0.75, 0.31, 0.26], [1.72, 1.44, -0.65, 0.22, 0.10]
    ], 'z', 0.75);
    stripe(a, GOLD, skid[2][4], 0.08, 0.07, 0.92, 0.47, 0.008);
    for (const [x, y] of [[1.51, 0.21], [2.13, 0.21], [1.82, -0.29]]) {
      turn(m, x, y, [[1.51, 0.274, IRON], [1.69, 0.27, STEEL], [1.74, 0.23, OCHRE],
        [1.74, 0.19, INK], [1.56, 0.166]], 10);
      turn(l, x, y, [[1.58, 0.166, BLOOD, FIRE], [1.66, 0.101, HOT], [1.69, 0]], 10);
    }
    conduit(m, TITAN, [0.74, -0.38, 1.10], [1.29, -0.61, 1.48], 0.10);
  });

  // The sliding sleeve stays inside the fixed collar even at full extension.
  turn(m, 0, 0, [[0.83, 0.80, IRON], [1.27, 0.78, TITAN], [1.4, 0.71, CARBON],
    [1.4, 0.61, VOID], [1.22, 0.61]], 16);
  turn(drum, 0, 0, [[0.89, 0.53, IRON], [1.88, 0.53, STEEL], [2.00, 0.47, INK],
    [2.00, 0.35, CARBON], [1.77, 0.30]], 16);
  for (let i = 0; i < 8; i++) {
    const angle = i * TAU / 8;
    turn(drum, 0, 0, [[1.34, 0.526, IRON], [1.45, 0.59, i % 2 ? TITAN : OCHRE],
      [1.89, 0.59, sand], [2.04, 0.49, CARBON], [2.04, 0.41, INK], [1.97, 0.41]], 2, angle, 0.55);
    turn(coil, 0, 0, [[2.006, 0.456, HOT], [2.006, 0.364]], 2, angle + 0.57, 0.18);
  }
  turn(coil, 0, 0, [[1.81, 0.312, FIRE, HOT], [1.93, 0.24, HOT, SUN], [1.98, 0]], 16);
  flare(f, 0, 0, 2.08, 0.92, 0.92, FIRE, 0.94);
  flare(f, 0, 0, 2.09, 1.58, 0.13, HOT, 0.86, 12);
  return bake([a, m, l, drum, coil, f], 0.53);
}

let juggernautBuffers;
export function makeJuggernaut() {
  const root = assemble('RIFTWAKE / J-42 Juggernaut', juggernautBuffers ??= buildJuggernaut());
  const part = name => root.getObjectByName('Juggernaut / ' + name);
  const drum = part('breech'), coil = part('furnace'), flash = part('muzzle');
  const sockets = part('sockets').material;
  root.userData.anim = (timeSeconds = 0, charge01 = 0, hp01 = 1) => {
    const heat = charge01 * charge01;
    const pulse = hp01 * Math.sin(4 * timeSeconds) + (1 - hp01) * Math.sin(19 * timeSeconds);
    drum.rotation.z = coil.rotation.z = 0.38 * timeSeconds + 2.6 * heat;
    drum.position.z = coil.position.z = flash.position.z = 0.44 * charge01;
    sockets.color.setRGB(1.02, 0.58 + 1.7 * heat, 0.48 + 1.1 * heat);
    coil.material.color.setRGB(1.1, 0.62 + 2.4 * heat, 0.51 + 2.9 * heat);
    flash.scale.x = flash.scale.y = 0.73 + 0.53 * charge01;
    flash.material.opacity = 0.32 + 0.12 * pulse + 1.18 * heat;
  };
  root.userData.anim();
  return root;
}
