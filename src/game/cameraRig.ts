import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CameraPreset, GamePhase } from './types';

interface CameraGoal {
  pos: THREE.Vector3;
  target: THREE.Vector3;
}

const CAMERA_PRESETS: Record<CameraPreset, CameraGoal> = {
  tactical: {
    pos: new THREE.Vector3(1.5, 44.5, 53.5),
    target: new THREE.Vector3(1.2, 0, 2.6),
  },
  low: {
    pos: new THREE.Vector3(-22, 17, 34),
    target: new THREE.Vector3(5, 1.8, 3),
  },
  overhead: {
    pos: new THREE.Vector3(1, 60, 17),
    target: new THREE.Vector3(1, 0, 1.5),
  },
};

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _delta = new THREE.Vector3();
const _offset = new THREE.Vector3();

/**
 * Dedicated camera controller managing Title Screen flyover tour,
 * OrbitControls, WASD/Arrow tactical panning, Q/E orbiting,
 * damped preset transitions, and decaying trauma^2 impact shake.
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly controls: OrbitControls;
  public preset: CameraPreset = 'tactical';

  private activeGoal: CameraGoal | null = null;
  private titleOrbitAngle = 0.45;
  private trauma = 0;

  constructor(domElement: HTMLElement, width: number, height: number, isSoftwareGl: boolean) {
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 340);
    this.camera.position.copy(CAMERA_PRESETS.tactical.pos);

    this.controls = new OrbitControls(this.camera, domElement);
    this.controls.enableDamping = !isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.maxPolarAngle = Math.PI * 0.43;
    this.controls.minPolarAngle = Math.PI * 0.14;
    this.controls.minDistance = 16;
    this.controls.maxDistance = 76;
    this.controls.target.copy(CAMERA_PRESETS.tactical.target);
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.PAN,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.addEventListener('start', () => {
      this.activeGoal = null;
    });
  }

  public setEnabled(enabled: boolean): void {
    this.controls.enabled = enabled;
  }

  public resetToTactical(): void {
    this.preset = 'tactical';
    this.camera.position.copy(CAMERA_PRESETS.tactical.pos);
    this.controls.target.copy(CAMERA_PRESETS.tactical.target);
    this.controls.update();
    this.activeGoal = null;
    this.trauma = 0;
  }

  public smoothResetToTactical(): void {
    this.preset = 'tactical';
    this.activeGoal = {
      pos: CAMERA_PRESETS.tactical.pos.clone(),
      target: CAMERA_PRESETS.tactical.target.clone(),
    };
  }

  public cyclePreset(): CameraPreset {
    const order: CameraPreset[] = ['tactical', 'low', 'overhead'];
    const idx = (order.indexOf(this.preset) + 1) % order.length;
    this.preset = order[idx];
    const p = CAMERA_PRESETS[this.preset];
    this.activeGoal = {
      pos: p.pos.clone(),
      target: p.target.clone(),
    };
    return this.preset;
  }

  public addTrauma(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  public update(dt: number, phase: GamePhase, keysHeld: Set<string>): void {
    if (phase === 'title') {
      this.titleOrbitAngle += dt * 0.12;
      const sweep = Math.sin(this.titleOrbitAngle) * 14;
      this.camera.position.set(
        -12 + sweep * 0.7,
        24 + Math.cos(this.titleOrbitAngle * 0.8) * 3,
        45 + Math.cos(this.titleOrbitAngle) * 5
      );
      this.camera.lookAt(8, 2.2, 5);
      return;
    }

    if (phase !== 'playing' && phase !== 'paused') return;

    if (this.activeGoal) {
      const alpha = 1 - Math.exp(-6.5 * dt);
      this.camera.position.lerp(this.activeGoal.pos, alpha);
      this.controls.target.lerp(this.activeGoal.target, alpha);
      if (this.camera.position.distanceTo(this.activeGoal.pos) < 0.15) {
        this.activeGoal = null;
      }
    }

    // WASD / Arrow camera pan
    const panSpeed = 28 * dt;
    let moved = false;
    this.camera.getWorldDirection(_forward);
    _forward.y = 0;
    if (_forward.lengthSq() > 1e-4) _forward.normalize();
    _right.crossVectors(_forward, THREE.Object3D.DEFAULT_UP).normalize();

    _delta.set(0, 0, 0);
    if (keysHeld.has('KeyW') || keysHeld.has('ArrowUp')) {
      _delta.addScaledVector(_forward, panSpeed);
      moved = true;
    }
    if (keysHeld.has('KeyS') || keysHeld.has('ArrowDown')) {
      _delta.addScaledVector(_forward, -panSpeed);
      moved = true;
    }
    if (keysHeld.has('KeyD') || keysHeld.has('ArrowRight')) {
      _delta.addScaledVector(_right, panSpeed);
      moved = true;
    }
    if (keysHeld.has('KeyA') || keysHeld.has('ArrowLeft')) {
      _delta.addScaledVector(_right, -panSpeed);
      moved = true;
    }
    if (moved) {
      this.activeGoal = null;
      this.camera.position.add(_delta);
      this.controls.target.add(_delta);
      this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -26, 26);
      this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -24, 24);
    }

    // Q / E keyboard orbit
    if (keysHeld.has('KeyQ') || keysHeld.has('KeyE')) {
      this.activeGoal = null;
      const angle = (keysHeld.has('KeyQ') ? 1 : -1) * 1.35 * dt;
      _offset.copy(this.camera.position).sub(this.controls.target);
      _offset.applyAxisAngle(THREE.Object3D.DEFAULT_UP, angle);
      this.camera.position.copy(this.controls.target).add(_offset);
    }

    this.controls.update();

    // Decaying trauma^2 micro-shake
    if (this.trauma > 0.005) {
      const shake = this.trauma * this.trauma * 0.45;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake * 0.6;
      this.trauma = Math.max(0, this.trauma - dt * 2.2);
    }
  }

  public dispose(): void {
    this.controls.dispose();
  }
}
