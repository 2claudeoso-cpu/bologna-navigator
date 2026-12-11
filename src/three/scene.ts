import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import type { AppData } from "../data/load";
import type { Level, Stair3D } from "../data/schema";
import type { Instruction } from "../routing/instructions";
import { DEPTH_M, LEVEL_ORDER } from "../map/stack3d";
import { COLORS, buildStation, v3, type StationModel } from "./build";

export interface SceneApi {
  setLevel(l: Level): void;
  setRoute(ins: Instruction[] | null, active: number | null): void;
  setMe(p: { coord: [number, number]; level: Level } | null): void;
  dispose(): void;
}

export interface SceneOpts {
  level: Level;
  center: [number, number];
  /** rotazione della mappa 2D (gradi), per entrare nel 3D con lo stesso orientamento */
  bearing: number;
  reducedMotion: boolean;
  onPickLevel: (l: Level) => void;
}

function platLabel(text: string, suffix?: string) {
  const el = document.createElement("div");
  el.className = "plat-sign three-label";
  for (const t of text.split(" ")) {
    const s = document.createElement("span");
    s.className = "sq";
    s.textContent = t;
    el.appendChild(s);
  }
  if (suffix) {
    const s = document.createElement("span");
    s.className = "suffix";
    s.textContent = suffix.toUpperCase();
    el.appendChild(s);
  }
  return new CSS2DObject(el);
}

/** Opacità dei piani rispetto a quello corrente: sopra quasi invisibili (si guarda "dentro"), sotto tenui. */
function styleLevels(model: StationModel, current: Level) {
  const ci = LEVEL_ORDER.indexOf(current);
  for (const l of LEVEL_ORDER) {
    const i = LEVEL_ORDER.indexOf(l);
    const op = l === current ? 1 : i > ci ? 0.07 : 0.4;
    for (const m of model.levels[l].materials) {
      m.transparent = op < 1;
      m.opacity = m instanceof THREE.LineBasicMaterial ? op * 0.55 : op;
      m.depthWrite = op === 1;
      m.needsUpdate = true;
    }
    for (const lab of model.levels[l].labels) lab.visible = l === current;
  }
  // collegamenti: pieni quelli che toccano il piano corrente, appena accennati gli altri
  for (const k of model.links) {
    const on = k.levels.includes(current);
    for (const m of k.materials) {
      const base = (m.userData.baseOpacity as number | undefined) ?? 1;
      const op = on ? base : base * 0.12;
      m.transparent = op < 1;
      m.opacity = op;
      m.depthWrite = op === 1;
      m.needsUpdate = true;
    }
  }
}

export function createScene(container: HTMLElement, data: AppData, stairs: Stair3D[], opts: SceneOpts): SceneApi {
  const w = () => container.clientWidth || 1;
  const h = () => container.clientHeight || 1;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w(), h());
  renderer.setClearColor(COLORS.bg);
  renderer.domElement.setAttribute("aria-label", "Vista 3D della stazione");
  container.appendChild(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.setSize(w(), h());
  labels.domElement.className = "three-labels";
  container.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c0ca, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(-120, 200, 80);
  scene.add(sun);

  const model = buildStation(data, stairs, platLabel);
  scene.add(model.root);

  const camera = new THREE.PerspectiveCamera(45, w() / h(), 0.5, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !opts.reducedMotion;
  controls.dampingFactor = 0.12;
  controls.minDistance = 8;
  controls.maxDistance = 900;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.screenSpacePanning = false;

  // inquadratura iniziale: stesso centro e orientamento della mappa 2D, sul piano corrente
  const start = v3(opts.center, DEPTH_M[opts.level]);
  controls.target.copy(start);
  const az = (opts.bearing * Math.PI) / 180;
  const dist = 150;
  const polar = (52 * Math.PI) / 180;
  camera.position.set(start.x - Math.sin(az) * Math.sin(polar) * dist, start.y + Math.cos(polar) * dist, start.z + Math.cos(az) * Math.sin(polar) * dist);
  controls.update();

  // percorso e posizione
  const routeGroup = new THREE.Group();
  scene.add(routeGroup);
  const meGroup = new THREE.Group();
  scene.add(meGroup);
  const routeMat = new THREE.MeshLambertMaterial({ color: COLORS.route });
  const routeActive = new THREE.MeshLambertMaterial({ color: 0x0b4ea2 });

  let current = opts.level;
  styleLevels(model, current);

  let dirty = true;
  let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const moved = controls.update();
    if (moved || dirty) {
      renderer.render(scene, camera);
      labels.render(scene, camera);
      dirty = false;
    }
  };
  controls.addEventListener("change", () => (dirty = true));
  loop();

  const ro = new ResizeObserver(() => {
    camera.aspect = w() / h();
    camera.updateProjectionMatrix();
    renderer.setSize(w(), h());
    labels.setSize(w(), h());
    dirty = true;
  });
  ro.observe(container);

  // tocco senza trascinare: il piano toccato diventa quello corrente
  const ray = new THREE.Raycaster();
  let down: { x: number; y: number } | null = null;
  const el = renderer.domElement;
  const onDown = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
  const onUp = (e: PointerEvent) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const r = el.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    // si provano prima i piani visibili pieni (corrente), poi gli altri dall'alto
    const order = [current, ...LEVEL_ORDER.slice().reverse().filter((l) => l !== current)];
    for (const l of order) {
      const hit = ray.intersectObjects(model.levels[l].pickables, false)[0];
      if (hit && l !== current) {
        opts.onPickLevel(l);
        return;
      }
      if (hit) return;
    }
  };
  el.addEventListener("pointerdown", onDown);
  el.addEventListener("pointerup", onUp);

  let anim = 0;
  function glideTo(target: THREE.Vector3) {
    cancelAnimationFrame(anim);
    const from = controls.target.clone();
    const camFrom = camera.position.clone();
    const delta = target.clone().sub(from);
    if (opts.reducedMotion) {
      controls.target.copy(target);
      camera.position.copy(camFrom.add(delta));
      dirty = true;
      return;
    }
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / 600);
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      controls.target.copy(from).addScaledVector(delta, e);
      camera.position.copy(camFrom).addScaledVector(delta, e);
      dirty = true;
      if (t < 1) anim = requestAnimationFrame(step);
    };
    step();
  }

  return {
    setLevel(l) {
      if (l === current) return;
      current = l;
      styleLevels(model, l);
      // stessa posizione orizzontale, si scende o sale alla quota del piano
      glideTo(controls.target.clone().setY(DEPTH_M[l]));
    },
    setRoute(ins, active) {
      for (const c of routeGroup.children) (c as THREE.Mesh).geometry.dispose();
      routeGroup.clear();
      for (const i of ins ?? []) {
        const ya = DEPTH_M[i.level] + 0.9;
        const pts = i.toLevel
          ? [v3(i.coords[0]!, ya), v3(i.coords[i.coords.length - 1]!, DEPTH_M[i.toLevel] + 0.9)]
          : i.coords.map((c) => v3(c, ya));
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k]!;
          const b = pts[k + 1]!;
          if (a.distanceTo(b) < 0.05) continue;
          const g = new THREE.CylinderGeometry(0.35, 0.35, a.distanceTo(b), 8, 1);
          g.translate(0, a.distanceTo(b) / 2, 0);
          g.rotateX(Math.PI / 2);
          const m = new THREE.Mesh(g, active === i.index ? routeActive : routeMat);
          m.position.copy(a);
          m.lookAt(b);
          routeGroup.add(m);
        }
      }
      dirty = true;
    },
    setMe(p) {
      for (const c of meGroup.children) (c as THREE.Mesh).geometry.dispose();
      meGroup.clear();
      if (p) {
        const y = DEPTH_M[p.level];
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 1.4, 16), new THREE.MeshLambertMaterial({ color: COLORS.me }));
        body.position.copy(v3(p.coord, y + 0.7));
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 12), new THREE.MeshLambertMaterial({ color: COLORS.me }));
        head.position.copy(v3(p.coord, y + 1.65));
        meGroup.add(body, head);
      }
      dirty = true;
    },
    dispose() {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(anim);
      ro.disconnect();
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointerup", onUp);
      controls.dispose();
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mm = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mm)) mm.forEach((x) => x.dispose());
        else mm?.dispose();
      });
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
    },
  };
}
