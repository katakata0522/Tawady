import test from 'node:test';
import assert from 'node:assert/strict';
import { STARTING_CREDITS, TOWER_BLUEPRINTS } from './config';
import { buildRoadPath } from './rules';
import { GameSimulation } from './simulation';

test('GameSimulation builds, upgrades, tracks damage/MVP, and sells turrets accurately', () => {
  const sim = new GameSimulation(buildRoadPath());
  assert.equal(sim.credits, STARTING_CREDITS);

  const tw = sim.buildTower('pad-01', 'vulcan', 0.5);
  assert.ok(tw);
  assert.equal(sim.credits, STARTING_CREDITS - TOWER_BLUEPRINTS.vulcan.cost);

  const up = sim.upgradeTower(tw.id);
  assert.ok(up);
  assert.equal(up.level, 2);

  const refund = sim.sellTower(tw.id);
  assert.ok(refund && refund > 0);
  assert.equal(sim.towers.size, 0);
});

test('GameSimulation Wave 1 triggers exactly 1 clean Wave Clear draft and LV.2 pops in Wave 2', () => {
  const draftSources: Array<'levelup' | 'wave'> = [];
  const sim = new GameSimulation(buildRoadPath(), {
    onDraftOpened: (draft) => {
      draftSources.push(draft.source);
    },
  });

  sim.buildTower('pad-01', 'vulcan', 0.5);
  sim.buildTower('pad-06', 'howitzer', 0.5);
  assert.equal(sim.callNextWave(), true);

  for (let i = 0; i < 650; i++) {
    sim.step(0.05);
    if (sim.draft) {
      const offer = sim.draft.choices[0];
      assert.equal(sim.draft.choices.length, 3);
      assert.equal(sim.pickUpgrade(offer.id), true);
      assert.equal(sim.upgrades[offer.id], offer.nextLevel);
    }
    if (!sim.waveActive && sim.currentWave === 1 && !sim.draft) {
      break;
    }
  }

  // Wave 1 should finish with a single crisp Wave Clear draft (zero back-to-back double draft)
  assert.deepEqual(draftSources, ['wave']);
  assert.equal(sim.commanderLevel, 1);
  assert.equal(sim.kills, 6);
  assert.equal(sim.baseHp, sim.maxBaseHp);
  assert.ok(sim.getMvpTower() !== null);

  // Wave 2 combat should cleanly reach LV.2 mid-wave!
  assert.equal(sim.callNextWave(), true);
  let sawLevel2MidWave = false;
  for (let i = 0; i < 650; i++) {
    sim.step(0.05);
    if (sim.draft && sim.draft.source === 'levelup') {
      sawLevel2MidWave = true;
      sim.pickUpgrade(sim.draft.choices[0].id);
      break;
    }
  }
  assert.equal(sawLevel2MidWave, true, 'Expected LV.2 level-up draft during Wave 2');
  assert.equal(sim.commanderLevel, 2);
});

test('GameSimulation executes cooldown tactical skills, reroll, skip, and auto orbital laser', () => {
  let airstrikes = 0;
  let orbitals = 0;
  const sim = new GameSimulation(buildRoadPath(), {
    onAirstrike: () => {
      airstrikes += 1;
    },
    onOrbitalLaser: () => {
      orbitals += 1;
    },
  });

  // Ground airstrike creates burn zone and triggers cooldown
  assert.equal(sim.useSkill('airstrike', { x: 0, z: 0 }), true);
  assert.equal(airstrikes, 1);
  assert.equal(sim.burnZones.length, 1);
  assert.ok(sim.getSkillState('airstrike').cooldownRemaining > 15);
  assert.equal(sim.useSkill('airstrike', { x: 0, z: 0 }), false);

  // Instant Overdrive activates 2x fire rate buff
  assert.equal(sim.useSkill('overdrive'), true);
  assert.ok(sim.overdriveTimer >= 5.0);

  // Test Orbital Protocol auto-firing on living enemy during active wave
  sim.upgrades.orbital_protocol = 1;
  sim.orbitalCooldown = 0.05;
  sim.orbitalMaxCooldown = 11.5;
  sim.callNextWave();
  for (let i = 0; i < 40; i++) {
    sim.step(0.05);
    if (orbitals > 0) break;
  }
  assert.ok(orbitals >= 1, 'Expected auto orbital satellite laser to fire automatically');
});

test('GameSimulation reroll uses free reroll first then credits, and skip awards +60 CR', () => {
  const sim = new GameSimulation(buildRoadPath());
  sim.buildTower('pad-01', 'vulcan', 0.5);
  sim.buildTower('pad-06', 'howitzer', 0.5);
  sim.callNextWave();

  // Step until first draft opens (either level-up or wave clear)
  for (let i = 0; i < 650 && !sim.draft; i++) {
    sim.step(0.05);
  }
  assert.ok(sim.draft);

  const crBeforeFree = sim.credits;
  assert.equal(sim.freeRerollsRemaining, 1);
  assert.equal(sim.rerollDraft(), true);
  assert.equal(sim.freeRerollsRemaining, 0);
  assert.equal(sim.credits, crBeforeFree);

  // Second reroll costs credits
  const crBeforePaid = sim.credits;
  assert.equal(sim.rerollDraft(), true);
  assert.ok(sim.credits < crBeforePaid);

  // Skip gives +60 CR and closes draft
  const crBeforeSkip = sim.credits;
  assert.equal(sim.skipDraft(), true);
  assert.equal(sim.draft, null);
  assert.equal(sim.credits, crBeforeSkip + 60);
});

test('GameSimulation undefended wave breaches citadel, triggers breach flash, and reaches defeat', () => {
  const sim = new GameSimulation(buildRoadPath());
  sim.baseHp = 3;
  sim.callNextWave();
  let sawBreachFlash = false;

  for (let i = 0; i < 900; i++) {
    sim.step(0.05);
    if (sim.breachFlashTimer > 0) sawBreachFlash = true;
    if (sim.pendingOutcome) break;
  }

  assert.equal(sawBreachFlash, true);
  assert.equal(sim.pendingOutcome, 'defeat');
});

test('GameSimulation preserves cached snapshot references when unchanged and tracks active projectiles accurately', () => {
  const sim = new GameSimulation(buildRoadPath());

  const up0 = sim.getUpgradesSnapshot();
  const counts0 = sim.getTowerCounts();
  const mvp0 = sim.getMvpTower();
  assert.equal(sim.getUpgradesSnapshot(), up0);
  assert.equal(sim.getTowerCounts(), counts0);
  assert.equal(sim.getMvpTower(), mvp0);
  assert.equal(sim.getActiveProjectileCount(), 0);

  const tw = sim.buildTower('pad-01', 'vulcan', 0.5);
  assert.ok(tw);
  const counts1 = sim.getTowerCounts();
  assert.notEqual(counts1, counts0);
  assert.equal(counts1.vulcan, 1);
  assert.equal(sim.getTowerCounts(), counts1);

  sim.buildTower('pad-06', 'howitzer', 0.5);
  sim.callNextWave();

  let sawActiveProjectiles = false;
  let pickedUpgrade = false;
  for (let i = 0; i < 650; i++) {
    sim.step(0.05);
    const activeProj = sim.getActiveProjectileCount();
    const countedProj = sim.projectiles.filter((p) => p.active).length;
    assert.equal(activeProj, countedProj);
    if (activeProj > 0) sawActiveProjectiles = true;

    if (sim.draft && !pickedUpgrade) {
      const offer = sim.draft.choices[0];
      sim.pickUpgrade(offer.id);
      const up1 = sim.getUpgradesSnapshot();
      assert.notEqual(up1, up0);
      assert.equal(up1[offer.id], offer.nextLevel);
      assert.equal(sim.getUpgradesSnapshot(), up1);
      pickedUpgrade = true;
    } else if (sim.draft) {
      sim.skipDraft();
    }

    if (!sim.waveActive && sim.currentWave === 1 && !sim.draft) break;
  }

  assert.equal(sawActiveProjectiles, true);
  assert.equal(pickedUpgrade, true);
  assert.equal(sim.enemies.length, 0);
  assert.equal(sim.enemyMap.size, 0);
  const mvp1 = sim.getMvpTower();
  assert.ok(mvp1 && mvp1.totalDamage > 0);
  assert.equal(sim.getMvpTower(), mvp1);

  sim.reset();
  assert.equal(sim.getActiveProjectileCount(), 0);
  assert.equal(sim.getMvpTower(), null);
  assert.equal(sim.getTowerCounts().vulcan, 0);
});

