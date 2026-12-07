// The 3D house (three.js), loaded on demand. It only draws what the backend's plan engine returns:
// the outside (walls, windows, parapets, entrance, yard, parking, trees, street) and, per floor, a
// dollhouse cut (rooms coloured by zone, walls cut at 1.2 m, doors as gaps, the stair, simple furniture).
import * as THREE from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {CSS2DObject, CSS2DRenderer} from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import {FACADE, ZONE_FLOOR, type House, type HouseFloor, type Rect, type Room} from './types';

export type View = 'outside' | 'basement' | 'ground' | 'first' | 'upper_annex';
export interface Viewer {
  show(house: House, view: View, labels: (r: Room) => [string, string]): void;
  highlight(spaceId: string | null): void;
  snapshot(): string;
  dispose(): void;
}

const mat = (color: string, opts: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
  new THREE.MeshStandardMaterial({color, roughness: 0.85, metalness: 0, ...opts});

export function createViewer(host: HTMLElement, onPick?: (room: Room) => void): Viewer {
  const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true, alpha: false});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  host.appendChild(renderer.domElement);
  const labels = new CSS2DRenderer();
  labels.domElement.className = 'mk-house-labels';
  host.appendChild(labels.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#BFD3E6');
  scene.fog = new THREE.Fog('#BFD3E6', 90, 220);
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 600);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.maxPolarAngle = Math.PI * 0.47;
  controls.minDistance = 8;
  controls.maxDistance = 140;

  scene.add(new THREE.HemisphereLight('#EAF2FB', '#B59A72', 1.1));
  const sun = new THREE.DirectionalLight('#FFF1DC', 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  let root = new THREE.Group();
  scene.add(root);
  let pickables: THREE.Mesh[] = [];
  let anim: {from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; start: number} | null = null;
  let disposed = false;

  let lastAim: {raw: THREE.Vector3; target: THREE.Vector3} | null = null;
  // the camera moves back on narrow (portrait) views so the whole house still fits
  const fit = (raw: THREE.Vector3, target: THREE.Vector3) => {
    const k = camera.aspect < 1.3 ? Math.min(1.9, 1.35 / camera.aspect) : 1;
    return target.clone().add(raw.clone().sub(target).multiplyScalar(k));
  };
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;   // hidden (the plan is showing)
    const before = camera.aspect;
    renderer.setSize(w, h, false);
    labels.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (lastAim && !anim && Math.abs(before - camera.aspect) > 0.05) {
      camera.position.copy(fit(lastAim.raw, lastAim.target));
      controls.target.copy(lastAim.target);
    }
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downAt = 0;
  renderer.domElement.addEventListener('pointerdown', () => { downAt = performance.now(); });
  renderer.domElement.addEventListener('pointerup', (e: PointerEvent) => {
    if (!onPick || performance.now() - downAt > 250) return;   // a drag rotates; a tap picks
    const r = renderer.domElement.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    if (hit?.object.userData.room) onPick(hit.object.userData.room as Room);
  });

  const loop = (t: number) => {
    if (disposed) return;
    if (anim) {
      const k = Math.min(1, (t - anim.start) / 700);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      camera.position.lerpVectors(anim.from, anim.to, e);
      controls.target.lerpVectors(anim.tFrom, anim.tTo, e);
      if (k >= 1) anim = null;
    }
    controls.update();
    renderer.render(scene, camera);
    labels.render(scene, camera);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  function clear() {
    scene.remove(root);
    root.traverse(o => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mm = m.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mm) ? mm : mm ? [mm] : []).forEach(x => x.dispose());
      if (o instanceof CSS2DObject) o.element.remove();
    });
    root = new THREE.Group();
    scene.add(root);
    pickables = [];
  }

  function show(house: House, view: View, label: (r: Room) => [string, string]) {
    clear();
    const {w: PW, d: PD} = house.plot;
    // plan (x, y) -> world (X, Z), the plot centred. Seen from the street (looking toward +Z) three.js has
    // +X on the left, so x is flipped: the plot's left edge stays on the left, as in the plans and elevation.
    const X = (x: number) => PW / 2 - x, Z = (y: number) => y - PD / 2;
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, shadow = true) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.01), Math.max(h, 0.01), Math.max(d, 0.01)), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      root.add(mesh);
      return mesh;
    };
    const rectBox = (r: Rect, z0: number, h: number, m: THREE.Material, shadow = true) =>
      box(r.x1 - r.x0, h, r.y1 - r.y0, m, X((r.x0 + r.x1) / 2), z0 + h / 2, Z((r.y0 + r.y1) / 2), shadow);
    const F = FACADE[house.style];
    const car = (cx: number, z: number, cz: number, color: string) => {
      const body = mat(color, {metalness: 0.35, roughness: 0.4});
      box(1.8, 0.65, 4.4, body, cx, z + 0.55, cz);
      box(1.62, 0.45, 2.0, mat('#3B4656', {metalness: 0.5, roughness: 0.2}), cx, z + 1.1, cz + 0.15);
      box(1.5, 0.06, 1.7, body, cx, z + 1.35, cz + 0.15);
    };

    // ground, plot and streets
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), mat('#D8C39E'));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    ground.receiveShadow = true;
    root.add(ground);
    rectBox({x0: 0, x1: PW, y0: 0, y1: PD}, -0.02, 0.04, mat('#E6D7B9'), false);
    for (const s of house.streets) {
      const w = s.width_m;
      const r = s.side === 'front' ? {x0: -40, x1: PW + 40, y0: -w, y1: -1.5} : s.side === 'rear' ? {x0: -40, x1: PW + 40, y0: PD + 1.5, y1: PD + w}
        : s.side === 'left' ? {x0: -w, x1: -1.5, y0: -40, y1: PD + 40} : {x0: PW + 1.5, x1: PW + w, y0: -40, y1: PD + 40};
      rectBox(r, -0.02, 0.03, mat('#43474F', {roughness: 0.95}), false);
      const side = s.side === 'front' ? {x0: -40, x1: PW + 40, y0: -1.5, y1: 0} : s.side === 'rear' ? {x0: -40, x1: PW + 40, y0: PD, y1: PD + 1.5}
        : s.side === 'left' ? {x0: -1.5, x1: 0, y0: -40, y1: PD + 40} : {x0: PW, x1: PW + 1.5, y0: -40, y1: PD + 40};
      rectBox(side, -0.02, 0.15, mat('#CFC8BA'), false);
      const along = s.side === 'front' || s.side === 'rear';
      for (let i = -38; i < (along ? PW + 38 : PD + 38); i += 4) {
        const c = s.side === 'front' ? {x0: i, x1: i + 2, y0: -w / 2 - 0.08, y1: -w / 2 + 0.08}
          : s.side === 'rear' ? {x0: i, x1: i + 2, y0: PD + w / 2 - 0.08, y1: PD + w / 2 + 0.08}
          : s.side === 'left' ? {x0: -w / 2 - 0.08, x1: -w / 2 + 0.08, y0: i, y1: i + 2} : {x0: PW + w / 2 - 0.08, x1: PW + w / 2 + 0.08, y0: i, y1: i + 2};
        rectBox(c, 0.012, 0.01, mat('#F2EFE6'), false);
      }
    }
    const floors = house.floors;
    const fh = house.floor_height_m;

    if (view === 'outside') {
      // boundary wall with the gate by the parking
      const bw = mat(F.boundary);
      const g = house.site.gate;
      [[0, g.x0], [g.x1, PW]].forEach(([a, b]) => { if (b - a > 0.1) rectBox({x0: a, x1: b, y0: 0, y1: 0.25}, 0, 1.5, bw); });
      rectBox({x0: g.x0, x1: g.x1, y0: 0.05, y1: 0.15}, 0, 1.6, mat('#3A3A3A', {metalness: 0.6, roughness: 0.4}));
      rectBox({x0: 0, x1: 0.25, y0: 0, y1: PD}, 0, 2.2, bw);
      rectBox({x0: PW - 0.25, x1: PW, y0: 0, y1: PD}, 0, 2.2, bw);
      rectBox({x0: 0, x1: PW, y0: PD - 0.25, y1: PD}, 0, 2.2, bw);
      // yard: paving, lawn, parking and cars, trees and palms
      if (house.site.garden) rectBox(house.site.garden, 0, 0.08, mat('#7FA35E', {roughness: 1}), false);
      house.site.parking.forEach((p, i) => {
        rectBox(p, 0, 0.05, mat('#B9B2A3'), false);
        const cx = X((p.x0 + p.x1) / 2), cz = Z((p.y0 + p.y1) / 2);
        car(cx, 0.05, cz, i % 2 ? '#C9CED6' : '#F4F4F2');
      });
      for (const t of house.site.trees) {
        const x = X(t.x), z = Z(t.y);
        if (t.kind === 'palm') {
          box(0.35, 5, 0.35, mat('#8A6A45'), x, 2.5, z);
          for (let k = 0; k < 7; k++) {
            const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.35, 2.6, 4), mat('#5E7D55'));
            leaf.position.set(x + Math.cos(k) * 0.9, 5.0, z + Math.sin(k) * 0.9);
            leaf.rotation.set(Math.sin(k) * 1.2, 0, -Math.cos(k) * 1.2);
            leaf.castShadow = true;
            root.add(leaf);
          }
        } else {
          box(0.25, 1.6, 0.25, mat('#7A5A3A'), x, 0.8, z);
          const top = new THREE.Mesh(new THREE.IcosahedronGeometry(1.3, 1), mat('#6E9257', {flatShading: true}));
          top.position.set(x, 2.5, z);
          top.castShadow = true;
          root.add(top);
        }
      }
      // the house: one mass per floor, slab bands, parapets, windows, entrance
      const wall = mat(F.wall);
      const trim = mat(F.trim);
      const glass = mat('#2E4057', {metalness: 0.35, roughness: 0.12});
      const frame = mat(F.frame);
      const above = floors.filter(f => f.key !== 'basement');
      for (const f of above) {
        rectBox(f.rect, f.z0, fh, wall);
        const band = {x0: f.rect.x0 - 0.06, x1: f.rect.x1 + 0.06, y0: f.rect.y0 - 0.06, y1: f.rect.y1 + 0.06};
        rectBox(band, f.z0 + fh - (house.style === 'classic' ? 0.35 : 0.2), house.style === 'classic' ? 0.35 : 0.2, trim);
        // parapet on this floor's roof
        const ph = house.style === 'najdi' ? 1.2 : 1.0, t = 0.22, r = f.rect, top = f.z0 + fh;
        const sides: Rect[] = [{x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y0 + t}, {x0: r.x0, x1: r.x1, y0: r.y1 - t, y1: r.y1},
          {x0: r.x0, x1: r.x0 + t, y0: r.y0, y1: r.y1}, {x0: r.x1 - t, x1: r.x1, y0: r.y0, y1: r.y1}];
        sides.forEach(s => rectBox(s, top, ph, wall));
        if (house.style === 'najdi') {   // triangular crenellations along the parapet
          const cone = mat(F.wall);
          sides.forEach(s => {
            const along = s.x1 - s.x0 > s.y1 - s.y0;
            const len = along ? s.x1 - s.x0 : s.y1 - s.y0;
            for (let d = 0.4; d < len - 0.2; d += 0.8) {
              const c = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 4), cone);
              c.position.set(X(along ? s.x0 + d : (s.x0 + s.x1) / 2), top + ph + 0.27, Z(along ? (s.y0 + s.y1) / 2 : s.y0 + d));
              c.rotation.y = Math.PI / 4;
              c.castShadow = true;
              root.add(c);
            }
          });
        }
        if (house.style === 'classic') rectBox({x0: r.x0 - 0.12, x1: r.x1 + 0.12, y0: r.y0 - 0.12, y1: r.y1 + 0.12}, top + ph, 0.18, trim);
        // windows on outside walls
        for (const room of f.rooms) {
          for (const w of room.windows) {
            const hgt = w.high ? 0.6 : house.style === 'najdi' ? 1.2 : house.style === 'modern' ? 1.9 : 1.6;
            const z0 = f.z0 + (w.high ? 1.9 : house.style === 'modern' ? 0.6 : 0.9);
            const width = house.style === 'najdi' ? Math.min(w.w, 1.0) : w.w;
            const out = 0.05;
            if (w.edge === 'front' || w.edge === 'back') {
              const y = w.edge === 'front' ? f.rect.y0 - out : f.rect.y1 + out;
              box(width + 0.16, hgt + 0.16, 0.06, frame, X(w.at), z0 + hgt / 2, Z(y), false);
              box(width, hgt, 0.08, glass, X(w.at), z0 + hgt / 2, Z(y + (w.edge === 'front' ? -0.02 : 0.02)), false);
            } else {
              const x = w.edge === 'left' ? f.rect.x0 - out : f.rect.x1 + out;
              box(0.06, hgt + 0.16, width + 0.16, frame, X(x), z0 + hgt / 2, Z(w.at), false);
              box(0.08, hgt, width, glass, X(x + (w.edge === 'left' ? -0.02 : 0.02)), z0 + hgt / 2, Z(w.at), false);
            }
          }
        }
        if (f.entrance) {
          const e = f.entrance;
          box(e.w, 2.6, 0.12, mat(F.accent === '#C9B48E' ? '#6B4A2B' : '#8A5A35'), X(e.x), 1.3, Z(e.y - 0.08));
          box(e.w + 1.6, 0.2, 1.6, trim, X(e.x), 3.0, Z(e.y - 0.8));
          if (house.style === 'classic') {
            [-1, 1].forEach(sgn => {
              const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 2.9, 16), mat('#F8F4EA'));
              col.position.set(X(e.x + sgn * (e.w / 2 + 0.6)), 1.45, Z(e.y - 1.4));
              col.castShadow = true;
              root.add(col);
            });
          }
          if (house.style === 'modern') box(Math.min(3, f.rect.x1 - f.rect.x0) , fh * 0.9, 0.08, mat(F.accent), X(e.x + e.w / 2 + 1.7), fh * 0.45, Z(e.y - 0.06));
        }
      }
      const c = {x: X((house.envelope.x0 + house.envelope.x1) / 2), z: Z((house.envelope.y0 + house.envelope.y1) / 2)};
      aim(new THREE.Vector3(c.x + PW * 0.95, Math.max(PW, PD) * 0.75, c.z - PD * 1.25), new THREE.Vector3(c.x, 3, c.z));
      sunAt(PW, PD);
      return;
    }

    // a floor, dollhouse cut
    const f = floors.find(x => x.key === view) as HouseFloor | undefined;
    if (!f) return;
    const r = f.rect;
    rectBox({x0: r.x0 - 0.3, x1: r.x1 + 0.3, y0: r.y0 - 0.3, y1: r.y1 + 0.3}, 0, 0.12, mat('#D9D2C3'));
    const base = 0.12;
    if (f.corridor) rectBox(f.corridor, base, 0.03, mat(ZONE_FLOOR.circulation), false);
    for (const room of f.rooms) {
      const m = mat(ZONE_FLOOR[room.zone]);
      const floorMesh = rectBox(room, base, 0.04, m, false);
      floorMesh.userData.room = room;
      pickables.push(floorMesh);
      furnish(room, base + 0.04);
      if (room.net_m2 < 6) continue;
      const div = document.createElement('div');
      div.className = 'mk-room-tag';
      div.dataset.zone = room.zone;
      div.dataset.space = room.space;
      const [name, area] = label(room);
      const nm = document.createElement('b'), ar = document.createElement('small');
      nm.textContent = name; ar.textContent = area;
      div.append(nm, ar);
      const tag = new CSS2DObject(div);
      tag.position.set(X((room.x0 + room.x1) / 2), 1.7, Z((room.y0 + room.y1) / 2));
      root.add(tag);
    }
    if (f.stair) stairs(f.stair, base);
    for (const b of f.bays ?? []) {
      rectBox(b, base, 0.02, mat('#BFC4CC'), false);
      const cx = X((b.x0 + b.x1) / 2), cz = Z((b.y0 + b.y1) / 2);
      car(cx, base, cz, '#D9DCE1');
    }
    if (f.key === 'basement' && f.use) {
      const div = document.createElement('div');
      div.className = 'mk-room-tag';
      div.textContent = f.use;
      const tag = new CSS2DObject(div);
      tag.position.set(X((r.x0 + r.x1) / 2), 2.2, Z(r.y0 + 1.2));
      root.add(tag);
    }
    const wallM = mat('#F7F3EC'), capM = mat('#9A938A');
    for (const w of f.walls) {
      const t = w.outer ? 0.26 : 0.14, h = 1.25;
      const rr = w.axis === 'h' ? {x0: w.a, x1: w.b, y0: w.c - t / 2, y1: w.c + t / 2} : {x0: w.c - t / 2, x1: w.c + t / 2, y0: w.a, y1: w.b};
      rectBox(rr, base, h, wallM);
      rectBox(rr, base + h, 0.02, capM, false);
    }
    const cx = X((r.x0 + r.x1) / 2), cz = Z((r.y0 + r.y1) / 2);
    const span = Math.max(r.x1 - r.x0, r.y1 - r.y0);
    aim(new THREE.Vector3(cx + span * 0.45, span * 1.15, cz - span * 0.85), new THREE.Vector3(cx, 0, cz));
    sunAt(PW, PD);

    function stairs(s: Rect, z: number) {
      const m = mat('#D7CFC0'), w = (s.x1 - s.x0) / 2 - 0.05, n = 8, run = (s.y1 - s.y0 - 1.0) / n;
      for (let i = 0; i < n; i++) {
        rectBox({x0: s.x0, x1: s.x0 + w, y0: s.y0 + i * run, y1: s.y0 + (i + 1) * run}, z, 0.15 * (i + 1), m);
        rectBox({x0: s.x1 - w, x1: s.x1, y0: s.y0 + i * run, y1: s.y0 + (i + 1) * run}, z, 0.15 * (n - i), m);
      }
      rectBox({x0: s.x0, x1: s.x1, y0: s.y1 - 1.0, y1: s.y1}, z, 0.15 * n, m);
    }

    function furnish(room: Room, z: number) {
      const w = room.x1 - room.x0, d = room.y1 - room.y0, cx = (room.x0 + room.x1) / 2, cy = (room.y0 + room.y1) / 2;
      const p = (x0: number, x1: number, y0: number, y1: number, h: number, color: string, zz = z) =>
        rectBox({x0: Math.max(room.x0 + 0.15, x0), x1: Math.min(room.x1 - 0.15, x1), y0: Math.max(room.y0 + 0.15, y0), y1: Math.min(room.y1 - 0.15, y1)}, zz, h, mat(color));
      const m = 0.25;
      switch (room.furniture) {
        case 'majlis': {
          const c = '#A24B37', cs = 0.75;
          p(room.x0 + m, room.x1 - m, room.y1 - m - cs, room.y1 - m, 0.42, c);
          p(room.x0 + m, room.x0 + m + cs, room.y0 + 1.2, room.y1 - m, 0.42, c);
          p(room.x1 - m - cs, room.x1 - m, room.y0 + 1.2, room.y1 - m, 0.42, c);
          p(cx - w * 0.25, cx + w * 0.25, cy - d * 0.2, cy + d * 0.2, 0.02, '#6E3328');
          break;
        }
        case 'dining': {
          const L = Math.max(1.6, Math.max(w, d) * 0.6);
          if (w >= d) p(cx - L / 2, cx + L / 2, cy - 0.5, cy + 0.5, 0.75, '#8A5A35');
          else p(cx - 0.5, cx + 0.5, cy - L / 2, cy + L / 2, 0.75, '#8A5A35');
          break;
        }
        case 'living': {
          p(room.x0 + m, room.x1 - m, room.y1 - m - 0.9, room.y1 - m, 0.7, '#5D6B7E');
          p(room.x0 + m, room.x0 + m + 0.9, cy - d * 0.15, room.y1 - m, 0.7, '#5D6B7E');
          p(cx - 1.0, cx + 1.0, room.y0 + m, room.y0 + m + 0.45, 0.55, '#3A3A3A');
          p(cx - w * 0.22, cx + w * 0.22, cy - d * 0.15, cy + d * 0.15, 0.02, '#C8B08C');
          break;
        }
        case 'kitchen': {
          p(room.x0 + m, room.x1 - m, room.y1 - m - 0.65, room.y1 - m, 0.9, '#E9E4DA');
          p(room.x0 + m, room.x0 + m + 0.65, room.y0 + m, room.y1 - m, 0.9, '#E9E4DA');
          if (w > 3.6 && d > 3.6) p(cx - 0.9, cx + 0.9, cy - 0.45, cy + 0.45, 0.9, '#7E8FA6');
          break;
        }
        case 'wc': case 'bath': {
          p(room.x0 + m, room.x0 + m + 0.45, room.y1 - m - 0.7, room.y1 - m, 0.42, '#FFFFFF');
          p(room.x1 - m - 0.55, room.x1 - m, room.y1 - m - 0.45, room.y1 - m, 0.85, '#F4F4F4');
          if (room.furniture === 'bath' && w > 1.8 && d > 1.8) p(room.x0 + m, room.x0 + m + 0.9, room.y0 + m, room.y0 + m + 0.9, 0.08, '#CFE3EE');
          break;
        }
        case 'bed': case 'master': case 'single': {
          const bw = room.furniture === 'master' ? 1.8 : room.furniture === 'bed' ? 1.5 : 1.0;
          const bl = 2.0;
          p(cx - bw / 2, cx + bw / 2, room.y1 - m - bl, room.y1 - m, 0.5, '#F2EEE6');
          p(cx - bw / 2, cx + bw / 2, room.y1 - m - 0.15, room.y1 - m, 1.0, '#8A5A35');
          p(room.x0 + m, room.x0 + m + 0.6, room.y0 + m, room.y0 + m + Math.min(2.4, d * 0.5), 2.0, '#CBB79A');
          break;
        }
        case 'laundry': {
          p(room.x0 + m, room.x0 + m + 0.6, room.y1 - m - 0.6, room.y1 - m, 0.85, '#FFFFFF');
          p(room.x0 + m + 0.7, room.x0 + m + 1.3, room.y1 - m - 0.6, room.y1 - m, 0.85, '#FFFFFF');
          break;
        }
        case 'storage': {
          p(room.x0 + m, room.x1 - m, room.y1 - m - 0.45, room.y1 - m, 1.8, '#B8A78C');
          break;
        }
      }
    }
  }

  function aim(raw: THREE.Vector3, target: THREE.Vector3) {
    lastAim = {raw, target};
    const pos = fit(raw, target);
    anim = {from: camera.position.clone().lengthSq() ? camera.position.clone() : pos.clone(), to: pos,
            tFrom: controls.target.clone(), tTo: target, start: performance.now()};
  }
  function sunAt(PW: number, PD: number) {
    const s = Math.max(PW, PD);
    sun.position.set(-s * 0.9, s * 1.6, -s * 1.1);
    sun.target.position.set(0, 0, 0);
    const cam = sun.shadow.camera as THREE.OrthographicCamera;
    cam.left = -s * 1.2; cam.right = s * 1.2; cam.top = s * 1.2; cam.bottom = -s * 1.2;
    cam.near = 1; cam.far = s * 5;
    cam.updateProjectionMatrix();
  }

  return {
    show,
    highlight(spaceId) {
      for (const m of pickables) {
        const room = m.userData.room as Room;
        (m.material as THREE.MeshStandardMaterial).emissive = new THREE.Color(spaceId && room.space === spaceId ? '#F2C94C' : '#000000');
        (m.material as THREE.MeshStandardMaterial).emissiveIntensity = spaceId && room.space === spaceId ? 0.45 : 0;
      }
    },
    snapshot: () => renderer.domElement.toDataURL('image/png'),
    dispose() {
      disposed = true;
      ro.disconnect();
      clear();
      controls.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      labels.domElement.remove();
    },
  };
}
