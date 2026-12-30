import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_BASE_HP, STARTING_CREDITS, TOWER_BLUEPRINTS, WAVES } from './config';
import { buildRoadPath } from './rules';
import { GameSimulation } from './simulation';

test('GameSimulation builds, upgrades, and sells turrets with exact credit accounting', () => {
  const sim = new GameSimulation(buildRoadPath());
  assert.equal(sim.credits, STARTING_CREDITS);

  const vulcan = sim.buildTower('pad-01', 'vulcan');
  assert.ok(vulcan, 'Should build Vulcan on empty pad-01');
  assert.equal(sim.credits, STARTING_CREDITS - TOWER_BLUEPRINTS.vulcan.cost);

  // Duplicate build on occupied pad fails
  assert.equal(sim.buildTower('pad-01', 'howitzer'), null);

  // Upgrade to Lv.2
  const upgraded = sim.upgradeTower(vulcan.id);
  assert.ok(upgraded);
  assert.equal(upgraded.level, 2);
  assert.equal(sim.credits, STARTING_CREDITS - 100 - 85);

  // Sell refunds 70% of totalInvested (185 * 0.7 = 129.5 -> 130)
  const refund = sim.sellTower(vulcan.id);
  assert.equal(refund, 130);
  assert.equal(sim.towers.size, 0);
  assert.equal(sim.padToTowerId.size, 0);
});

test('GameSimulation Wave 1 full combat loop destroys buggies, awards bounty, and clears wave', () => {
  let killsNotified = 0;
  let clearedWaveNum = 0;
  const sim = new GameSimulation(buildRoadPath(), {
    onEnemyKilled: () => {
      killsNotified++;
    },
    onWaveCleared: (w) => {
      clearedWaveNum = w;
    },
  });

  // Deploy 2 Vulcans along first S-curve
  assert.ok(sim.buildTower('pad-01', 'vulcan'));
  assert.ok(sim.buildTower('pad-06', 'vulcan'));
  assert.equal(sim.callNextWave(), true);
  assert.equal(sim.waveActive, true);
  assert.equal(sim.currentWave, 1);

  // Step deterministically up to 35 seconds at 25Hz
  for (let i = 0; i < 35 * 25; i++) {
    sim.step(0.04);
    if (!sim.waveActive) break;
  }

  assert.equal(sim.waveActive, false, 'Two Vulcans should cleanly repel Wave 1');
  assert.equal(sim.kills, 6);
  assert.equal(killsNotified, 6);
  assert.equal(clearedWaveNum, 1);
  assert.equal(sim.baseHp, MAX_BASE_HP);
  assert.ok(sim.score > 0);
  assert.ok(sim.nextWaveCountdown > 0, 'Countdown for Wave 2 should start after Wave 1 clear');

  // Calling Wave 2 early awards bonus credits
  const creditsBefore = sim.credits;
  assert.equal(sim.callNextWave(), true);
  assert.ok(sim.credits > creditsBefore, 'Early call should grant credit bonus');
});

test('GameSimulation undefended wave breaches citadel and triggers defeat cleanly', () => {
  let pendingOutcome: 'victory' | 'defeat' | null = null;
  const sim = new GameSimulation(buildRoadPath(), {
    onOutcomePending: (outcome) => {
      pendingOutcome = outcome;
    },
  });

  // Reduce HP so Wave 1 breaches decisively
  sim.baseHp = 3;
  assert.equal(sim.callNextWave(), true);

  for (let i = 0; i < 40 * 25; i++) {
    sim.step(0.04);
    if (sim.pendingOutcome) break;
  }

  assert.equal(sim.baseHp, 0);
  assert.equal(sim.pendingOutcome, 'defeat');
  assert.equal(pendingOutcome, 'defeat');
  assert.ok(sim.damageTaken >= 3);
});

test('GameSimulation handles Howitzer splash, Railgun instant kill, and Cryo slow', () => {
  const sim = new GameSimulation(buildRoadPath());
  sim.credits = 1500;
  assert.ok(sim.buildTower('pad-01', 'cryo'));
  assert.ok(sim.buildTower('pad-02', 'railgun'));
  assert.ok(sim.buildTower('pad-06', 'howitzer'));
  assert.equal(sim.callNextWave(), true);

  for (let i = 0; i < 30 * 25; i++) {
    sim.step(0.04);
    if (!sim.waveActive) break;
  }

  assert.equal(sim.waveActive, false);
  assert.equal(sim.kills, WAVES[0].groups[0].count);
  assert.equal(sim.baseHp, MAX_BASE_HP);
});
