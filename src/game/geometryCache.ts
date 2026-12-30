import * as THREE from 'three';

/**
 * Shared Geometry Cache created once per renderer lifecycle.
 * Prevents per-spawn BufferGeometry allocation & GPU buffer churn when
 * constructing turrets, enemies, and pooled combat VFX.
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
