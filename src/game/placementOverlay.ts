import * as THREE from 'three';
import { TOWER_BLUEPRINTS, TOWER_ORDER } from './config';
import { GeometryCache } from './geometryCache';
import { MaterialLibrary } from './materials';
import { canAffordBuild, getTowerStats } from './rules';
import { GamePhase, PlacedTower, TowerType } from './types';
import { GhostRig, createGhostTurretMesh } from './unitBuilders';
import { PadVisual } from './worldBuilder';

const _tmpRangePos = new THREE.Vector3();
const _tmpColor = new THREE.Color();

export interface OverlayUpdateState {
  phase: GamePhase;
  credits: number;
  selectedBuildType: TowerType;
  selectedTower: PlacedTower | null;
  hoveredPadId: string | null;
  padToTowerId: ReadonlyMap<string, string>;
  pads: readonly PadVisual[];
  padById: ReadonlyMap<string, PadVisual>;
}

/**
 * Manages tactical placement & inspection visuals:
 * - Octagonal hover ring
 * - Firing range ring + translucent coverage disc
 * - Cached 3D holographic ghost turret previews (zero traverse() calls)
 * - Pad rim emissive state sync
 */
export class PlacementOverlay {
  private scene: THREE.Scene;
  private mats: MaterialLibrary;
  private rangeRing: THREE.Mesh;
  private rangeDisc: THREE.Mesh;
  private hoverRing: THREE.Mesh;
  private ghostRigs = new Map<TowerType, GhostRig>();

  constructor(scene: THREE.Scene, mats: MaterialLibrary, geo: GeometryCache) {
    this.scene = scene;
    this.mats = mats;

    this.rangeRing = new THREE.Mesh(
      geo.ring(0.96, 1.0, 48, -Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xeab308,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeRing.visible = false;
    this.rangeRing.renderOrder = 8;

    this.rangeDisc = new THREE.Mesh(
      geo.circle(1.0, 48, -Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0xeab308,
        transparent: true,
        opacity: 0.12,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.rangeDisc.visible = false;
    this.rangeDisc.renderOrder = 7;

    this.hoverRing = new THREE.Mesh(
      geo.ring(2.05, 2.32, 8, -Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.88,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.hoverRing.rotation.y = Math.PI / 8;
    this.hoverRing.visible = false;
    this.hoverRing.renderOrder = 9;

    this.scene.add(this.rangeRing, this.rangeDisc, this.hoverRing);

    for (const type of TOWER_ORDER) {
      const ghost = createGhostTurretMesh(type, mats, geo);
      ghost.root.visible = false;
      this.scene.add(ghost.root);
      this.ghostRigs.set(type, ghost);
    }
  }

  public update(state: OverlayUpdateState): void {
    const affordable = canAffordBuild(state.credits, state.selectedBuildType);
    const selectedTowerId = state.selectedTower?.id ?? null;

    // 1. Update pad rim glow states
    for (let i = 0; i < state.pads.length; i++) {
      const p = state.pads[i];
      const occupantId = state.padToTowerId.get(p.padId);
      const occupied = occupantId !== undefined;
      const isSelected = occupied && occupantId === selectedTowerId;
      const isHovered = p.padId === state.hoveredPadId;

      if (isSelected) {
        p.rimMaterial.emissive.setHex(0x38bdf8);
        p.rimMaterial.emissiveIntensity = 1.45;
      } else if (isHovered) {
        p.rimMaterial.emissive.setHex(occupied ? 0x38bdf8 : affordable ? 0x22c55e : 0xef4444);
        p.rimMaterial.emissiveIntensity = 1.3;
      } else if (occupied) {
        p.rimMaterial.emissive.setHex(0x64748b);
        p.rimMaterial.emissiveIntensity = 0.22;
      } else {
        p.rimMaterial.emissive.setHex(0xc8953b);
        p.rimMaterial.emissiveIntensity = 0.44;
      }
    }

    // 2. Hide all ghosts first
    for (const ghost of this.ghostRigs.values()) {
      ghost.root.visible = false;
    }

    // 3. Hover ring & 3D ghost preview on empty pads
    if (state.hoveredPadId && state.phase === 'playing') {
      const padVis = state.padById.get(state.hoveredPadId);
      if (padVis) {
        const occupied = state.padToTowerId.has(padVis.padId);
        this.hoverRing.visible = true;
        this.hoverRing.position.set(padVis.worldPos.x, padVis.worldPos.y + 0.09, padVis.worldPos.z);
        (this.hoverRing.material as THREE.MeshBasicMaterial).color.setHex(
          occupied ? 0x38bdf8 : affordable ? 0x22c55e : 0xef4444
        );

        if (!occupied) {
          const ghost = this.ghostRigs.get(state.selectedBuildType);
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

    // 4. Firing range indicator
    let hasRange = false;
    let rangeRadius = 0;
    let rangeHex = 0xeab308;

    if (state.selectedTower) {
      const tw = state.selectedTower;
      const stats = getTowerStats(tw.type, tw.level);
      _tmpRangePos.set(tw.x, 0.44, tw.z);
      rangeRadius = stats.range;
      rangeHex = _tmpColor.set(TOWER_BLUEPRINTS[tw.type].accentHex).getHex();
      hasRange = true;
    } else if (
      state.hoveredPadId &&
      !state.padToTowerId.has(state.hoveredPadId) &&
      state.phase === 'playing'
    ) {
      const padVis = state.padById.get(state.hoveredPadId);
      if (padVis) {
        const stats = getTowerStats(state.selectedBuildType, 1);
        _tmpRangePos.set(padVis.worldPos.x, 0.44, padVis.worldPos.z);
        rangeRadius = stats.range;
        rangeHex = affordable
          ? _tmpColor.set(TOWER_BLUEPRINTS[state.selectedBuildType].accentHex).getHex()
          : 0xef4444;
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
  }

  public dispose(): void {
    this.scene.remove(this.rangeRing, this.rangeDisc, this.hoverRing);
    (this.rangeRing.material as THREE.Material).dispose();
    (this.rangeDisc.material as THREE.Material).dispose();
    (this.hoverRing.material as THREE.Material).dispose();
    for (const ghost of this.ghostRigs.values()) {
      this.scene.remove(ghost.root);
    }
    this.ghostRigs.clear();
  }
}
