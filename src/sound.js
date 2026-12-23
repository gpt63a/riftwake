// RIFTWAKE — “Soundings”. Pitch is MIDI, time in the score is in sixteenths.
// Bass note first; the four upper parts move independently of the pedal.
const CHORDS = {
  Dm: [38, 53, 57, 62, 64],  Bb: [34, 53, 57, 60, 62],
  F:  [41, 53, 57, 60, 67],  C:  [36, 52, 55, 60, 62],
  Gm: [31, 50, 57, 58, 65],  A:  [33, 52, 55, 61, 64],
  As: [33, 52, 55, 62, 64],  Eb: [39, 51, 58, 62, 67],
  BbD: [38, 53, 58, 62, 65], D5: [38, 50, 57, 62, 69],
  G:  [31, 50, 55, 59, 62],  D:  [38, 54, 57, 62, 64],
};

const CUES = {
  // BPM, combat intensity, harmonic map. BbD is Bb over a D pedal.
  menu:   [76,  0, 'Dm Bb F C Gm Bb Dm As Dm Bb F C Gm Bb As D5'],
  combat: [114, 1, 'Dm Bb F C Dm Bb Gm As Bb C Dm F Gm Bb As A'],
  rush:   [134, 2, 'Dm Bb F C Gm Bb Dm A Dm C Bb Gm F C As A'],
  boss:   [148, 3, 'D5 BbD Eb Dm D5 Bb Gm A Dm Eb Bb C Gm Eb As A'],
  win:    [88,  0, 'F C Gm Bb Dm C G D'],
  lose:   [64,  0, 'Dm Bb Gm D5'],
};

// A leap out of the water (A–D), then a stepwise crest. The carrier answers
// the same call in half time, flattening the ninth over the approaching hull.
const CALL = [[0,69,5], [6,74,3], [10,76,2], [12,77,4]];
const WAKE = [
  CALL, [[2,74,6], [10,72,3], [14,69,2]], [[0,67,5], [6,69,8]],
  [[6,67,3], [10,64,3], [13,62,3]], [[0,62,5], [7,65,3], [10,69,5]],
  [[0,72,5], [6,69,3], [10,67,5]], [[2,65,4], [6,64,3], [10,62,6]], [],
];
// A tighter, syncopated answer for the close-range chase.
const CHASE = [
  [[0,74,3], [4,69,2], [7,74,2], [10,76,3], [13,77,3]], [[0,81,5], [7,77,3], [12,74,4]],
  [[2,72,4], [6,69,2], [9,67,5]], [[0,76,5], [7,74,3], [12,72,3]],
  [[0,70,4], [7,74,3], [11,77,3]], [[0,81,5], [6,77,3], [11,74,4]],
  [[0,69,4], [6,65,3], [10,64,3], [13,62,3]], [[6,64,3], [9,67,3], [13,73,3]],
];
const HULL = [
  [[0,62,7], [10,69,5]], [[0,70,6], [8,69,3], [12,65,4]],
  [[0,67,7], [10,63,5]], [[0,62,11]], [[0,57,5], [6,62,4], [12,65,4]],
  [[0,70,6], [8,67,5]], [[0,65,4], [6,64,5], [12,62,4]], [[6,61,6]],
];
const CODA = [
  CALL, [[0,79,7], [8,76,4], [12,74,4]], [[0,70,6], [8,69,4], [12,65,3]],
  [[0,62,10]], [[0,65,5], [6,69,4], [12,74,4]], [[0,76,9]],
  [[0,74,5], [6,71,4], [12,69,3]], [[0,74,12]],
];
const FADE = [[[2,69,6], [10,65,4]], [[0,62,10]], [[6,57,4], [10,53,4]], [[0,50,10]]];
const BEATS = [
  null,
  // Kick, snare, bass gates, upper ostinato. Lowercase denotes a ghost note.
  ['K.....k.K..k....', '....S.......S...', 'B..b..B.B..o..b.', '..x...x...x..x..'],
  ['K..k..K.K.k..k..', '....S....s..S...', 'B.bo..B.B.b..o.b', 'x.x..xx.x.x..x.x'],
  ['K..k..K...K..k..', '........S......s', 'B..B..o...B..b..', 'x..x..x.x..x..xx'],
];
const COOLDOWN = {
  click: .052, fire: .102, hit: .073, kill: .13, hurt: .24, missile: .18, warn: .78,
  pickup: .12, roll: .32, beam: .26, burst: .72, explode: 1.8, start: .6,
};
const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const hz = note => 440 * 2 ** ((note - 69) / 12);
const clamp = (n, min = 0) => Number.isFinite(n) ? Math.min(1, Math.max(min, n)) : 0;
const TAU = 2 * Math.PI;

// Render the recurring transients once. One inexpensive buffer source then
// plays a whole layered drum, even in a sixteenth-note fill on a slow phone.
function makeKit(ctx, random) {
  const rate = 24000;
  function sample(duration, synth) {
    const buffer = ctx.createBuffer(1, Math.ceil(duration * rate), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / rate;
      data[i] = synth(t) * Math.min(1, t * 1400, (duration - t) * 80);
    }
    return buffer;
  }
  const sin = Math.sin, exp = Math.exp;
  const kick = sample(.46, t => {
    const phase = TAU * (50 * t - 2.65 * exp(-28*t) - 1.6 * exp(-104*t));
    return Math.tanh(1.65 * sin(phase) * exp(-10*t) + random() * .36 * exp(-170*t));
  });
  const tom = sample(.56, t => {
    const p = TAU * (104 * t - 1.6 * exp(-33*t));
    return (.68 * sin(p) + .26 * sin(p*1.57) + .3 * random() * exp(-70*t)) * exp(-8*t);
  });
  let low = 0, high = 0;
  const snare = sample(.34, t => {
    const n = random();
    low += .22 * (n - low);
    high += .86 * (n - high);
    const clap = exp(-22*t) + (t > .024 ? .55 * exp(-29*(t-.024)) : 0);
    const skin = sin(TAU * (181*t - .62*exp(-56*t))) + .42*sin(TAU*331*t);
    return .55 * skin * exp(-30*t) + (high - low) * clap;
  });
  const hat = sample(.17, t => {
    const n = random();
    low += .7 * (n - low);
    return (1.9 * (n - low) + .11 * sin(TAU*4163*t) + .06 * sin(TAU*6181*t)) * exp(-34*t);
  });
  // Two slightly inharmonic metal tines, with most of the brightness in the attack.
  const tine = sample(1.65, t => {
    const p = TAU * 440 * t;
    const core = sin(p + .92 * sin(2.006*p) * exp(-13*t)) + .3 * sin(1.003*p);
    return .68 * core * exp(-3.7*t) + .22 * sin(p*3.97) * exp(-10*t);
  });
  const spray = sample(2.7, () => random());
  return { kick, tom, snare, hat, tine, spray };
}

function instruments(ctx) {
  const wave = (...partials) => ctx.createPeriodicWave
    ? ctx.createPeriodicWave(new Float32Array(partials.length + 1), Float32Array.of(0, ...partials))
    : 'triangle';
  return {
    velvet: wave(1, .38, .21, .08, .095, .04, .035, .018, .015),
    reed:   wave(1, .52, .19, .26, .12, .06, .07, .045, .02, .02),
    brass:  wave(1, .73, .45, .47, .24, .25, .18, .08, .12, .09, .05, .05, .02),
    bass:   wave(1, .55, .31, .15, .105, .04, .022),
    ice:    wave(1, .09, .28, .06, .03, .06),
  };
}

function gain(ctx, destination, level = 1) {
  const node = ctx.createGain();
  node.gain.value = level;
  node.connect(destination);
  return node;
}

function filter(ctx, type, frequency, q = .68) {
  const node = ctx.createBiquadFilter();
  node.type = type;
  node.frequency.value = Math.min(frequency, ctx.sampleRate * .46);
  node.Q.value = q;
  return node;
}

function panTo(ctx, from, out, pan) {
  if (pan && ctx.createStereoPanner) {
    const node = ctx.createStereoPanner();
    node.pan.value = clamp(pan, -1);
    from.connect(node);
    node.connect(out);
    return node;
  }
  from.connect(out);
  return from;
}

// A shared, damped stereo impulse with a little pre-delay. No convolution on
// small devices; the tempo-locked reflections on the melody still give depth.
function makeRoom(ctx, out, random) {
  const rate = ctx.sampleRate;
  const impulse = ctx.createBuffer(2, Math.round(1.65 * rate), rate);
  for (let side = 0; side < 2; side++) {
    const data = impulse.getChannelData(side);
    let lp = 0, body = 0, energy = 0;
    for (let i = Math.floor(rate * (.017 + .006 * side)); i < data.length; i++) {
      lp += .38 * (random() - lp);
      body += .045 * (lp - body);
      const decay = 1 - i / data.length;
      data[i] = (lp - body) * decay * decay * decay * decay;
      energy += data[i] * data[i];
    }
    const scale = .72 / Math.sqrt(energy);
    for (let i = 0; i < data.length; i++) data[i] *= scale;
  }
  const room = ctx.createConvolver();
  room.normalize = false;
  room.buffer = impulse;
  room.connect(out);
  return room;
}

function fade(param, value, now, seconds) {
  const from = param.value;
  param.cancelScheduledValues(now);
  param.setValueAtTime(from, now);
  param.linearRampToValueAtTime(value, now + seconds);
}

function makeMixer(ctx, lite) {
  // Separate from the simulation's RNG: sound on/off must not change a battle.
  let seed = 773;
  const random = () => ((seed = Math.imul(1664525, seed) + 1013904223 | 0) / 2147483648);
  const kit = makeKit(ctx, random);
  const waves = instruments(ctx);
  const voices = new Map();
  const limit = lite ? 56 : 84;
  let effectVoices = 0;
  const master = gain(ctx, ctx.destination, .8);
  const ceiling = ctx.createDynamicsCompressor();
  ceiling.threshold.value = -13;
  ceiling.knee.value = 9;
  ceiling.ratio.value = 6;
  ceiling.attack.value = .004;
  ceiling.release.value = .19;
  ceiling.connect(master);
  const air = filter(ctx, 'lowpass', 9700, -2.5);
  const mix = filter(ctx, 'highpass', 36, -2.5);
  mix.connect(air);
  air.connect(ceiling);
  const world = gain(ctx, mix, 0);
  const room = !lite && ctx.createConvolver && ctx.sampleRate <= 96000
    ? makeRoom(ctx, world, random) : null;
  const duck = gain(ctx, world);

  function channel(out, volume, send, owner) {
    const node = gain(ctx, out, volume);
    if (room && send) node.connect(gain(ctx, room, send));
    return { node, owner: owner || node };
  }
  const effects = channel(world, 1, .135);
  const ui = channel(mix, 1, 0);

  // No feedback loop: both taps and their parent bus die with the old cue.
  function channels(step) {
    const music = channel(duck, .78, .115);
    const lead = channel(music.node, 1, .135, music.owner);
    if (ctx.createDelay) {
      const dark = filter(ctx, 'lowpass', 2700);
      lead.node.connect(dark);
      for (const [offset, level, pan] of [[3, .23, -.54], [6, .12, .54]]) {
        const tap = ctx.createDelay(1.5);
        tap.delayTime.value = offset * step;
        dark.connect(tap);
        panTo(ctx, tap, gain(ctx, music.node, level), pan);
      }
    }
    return { music, lead };
  }

  function voice(out, source, t, length, level, pan, attack, gate, insert) {
    if (voices.size >= limit) return;
    const end = t + length;
    const amp = ctx.createGain();
    if (attack === undefined) amp.gain.value = level; // baked envelope
    else {
      const peak = t + attack;
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(level, peak);
      if (gate > attack) amp.gain.linearRampToValueAtTime(level * .78, t + gate);
      amp.gain.exponentialRampToValueAtTime(level * .006, end - .004);
      amp.gain.linearRampToValueAtTime(0, end);
    }
    if (insert) {
      source.connect(insert);
      insert.connect(amp);
    } else source.connect(amp);
    const tail = panTo(ctx, amp, out.node, pan);
    const isEffect = out === effects || out === ui;
    if (isEffect) effectVoices++;
    voices.set(source, { owner: out.owner, start: t, end });
    source.onended = () => {
      if (isEffect) effectVoices--;
      voices.delete(source);
      source.disconnect();
      tail.disconnect();
    };
    if (source.loop) source.start(t, (random() + 1) * 1.1);
    else source.start(t);
    if (Number.isFinite(end)) source.stop(end);
  }

  function sample(out, name, t, level, pan = 0, rate = 1) {
    const src = ctx.createBufferSource();
    src.buffer = kit[name];
    src.playbackRate.value = rate;
    voice(out, src, t, src.buffer.duration / rate, level, pan);
  }

  // A pitch bend and spectral envelope are independent of the amplitude gate.
  function tone(out, wave, t, pitch, length, level, pan = 0, opt = {}) {
    const osc = ctx.createOscillator();
    const shape = waves[wave] || wave;
    if (typeof shape === 'string') osc.type = shape;
    else osc.setPeriodicWave(shape);
    osc.frequency.setValueAtTime(opt.from || pitch, t);
    if (opt.from) osc.frequency.exponentialRampToValueAtTime(pitch, t + (opt.bend || length * .72));
    let low;
    if (opt.cut) {
      low = filter(ctx, 'lowpass', opt.cut[0]);
      low.frequency.setValueAtTime(opt.cut[0], t);
      low.frequency.exponentialRampToValueAtTime(opt.cut[1], t + length * .72);
    }
    voice(out, osc, t, length, level, pan, opt.attack || .007, opt.gate, low);
  }

  function noise(out, t, from, to, length, level, pan = 0, attack = .006, gate = 0, q = .85) {
    const src = ctx.createBufferSource();
    src.buffer = kit.spray;
    src.loop = true;
    const band = filter(ctx, 'bandpass', from, q);
    band.frequency.setValueAtTime(from, t);
    band.frequency.exponentialRampToValueAtTime(to, t + length * .83);
    voice(out, src, t, length, level, pan, attack, gate, band);
  }

  // Wind through the intakes, not a held engine note. Control rates are low:
  // at most one pair of smoothed changes per scheduler tick, never per frame.
  function flight(out) {
    const wind = channel(out.node, 0, 0, out.owner);
    const air = filter(ctx, 'bandpass', 400, 1.15);
    const src = ctx.createBufferSource();
    src.buffer = kit.spray;
    src.loop = true;
    voice(wind, src, ctx.currentTime, Infinity, 1, 0, undefined, 0, air);
    let last = -1;
    return speed => {
      if (Math.abs(speed - last) < .018) return;
      last = speed;
      air.frequency.setTargetAtTime(340 + 1320 * speed, ctx.currentTime, .19);
      wind.node.gain.setTargetAtTime(.009 + .043 * speed, ctx.currentTime, .14);
    };
  }

  function stop(at, owner) {
    const now = ctx.currentTime;
    for (const [src, v] of voices) {
      if (owner && owner !== v.owner) continue;
      // Already audible notes fade with the bus. Cancel queued downbeats
      // outright so the two tempos cannot hit together during a scene cut.
      const end = v.start > now ? now : at;
      if (end < v.end) {
        src.stop(end);
        v.end = end;
      }
    }
  }

  function disconnect() {
    master.disconnect();
    stop(ctx.currentTime);
    // A closing context need not dispatch the pending ended events.
    for (const src of voices.keys()) {
      src.onended = null;
      src.disconnect();
    }
    voices.clear();
  }

  function dip(amount, hold) {
    const now = ctx.currentTime;
    fade(duck.gain, amount, now, .024);
    duck.gain.setTargetAtTime(1, now + hold, .22);
  }

  // Drop a whole low-priority event before it steals the downbeat or the
  // initial shock of a large effect. Natural tails count against this budget.
  function admit(event) {
    if (event === 'explode') return true;
    const free = Math.min((lite ? 17 : 28) - effectVoices, limit - voices.size - 10);
    if (event === 'hit' || event === 'fire' || event === 'kill') return free >= (lite ? 7 : 10);
    if (event === 'beam' || event === 'missile' || event === 'roll' || event === 'pickup') return free >= 5;
    return free > 0;
  }

  return { master, world, effects, ui, channels, sample, tone, noise, flight,
    stop, disconnect, dip, random, admit };
}

function harmony(a, song, chord, t, span, bar, lite) {
  const { music, name, level } = song;
  const sea = !level;
  const ebb = sea && name !== 'menu' && bar >= song.grid.length;
  const volume = ebb ? .016 : sea ? .027 : .022;
  const attack = Math.min(sea ? .69 : .32, span * .38);
  const release = sea ? 1.67 : .88;
  for (let i = 1; i < chord.length; i++) {
    const side = (i % 2 ? -1 : 1) * (.29 + i * .11);
    const pitch = hz(chord[i]);
    const swell = { attack: attack * (.68 + i * .11), gate: span * .88,
      cut: [550 + i * 65, 1100 + level * 220] };
    a.tone(music, 'velvet', t, pitch * .998, span + release, volume, side, swell);
    if (!lite) {
      a.tone(music, 'velvet', t + i*.013, pitch * (1.001 + .0006*i), span + release,
        volume * .76, -side, { attack, gate: span * .8 });
    }
  }
  if (sea) {
    a.tone(music, 'bass', t, hz(chord[0]), span + 1.18, ebb ? .034 : .065, 0,
      { attack: attack * .62, gate: span * .68 });
  } else if (level === 3 && bar % 2 === 0) {
    // Open fifths in the ship's horns. The high harmonics bloom after the kick.
    for (const shift of [12, 19]) {
      const f = hz(chord[0] + shift);
      a.tone(music, 'brass', t, f, span + .55, .054, shift === 12 ? -.32 : .32,
        { from: f * .96, bend: .17, attack: .19, gate: span * .56, cut: [260, 1580] });
    }
  }
  if (!lite && (sea || bar % 4 === 0)) {
    const side = bar % 2 ? .54 : -.54;
    a.noise(music, t, 540, 2100, span + 1.2, ebb ? .018 : .038, side, span * .38, span * .71);
    a.noise(music, t + .13, 2600, 480, span + 1, .024, -side, span * .48);
  }
}

function melody(a, song, t, bar, pos, lite) {
  const { name, level, step, lead, grid } = song;
  if ((name === 'lose' || name === 'win') && bar >= grid.length) return;
  const phrase = bar % 32;
  let line = WAKE;
  if (name === 'win') line = CODA;
  if (name === 'lose') line = FADE;
  if (name === 'rush' && bar % 16 < 8) line = CHASE;
  if (name === 'boss') line = HULL;
  const distant = name === 'menu' || (phrase >= 16 && phrase < 24 && level !== 3);
  for (const [at, note, beats] of line[bar % line.length]) {
    if (pos !== at) continue;
    if (distant && (bar % 4 === 3 || (bar % 2 === 1 && at > 6))) continue;
    const lift = level === 3 && bar % 16 >= 12;
    const f = hz(note + (lift ? 12 : distant && bar % 8 < 4 ? -12 : 0));
    const hold = step * beats * .8;
    const pan = bar % 2 ? .16 : -.16;
    if (distant || name === 'lose') {
      a.sample(lead, 'tine', t, distant ? .078 : .065, pan, f / 440);
      if (beats < 5) continue;
    }
    const volume = distant ? .033 : level === 3 && !lift ? .078 : .067;
    a.tone(lead, level === 3 ? 'brass' : 'reed', t, f, hold + .47, volume, pan,
      { from: f * .976, bend: .064, attack: .052, gate: hold, cut: [2400, 920] });
    if (!lite) {
      a.tone(lead, 'ice', t + .014, f * 1.004, hold + .58, volume * .55, -pan * 2,
        { attack: .077, gate: hold });
    }
    if (!distant && beats >= 5 && name !== 'lose') {
      a.sample(lead, 'tine', t, .038, -pan, f / 440);
    }
  }
}

function rhythm(a, song, chord, t, bar, pos, speed, danger, lite) {
  const { music, lead, step, level } = song;
  const [kicks, snares, bass, arp] = BEATS[level];
  const fill = bar % 4 === 3;
  const bridge = bar % 16 === 7 || bar % 32 === 19;
  const climax = bar % 16 >= 12 || danger > .71;
  const heavy = level === 3;
  const kick = kicks[pos];
  const human = .96 + a.random() * .065;
  const right = bar % 2 ? .27 : -.27;
  if (bridge && pos >= 8 && pos < 14) return;
  if (kick !== '.' && !(fill && pos >= 12)) {
    a.sample(music, 'kick', t, kick === 'K' ? .202 : .148, 0, heavy ? .92 : 1.035);
  }
  if (snares[pos] !== '.' || (heavy && climax && pos === 12)) {
    const ghost = snares[pos] === 's';
    a.sample(music, 'snare', t + .009, ghost ? .075 : .209 * human, -.06,
      (heavy ? .84 : 1) + a.random()*.027);
    if (heavy && !ghost) a.sample(music, 'tom', t, .17, .08, .88);
  }
  if (fill && (pos === 13 || pos === 15 || (climax && pos === 14))) {
    a.sample(music, 'tom', t, .153 * human, (pos - 14) * .45, (16 - pos) * .22 + .57);
  } else if (heavy && (pos === 3 || pos === 10)) {
    a.sample(music, 'tom', t, .132, right, pos === 3 ? 1.49 : .76);
  }
  const offbeat = pos % 4 === 2;
  if (offbeat || (!lite && (pos % 2 === 0 || (level > 1 && (pos % 4 === 3 || climax))))) {
    a.sample(music, 'hat', t + .003, (offbeat ? .089 : .044) * human, offbeat ? right : -right,
      (offbeat ? .76 : 1.12) + a.random()*.074);
  }
  const gate = bass[pos];
  if (gate !== '.') {
    const octave = gate === 'o' || (fill && pos === 14);
    const pitch = hz(chord[0] + (octave ? 12 : 0));
    const weight = gate === 'B';
    // Leave a small hole for the kick before the sustained part of the bass.
    const delay = kick !== '.' ? .052 : .003;
    const hold = step * (weight ? 1.57 : .62) - delay * .5;
    a.tone(music, 'bass', t + delay, pitch, hold + .185, weight ? .096 : .069, 0,
      { from: pitch * 1.065, bend: .036, attack: .013, gate: hold });
  }
  if (arp[pos] === 'x' && (!lite || offbeat || pos % 3 === 0)) {
    const i = [1, 3, 2, 4, 3, 1, 4, 2][(Math.floor(pos/2) + bar) % 8];
    const pitch = hz(chord[i] + (bar % 4 === 2 ? 12 : 0));
    const volume = .043 + speed * .012 + danger * .014;
    a.tone(lead, 'reed', t + .008, pitch, step * 2.32, volume * human, pos % 4 ? -.44 : .44,
      { cut: [1300 + 2100 * speed, 450], gate: .03 });
  }
  if (!lite && pos === 8 && fill) {
    a.noise(music, t, 390, 3700, step * 8 + .48, .094, right, step * 7.8);
  }
}

function scheduleStep(a, song, speed, danger, lite, soon) {
  const { index, grid, step, level, name, lead } = song;
  const bar = Math.floor(index / 16), pos = index % 16;
  const t = Math.max(soon, song.at) + (pos % 2 ? .008 : 0);
  const chord = CHORDS[grid[bar % grid.length]];
  if (pos === 0 || song.pickup) {
    harmony(a, song, chord, t, (16 - pos) * step, bar, lite);
    song.pickup = false;
  }
  melody(a, song, t, bar, pos, lite);
  if (level) rhythm(a, song, chord, t, bar, pos, speed, danger, lite);
  else if (pos === 5 || pos === 13 || (pos === 9 && name === 'menu' && bar % 2)) {
    const i = pos === 5 ? 2 : pos === 9 ? 3 : 4;
    const level = name === 'lose' || (name !== 'menu' && bar >= grid.length) ? .026 : .046;
    a.sample(lead, 'tine', t + .017, level, pos === 5 ? -.52 : .56, hz(chord[i] + 12) / 440);
  }
}

function effect(a, name, t, pan, repeat, lite) {
  const out = name === 'click' ? a.ui : a.effects;
  const vary = 1 + a.random() * .063;
  const side = pan || (a.random() < 0 ? -.68 : .68);
  const air = (dt, from, to, len, vol, p = pan, attack, gate, q) =>
    a.noise(out, t + dt, from, to, len, vol, p, attack, gate, q);
  const slide = (dt, wave, from, to, len, vol, p = pan, attack, gate) =>
    a.tone(out, wave, t + dt, to, len, vol, p, { from, attack, gate });
  const chime = (dt, note, vol, p = pan) => a.sample(out, 'tine', t + dt, vol, p, hz(note) / 440);
  const shock = (dt, vol, rate, p) => {
    a.sample(out, 'tom', t + dt, .22 * vol, p, rate);
    slide(dt, 'bass', 116 * rate, 48, .72, .18 * vol, p);
    air(dt, 1600 * rate, 110, .76, .48 * vol, p, .009, .055, .54);
  };

  switch (name) {
    case 'click':
      air(0, 3200, 950, .049, .095);
      slide(.003, 'ice', 610, 580, .112, .065);
      slide(.028, 'velvet', 872, 866, .087, .028);
      break;
    case 'fire': {
      const power = repeat ? .69 : 1;
      slide(0, 'bass', 232 * vary, 86, .095, .097 * power);
      air(0, 2460 * vary, 630, .092, .155 * power, pan, .002);
      air(.016, 780, 360, .103, .083 * power, pan * .55);
      break;
    }
    case 'hit':
      air(0, 3300 * vary, 1080, .095, .177, pan, .002);
      slide(.003, 'ice', 953 * vary, 476, .092, .053);
      slide(.009, 'reed', 341, 181, .128, .052);
      break;
    case 'kill':
      shock(0, .7, 1.34 * vary, pan);
      air(.07, 2450, 550, .39, .145, pan * .48);
      chime(.055, 74, .069);
      chime(.132, 81, .043, pan * .62);
      break;
    case 'hurt':
      a.dip(.62, .13);
      a.sample(out, 'tom', t, .24, pan, .88);
      air(0, 1720, 270, .36, .38);
      slide(.014, 'brass', 213, 112, .36, .107, -.32);
      slide(.043, 'brass', 202, 100, .38, .085, .32);
      break;
    case 'missile':
      a.sample(out, 'snare', t, .139, pan, .83);
      air(0, 390, 2440, .48, .24, pan, .063, .196);
      air(.106, 2610, 540, .74, .19, side, .095);
      slide(.015, 'velvet', 137, 615, .59, .09, side, .055, .16);
      break;
    case 'warn':
      for (const [dt, pitch] of [[0, 587], [.19, 440]]) {
        slide(dt, 'reed', pitch * .94, pitch, .236, .086, pan, .028, .072);
        slide(dt + .01, 'velvet', pitch * .51, pitch * .5, .23, .064, pan);
        air(dt, 1680, 680, .104, .082);
      }
      break;
    case 'pickup':
      chime(0, 74, .113);
      chime(.081, 81, .086, pan * .6);
      chime(.172, 88, .044, pan * .3);
      air(0, 980, 3280, .44, .055, pan, .103);
      break;
    case 'roll':
      air(0, 320, 2500, .49, .224, -side, .125, .18);
      air(.146, 2640, 280, .72, .241, side, .115);
      slide(.036, 'velvet', 195, 91, .62, .082, side, .174);
      break;
    case 'beam':
      slide(0, 'ice', 230, 696, .28, .067, pan, .068, .113);
      air(.066, 1720, 425, .64, .246, pan, .044, .22);
      slide(.106, 'reed', 416, 86, .59, .092, pan, .01, .13);
      slide(.123, 'velvet', 633, 127, .49, .056, side);
      break;
    case 'burst':
      a.dip(.42, .35);
      air(0, 340, 3740, .43, .23, pan, .166);
      slide(0, 'ice', 220, 880, .329, .084, pan, .132);
      shock(.156, 1.12, 1, pan);
      for (const p of [-.72, .72]) air(.21, 2400, 330, 1.16, .186, p, .043, .17);
      [62, 69, 74, 76, 81].forEach((note, i) => chime(.18 + i*.056, note, .078, (i - 2)*.32));
      break;
    case 'explode':
      // Hull splits, two delayed secondary detonations, then spray falling wide.
      a.dip(.33, .74);
      shock(0, 1.23, .93, pan);
      shock(.235, .87, 1.16, -.57);
      shock(.537, 1.07, .77, .52);
      air(.09, 490, 115, 2.86, .344, 0, .16, .76, .52);
      for (const p of [-.74, .74]) air(.28, 3100, 570, 2.95, .183, p, .24, .59);
      for (let i = 0; i < (lite ? 3 : 7); i++) {
        air(.32 + i * .164, 2300 + a.random()*800, 245, .39, .174, a.random(), .005);
      }
      break;
    case 'start':
      air(0, 470, 2640, .73, .176, pan, .248);
      chime(0, 69, .1, -.34);
      chime(.117, 74, .097);
      chime(.233, 76, .076, .34);
      slide(.192, 'brass', 104, 147, .72, .106, 0, .085, .235);
      break;
  }
}

// No Web Audio work until unlock() is called by a gesture. Only state, not
// stale one-shots, survives the locked, hidden, muted and paused states.
export function createSound() {
  let ctx, audio, song, parked, timer;
  let name = 'menu', muted = false, disposed = false;
  let speed = 0, danger = 0;
  const lite = (globalThis.navigator?.hardwareConcurrency || 8) <= 4;
  const doc = globalThis.document;
  const last = new Map();

  // Look ahead on the audio clock. A stalled render thread skips lost beats;
  // it never replays the missed notes together or changes the score's tempo.
  function pump() {
    if (!song || !ctx) return;
    const now = ctx.currentTime;
    const soon = now + .005;
    if (song.at < soon - .025) {
      const lost = Math.ceil((soon - song.at) / song.step);
      // Rebuild a sustained chord only if its downbeat was actually missed.
      if (song.index % 16 === 0 || song.index % 16 + lost > 16) song.pickup = true;
      song.index += lost;
      song.at += lost * song.step;
    }
    song.wind?.(speed);
    const horizon = now + (lite ? .34 : .235);
    while (song.at < horizon) {
      scheduleStep(audio, song, speed, danger, lite, soon);
      song.at += song.step;
      song.index++;
    }
  }

  function clock() {
    const running = song && ctx && ctx.state === 'running';
    if (running && timer == null) timer = setInterval(pump, lite ? 71 : 49);
    if (!running && timer != null) {
      clearInterval(timer);
      timer = null;
    }
  }

  function sync() {
    if (!audio) return;
    const now = ctx.currentTime;
    if (muted || doc?.hidden || name === 'pause') {
      if (song) {
        // Store the next audible beat, not the first unscheduled one.
        const ahead = Math.floor((song.at - now) / song.step);
        parked = { name: song.name, index: Math.max(0, song.index - ahead) };
        fade(audio.world.gain, 0, now, .029);
        audio.stop(now + .032);
        song = null;
        last.clear();
      }
    } else if (song?.name !== name) {
      if (song) {
        fade(song.music.node.gain, 0, now, .31);
        audio.stop(now + .32, song.music.owner);
      } else fade(audio.world.gain, 1, now, .024);
      const [bpm, level, grid] = CUES[name];
      const step = 15 / bpm;
      const buses = audio.channels(step);
      song = { ...buses, name, level, step, grid: grid.split(' '),
        index: parked?.name === name ? parked.index : 0, at: now + .025,
        pickup: true, wind: level ? audio.flight(buses.music) : null };
      parked = null;
      pump();
    }
    clock();
  }

  function resume() {
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      try { return ctx.resume()?.then(clock, () => {}); } catch { /* retry on next gesture */ }
    }
  }

  function visibility() {
    sync();
    if (!doc.hidden && !muted) resume();
  }

  function unlock() {
    if (disposed) return;
    if (ctx) return resume();
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context) return;
    try {
      ctx = new Context();
      const ready = resume(); // within the gesture, before generating the kit
      audio = makeMixer(ctx, lite);
      ctx.onstatechange = clock;
      doc?.addEventListener?.('visibilitychange', visibility);
      sync();
      return ready;
    } catch {
      // An unavailable output device must not prevent a sortie.
      release();
    }
  }

  function scene(next) {
    if (disposed || next === name || (next !== 'pause' && !has(CUES, next))) return;
    name = next;
    if (next !== 'pause' && parked?.name !== next) parked = null;
    sync();
  }

  function mute(value) {
    if (disposed || muted === !!value) return;
    muted = !!value;
    if (audio) fade(audio.master.gain, muted ? 0 : .8, ctx.currentTime, .021);
    sync();
  }

  function frame(speed01, danger01) {
    speed = clamp(speed01);
    danger = clamp(danger01);
  }

  function fx(event, pan = 0) {
    if (!audio || muted || doc?.hidden || !has(COOLDOWN, event)) return;
    if (!song && event !== 'click') return;
    const t = ctx.currentTime;
    const age = t - (last.get(event) ?? -Infinity);
    if (age < COOLDOWN[event] || !audio.admit(event)) return;
    last.set(event, t);
    effect(audio, event, t + .004, clamp(pan, -1), age < .27, lite);
  }

  function release() {
    doc?.removeEventListener?.('visibilitychange', visibility);
    song = parked = null;
    clock();
    last.clear();
    if (ctx) {
      ctx.onstatechange = null;
      audio?.disconnect();
      try { ctx.close()?.catch(() => {}); } catch { /* output already closed */ }
      audio = ctx = null;
    }
  }

  function dispose() {
    disposed = true;
    release();
  }

  return { unlock, mute, scene, frame, fx, dispose };
}
