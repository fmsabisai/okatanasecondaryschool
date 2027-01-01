/**
 * The 3D helper: the learner of the school logo, modelled in Blender (public/helper/helper.glb).
 * Tate Pasi. Used by the button in the corner and, with step(), frame by frame in the guide videos.
 *
 *   const helper = await createHelper({ url, canvas });
 *   helper.mood('idle' | 'listen' | 'think' | 'talk' | 'wave' | 'point' | 'cheer');
 *   helper.talk(0..1);  helper.look(x, y);  helper.start();  helper.stop();  helper.dispose();
 */
import {
  AmbientLight, DirectionalLight, Group, HemisphereLight, MathUtils, NeutralToneMapping, PCFSoftShadowMap, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const UP = 0.36;
const LOW = 0.33;
const DOWN = new Vector3(0, -1, 0);
const v = (x, y, z) => new Vector3(x, y, z);

/* Where the hands are: in front of the body, x to the left of the learner, y up, z to the viewer. */
const REST = { L: v(0.17, 0.47, 0.5), R: v(-0.13, 0.5, 0.52) };
const MOODS = {
  idle: { head: [0.05, 0, 0], brow: 0, pupils: [0, 0] },
  listen: { head: [0.02, 0, 0.1], brow: 0.03, pupils: [0, 0.1] },
  think: { head: [0.3, -0.16, 0], brow: -0.005, pupils: [-0.35, -0.75], writes: true },
  talk: { head: [0, 0, 0], brow: 0.02, pupils: [0, 0], talks: true },
  wave: { head: [0, 0, -0.1], brow: 0.045, pupils: [0, 0], L: v(0.56, 1.2, 0.3), waves: true, open: 0.55 },
  point: { head: [0, 0.34, 0.04], brow: 0.035, pupils: [0.5, 0], L: v(0.66, 0.98, 0.34), points: true, talks: true },
  cheer: { head: [-0.08, 0, 0], brow: 0.05, pupils: [0, 0], L: v(0.5, 1.34, 0.22), R: v(-0.5, 1.34, 0.22), cheers: true, open: 0.9 }
};

export async function createHelper({ url, canvas, pixelRatio = Math.min(2, window.devicePixelRatio || 1), shadows = false, view = 'bust' }) {
  const gltf = await new GLTFLoader().loadAsync(url);
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(pixelRatio);
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = 1.14;
  const scene = new Scene();
  const camera = new PerspectiveCamera(22, 1, 0.1, 30);
  const figure = new Group();
  figure.add(gltf.scene);
  scene.add(figure, new AmbientLight('#ffffff', 0.55), new HemisphereLight('#e4efff', '#b98a4a', 1.05));
  const sun = (color, power, x, y, z) => {
    const light = new DirectionalLight(color, power);
    light.position.set(x, y, z);
    scene.add(light);
    return light;
  };
  const key = sun('#fff1dd', 2.3, -2.2, 3.2, 3.2);
  sun('#cfe4ff', 0.7, 3, 1.6, 2);
  sun('#a8d0ff', 2.6, 1.8, 2.8, -2.6);
  sun('#ffd9a0', 1.3, -2.4, 2, -2);
  if (shadows) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFSoftShadowMap;
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 6;
    key.shadow.bias = -0.0006;
    Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 2.2, bottom: -0.6, near: 0.5, far: 9 });
    gltf.scene.traverse((item) => { if (item.isMesh) item.castShadow = item.receiveShadow = true; });
  }

  const part = (name) => gltf.scene.getObjectByName(name);
  const P = Object.fromEntries(['Body', 'Head', 'Neck', 'ArmL', 'ArmR', 'ForeL', 'ForeR', 'HandL', 'HandR', 'EyeL', 'EyeR', 'PupilL', 'PupilR', 'BrowL', 'BrowR', 'Open', 'Smile', 'Book'].map((name) => [name, part(name)]));
  const base = { PupilL: P.PupilL.position.clone(), PupilR: P.PupilR.position.clone(), BrowL: P.BrowL.position.clone(), BrowR: P.BrowR.position.clone(), handL: P.HandL.quaternion.clone(), handR: P.HandR.quaternion.clone() };

  /** Shoulder, elbow and hand: the arm bends so that the hand gets where it has to be. */
  const q1 = new Quaternion();
  const q2 = new Quaternion();
  function reach(side, hand, pole) {
    const arm = P[`Arm${side}`];
    const from = arm.position;
    const way = hand.clone().sub(from);
    const length = Math.min(way.length(), UP + LOW - 0.004);
    way.normalize();
    const along = (UP * UP - LOW * LOW + length * length) / (2 * length);
    const out = pole.clone().sub(from);
    out.sub(way.clone().multiplyScalar(out.dot(way))).normalize();
    const elbow = way.clone().multiplyScalar(along).add(out.multiplyScalar(Math.sqrt(Math.max(0, UP * UP - along * along))));
    q1.setFromUnitVectors(DOWN, elbow.clone().normalize());
    q2.setFromUnitVectors(DOWN, way.multiplyScalar(length).sub(elbow).normalize());
    arm.quaternion.copy(q1);
    P[`Fore${side}`].quaternion.copy(q1.invert().multiply(q2));
  }

  const now = { L: REST.L.clone(), R: REST.R.clone(), head: [0.05, 0, 0], brow: 0, pupils: [0, 0], open: 0, wave: 0, gaze: [0, 0], handL: 0, lean: 0 };
  const want = { mood: 'idle', talk: 0, look: [0, 0] };
  let clock = 0;
  let blinkAt = 1.6;
  let moodAt = 0;
  let handle = 0;
  let last = 0;
  let slow = false;

  function pose(dt) {
    clock += dt;
    const t = clock;
    const mood = MOODS[want.mood] || MOODS.idle;
    const since = t - moodAt;
    const ease = (speed) => 1 - Math.exp(-speed * dt);
    const to = (a, b, speed) => a + (b - a) * ease(speed);
    const L = (mood.L || REST.L).clone();
    const R = (mood.R || REST.R).clone();
    let pupils = [...mood.pupils];
    const head = [...mood.head];
    let hand = 0;
    if (mood.writes) {
      // Along a line of the book, and quickly back to the next one.
      const line = (t * 0.55) % 1;
      const x = line < 0.86 ? line / 0.86 : 1 - (line - 0.86) / 0.14;
      R.x = -0.25 + x * 0.17;
      R.y += line < 0.86 ? Math.abs(Math.sin(t * 21)) * 0.012 : 0.04;
      R.z += 0.03 * Math.sin(t * 0.9) + 0.01 * Math.sin(t * 17);
      head[1] += (x - 0.5) * 0.1;
      pupils = [-0.5 + x * 0.5, -0.8];
    }
    if (mood.talks && want.mood === 'talk') {
      const go = 0.35 + want.talk * 0.65;
      L.x += 0.16 + 0.05 * Math.sin(t * 2.1);
      L.y += (0.2 + 0.07 * Math.sin(t * 3.3)) * go;
      L.z += 0.02 * Math.cos(t * 2.7);
      hand = 0.5;
    }
    if (mood.talks) {
      head[0] += 0.045 * Math.sin(t * 2.9) * (0.4 + want.talk) ;
      head[2] += 0.05 * Math.sin(t * 1.3);
    }
    if (mood.waves) {
      L.x += 0.07 * Math.sin(t * 9.5);
      hand = 1 + 0.5 * Math.sin(t * 9.5);
    }
    if (mood.cheers) {
      const jump = Math.abs(Math.sin(t * 6));
      L.y += jump * 0.06;
      R.y += jump * 0.06;
      hand = 0.8;
    }
    if (mood.points) hand = 0.3;
    now.L.lerp(L, ease(9));
    now.R.lerp(R, ease(mood.writes ? 22 : 9));
    now.handL = to(now.handL, hand, 9);
    now.gaze = now.gaze.map((value, i) => to(value, want.look[i], 7));
    const free = mood.writes ? 0.15 : 1;
    now.head = now.head.map((value, i) => to(value, head[i] + (i === 1 ? now.gaze[0] * 0.38 * free : i === 0 ? -now.gaze[1] * 0.2 * free : 0), 8));
    now.pupils = now.pupils.map((value, i) => to(value, MathUtils.clamp(pupils[i] + now.gaze[i] * 0.8 * free, -1, 1), 14));
    now.brow = to(now.brow, mood.brow, 9);
    now.open = to(now.open, Math.max(mood.open ? mood.open * (0.8 + 0.2 * Math.sin(t * 5)) : 0, want.talk), 24);
    now.lean = to(now.lean, mood.writes ? 0.07 : want.mood === 'listen' ? 0.05 : 0, 6);

    const breath = Math.sin(t * 1.9);
    P.Body.scale.set(1, 1 + breath * 0.006, 1);
    P.Body.rotation.set(now.lean, now.head[1] * 0.12, 0.012 * Math.sin(t * 0.8));
    P.Head.rotation.set(now.head[0] + 0.012 * breath, now.head[1], now.head[2]);
    figure.position.y = mood.cheers ? Math.abs(Math.sin(t * 6)) * 0.07 * Math.min(1, since * 4) : 0;
    reach('L', now.L, v(0.95, 0.35 + Math.max(0, now.L.y - 0.9) * 0.3, 0.05));
    reach('R', now.R, v(-0.95, 0.35 + Math.max(0, now.R.y - 0.9) * 0.3, 0.05));
    P.HandL.quaternion.copy(base.handL);
    P.HandL.rotateZ((now.handL - 0.5) * 0.9 * (now.handL > 0.01 ? 1 : 0));
    if (now.handL > 0.05) P.HandL.rotateY(-1.2 * Math.min(1, now.handL));
    for (const side of ['L', 'R']) {
      P[`Pupil${side}`].position.set(base[`Pupil${side}`].x + now.pupils[0] * 0.03, base[`Pupil${side}`].y + now.pupils[1] * 0.034, base[`Pupil${side}`].z);
      P[`Brow${side}`].position.y = base[`Brow${side}`].y + now.brow;
    }
    if (t > blinkAt + 0.16) blinkAt = t + (Math.sin(t * 12.9898) * 43758.5453 % 1 + 1) * 1.3 + 1.6;
    const blink = t > blinkAt ? Math.abs((t - blinkAt) / 0.08 - 1) : 1;
    const lid = Math.max(0.06, Math.min(1, blink) * (mood.writes ? 0.62 : 1));
    P.EyeL.scale.y = lid;
    P.EyeR.scale.y = lid;
    const open = Math.max(0.001, now.open);
    P.Open.scale.set(0.72 + open * 0.3, 0.12 + open * 0.95, 1);
    P.Open.visible = now.open > 0.06;
    // Laughing keeps the corners of the smile; talking does not.
    P.Smile.visible = !P.Open.visible || Boolean(mood.open);
    if (mood.open) P.Open.scale.set(1.05, 0.25 + open * 0.55, 0.8);
  }

  function size(width, height) {
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const wide = camera.aspect < 1 ? 1 / camera.aspect : 1;
    if (view === 'face') { camera.position.set(0.1, 1.5, 4.6 * wide); camera.lookAt(0, 1.36, 0); }
    else { camera.position.set(0.25, 1.75, 5.75 * wide); camera.lookAt(0, 1.14, 0); }
    camera.updateProjectionMatrix();
  }
  const draw = () => renderer.render(scene, camera);
  function frame(time) {
    handle = requestAnimationFrame(frame);
    const dt = (time - last) / 1000;
    if (slow && dt < 0.031) return;
    last = time;
    pose(Math.min(0.06, Math.max(0, dt)));
    draw();
  }

  return {
    canvas, size, camera, figure, renderer, scene,
    mood(name) { if (want.mood !== name) { want.mood = name; moodAt = clock; } },
    talk(level) { want.talk = level; },
    look(x, y) { want.look = [MathUtils.clamp(x, -1, 1), MathUtils.clamp(y, -1, 1)]; },
    saving(on) { slow = on; },
    start() { if (!handle) { last = performance.now(); handle = requestAnimationFrame(frame); } },
    stop() { cancelAnimationFrame(handle); handle = 0; },
    step(dt) { pose(dt); draw(); },
    dispose() { cancelAnimationFrame(handle); handle = 0; renderer.dispose(); scene.traverse((item) => { item.geometry?.dispose(); item.material?.dispose?.(); }); }
  };
}
