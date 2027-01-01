/**
 * The school crest in 3D, modelled in Blender from the school logo (public/crest/crest.glb).
 *
 *   const crest = await createCrest({ url, shadow, canvas });
 *   crest.look(x, y);  crest.near(true | false);  crest.turn();  crest.start();  crest.stop();  crest.dispose();
 */
import {
  ACESFilmicToneMapping, BackSide, BoxGeometry, Color, DirectionalLight, Group, MathUtils, Mesh, MeshBasicMaterial, NeutralToneMapping, NoColorSpace, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, TextureLoader, WebGLRenderer
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** A photo studio that exists only as a reflection: a blue room with soft white lamps. */
function studio(renderer) {
  const room = new Scene();
  room.add(new Mesh(new BoxGeometry(20, 14, 20), new MeshBasicMaterial({ color: new Color('#5b7fb4').multiplyScalar(0.95), side: BackSide })));
  const lamp = (power, width, height, x, y, z, tint = '#ffffff') => {
    const panel = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(power) }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  };
  lamp(15, 2.4, 8, -6, 2.5, 6, '#fff6e6');
  lamp(11, 1.0, 8, -2.6, 1, 8.4);
  lamp(8, 3, 7, 7.5, 1, 4.5, '#e6f0ff');
  lamp(9, 10, 2.4, 0, 6.6, 1.5);
  lamp(5, 9, 2, 0, -6.6, 3, '#ffe2b0');
  lamp(6, 3, 7, 6, 2, -6, '#d6e7ff');
  lamp(5, 3, 7, -6, 1, -6);
  const maker = new PMREMGenerator(renderer);
  const light = maker.fromScene(room, 0.035).texture;
  maker.dispose();
  room.traverse((item) => { item.geometry?.dispose(); item.material?.dispose(); });
  return light;
}

const smooth = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const TURN = 3.4; // seconds for one full turn
const EVERY = 17; // seconds from one turn to the next

export async function createCrest({ url, shadow, canvas, pixelRatio = Math.min(2, window.devicePixelRatio || 1) }) {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const [gltf, dark] = await Promise.all([loader.loadAsync(url), new TextureLoader().loadAsync(shadow)]);
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = NeutralToneMapping ?? ACESFilmicToneMapping;
  const scene = new Scene();
  scene.environment = studio(renderer);
  const camera = new PerspectiveCamera(21, 1, 0.1, 30);
  camera.position.set(0, 0.06, 7.4);
  camera.lookAt(0, 0, 0);
  const crest = new Group();
  crest.add(gltf.scene);
  scene.add(crest);
  const sun = new DirectionalLight('#fff3dc', 2.1);
  sun.position.set(-2.5, 3, 5);
  scene.add(sun);

  dark.flipY = false;
  dark.colorSpace = NoColorSpace;
  gltf.scene.traverse((item) => {
    if (!item.isMesh) return;
    const { material } = item;
    material.envMapIntensity = 1;
    if (/^gold/.test(material.name)) { material.color.set('#efc254'); material.metalness = 0.36; material.roughness = 0.34; material.clearcoat = 1; material.clearcoatRoughness = 0.09; }
    if (material.name === 'gold') { material.aoMap = dark; material.aoMapIntensity = 1; }
    if (material.name === 'learner') { material.metalness = 0.12; material.roughness = 0.34; material.clearcoat = 1; material.clearcoatRoughness = 0.08; material.alphaTest = 0.5; material.transparent = false; }
    if (material.name === 'bible') { material.alphaTest = 0.5; material.transparent = false; material.roughness = 0.5; }
    if (material.name === 'blue') { material.color.set('#0b86ee'); material.metalness = 0.1; material.envMapIntensity = 0.72; material.roughness = 0.24; material.clearcoat = 1; material.clearcoatRoughness = 0.06; }
    if (material.map) material.map.anisotropy = renderer.capabilities.getMaxAnisotropy();
  });

  const now = { x: 0, y: 0, size: 1 };
  const want = { x: 0, y: 0, size: 1 };
  let clock = 0;
  let turnAt = EVERY;
  let handle = 0;
  let last = 0;

  function pose(dt) {
    clock += dt;
    const ease = (speed) => 1 - Math.exp(-speed * dt);
    now.x += (want.x - now.x) * ease(4);
    now.y += (want.y - now.y) * ease(4);
    now.size += (want.size - now.size) * ease(6);
    let spin = 0;
    if (clock > turnAt) {
      const t = (clock - turnAt) / TURN;
      if (t < 1) spin = smooth(t) * Math.PI * 2;
      else turnAt = clock + EVERY;
    }
    crest.rotation.set(0.05 * Math.sin(clock * 0.7 + 1) + now.y * 0.22, 0.36 * Math.sin(clock * 0.62) + now.x * 0.4 + spin, 0.012 * Math.sin(clock * 0.45));
    crest.position.y = 0.028 * Math.sin(clock * 1.1);
    crest.scale.setScalar(now.size);
    // The lamps wander a little, so that the light always glides over the enamel.
    scene.environmentRotation.y = 0.55 * Math.sin(clock * 0.33) + now.x * 0.5;
  }
  const draw = () => renderer.render(scene, camera);
  function frame(time) {
    handle = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (time - last) / 1000));
    last = time;
    pose(dt);
    draw();
  }

  return {
    size(width, height) { renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); draw(); },
    look(x, y) { want.x = MathUtils.clamp(x, -1, 1); want.y = MathUtils.clamp(y, -1, 1); },
    near(on) { want.size = on ? 1.09 : 1; },
    turn() { if (clock < turnAt || clock > turnAt + TURN) turnAt = clock; },
    start() { if (!handle) { last = performance.now(); handle = requestAnimationFrame(frame); } },
    stop() { cancelAnimationFrame(handle); handle = 0; },
    step(dt) { pose(dt); draw(); },
    dispose() { cancelAnimationFrame(handle); handle = 0; scene.environment.dispose(); renderer.dispose(); renderer.forceContextLoss(); scene.traverse((item) => { item.geometry?.dispose(); item.material?.dispose?.(); }); }
  };
}
