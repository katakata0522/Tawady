import * as THREE from 'three';
import { GeometryCache } from './geometryCache';
import { MaterialLibrary } from './materials';
import { SimProjectile } from './simulation';

interface ParticleSlot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  scale: number;
  gravity: number;
}

interface RingSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  elapsed: number;
  duration: number;
  maxRadius: number;
}

interface RailBeamSlot {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  elapsed: number;
  duration: number;
}

const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _pos = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _tmpColor = new THREE.Color();

const MAX_BULLET_INSTANCES = 48;
const MAX_SHELL_INSTANCES = 24;
const MAX_SCORCH_INSTANCES = 24;

/**
 * Zero-GC Combat & Atmosphere VFX Manager:
 * - 240-slot InstancedMesh particle ring buffer (O(1) idle skip, spawn-only color upload)
 * - InstancedMesh Vulcan tracers (1 draw call) & Howitzer shells (1 draw call)
 * - InstancedMesh ground blast scorch decals (24 slots, 1 draw call)
 * - 12-slot pooled fading Railgun energy beams
 * - 20-slot pooled expanding shockwave rings (O(1) idle skip)
 * - Ambient drifting golden canyon dust motes
 * - 1 recycled dynamic flash PointLight for muzzle blasts & explosions
 */
export class VfxSystem {
  private scene: THREE.Scene;

  // Instanced particles
  private particleCount = 240;
  private particles: ParticleSlot[] = [];
  private activeParticleCount = 0;
  private particleMesh: THREE.InstancedMesh;
  private particleCursor = 0;
  private particleMat: THREE.MeshBasicMaterial;
  private particleColorDirty = false;

  // Instanced projectiles (bullets & shells synced from GameSimulation)
  private bulletMesh: THREE.InstancedMesh;
  private shellMesh: THREE.InstancedMesh;
  private bulletMat: THREE.MeshBasicMaterial;
  private shellMat: THREE.MeshStandardMaterial;

  // Pooled fading rail beams
  private railBeams: RailBeamSlot[] = [];
  private railCursor = 0;
  private activeRailCount = 0;

  // Pooled shockwave rings
  private rings: RingSlot[] = [];
  private ringCursor = 0;
  private activeRingCount = 0;

  // Instanced blast scorch decals (1 draw call for all 24 scorch marks)
  private scorchMesh: THREE.InstancedMesh;
  private scorchCursor = 0;

  // Ambient canyon dust motes
  private dustPoints: THREE.Points;
  private dustGeo: THREE.BufferGeometry;
  private dustPhase: Float32Array;

  // Shared recycled flash light
  private flashLight: THREE.PointLight;
  private flashTimer = 0;
  private flashDuration = 0.11;
  private flashMaxIntensity = 0;

  constructor(scene: THREE.Scene, mats: MaterialLibrary, geo: GeometryCache) {
    this.scene = scene;

    // 1. Pooled Particles
    const pGeo = geo.get('vfx:particle', () => new THREE.DodecahedronGeometry(0.24, 0));
    this.particleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleMesh = new THREE.InstancedMesh(pGeo, this.particleMat, this.particleCount);
    this.particleMesh.frustumCulled = false;

    _mat4.makeScale(0, 0, 0);
    _tmpColor.setHex(0xffffff);
    for (let i = 0; i < this.particleCount; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        scale: 0,
        gravity: 9.8,
      });
      this.particleMesh.setMatrixAt(i, _mat4);
      this.particleMesh.setColorAt(i, _tmpColor);
    }
    this.particleMesh.instanceMatrix.needsUpdate = true;
    if (this.particleMesh.instanceColor) this.particleMesh.instanceColor.needsUpdate = true;
    this.scene.add(this.particleMesh);

    // 2. Instanced Projectiles (1 draw call for all bullets + 1 draw call for all shells)
    const bulletGeo = geo.cylinder(0.055, 0.055, 1.15, 6, Math.PI / 2);
    const shellGeo = geo.sphere(0.24, 8, 8);
    this.bulletMat = new THREE.MeshBasicMaterial({ color: 0xffe082 });
    this.shellMat = new THREE.MeshStandardMaterial({
      color: 0xff9238,
      emissive: 0xd9480f,
      emissiveIntensity: 1.65,
      roughness: 0.3,
    });

    this.bulletMesh = new THREE.InstancedMesh(bulletGeo, this.bulletMat, MAX_BULLET_INSTANCES);
    this.bulletMesh.frustumCulled = false;
    this.bulletMesh.count = 0;

    this.shellMesh = new THREE.InstancedMesh(shellGeo, this.shellMat, MAX_SHELL_INSTANCES);
    this.shellMesh.frustumCulled = false;
    this.shellMesh.count = 0;
    this.scene.add(this.bulletMesh, this.shellMesh);

    // 3. Pooled Railgun Beams (12 slots)
    const railGeo = geo.cylinder(0.08, 0.08, 1.0, 6, Math.PI / 2);
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(railGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.railBeams.push({ active: false, mesh, mat, elapsed: 0, duration: 0.22 });
    }

    // 4. Pooled Shockwave Rings (20 pre-allocated)
    const ringGeo = geo.ring(0.76, 1.0, 32, -Math.PI / 2);
    for (let i = 0; i < 20; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(ringGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 10;
      this.scene.add(mesh);
      this.rings.push({
        active: false,
        mesh,
        mat,
        elapsed: 0,
        duration: 0.35,
        maxRadius: 3,
      });
    }

    // 5. Instanced Ground Blast Scorch Decals (24 slots, 1 draw call)
    const scorchGeo = geo.circle(1.0, 14, -Math.PI / 2);
    this.scorchMesh = new THREE.InstancedMesh(scorchGeo, mats.scorchDecal, MAX_SCORCH_INSTANCES);
    this.scorchMesh.frustumCulled = false;
    this.scorchMesh.renderOrder = 3;
    this.scorchMesh.count = 0;
    for (let i = 0; i < MAX_SCORCH_INSTANCES; i++) {
      this.scorchMesh.setMatrixAt(i, _mat4);
    }
    this.scorchMesh.instanceMatrix.needsUpdate = true;
    this.scene.add(this.scorchMesh);

    // 6. Ambient Golden Canyon Dust Motes
    const dustCount = 84;
    const dustPos = new Float32Array(dustCount * 3);
    this.dustPhase = new Float32Array(dustCount);
    let seed = 31415;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < dustCount; i++) {
      dustPos[i * 3] = (rand() - 0.5) * 86;
      dustPos[i * 3 + 1] = 1.2 + rand() * 14;
      dustPos[i * 3 + 2] = (rand() - 0.5) * 72;
      this.dustPhase[i] = rand() * Math.PI * 2;
    }
    this.dustGeo = new THREE.BufferGeometry();
    this.dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    this.dustPoints = new THREE.Points(this.dustGeo, mats.dustSprite);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);

    // 7. Recycled Dynamic Flash PointLight
    this.flashLight = new THREE.PointLight(0xffb454, 0, 22, 1.8);
    this.flashLight.position.set(0, -50, 0);
    this.scene.add(this.flashLight);
  }

  public triggerFlash(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    intensity = 6.5,
    duration = 0.11
  ): void {
    this.flashLight.position.set(x, y + 1.1, z);
    this.flashLight.color.setHex(colorHex);
    this.flashLight.intensity = intensity;
    this.flashMaxIntensity = intensity;
    this.flashDuration = Math.max(0.02, duration);
    this.flashTimer = this.flashDuration;
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    hexColor: number,
    count: number,
    speed: number,
    life: number,
    gravity = 11
  ): void {
    _tmpColor.setHex(hexColor);
    for (let i = 0; i < count; i++) {
      const idx = this.particleCursor;
      this.particleCursor = (this.particleCursor + 1) % this.particleCount;
      const p = this.particles[idx];
      if (!p.active) this.activeParticleCount++;
      p.active = true;
      p.pos.set(
        x + (Math.random() - 0.5) * 0.4,
        y + Math.random() * 0.4,
        z + (Math.random() - 0.5) * 0.4
      );
      const theta = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      p.vel.set(Math.cos(theta) * spd, speed * (0.4 + Math.random() * 0.8), Math.sin(theta) * spd);
      p.life = life * (0.65 + Math.random() * 0.55);
      p.maxLife = p.life;
      p.scale = 0.55 + Math.random() * 0.95;
      p.gravity = gravity;
      this.particleMesh.setColorAt(idx, _tmpColor);
    }
    this.particleColorDirty = true;
  }

  public spawnRailBeam(
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    duration = 0.22
  ): void {
    const slot = this.railBeams[this.railCursor];
    this.railCursor = (this.railCursor + 1) % this.railBeams.length;
    if (!slot.active) this.activeRailCount++;
    slot.active = true;
    slot.elapsed = 0;
    slot.duration = duration;
    slot.mat.opacity = 0.95;

    const dx = ex - sx;
    const dy = ey - sy;
    const dz = ez - sz;
    const dist = Math.max(0.5, Math.hypot(dx, dy, dz));

    slot.mesh.position.set((sx + ex) * 0.5, (sy + ey) * 0.5, (sz + ez) * 0.5);
    slot.mesh.lookAt(ex, ey, ez);
    slot.mesh.scale.set(1, 1, dist);
    slot.mesh.visible = true;
  }

  public spawnShockwave(
    x: number,
    y: number,
    z: number,
    maxRadius: number,
    hexColor: number,
    duration = 0.36
  ): void {
    const slot = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    if (!slot.active) this.activeRingCount++;
    slot.active = true;
    slot.elapsed = 0;
    slot.duration = duration;
    slot.maxRadius = maxRadius;
    slot.mat.color.setHex(hexColor);
    slot.mat.opacity = 0.78;
    slot.mesh.position.set(x, y, z);
    slot.mesh.scale.set(0.3, 1, 0.3);
    slot.mesh.visible = true;
  }

  public spawnScorch(x: number, z: number, radius: number): void {
    const idx = this.scorchCursor;
    this.scorchCursor = (this.scorchCursor + 1) % MAX_SCORCH_INSTANCES;
    if (this.scorchMesh.count < MAX_SCORCH_INSTANCES) {
      this.scorchMesh.count = Math.max(this.scorchMesh.count, idx + 1);
    }
    _pos.set(x, 0.125, z);
    _quat.setFromAxisAngle(_up, Math.random() * Math.PI * 2);
    _scale.set(radius, 1, radius);
    _mat4.compose(_pos, _quat, _scale);
    this.scorchMesh.setMatrixAt(idx, _mat4);
    this.scorchMesh.instanceMatrix.needsUpdate = true;
  }

  /**
   * Syncs active simulation bullets & shells into 2 InstancedMesh buffers (2 draw calls total).
   */
  public syncProjectiles(projectiles: readonly SimProjectile[]): void {
    let bulletCount = 0;
    let shellCount = 0;

    for (let i = 0; i < projectiles.length; i++) {
      const pr = projectiles[i];
      if (!pr.active) continue;

      if (pr.kind === 'bullet') {
        if (bulletCount >= MAX_BULLET_INSTANCES) continue;
        _pos.set(pr.posX, pr.posY, pr.posZ);
        _dir.set(pr.endX - pr.startX, pr.endY - pr.startY, pr.endZ - pr.startZ);
        if (_dir.lengthSq() > 1e-6) {
          _dir.normalize();
          _quat.setFromUnitVectors(_zAxis, _dir);
        } else {
          _quat.identity();
        }
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.bulletMesh.setMatrixAt(bulletCount++, _mat4);
      } else {
        if (shellCount >= MAX_SHELL_INSTANCES) continue;
        _pos.set(pr.posX, pr.posY, pr.posZ);
        _quat.identity();
        _scale.set(1, 1, 1);
        _mat4.compose(_pos, _quat, _scale);
        this.shellMesh.setMatrixAt(shellCount++, _mat4);
      }
    }

    if (bulletCount !== this.bulletMesh.count || bulletCount > 0) {
      this.bulletMesh.count = bulletCount;
      this.bulletMesh.instanceMatrix.needsUpdate = true;
    }
    if (shellCount !== this.shellMesh.count || shellCount > 0) {
      this.shellMesh.count = shellCount;
      this.shellMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public update(dt: number, totalTime: number, paused = false): void {
    // 1. Dynamic flash light decay
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.flashLight.intensity =
        this.flashTimer > 0 ? this.flashMaxIntensity * (this.flashTimer / this.flashDuration) : 0;
    }

    // 2. Pooled fading railgun beams (O(1) skip when idle)
    if (this.activeRailCount > 0) {
      for (let i = 0; i < this.railBeams.length; i++) {
        const b = this.railBeams[i];
        if (!b.active) continue;
        b.elapsed += dt;
        const t = Math.min(1, b.elapsed / b.duration);
        b.mat.opacity = Math.max(0, 1 - t);
        if (t >= 1) {
          b.active = false;
          b.mesh.visible = false;
          this.activeRailCount--;
        }
      }
    }

    // 3. Expanding shockwave rings (O(1) skip when idle)
    if (this.activeRingCount > 0) {
      for (let i = 0; i < this.rings.length; i++) {
        const r = this.rings[i];
        if (!r.active) continue;
        r.elapsed += dt;
        const t = Math.min(1, r.elapsed / r.duration);
        const rad = 0.4 + (r.maxRadius - 0.4) * (1 - (1 - t) * (1 - t));
        r.mesh.scale.set(rad, 1, rad);
        r.mat.opacity = (1 - t) * 0.72;
        if (t >= 1) {
          r.active = false;
          r.mesh.visible = false;
          this.activeRingCount--;
        }
      }
    }

    // 4. Pooled instanced particles (O(1) skip when idle; zero per-frame color writes)
    if (this.activeParticleCount > 0) {
      _quat.identity();
      for (let i = 0; i < this.particleCount; i++) {
        const p = this.particles[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this.activeParticleCount--;
          _mat4.makeScale(0, 0, 0);
          this.particleMesh.setMatrixAt(i, _mat4);
          continue;
        }
        p.vel.y -= p.gravity * dt;
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < 0.09) {
          p.pos.y = 0.09;
          p.vel.y *= -0.35;
          p.vel.x *= 0.7;
          p.vel.z *= 0.7;
        }
        const s = p.scale * (p.life / p.maxLife);
        _scale.set(s, s, s);
        _mat4.compose(p.pos, _quat, _scale);
        this.particleMesh.setMatrixAt(i, _mat4);
      }
      this.particleMesh.instanceMatrix.needsUpdate = true;
    }

    if (this.particleColorDirty && this.particleMesh.instanceColor) {
      this.particleMesh.instanceColor.needsUpdate = true;
      this.particleColorDirty = false;
    }

    // 5. Ambient canyon dust motes (skipped while paused)
    if (!paused) {
      const posAttr = this.dustGeo.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < this.dustPhase.length; i++) {
        const idx = i * 3;
        arr[idx] += dt * 1.15;
        arr[idx + 1] += Math.sin(totalTime * 0.7 + this.dustPhase[i]) * dt * 0.22;
        arr[idx + 2] += dt * 0.35;
        if (arr[idx] > 43) arr[idx] = -43;
        if (arr[idx + 2] > 36) arr[idx + 2] = -36;
      }
      posAttr.needsUpdate = true;
    }
  }

  public clearCombat(): void {
    this.bulletMesh.count = 0;
    this.bulletMesh.instanceMatrix.needsUpdate = true;
    this.shellMesh.count = 0;
    this.shellMesh.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.railBeams.length; i++) {
      this.railBeams[i].active = false;
      this.railBeams[i].mesh.visible = false;
    }
    this.activeRailCount = 0;

    for (let i = 0; i < this.rings.length; i++) {
      this.rings[i].active = false;
      this.rings[i].mesh.visible = false;
    }
    this.activeRingCount = 0;

    this.scorchMesh.count = 0;
    this.scorchCursor = 0;
    this.scorchMesh.instanceMatrix.needsUpdate = true;

    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < this.particleCount; i++) {
      this.particles[i].active = false;
      this.particleMesh.setMatrixAt(i, _mat4);
    }
    this.activeParticleCount = 0;
    this.particleMesh.instanceMatrix.needsUpdate = true;

    this.flashTimer = 0;
    this.flashLight.intensity = 0;
  }

  public dispose(): void {
    this.clearCombat();
    this.scene.remove(
      this.particleMesh,
      this.bulletMesh,
      this.shellMesh,
      this.scorchMesh,
      this.dustPoints,
      this.flashLight
    );
    this.particleMat.dispose();
    this.bulletMat.dispose();
    this.shellMat.dispose();
    this.dustGeo.dispose();

    for (const b of this.railBeams) {
      this.scene.remove(b.mesh);
      b.mat.dispose();
    }
    for (const r of this.rings) {
      this.scene.remove(r.mesh);
      r.mat.dispose();
    }
  }
}
