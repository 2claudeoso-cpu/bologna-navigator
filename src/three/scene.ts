import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { CSS2DObject, CSS2DRenderer } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import type { AppData } from "../data/load";
import type { Graph, Level, Stair3D } from "../data/schema";
import type { Instruction } from "../routing/instructions";
import { DEPTH_M, LEVEL_ORDER } from "../map/stack3d";
import { connectorsOnLevel } from "../map/connectors";
import { connectorBox } from "../map/connectorBox";
import { COLORS, buildStation, v3, type StationModel } from "./build";
import { WalkGraph, Walker, type Hop } from "./walk";
import type { GraphNode } from "../data/schema";

export interface WalkState {
  node: GraphNode;
  hops: Hop[];
  moving: boolean;
}

export interface SceneApi {
  setLevel(l: Level): void;
  setRoute(ins: Instruction[] | null, active: number | null): void;
  setMe(p: { coord: [number, number]; level: Level } | null): void;
  setGraph(g: Graph | null): void;
  /** mostra (in trasparenza) anche i piani sopra quello corrente */
  setShowAbove(on: boolean): void;
  /** ruota la vista con il nord in alto */
  northUp(): void;
  /** vista dall'alto (pianta) o inclinata */
  setTopView(on: boolean): void;
  /** nodi del percorso calcolato (per le frecce arancioni nella vista omino) */
  setRouteNodes(ids: string[] | null): void;
  /** entra nella vista omino; false se sul piano non ci sono punti del grafo */
  enterWalk(): boolean;
  exitWalk(): void;
  walkGo(key: string): void;
  walkAhead(): void;
  walkTurn(deg: number): void;
  dispose(): void;
}

export interface SceneOpts {
  level: Level;
  center: [number, number];
  /** rotazione della mappa 2D (gradi), per entrare nel 3D con lo stesso orientamento */
  bearing: number;
  reducedMotion: boolean;
  onPickLevel: (l: Level) => void;
  /** direzione della vista in gradi (0 = nord in alto), per la bussola */
  onHeading: (deg: number) => void;
  /** stato della vista omino (null = vista dall'esterno) */
  onWalk: (s: WalkState | null) => void;
}

const TILT = (50 * Math.PI) / 180;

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

function zoneLabel(text: string, approximate = false) {
  const el = document.createElement("div");
  el.className = `three-zone${approximate ? " approx" : ""}`;
  el.textContent = text;
  return new CSS2DObject(el);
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

  const model: StationModel = buildStation(data, stairs, { platform: platLabel, zone: zoneLabel });
  scene.add(model.root);

  const camera = new THREE.PerspectiveCamera(45, w() / h(), 0.5, 4000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !opts.reducedMotion;
  controls.dampingFactor = 0.12;
  controls.minDistance = 6;
  controls.maxDistance = 900;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.screenSpacePanning = false;

  // inquadratura iniziale: stesso centro e orientamento della mappa 2D, vicina al piano corrente
  // (sul telefono più vicina: lo schermo è stretto)
  /** Punto da inquadrare su un piano: quello chiesto se cade nel piano, altrimenti il centro del piano. */
  const onLevel = (p: THREE.Vector3, l: Level) => {
    const b = model.boxes[l];
    const inside = !b.isEmpty() && p.x >= b.min.x && p.x <= b.max.x && p.z >= b.min.z && p.z <= b.max.z;
    return inside ? p.clone().setY(DEPTH_M[l]) : model.centers[l].clone();
  };
  const start = onLevel(v3(opts.center, DEPTH_M[opts.level]), opts.level);
  controls.target.copy(start);
  const dist0 = w() < 560 ? 95 : 130;
  const sph = new THREE.Spherical(dist0, TILT, (-opts.bearing * Math.PI) / 180);
  camera.position.copy(start).add(new THREE.Vector3().setFromSpherical(sph));
  controls.update();

  // percorso e posizione
  const routeGroup = new THREE.Group();
  scene.add(routeGroup);
  const meGroup = new THREE.Group();
  scene.add(meGroup);
  const routeMat = new THREE.MeshLambertMaterial({ color: COLORS.route });
  const routeActive = new THREE.MeshLambertMaterial({ color: 0x0b4ea2 });

  let current = opts.level;
  let wg: WalkGraph | null = null;
  let walker: Walker | null = null;
  let routeIds = new Set<string>();
  let mePos: { coord: [number, number]; level: Level } | null = null;
  const WALL_K = 2.5; // nella vista omino le pareti passano da 1,2 a 3 m
  function setWalls(k: number) {
    for (const l of LEVEL_ORDER)
      for (const o of model.levels[l].group.children) {
        if (o.userData.kind !== "wall") continue;
        o.scale.y = k;
        o.position.y = DEPTH_M[l] * (1 - k); // scala attorno al pavimento del piano
      }
  }
  let showAbove = false;
  const connLabels = new Map<Level, THREE.Object3D[]>();

  /** Piano corrente pieno; sotto tenui; sopra nascosti (o appena accennati se richiesto). */
  function styleLevels() {
    const ci = LEVEL_ORDER.indexOf(current);
    for (const l of LEVEL_ORDER) {
      const i = LEVEL_ORDER.indexOf(l);
      const above = i > ci;
      model.levels[l].group.visible = !above || showAbove;
      const op = l === current ? 1 : above ? 0.07 : 0.4;
      for (const m of model.levels[l].materials) {
        m.transparent = op < 1 || (m.userData.alwaysTransparent as boolean | undefined) === true;
        m.opacity = m instanceof THREE.LineBasicMaterial ? op * 0.55 : op * ((m.userData.baseOpacity as number | undefined) ?? 1);
        m.depthWrite = op === 1 && !m.transparent;
        m.needsUpdate = true;
      }
      for (const lab of [...model.levels[l].labels, ...(connLabels.get(l) ?? [])]) lab.visible = l === current;
    }
    // collegamenti: pieni quelli che toccano il piano corrente, accennati quelli sotto, nascosti quelli solo sopra
    for (const k of model.links) {
      const on = k.levels.includes(current);
      const onlyAbove = k.levels.every((l) => LEVEL_ORDER.indexOf(l) > ci);
      k.group.visible = !onlyAbove || showAbove;
      for (const m of k.materials) {
        const base = (m.userData.baseOpacity as number | undefined) ?? 1;
        const op = on ? base : base * 0.12;
        m.transparent = op < 1;
        m.opacity = op;
        m.depthWrite = op === 1;
        m.needsUpdate = true;
      }
    }
    dirty = true;
  }

  // materiali già trasparenti di natura (pensiline): ricordano la loro opacità
  for (const l of LEVEL_ORDER)
    for (const m of model.levels[l].materials) {
      if (m.transparent && !(m instanceof THREE.LineBasicMaterial)) {
        m.userData.baseOpacity = m.opacity;
        m.userData.alwaysTransparent = true;
      }
    }

  let dirty = true;
  let raf = 0;
  let lastHeading = NaN;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const moved = walker ? false : controls.update();
    if (moved || dirty) {
      renderer.render(scene, camera);
      labels.render(scene, camera);
      dirty = false;
      const hd = walker ? Math.round((360 - walker.yaw) % 360) : Math.round(((controls.getAzimuthalAngle() * 180) / Math.PI + 360) % 360);
      if (hd !== lastHeading) {
        lastHeading = hd;
        opts.onHeading(hd);
      }
    }
  };
  controls.addEventListener("change", () => (dirty = true));
  styleLevels();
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
  let last: { x: number; y: number } | null = null;
  const onDown = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY };
    last = { ...down };
    if (walker) el.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!walker || !last) return;
    // trascinare = girare la testa (come in Street View: si "tira" la scena)
    walker.look(-(e.clientX - last.x) * 0.25, (e.clientY - last.y) * 0.2);
    last = { x: e.clientX, y: e.clientY };
  };
  const onUp = (e: PointerEvent) => {
    last = null;
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
    const r = el.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    if (walker) {
      walker.pick(ray);
      return;
    }
    const order = [current, ...LEVEL_ORDER.slice().reverse().filter((l) => l !== current && model.levels[l].group.visible)];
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
  el.addEventListener("pointermove", onMove);

  let anim = 0;
  /** Sposta bersaglio e/o orientamento della camera con un'animazione breve. */
  function glide(target: THREE.Vector3, to?: { theta?: number; phi?: number; radius?: number }) {
    cancelAnimationFrame(anim);
    const fromT = controls.target.clone();
    const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(fromT));
    const s1 = s0.clone();
    if (to?.theta !== undefined) {
      // via più corta tra i due angoli
      let d = to.theta - s0.theta;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      s1.theta = s0.theta + d;
    }
    if (to?.phi !== undefined) s1.phi = to.phi;
    if (to?.radius !== undefined) s1.radius = to.radius;
    const apply = (e: number) => {
      controls.target.lerpVectors(fromT, target, e);
      const s = new THREE.Spherical(s0.radius + (s1.radius - s0.radius) * e, s0.phi + (s1.phi - s0.phi) * e, s0.theta + (s1.theta - s0.theta) * e);
      camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(s));
      camera.lookAt(controls.target);
      dirty = true;
    };
    if (opts.reducedMotion) return apply(1);
    const t0 = performance.now();
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / 600);
      apply(t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
      if (t < 1) anim = requestAnimationFrame(step);
    };
    step();
  }

  return {
    setLevel(l) {
      if (l === current) return;
      current = l;
      styleLevels();
      if (!walker) glide(onLevel(controls.target, l));
    },
    setShowAbove(on) {
      showAbove = on;
      styleLevels();
    },
    northUp() {
      glide(controls.target.clone(), { theta: 0 });
    },
    setTopView(on) {
      controls.minPolarAngle = 0;
      glide(controls.target.clone(), { phi: on ? 0.0001 : TILT });
    },
    setGraph(g) {
      wg = g ? new WalkGraph(g) : null;
      for (const [l, list] of connLabels) for (const o of list) model.levels[l].group.remove(o);
      connLabels.clear();
      if (!g) return;
      for (const l of LEVEL_ORDER) {
        const list: THREE.Object3D[] = [];
        for (const c of connectorsOnLevel(data, g, l)) {
          const box = connectorBox(c);
          box.classList.add("three-conn");
          const o = new CSS2DObject(box);
          o.position.copy(v3(c.at, DEPTH_M[l] + 2.6));
          model.levels[l].group.add(o);
          list.push(o);
        }
        connLabels.set(l, list);
      }
      styleLevels();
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
    setRouteNodes(ids) {
      routeIds = new Set(ids ?? []);
      walker?.setRoute(routeIds);
    },
    enterWalk() {
      if (!wg || walker) return !!walker;
      // si parte dalla propria posizione se è su questo piano, altrimenti dal punto inquadrato
      const t = controls.target;
      const at: [number, number] = mePos && mePos.level === current ? mePos.coord : [11.3428 + t.x / 78_000, 44.5063 - t.z / 111_000];
      const start = wg.nearest(at, current);
      if (!start) return false;
      cancelAnimationFrame(anim);
      controls.enabled = false;
      camera.fov = camera.aspect < 0.8 ? 78 : 65; // telefono in verticale: campo più ampio
      camera.near = 0.1;
      camera.updateProjectionMatrix();
      setWalls(WALL_K);
      const yaw = (360 - (controls.getAzimuthalAngle() * 180) / Math.PI) % 360; // stessa direzione in cui si guardava
      walker = new Walker(wg, scene, camera, start, yaw, {
        onLevel: (l) => opts.onPickLevel(l),
        onState: (s) => opts.onWalk(s),
        invalidate: () => (dirty = true),
      }, opts.reducedMotion);
      walker.setRoute(routeIds);
      return true;
    },
    exitWalk() {
      if (!walker) return;
      const n = walker.node;
      walker.dispose();
      walker = null;
      setWalls(1);
      camera.fov = 45;
      camera.near = 0.5;
      camera.updateProjectionMatrix();
      controls.enabled = true;
      // si torna fuori sopra il punto in cui si era arrivati
      const p = v3(n.coord, DEPTH_M[n.level]);
      controls.target.copy(p);
      camera.position.copy(p).add(new THREE.Vector3().setFromSpherical(new THREE.Spherical(60, TILT, controls.getAzimuthalAngle())));
      controls.update();
      opts.onWalk(null);
      dirty = true;
    },
    walkGo(key) {
      walker?.go(key);
    },
    walkAhead() {
      const h = walker?.ahead();
      if (h) walker!.go(h.key);
    },
    walkTurn(deg) {
      walker?.look(deg, 0);
    },
    setMe(p) {
      mePos = p;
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
      el.removeEventListener("pointermove", onMove);
      walker?.dispose();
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
