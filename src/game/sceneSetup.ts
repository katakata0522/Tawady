import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Sky } from 'three/addons/objects/Sky.js';

export interface SceneRig {
  isSoftwareGl: boolean;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  dispose: () => void;
}

/**
 * Probes WebGL2 renderer string (never UA) to guard software rasterizers
 * (SwiftShader / llvmpipe / WARP) for rendering cost only.
 */
export function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Initializes the WebGLRenderer, golden-hour Sky, PMREM studio environment reflections,
 * atmospheric depth fog, and 3-point military daylight lighting rig.
 */
export function createSceneRig(container: HTMLElement): SceneRig {
  const isSoftwareGl = detectSoftwareWebGL();

  const renderer = new THREE.WebGLRenderer({
    antialias: !isSoftwareGl,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcab69b);
  scene.fog = new THREE.FogExp2(0xd8c3a5, 0.0055);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const pmremTarget = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = pmremTarget.texture;
  scene.environmentIntensity = 0.52;
  pmrem.dispose();

  const sky = new Sky();
  sky.scale.setScalar(450000);
  const skyUniforms = sky.material.uniforms;
  skyUniforms.turbidity.value = 6.2;
  skyUniforms.rayleigh.value = 1.65;
  skyUniforms.mieCoefficient.value = 0.006;
  skyUniforms.mieDirectionalG.value = 0.78;
  const sunDir = new THREE.Vector3();
  sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(71), THREE.MathUtils.degToRad(138));
  skyUniforms.sunPosition.value.copy(sunDir);
  scene.add(sky);

  // Three-Point Natural Military Daylight Lighting
  const hemi = new THREE.HemisphereLight(0xeef5ff, 0x7c5d41, 0.85);
  scene.add(hemi);

  const sunKey = new THREE.DirectionalLight(0xffe1b4, 2.35);
  sunKey.position.set(46, 44, -34);
  sunKey.castShadow = !isSoftwareGl;
  sunKey.shadow.mapSize.width = 1024;
  sunKey.shadow.mapSize.height = 1024;
  sunKey.shadow.camera.near = 10;
  sunKey.shadow.camera.far = 160;
  const d = 44;
  sunKey.shadow.camera.left = -d;
  sunKey.shadow.camera.right = d;
  sunKey.shadow.camera.top = d;
  sunKey.shadow.camera.bottom = -d;
  sunKey.shadow.bias = -0.0005;
  sunKey.shadow.normalBias = 0.03;
  scene.add(sunKey);

  const coolRim = new THREE.DirectionalLight(0x96c0ee, 0.68);
  coolRim.position.set(-44, 24, 42);
  scene.add(coolRim);

  return {
    isSoftwareGl,
    renderer,
    scene,
    dispose: () => {
      sky.geometry.dispose();
      (sky.material as THREE.Material).dispose();
      pmremTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    },
  };
}
