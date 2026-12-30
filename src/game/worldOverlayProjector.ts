import * as THREE from 'three';
import { WAVES } from './config';
import { getUpgradeCost } from './rules';
import { GameSimulation } from './simulation';
import {
  CitadelAnchor,
  EnemyScreenMarker,
  FloatingPopup,
  GamePhase,
  HoveredEmptyPadAnchor,
  PopupKind,
  RadialAnchorState,
  SkillAimAnchor,
  TacticalSkillDefinition,
  TacticalSkillId,
  TowerBadgeAnchor,
  WorldOverlayState,
} from './types';
import { PadVisual } from './worldBuilder';

const _vec3Proj = new THREE.Vector3();
const _projOut = { sx: 0, sy: 0, inFront: false };

const MAX_ACTIVE_POPUPS = 28;
const SPAWN_GATE_WORLD = new THREE.Vector3(-28.5, 5.4, -19.5);
const CITADEL_WORLD = new THREE.Vector3(27.8, 7.6, 17.0);

const EMPTY_OVERLAY: WorldOverlayState = {
  markers: [],
  popups: [],
  spawnGate: { visible: false, screenX: 0, screenY: 0 },
  citadel: { visible: false, screenX: 0, screenY: 0 },
  radial: null,
  towerBadges: [],
  hoveredEmptyPad: null,
  skillAim: null,
};

interface ActivePopup {
  id: number;
  worldX: number;
  worldY: number;
  worldZ: number;
  value: number;
  text: string;
  kind: PopupKind;
  elapsed: number;
  duration: number;
}

export interface OverlayProjectionInput {
  phase: GamePhase;
  draftPeeking: boolean;
  camera: THREE.Camera;
  width: number;
  height: number;
  sim: GameSimulation;
  padById: ReadonlyMap<string, PadVisual>;
  radialPadId: string | null;
  hoveredPadId: string | null;
  armedSkillId: TacticalSkillId | null;
  armedSkill: TacticalSkillDefinition | null;
  groundCursor: { x: number; z: number } | null;
}

function projectInto(
  x: number,
  y: number,
  z: number,
  camera: THREE.Camera,
  width: number,
  height: number
): { sx: number; sy: number; inFront: boolean } {
  _vec3Proj.set(x, y, z).project(camera);
  _projOut.inFront = _vec3Proj.z >= -1 && _vec3Proj.z <= 1;
  _projOut.sx = (_vec3Proj.x * 0.5 + 0.5) * width;
  _projOut.sy = (-_vec3Proj.y * 0.5 + 0.5) * height;
  return _projOut;
}

/**
 * Fast structural equality check to skip redundant React setOverlay commits
 * when nothing on screen moved or changed (e.g. idle prep phase or static pause).
 */
export function isOverlayStateEqual(a: WorldOverlayState, b: WorldOverlayState): boolean {
  if (
    a.spawnGate.visible !== b.spawnGate.visible ||
    a.spawnGate.screenX !== b.spawnGate.screenX ||
    a.spawnGate.screenY !== b.spawnGate.screenY
  ) {
    return false;
  }
  if (
    a.citadel.visible !== b.citadel.visible ||
    a.citadel.screenX !== b.citadel.screenX ||
    a.citadel.screenY !== b.citadel.screenY
  ) {
    return false;
  }
  if (a.radial !== b.radial) {
    if (
      !a.radial ||
      !b.radial ||
      a.radial.kind !== b.radial.kind ||
      a.radial.padId !== b.radial.padId ||
      a.radial.towerId !== b.radial.towerId ||
      a.radial.screenX !== b.radial.screenX ||
      a.radial.screenY !== b.radial.screenY
    ) {
      return false;
    }
  }
  if (a.hoveredEmptyPad !== b.hoveredEmptyPad) {
    if (
      !a.hoveredEmptyPad ||
      !b.hoveredEmptyPad ||
      a.hoveredEmptyPad.padId !== b.hoveredEmptyPad.padId ||
      a.hoveredEmptyPad.screenX !== b.hoveredEmptyPad.screenX ||
      a.hoveredEmptyPad.screenY !== b.hoveredEmptyPad.screenY
    ) {
      return false;
    }
  }
  if (a.skillAim !== b.skillAim) {
    if (
      !a.skillAim ||
      !b.skillAim ||
      a.skillAim.count !== b.skillAim.count ||
      a.skillAim.screenX !== b.skillAim.screenX ||
      a.skillAim.screenY !== b.skillAim.screenY ||
      a.skillAim.accentHex !== b.skillAim.accentHex
    ) {
      return false;
    }
  }
  if (a.markers.length !== b.markers.length) return false;
  if (a.popups.length !== b.popups.length) return false;
  if (a.towerBadges.length !== b.towerBadges.length) return false;

  for (let i = 0; i < a.markers.length; i++) {
    const am = a.markers[i];
    const bm = b.markers[i];
    if (
      am.id !== bm.id ||
      am.screenX !== bm.screenX ||
      am.screenY !== bm.screenY ||
      am.hpRatio !== bm.hpRatio ||
      am.shieldRatio !== bm.shieldRatio ||
      am.slowed !== bm.slowed ||
      am.burning !== bm.burning ||
      am.targeted !== bm.targeted
    ) {
      return false;
    }
  }
  for (let i = 0; i < a.popups.length; i++) {
    const ap = a.popups[i];
    const bp = b.popups[i];
    if (
      ap.id !== bp.id ||
      ap.screenX !== bp.screenX ||
      ap.screenY !== bp.screenY ||
      ap.text !== bp.text ||
      ap.age !== bp.age
    ) {
      return false;
    }
  }
  for (let i = 0; i < a.towerBadges.length; i++) {
    const au = a.towerBadges[i];
    const bu = b.towerBadges[i];
    if (
      au.id !== bu.id ||
      au.level !== bu.level ||
      au.canUpgrade !== bu.canUpgrade ||
      au.screenX !== bu.screenX ||
      au.screenY !== bu.screenY
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Manages 3D-to-2D diegetic UI projections (enemy tags, floating aggregated damage popups,
 * spawn gate trigger, Citadel HP gauge, radial anchor, upgrade chevrons, skill AOE counter)
 * with structural diffing so idle frames emit zero React state updates.
 */
export class WorldOverlayProjector {
  private activePopups: ActivePopup[] = [];
  private nextPopupId = 1;
  private lastEmitted: WorldOverlayState | null = null;

  public pushPopup(
    worldX: number,
    worldY: number,
    worldZ: number,
    value: number,
    text: string,
    kind: PopupKind,
    duration: number
  ): void {
    // Aggregate rapid nearby light hits (Vulcan / burn / mitigated) so numbers never clump
    if (kind === 'normal' || kind === 'mitigated' || kind === 'burn') {
      const clusterRadiusSq = 2.2 * 2.2;
      for (let i = this.activePopups.length - 1; i >= 0; i--) {
        const existing = this.activePopups[i];
        if (existing.kind === kind && existing.elapsed < 0.22) {
          const dx = existing.worldX - worldX;
          const dz = existing.worldZ - worldZ;
          if (dx * dx + dz * dz < clusterRadiusSq) {
            existing.value += value;
            existing.text = `${existing.value}`;
            existing.elapsed = Math.min(existing.elapsed, 0.05);
            return;
          }
        }
      }
    }

    if (this.activePopups.length >= MAX_ACTIVE_POPUPS) {
      this.activePopups.shift();
    }
    const spread = kind === 'credit' ? 0.55 : 1.15;
    const angle = Math.random() * Math.PI * 2;
    const dist = 0.25 + Math.random() * spread;
    this.activePopups.push({
      id: this.nextPopupId++,
      worldX: worldX + Math.cos(angle) * dist,
      worldY,
      worldZ: worldZ + Math.sin(angle) * dist,
      value,
      text,
      kind,
      elapsed: 0,
      duration,
    });
  }

  public stepPopups(dt: number): void {
    for (let i = this.activePopups.length - 1; i >= 0; i--) {
      const p = this.activePopups[i];
      p.elapsed += dt;
      if (p.elapsed >= p.duration) {
        this.activePopups.splice(i, 1);
      }
    }
  }

  public clearPopups(): void {
    this.activePopups.length = 0;
  }

  /**
   * Computes the next WorldOverlayState and returns it ONLY when changed (or when force=true),
   * returning null when structurally identical to the last emitted state.
   */
  public computeNext(input: OverlayProjectionInput, force: boolean): WorldOverlayState | null {
    const activeUi =
      input.phase === 'playing' ||
      input.phase === 'paused' ||
      (input.phase === 'draft' && input.draftPeeking);

    if (!activeUi) {
      if (!force && this.lastEmitted === EMPTY_OVERLAY) {
        return null;
      }
      this.lastEmitted = EMPTY_OVERLAY;
      return EMPTY_OVERLAY;
    }

    const { camera, width: w, height: h, sim, padById, armedSkill, groundCursor } = input;
    const isAimingGround =
      armedSkill?.targetMode === 'ground' && groundCursor !== null && input.phase !== 'draft';
    const aimRadius = armedSkill?.aoeRadius ?? 6.4;
    let targetedCount = 0;

    // 1. Living enemy screen markers + live AOE highlight
    const markers: EnemyScreenMarker[] = [];
    const enemies = sim.enemies;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.alive || e.koTimer > 0) continue;
      let targeted = false;
      if (isAimingGround && groundCursor) {
        const dx = e.x - groundCursor.x;
        const dz = e.z - groundCursor.z;
        const hitR = aimRadius + e.radius;
        if (dx * dx + dz * dz <= hitR * hitR) {
          targeted = true;
          targetedCount++;
        }
      }
      const p = projectInto(e.x, e.type === 'tank' ? 2.55 : 2.05, e.z, camera, w, h);
      if (!p.inFront || p.sx < -40 || p.sx > w + 40 || p.sy < -40 || p.sy > h + 40) continue;
      markers.push({
        id: e.id,
        type: e.type,
        screenX: Math.round(p.sx),
        screenY: Math.round(p.sy),
        hpRatio: Math.max(0, Math.min(1, e.hp / e.maxHp)),
        shieldRatio: e.maxShield > 0 ? Math.max(0, Math.min(1, e.shield / e.maxShield)) : 0,
        isBoss: e.type === 'tank',
        slowed: e.slowTimer > 0,
        burning: e.burnTimer > 0,
        targeted,
      });
    }

    // 2. Floating damage & credit popups
    const popups: FloatingPopup[] = [];
    for (let i = 0; i < this.activePopups.length; i++) {
      const ap = this.activePopups[i];
      const age = Math.min(1, ap.elapsed / ap.duration);
      const liftY = ap.worldY + age * (ap.kind === 'credit' ? 2.4 : 1.75);
      const p = projectInto(ap.worldX, liftY, ap.worldZ, camera, w, h);
      if (!p.inFront || p.sx < -30 || p.sx > w + 30 || p.sy < -30 || p.sy > h + 30) continue;
      popups.push({
        id: ap.id,
        text: ap.text,
        kind: ap.kind,
        screenX: Math.round(p.sx),
        screenY: Math.round(p.sy),
        age,
      });
    }

    // 3. Diegetic NW Spawn-Gate Wave Trigger anchor
    const canShowGate =
      input.phase !== 'draft' &&
      !sim.waveActive &&
      !sim.draft &&
      sim.currentWave < WAVES.length;
    let spawnGate = { visible: false, screenX: 0, screenY: 0 };
    if (canShowGate) {
      const gp = projectInto(SPAWN_GATE_WORLD.x, SPAWN_GATE_WORLD.y, SPAWN_GATE_WORLD.z, camera, w, h);
      if (gp.inFront) {
        spawnGate = {
          visible: true,
          screenX: Math.round(Math.max(120, Math.min(w - 120, gp.sx))),
          screenY: Math.round(Math.max(96, Math.min(h - 130, gp.sy))),
        };
      }
    }

    // 4. Diegetic SE Command Citadel HP Gauge anchor
    let citadel: CitadelAnchor = { visible: false, screenX: 0, screenY: 0 };
    const cp = projectInto(CITADEL_WORLD.x, CITADEL_WORLD.y, CITADEL_WORLD.z, camera, w, h);
    if (cp.inFront && cp.sx > -30 && cp.sx < w + 30 && cp.sy > 36 && cp.sy < h + 20) {
      citadel = {
        visible: true,
        screenX: Math.round(Math.max(76, Math.min(w - 76, cp.sx))),
        screenY: Math.round(Math.max(58, Math.min(h - 68, cp.sy))),
      };
    }

    // 5. Contextual World-Space Radial Menu anchor
    let radial: RadialAnchorState | null = null;
    if (input.phase !== 'draft' && input.radialPadId && !input.armedSkillId) {
      const padVis = padById.get(input.radialPadId);
      if (padVis) {
        const rp = projectInto(padVis.worldPos.x, padVis.worldPos.y + 1.0, padVis.worldPos.z, camera, w, h);
        if (rp.inFront) {
          const towerId = sim.padToTowerId.get(input.radialPadId);
          radial = {
            kind: towerId ? 'tower' : 'emptyPad',
            padId: input.radialPadId,
            towerId,
            screenX: Math.round(Math.max(148, Math.min(w - 148, rp.sx))),
            screenY: Math.round(Math.max(148, Math.min(h - 118, rp.sy))),
          };
        }
      }
    }

    // 6. Diegetic turret level pips + golden upgrade-ready chevron above placed turrets
    const towerBadges: TowerBadgeAnchor[] = [];
    if (input.phase !== 'draft' && !isAimingGround) {
      for (const tw of sim.towers.values()) {
        if (tw.padId === input.radialPadId) continue;
        const cost = getUpgradeCost(tw);
        const canUpgrade = cost !== null && sim.credits >= cost;
        const tp = projectInto(tw.x, tw.elevation + 2.8, tw.z, camera, w, h);
        if (!tp.inFront || tp.sx < 24 || tp.sx > w - 24 || tp.sy < 54 || tp.sy > h - 64) continue;
        towerBadges.push({
          id: tw.id,
          padId: tw.padId,
          level: tw.level,
          canUpgrade,
          screenX: Math.round(tp.sx),
          screenY: Math.round(tp.sy),
        });
      }
    }

    // 7. Minimal hover hint above empty pad ("+ 配備")
    let hoveredEmptyPad: HoveredEmptyPadAnchor | null = null;
    if (
      input.phase !== 'draft' &&
      !input.radialPadId &&
      !isAimingGround &&
      input.hoveredPadId &&
      !sim.padToTowerId.has(input.hoveredPadId)
    ) {
      const padVis = padById.get(input.hoveredPadId);
      if (padVis) {
        const hp = projectInto(padVis.worldPos.x, padVis.worldPos.y + 1.5, padVis.worldPos.z, camera, w, h);
        if (hp.inFront && hp.sx > 30 && hp.sx < w - 30 && hp.sy > 40 && hp.sy < h - 40) {
          hoveredEmptyPad = {
            padId: padVis.padId,
            label: padVis.padId,
            screenX: Math.round(hp.sx),
            screenY: Math.round(hp.sy),
          };
        }
      }
    }

    // 8. Live AOE Target Counter badge when aiming Airstrike or EMP
    let skillAim: SkillAimAnchor | null = null;
    if (isAimingGround && groundCursor && armedSkill) {
      const sp = projectInto(groundCursor.x, 1.35, groundCursor.z, camera, w, h);
      if (sp.inFront) {
        skillAim = {
          screenX: Math.round(Math.max(60, Math.min(w - 60, sp.sx))),
          screenY: Math.round(Math.max(68, Math.min(h - 70, sp.sy))),
          count: targetedCount,
          accentHex: armedSkill.accentHex,
        };
      }
    }

    const next: WorldOverlayState = {
      markers,
      popups,
      spawnGate,
      citadel,
      radial,
      towerBadges,
      hoveredEmptyPad,
      skillAim,
    };

    if (!force && this.lastEmitted && isOverlayStateEqual(this.lastEmitted, next)) {
      return null;
    }
    this.lastEmitted = next;
    return next;
  }
}
