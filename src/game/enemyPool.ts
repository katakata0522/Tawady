import * as THREE from 'three';
import { GeometryCache } from './geometryCache';
import { MaterialLibrary } from './materials';
import { EnemyType } from './types';
import { EnemyFlashState, EnemyRig, createEnemyMesh } from './unitBuilders';

/**
 * Zero-GC Enemy Vehicle Rig Pool keyed by EnemyType.
 * Eliminates per-spawn mesh construction and material cloning across all 10 waves,
 * and applies dirty-tracked emissive flash updates to avoid redundant GPU state writes.
 */
export class EnemyRigPool {
  private scene: THREE.Scene;
  private mats: MaterialLibrary;
  private geo: GeometryCache;
  private buckets: Record<EnemyType, EnemyRig[]> = {
    buggy: [],
    apc: [],
    tank: [],
    aegis: [],
  };
  private allRigs: EnemyRig[] = [];

  constructor(scene: THREE.Scene, mats: MaterialLibrary, geo: GeometryCache) {
    this.scene = scene;
    this.mats = mats;
    this.geo = geo;
  }

  public acquire(type: EnemyType): EnemyRig {
    const bucket = this.buckets[type];
    let rig: EnemyRig;
    if (bucket.length > 0) {
      rig = bucket.pop()!;
    } else {
      rig = createEnemyMesh(type, this.mats, this.geo);
      this.allRigs.push(rig);
      this.scene.add(rig.root);
    }

    rig.root.visible = true;
    rig.root.scale.set(1, 1, 1);
    rig.bodyGroup.position.set(0, 0, 0);
    rig.bodyGroup.rotation.set(0, 0, 0);
    rig.shieldMesh.visible = type === 'aegis';
    rig.frostMesh.visible = false;
    this.setFlashState(rig, 'normal');
    return rig;
  }

  public release(rig: EnemyRig): void {
    rig.root.visible = false;
    this.buckets[rig.type].push(rig);
  }

  public setFlashState(rig: EnemyRig, nextState: EnemyFlashState): void {
    if (rig.flashState === nextState) return;
    rig.flashState = nextState;

    const mats = rig.flashMaterials;
    const baseColors = rig.baseColors;
    for (let i = 0; i < mats.length; i++) {
      const mat = mats[i];
      if (nextState === 'hit') {
        mat.emissive.setHex(0xffffff);
        mat.emissiveIntensity = 0.9;
      } else if (nextState === 'slow') {
        mat.emissive.setHex(0x1d4ed8);
        mat.emissiveIntensity = 0.38;
      } else {
        mat.emissive.setHex(baseColors[i]);
        mat.emissiveIntensity = baseColors[i] === 0 ? 0 : 0.42;
      }
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.allRigs.length; i++) {
      const rig = this.allRigs[i];
      this.scene.remove(rig.root);
      rig.dispose();
    }
    this.allRigs.length = 0;
    this.buckets.buggy.length = 0;
    this.buckets.apc.length = 0;
    this.buckets.tank.length = 0;
    this.buckets.aegis.length = 0;
  }
}
