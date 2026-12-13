import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export function makeStage(container, { cam = [9, 8, 12], target = [0, 0, 0] } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  container.append(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0e1116);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
  camera.position.set(...cam);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.set(...target);
  controls.enableDamping = true;
  scene.add(new THREE.HemisphereLight(0xffffff, 0x223044, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(6, 12, 4);
  scene.add(sun);
  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(resize).observe(container);
  resize();
  return { renderer, scene, camera, controls, render: () => { controls.update(); renderer.render(scene, camera); } };
}

export function label(text, color = '#aab4c0', scale = 1) {
  const cv = document.createElement('canvas'), c = cv.getContext('2d');
  c.font = '44px system-ui';
  cv.width = Math.ceil(c.measureText(text).width) + 16; cv.height = 60;
  c.font = '44px system-ui'; c.fillStyle = color; c.textBaseline = 'middle'; c.fillText(text, 8, 30);
  const tex = new THREE.CanvasTexture(cv);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set((cv.width / 60) * 0.45 * scale, 0.45 * scale, 1);
  return s;
}
