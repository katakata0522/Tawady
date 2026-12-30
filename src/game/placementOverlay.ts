import * as THREE from 'three';
import { TOWER_BLUEPRINTS, TOWER_ORDER } from './config';
import { GeometryCache } from './geometryCache';
import { MaterialLibrary } from './materials';
import { canAffordBuild, getEffectiveStatsInto } from './rules';
import {
  GamePhase,
  PlacedTower,
  TacticalSkillDefinition,
  TowerLevelStats,
  TowerType,
  UpgradeLevels,
} from './types';
import { GhostRig, createGhostTurretMesh } from './unitBuilders';
import { PadVisual } from './worldBuilder';

const _tmpRangePos = new THREE.Vector3();
const _tmpColor = new THREE.Color();
const _scratchStats: TowerLevelStats = {
  damage: 0,
  range: 0,
  fireRate: 0,
  splashRadius: 0,
  slowFactor: 0,
  slowDuration: 0,
  armorPierce: 0,
  upgradeCost: 0,
};
const TOWER_ACCENT_HEX: Record<TowerType, number> = {
  vulcan: new THREE.Color(TOWER_BLUEPRINTS.vulcan.accentHex).getHex(),
  howitzer: new THREE.Color(TOWER_BLUEPRINTS.howitzer.accentHex).getHex(),
  railgun: new THREE.Color(TOWER_BLUEPRINTS.railgun.accentHex).getHex(),
  cryo: new THREE.Color(TOWER_BLUEPRINTS.cryo.accentHex).getHex(),
};

export interface OverlayUpdateState {
  phase: GamePhase;
  credits: number;
  selectedBuildType: TowerType;
  selectedTower: PlacedTower | null;
  hoveredPadId: string | null;
  radialPadId: string | null;
  radialPreviewType: TowerType | null;
  armedSkill: TacticalSkillDefinition | null;
  groundCursor: { x: number; z: number } | null;
  upgrades: UpgradeLevels;
  showAllRanges: boolean;
  towers: Iterable<PlacedTower>;
  padToTowerId: ReadonlyMap<string, string>;
  pads: readonly PadVisual[];
  padById: ReadonlyMap<string, PadVisual>;
}

/**
 * Manages tactical placement, ground skill targeting, and turret inspection visuals:
 * - Octagonal pad selection/hover ring
 * - Firing range ring + translucent coverage disc (reflects Long-Range Optics upgrades)
 * - Always-visible 3D Ground Tactical Strike Reticle (when aiming Airstrike or EMP)
 * - Cached 3D holographic ghost turret previews on Radial hover
 */
export class PlacementOverlay {
  private scene: THREE.Scene;
  private mats: MaterialLibrary;
  private rangeRing: THREE.Mesh;
  private rangeDisc: THREE.Mesh;
  private hoverRing: THREE.Mesh;
  private targetRing: THREE.Mesh;
  private targetDisc: THREE.Mesh;
  private targetCrossX: THREE.Mesh;
  private targetCrossZ: THREE.Mesh;
  private allRangeRings: THREE.Mesh[] = [];
  private ghostRigs = new Map<TowerType, GhostRig>();

  constructor(scene: THREE.Scene, mats: MaterialLibrary, geo: GeometryCache) {
    this.scene = scene;
    this.mats = mats;

    this.rangeRing = new THREE.Mesh(
      geo.ring(0.95, 1.0, 48, -Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xeab308,
        transparent: true,
        opacity: 0.84,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeRing.visible = false;
    this.rangeRing.frustumCulled = false;
    this.rangeRing.renderOrder = 8;

    this.rangeDisc = new THREE.Mesh(
      geo.circle(1.0, 48, -Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xeab308,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeDisc.visible = false;
    this.rangeDisc.frustumCulled = false;
    this.rangeDisc.renderOrder = 7;

    this.hoverRing = new THREE.Mesh(
      geo.ring(2.05, 2.34, 8, -Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.hoverRing.rotation.y = Math.PI / 8;
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 9;

    // 3D Ground Tactical Strike Reticle (always visible over terrain, road & pads)
    this.targetRing = new THREE.Mesh(
      geo.ring(0.88, 1.0, 48, -Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      })
    );
    this.targetRing.visible = false;
    this.targetRing.frustumCulled = false;
    this.targetRing.renderOrder = 22;

    this.targetDisc = new THREE.Mesh(
      geo.circle(1.0, 48, -Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        toneMapped: false,
      })
    );
    this.targetDisc.visible = false;
    this.targetDisc.frustumCulled = false;
    this.targetDisc.renderOrder = 21;

    const crossMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      depthTest: false,
      fog: false,
      toneMapped: false,
    });
    this.targetCrossX = new THREE.Mesh(geo.box(2.4, 0.08, 0.22), crossMat);
    this.targetCrossZ = new THREE.Mesh(geo.box(0.22, 0.08, 2.4), crossMat);
    this.targetCrossX.visible = false;
    this.targetCrossZ.visible = false;
    this.targetCrossX.frustumCulled = false;
    this.targetCrossZ.frustumCulled = false;
    this.targetCrossX.renderOrder = 23;
    this.targetCrossZ.renderOrder = 23;

    this.scene.add(
      this.rangeRing,
      this.rangeDisc,
      this.hoverRing,
      this.targetRing,
      this.targetDisc,
      this.targetCrossX,
      this.targetCrossZ
    );

    for (let i = 0; i < 12; i++) {
      const rMesh = new THREE.Mesh(
        geo.ring(0.975, 1.0, 48, -Math.PI / 2),
        new THREE.MeshBasicMaterial({
          color: 0xe5a93c,
          transparent: true,
          opacity: 0.42,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
      );
      rMesh.visible = false;
      rMesh.frustumCulled = false;
      rMesh.renderOrder = 6;
      this.scene.add(rMesh);
      this.allRangeRings.push(rMesh);
    }

    for (const type of TOWER_ORDER) {
      const ghost = createGhostTurretMesh(type, mats, geo);
      ghost.root.visible = false;
      this.scene.add(ghost.root);
      this.ghostRigs.set(type, ghost);
    }
  }

  public update(state: OverlayUpdateState): void {
    const canEdit = state.phase === 'playing' || state.phase === 'paused';
    const armed = canEdit ? state.armedSkill : null;
    const ghostType = state.radialPreviewType ?? state.selectedBuildType;
    const affordable = canAffordBuild(state.credits, ghostType);
    const selectedTowerId = state.selectedTower?.id ?? null;

    // 1. Update pad rim glow states
    for (let i = 0; i < state.pads.length; i++) {
      const p = state.pads[i];
      const occupantId = state.padToTowerId.get(p.padId);
      const occupied = occupantId !== undefined;
      const isSelected =
        (occupied && occupantId === selectedTowerId) || p.padId === state.radialPadId;
      const isHovered = p.padId === state.hoveredPadId;

      if (isSelected) {
        p.rimMaterial.emissive.setHex(0x38bdf8);
        p.rimMaterial.emissiveIntensity = 1.5;
      } else if (isHovered && !armed) {
        p.rimMaterial.emissive.setHex(occupied ? 0x38bdf8 : 0xf59e0b);
        p.rimMaterial.emissiveIntensity = 1.35;
      } else if (occupied) {
        p.rimMaterial.emissive.setHex(0x64748b);
        p.rimMaterial.emissiveIntensity = 0.22;
      } else {
        p.rimMaterial.emissive.setHex(0xc8953b);
        p.rimMaterial.emissiveIntensity = 0.46;
      }
    }

    // 2. Hide all ghosts first
    for (const ghost of this.ghostRigs.values()) {
      ghost.root.visible = false;
    }

    // 3. Ground strike tactical reticle when aiming Airstrike or EMP
    if (armed?.targetMode === 'ground' && state.groundCursor) {
      const r = armed.aoeRadius ?? 6.4;
      const colorHex = _tmpColor.set(armed.accentHex).getHex();
      this.targetRing.visible = true;
      this.targetDisc.visible = true;
      this.targetCrossX.visible = true;
      this.targetCrossZ.visible = true;
      this.targetRing.position.set(state.groundCursor.x, 0.54, state.groundCursor.z);
      this.targetDisc.position.set(state.groundCursor.x, 0.5, state.groundCursor.z);
      this.targetCrossX.position.set(state.groundCursor.x, 0.56, state.groundCursor.z);
      this.targetCrossZ.position.set(state.groundCursor.x, 0.56, state.groundCursor.z);
      this.targetRing.scale.set(r, 1, r);
      this.targetDisc.scale.set(r, 1, r);
      (this.targetRing.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      (this.targetDisc.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
      this.hoverRing.visible = false;
      this.rangeRing.visible = false;
      this.rangeDisc.visible = false;
      return;
    } else {
      this.targetRing.visible = false;
      this.targetDisc.visible = false;
      this.targetCrossX.visible = false;
      this.targetCrossZ.visible = false;
    }

    // 4. Hover ring & 3D ghost preview on Radial Menu hover
    const activePadId =
      state.radialPadId && !state.padToTowerId.has(state.radialPadId)
        ? state.radialPadId
        : state.hoveredPadId;

    if (activePadId && canEdit) {
      const padVis = state.padById.get(activePadId);
      if (padVis) {
        const occupied = state.padToTowerId.has(padVis.padId);
        this.hoverRing.visible = true;
        this.hoverRing.position.set(padVis.worldPos.x, padVis.worldPos.y + 0.09, padVis.worldPos.z);

        let ringColor = occupied ? 0x38bdf8 : 0xf59e0b;
        if (!occupied && state.radialPreviewType) {
          ringColor = affordable ? 0x22c55e : 0xef4444;
        }
        (this.hoverRing.material as THREE.MeshBasicMaterial).color.setHex(ringColor);

        if (!occupied && state.radialPadId === padVis.padId && state.radialPreviewType !== null) {
          const ghost = this.ghostRigs.get(ghostType);
          if (ghost) {
            ghost.root.visible = true;
            ghost.root.position.copy(padVis.worldPos);
            if (ghost.currentValid !== affordable) {
              ghost.currentValid = affordable;
              const mat = affordable ? this.mats.ghostValid : this.mats.ghostInvalid;
              for (let i = 0; i < ghost.meshes.length; i++) {
                ghost.meshes[i].material = mat;
              }
            }
          }
        }
      }
    } else {
      this.hoverRing.visible = false;
    }

    // 5. Firing range indicator (accounts for Long-Range Optics upgrade)
    let hasRange = false;
    let rangeRadius = 0;
    let rangeHex = 0xeab308;

    if (state.selectedTower) {
      const tw = state.selectedTower;
      const stats = getEffectiveStatsInto(tw.type, tw.level, state.upgrades, false, _scratchStats);
      _tmpRangePos.set(tw.x, 0.44, tw.z);
      rangeRadius = stats.range;
      rangeHex = TOWER_ACCENT_HEX[tw.type];
      hasRange = true;
    } else if (
      activePadId &&
      !state.padToTowerId.has(activePadId) &&
      canEdit &&
      state.radialPreviewType !== null
    ) {
      const padVis = state.padById.get(activePadId);
      if (padVis) {
        const stats = getEffectiveStatsInto(ghostType, 1, state.upgrades, false, _scratchStats);
        _tmpRangePos.set(padVis.worldPos.x, 0.44, padVis.worldPos.z);
        rangeRadius = stats.range;
        rangeHex = affordable ? TOWER_ACCENT_HEX[ghostType] : 0xef4444;
        hasRange = true;
      }
    }

    if (hasRange && rangeRadius > 0) {
      this.rangeRing.visible = true;
      this.rangeDisc.visible = true;
      this.rangeRing.position.copy(_tmpRangePos);
      this.rangeDisc.position.copy(_tmpRangePos);
      this.rangeRing.scale.set(rangeRadius, 1, rangeRadius);
      this.rangeDisc.scale.set(rangeRadius, 1, rangeRadius);
      (this.rangeRing.material as THREE.MeshBasicMaterial).color.setHex(rangeHex);
      (this.rangeDisc.material as THREE.MeshBasicMaterial).color.setHex(rangeHex);
    } else {
      this.rangeRing.visible = false;
      this.rangeDisc.visible = false;
    }

    // 6. Optional All-Turret Firing Range Overlay (Alt hold or toolbar toggle)
    let ringIdx = 0;
    if (state.showAllRanges && (canEdit || state.phase === 'draft')) {
      for (const tw of state.towers) {
        if (ringIdx >= this.allRangeRings.length) break;
        if (state.selectedTower && tw.id === state.selectedTower.id) continue;
        const stats = getEffectiveStatsInto(tw.type, tw.level, state.upgrades, false, _scratchStats);
        const mesh = this.allRangeRings[ringIdx++];
        mesh.visible = true;
        mesh.position.set(tw.x, 0.36, tw.z);
        mesh.scale.set(stats.range, 1, stats.range);
        (mesh.material as THREE.MeshBasicMaterial).color.setHex(TOWER_ACCENT_HEX[tw.type]);
      }
    }
    for (; ringIdx < this.allRangeRings.length; ringIdx++) {
      this.allRangeRings[ringIdx].visible = false;
    }
  }

  public dispose(): void {
    this.scene.remove(
      this.rangeRing,
      this.rangeDisc,
      this.hoverRing,
      this.targetRing,
      this.targetDisc,
      this.targetCrossX,
      this.targetCrossZ
    );
    (this.rangeRing.material as THREE.Material).dispose();
    (this.rangeDisc.material as THREE.Material).dispose();
    (this.hoverRing.material as THREE.Material).dispose();
    (this.targetRing.material as THREE.Material).dispose();
    (this.targetDisc.material as THREE.Material).dispose();
    (this.targetCrossX.material as THREE.Material).dispose();
    for (const rMesh of this.allRangeRings) {
      this.scene.remove(rMesh);
      (rMesh.material as THREE.Material).dispose();
    }
    this.allRangeRings = [];
    for (const ghost of this.ghostRigs.values()) {
      this.scene.remove(ghost.root);
    }
    this.ghostRigs.clear();
  }
}
