import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface StaticGeometryPart {
  geometry: THREE.BufferGeometry;
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const _mergeDummy = new THREE.Object3D();

/**
 * Safely merges transformed clones of BufferGeometries into a single draw-call geometry,
 * normalizing index presence and disposing all temporary clones.
 */
export function mergeTransformedGeometries(
  parts: ReadonlyArray<{ geometry: THREE.BufferGeometry; matrix: THREE.Matrix4 }>
): THREE.BufferGeometry {
  const anyNonIndexed = parts.some((p) => !p.geometry.index);
  const clones: THREE.BufferGeometry[] = [];
  for (let i = 0; i < parts.length; i++) {
    const src = parts[i].geometry;
    const g = anyNonIndexed && src.index ? src.toNonIndexed() : src.clone();
    g.applyMatrix4(parts[i].matrix);
    clones.push(g);
  }
  const merged = mergeGeometries(clones, false);
  for (let i = 0; i < clones.length; i++) {
    clones[i].dispose();
  }
  if (!merged) {
    throw new Error('Failed to merge static geometries');
  }
  return merged;
}

/**
 * Shared Geometry Cache created once per renderer lifecycle.
 * Prevents per-spawn BufferGeometry allocation & GPU buffer churn when
 * constructing turrets, enemies, static landmarks, and pooled combat VFX.
 */
export class GeometryCache {
  private map = new Map<string, THREE.BufferGeometry>();

  public get<T extends THREE.BufferGeometry>(key: string, factory: () => T): T {
    const existing = this.map.get(key);
    if (existing) return existing as T;
    const created = factory();
    this.map.set(key, created);
    return created;
  }

  public mergeParts(key: string, buildParts: () => StaticGeometryPart[]): THREE.BufferGeometry {
    return this.get(key, () => {
      const parts = buildParts();
      const transformed = parts.map((p) => {
        _mergeDummy.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
        _mergeDummy.rotation.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
        _mergeDummy.scale.set(p.sx ?? 1, p.sy ?? 1, p.sz ?? 1);
        _mergeDummy.updateMatrix();
        return { geometry: p.geometry, matrix: _mergeDummy.matrix.clone() };
      });
      return mergeTransformedGeometries(transformed);
    });
  }

  public box(w: number, h: number, d: number): THREE.BoxGeometry {
    return this.get(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
  }

  public cylinder(
    rt: number,
    rb: number,
    h: number,
    seg = 10,
    rotX = 0,
    rotZ = 0
  ): THREE.CylinderGeometry {
    return this.get(`cyl:${rt}:${rb}:${h}:${seg}:${rotX}:${rotZ}`, () => {
      const g = new THREE.CylinderGeometry(rt, rb, h, seg);
      if (rotX !== 0) g.rotateX(rotX);
      if (rotZ !== 0) g.rotateZ(rotZ);
      return g;
    });
  }

  public sphere(r: number, ws = 12, hs = 10): THREE.SphereGeometry {
    return this.get(`sph:${r}:${ws}:${hs}`, () => new THREE.SphereGeometry(r, ws, hs));
  }

  public cone(r: number, h: number, seg = 8, rotX = 0): THREE.ConeGeometry {
    return this.get(`cone:${r}:${h}:${seg}:${rotX}`, () => {
      const g = new THREE.ConeGeometry(r, h, seg);
      if (rotX !== 0) g.rotateX(rotX);
      return g;
    });
  }

  public torus(r: number, tube: number, rs = 8, ts = 14, rotX = 0): THREE.TorusGeometry {
    return this.get(`tor:${r}:${tube}:${rs}:${ts}:${rotX}`, () => {
      const g = new THREE.TorusGeometry(r, tube, rs, ts);
      if (rotX !== 0) g.rotateX(rotX);
      return g;
    });
  }

  public circle(r: number, seg = 18, rotX = 0): THREE.CircleGeometry {
    return this.get(`cir:${r}:${seg}:${rotX}`, () => {
      const g = new THREE.CircleGeometry(r, seg);
      if (rotX !== 0) g.rotateX(rotX);
      return g;
    });
  }

  public ring(inner: number, outer: number, seg = 20, rotX = 0): THREE.RingGeometry {
    return this.get(`rng:${inner}:${outer}:${seg}:${rotX}`, () => {
      const g = new THREE.RingGeometry(inner, outer, seg);
      if (rotX !== 0) g.rotateX(rotX);
      return g;
    });
  }

  public octahedron(r: number, detail = 0): THREE.OctahedronGeometry {
    return this.get(`oct:${r}:${detail}`, () => new THREE.OctahedronGeometry(r, detail));
  }

  public dispose(): void {
    for (const g of this.map.values()) {
      g.dispose();
    }
    this.map.clear();
  }
}
