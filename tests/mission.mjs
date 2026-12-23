import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DT, launch, sectors, step } from '../src/mission.mjs';

const event = (events, kind) => events.find(e => e.kind === kind);

// Keep targeting, hits, escorts, kill events and wave transitions in the simulation.
function oneHitStep(s) {
  for (const e of s.enemies) e.hp = Math.min(e.hp, Number.EPSILON);
  return step(s);
}

function until(s, done, tick = step) {
  // Bound each wait so a stalled wave fails rather than hanging the test runner.
  for (let frame = 0; frame < 60 / DT; frame++) {
    const events = tick(s);
    if (done(events)) return events;
    if (s.state === 'lost' || s.state === 'won') break;
  }
  assert.fail(`${s.mode} stage=${s.stage} wave=${s.wave} state=${s.state}: waiting for ${done}`);
}

function nextWave(s) {
  const events = until(s, events => event(events, 'wave'), oneHitStep);
  assert.equal(s.state, 'combat');
  assert.ok(s.enemies.length > 0);
  const boss = s.enemies.find(e => e.boss);
  assert.equal(event(events, 'boss')?.boss, boss?.bossKind);
  return boss;
}

function defeatBoss(s, boss) {
  const events = until(s, events => event(events, 'explode'), oneHitStep);
  assert.equal(event(events, 'explode').e.id, boss.id);
  assert.ok(!s.enemies.includes(boss));
}

for (const mode of ['story', 'ace']) {
  test(`${mode}：依次完成五关，遭遇三类敌机并击破两名首领`, () => {
    const s = launch(null, mode);
    const types = new Set();
    const bosses = [];
    assert.equal(sectors.length, 5);
    for (const [stage, sector] of sectors.entries()) {
      for (let wave = 1; wave <= sector.waves.length; wave++) {
        const boss = nextWave(s);
        assert.equal(s.stage, stage);
        assert.equal(s.checkpoint.stage, stage);
        assert.equal(s.wave, wave);
        for (const e of s.enemies) if (!e.boss && !e.escort) types.add(e.type);
        if (boss) {
          bosses.push([stage, boss.bossKind]);
          defeatBoss(s, boss);
        }
      }
    }
    for (const type of ['hunter', 'wraith', 'juggernaut']) {
      assert.ok(types.has(type), `未遇到 ${type}`);
    }
    assert.deepEqual(bosses, [[2, 'medusa'], [4, 'crown']]);
    until(s, events => event(events, 'won'));
    assert.equal(s.state, 'won');
    assert.deepEqual(step(s, { roll: true, burst: true }), []);
  });
}

test('无尽：跨越两轮交替首领，击破旗舰后仍能进入下一波', () => {
  const s = launch(null, 'endless');
  const bosses = [];
  for (let wave = 1; wave <= 21; wave++) {
    const boss = nextWave(s);
    assert.equal(s.wave, wave);
    if (boss) {
      bosses.push(boss.bossKind);
      defeatBoss(s, boss);
      assert.equal(s.state, 'combat');
    }
    if (wave === 10) assert.deepEqual(bosses, ['medusa', 'crown']);
  }
  assert.deepEqual(bosses, ['medusa', 'crown', 'medusa', 'crown']);
});

test('首领连战：跳过常规关卡并连续迎战三场首领', () => {
  const s = launch(null, 'rush');
  const bosses = [];
  for (let wave = 1; wave <= 3; wave++) {
    const boss = nextWave(s);
    bosses.push(boss.bossKind);
    defeatBoss(s, boss);
  }
  assert.deepEqual(bosses, ['medusa', 'crown', 'crown']);
  until(s, events => event(events, 'won'));
  assert.equal(s.state, 'won');
});

test('火力芯片：九连击击落后掉落升级并提升机炮等级', () => {
  const s = launch();
  nextWave(s);
  const target = s.enemies.find(e => !e.boss);
  assert.ok(target);
  s.enemies = [target];
  target.age = 1;
  target.hp = 0.01;
  s.kills = 8;
  s.x = target.x;
  s.y = target.y;
  s.threats = [];
  let events = [];
  for (let i = 0; i < 30 && !s.drops.length; i++) events = step(s);
  assert.equal(s.kills, 9);
  assert.equal(s.drops[0].kind, 'upgrade');
  s.drops[0].life = 3;
  s.x = s.drops[0].x;
  s.y = s.drops[0].y;
  s.dx = s.dy = 0;
  events = step(s);
  assert.ok(event(events, 'upgrade'));
  assert.equal(s.weapon, 2);
});

test('王牌：同一批敌机耐久更高、齐射间隔更短，玩家初始装甲更少', () => {
  function firstVolley(mode) {
    const s = launch(null, mode);
    nextWave(s);
    const enemy = s.enemies[0];
    enemy.cool = 0;
    step(s);
    assert.ok(s.threats.some(t => t.source === enemy.id));
    return { hull: s.hull, enemy };
  }
  const story = firstVolley('story');
  const ace = firstVolley('ace');
  assert.equal(ace.enemy.type, story.enemy.type);
  assert.ok(ace.hull < story.hull);
  assert.ok(ace.enemy.max > story.enemy.max);
  assert.ok(ace.enemy.cool < story.enemy.cool);
});

// A projectile due this frame, independent of enemy steering and weapon balance.
function incoming(s, kind = 'bolt') {
  const shot = { kind, x: s.x, y: s.y, rad: 0.1, life: DT, total: DT };
  s.threats.push(shot);
  return shot;
}

test('翻滚：当帧避开导弹，冷却期间不能连滚，冷却后可再次使用', () => {
  const s = launch();
  const hull = s.hull;
  incoming(s, 'missile');
  const events = step(s, { roll: true, x: -1 });
  assert.ok(event(events, 'roll'));
  assert.ok(s.roll > 0 && s.immune > 0 && s.cd > 0);
  assert.equal(s.hull, hull);
  assert.equal(s.threats.length, 0);
  until(s, () => s.roll === 0);
  assert.ok(s.cd > 0);
  assert.ok(!event(step(s, { roll: true }), 'roll'));
  until(s, () => s.cd === 0);
  assert.ok(event(step(s, { roll: true }), 'roll'));
});

test('脉冲：能量不足时无效，满能量消耗充能、清弹、打断光束并伤害首领', () => {
  const s = launch({ stage: sectors.length - 1 });
  const boss = nextWave(s);
  boss.cool = boss.laser = 0;
  s.energy = 0;
  assert.ok(!event(step(s, { burst: true }), 'burst'));
  assert.ok(s.beam && s.threats.length > 0);
  const hp = boss.hp;
  s.energy = 100;
  const full = s.energy;
  assert.ok(event(step(s, { burst: true }), 'burst'));
  assert.ok(s.energy < full);
  assert.equal(s.threats.length, 0);
  assert.equal(s.beam, null);
  assert.ok(boss.hp < hp);
  assert.ok(!event(step(s, { burst: true }), 'burst'));
});

test('碰撞：擦弹不受伤，命中扣甲，短暂无敌阻止连续受伤', () => {
  const s = launch();
  const hull = s.hull;
  const near = incoming(s);
  near.x += near.rad + Number.EPSILON;
  assert.ok(event(step(s), 'near'));
  assert.equal(s.hull, hull);
  incoming(s);
  assert.ok(event(step(s), 'hurt'));
  const damaged = s.hull;
  assert.ok(damaged < hull);
  incoming(s, 'missile');
  assert.ok(!event(step(s), 'hurt'));
  assert.equal(s.hull, damaged);
  until(s, () => s.immune === 0);
  incoming(s, 'missile');
  assert.ok(event(step(s), 'hurt'));
  assert.ok(s.hull < damaged);
});

test('光束：预警不造成伤害，开火时只命中束宽内的飞机', () => {
  for (const evade of [false, true]) {
    const s = launch({ stage: sectors.length - 1 });
    const boss = nextWave(s);
    const hull = s.hull;
    boss.laser = 0;
    assert.ok(event(step(s), 'warn'));
    assert.ok(s.beam && !s.beam.fired);
    assert.equal(s.hull, hull);
    if (evade) s.x = s.beam.x + s.beam.width * 1.5;
    s.beam.left = DT / 2;
    const events = step(s);
    assert.ok(event(events, 'beam'));
    assert.equal(Boolean(event(events, 'hurt')), !evade);
    assert.equal(s.hull < hull, !evade);
  }
});

test('重试：王牌第二关坠毁后恢复入关记录，不继承失败局战况', () => {
  const s = launch(null, 'ace');
  until(s, events => event(events, 'stage'), oneHitStep);
  const saved = { ...s.checkpoint };
  assert.equal(saved.stage, 1);
  assert.equal(saved.mode, 'ace');
  for (const key of ['kills', 'comboMax', 'score']) assert.equal(saved[key], s[key]);
  until(s, events => event(events, 'kill'), oneHitStep);
  assert.ok(s.kills > saved.kills);
  s.hull = Number.EPSILON;
  incoming(s, 'missile');
  assert.ok(event(step(s), 'crash'));
  until(s, events => event(events, 'lost'));
  assert.equal(s.state, 'lost');
  assert.deepEqual(s.checkpoint, saved);
  const retry = launch(s.checkpoint);
  for (const key of ['mode', 'stage', 'kills', 'comboMax', 'score']) {
    assert.equal(retry[key], saved[key], key);
  }
  assert.equal(retry.state, 'combat');
  assert.ok(retry.hull > 0);
  assert.equal(retry.combo, 0);
  assert.equal(retry.beam, null);
  for (const key of ['enemies', 'threats', 'drops']) assert.equal(retry[key].length, 0);
  nextWave(retry);
  assert.equal(retry.stage, saved.stage);
  assert.equal(retry.wave, 1);
});
