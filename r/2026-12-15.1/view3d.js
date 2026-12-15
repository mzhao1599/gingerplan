// The spinning 3D house (three.js from a pinned CDN build, see the import map in index.html).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DOUGH = 0xc68646, ROOF = 0x6e3518, ICING = 0xfffaf0, DOOR = 0x5a2e12, WINDOW = 0x3b2a20;

export function createView(canvas, { auto = true, still = false, snow: showSnow = true } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: still, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 2000);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.autoRotate = auto; controls.autoRotateSpeed = 1.6; controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.49;
  let spin = 0, touched = false;
  canvas.addEventListener('pointerdown', () => { touched = true; controls.autoRotate = false; });
  scene.add(new THREE.HemisphereLight(0xfff4e6, 0x8a6f5a, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(-30, 60, 40); scene.add(sun);
  const group = new THREE.Group(); scene.add(group);
  // materials are made once and shared; each rebuild disposes only its own geometry
  const MAT = new Map(), mat = c => MAT.get(c) || MAT.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, side: THREE.DoubleSide, flatShading: true })).get(c);
  const icing = new THREE.MeshStandardMaterial({ color: ICING, roughness: 0.6 }), outline = new THREE.LineBasicMaterial({ color: ICING });
  const candy = [0xd6223a, 0x2f8f3a, 0xffffff, 0xf2b705].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35 }));
  const snowMat = new THREE.MeshStandardMaterial({ color: 0xfbfdff, roughness: 1 });

  function resize() {
    const w = canvas.clientWidth || 300, h = canvas.clientHeight || 240;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);
  resize();

  function show(house) {
    const old = new Set(group.children.map(c => c.geometry)); group.clear(); for (const g of old) g?.dispose();
    if (!house) return;
    const xs = house.footprint[0].map(p => p[0]), ys = house.footprint[0].map(p => p[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const V = ([x, y, z]) => new THREE.Vector3(x - cx, z, -(y - cy)); // plan (x, y), height z  ->  three.js y up
    const poly = (pts3, flat, color) => { // a flat piece: triangulate in its own plane
      const tri = THREE.ShapeUtils.triangulateShape(flat.map(([u, v]) => new THREE.Vector2(u, v)), []);
      const g = new THREE.BufferGeometry().setFromPoints(pts3.map(V));
      g.setIndex(tri.flat()); g.computeVertexNormals();
      group.add(new THREE.Mesh(g, mat(color)));
    };
    const H = house.wallCm, size = Math.max(house.widthCm, house.depthCm);
    for (const w of house.walls) poly([[...w.a, 0], [...w.b, 0], [...w.b, H], [...w.a, H]], [[0, 0], [w.len, 0], [w.len, H], [0, H]], DOUGH);
    house.roofs.forEach((r, i) => poly(house.roof3d[i], r.flat, ROOF));
    // icing: a tube along every joint and a dot at every corner
    const r = Math.max(0.12, size * 0.007);
    const dot = new THREE.SphereGeometry(r * 1.25, 10, 8);
    for (const [a, b] of house.icing) {
      const A = V(a), B = V(b), L = A.distanceTo(B);
      if (L < 1e-6) continue;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 8, 1), icing);
      m.position.copy(A).add(B).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
      group.add(m);
      for (const P of [A, B]) { const d = new THREE.Mesh(dot, icing); d.position.copy(P); group.add(d); }
    }
    // a door on the longest outside wall, iced windows on the other long outside walls (decoration: pipe them on)
    const outside = house.walls.filter(w => w.ring === 0), door = outside.reduce((a, b) => (b.len > a.len ? b : a));
    for (const w of outside) {
      const dx = (w.b[0] - w.a[0]) / w.len, dy = (w.b[1] - w.a[1]) / w.len, off = r * 0.9;
      const at = (s, z) => V([w.a[0] + dx * s + dy * off, w.a[1] + dy * s - dx * off, z]);
      const rect = (s0, s1, z0, z1, color) => {
        const g = new THREE.BufferGeometry().setFromPoints([at(s0, z0), at(s1, z0), at(s1, z1), at(s0, z1)]); g.setIndex([0, 1, 2, 0, 2, 3]);
        group.add(new THREE.Mesh(g, mat(color)));
        const line = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([at(s0, z0), at(s1, z0), at(s1, z1), at(s0, z1)]), outline);
        group.add(line);
      };
      const unit = Math.min(H * 0.32, size * 0.08);
      if (w === door) rect(w.len / 2 - unit * 0.55, w.len / 2 + unit * 0.55, 0, Math.min(H * 0.72, unit * 2), DOOR);
      else if (w.len > unit * 2.2) rect(w.len / 2 - unit * 0.5, w.len / 2 + unit * 0.5, H * 0.45, H * 0.45 + unit, WINDOW);
    }
    // gumdrops along the eaves (decoration)
    const drop = new THREE.SphereGeometry(r * 1.9, 12, 10);
    let n = 0;
    for (const w of house.walls) {
      const count = Math.floor(w.len / (size * 0.09));
      for (let i = 1; i < count; i++) {
        const s = i / count, m = new THREE.Mesh(drop, candy[n++ % candy.length]);
        m.position.copy(V([w.a[0] + (w.b[0] - w.a[0]) * s, w.a[1] + (w.b[1] - w.a[1]) * s, H])); group.add(m);
      }
    }
    // snow
    const snow = new THREE.Mesh(new THREE.CircleGeometry(size * 1.1, 64), snowMat);
    snow.rotation.x = -Math.PI / 2; snow.position.y = -0.05; if (showSnow) group.add(snow);
    const peak = house.peakCm, d = size * 1.75 + peak;
    // high and from the front (plan y = 0 side), so a letter reads the right way round before the slow turn starts
    camera.position.set(d * 0.13, d * 0.92 + peak * 0.3, d * 0.95);
    controls.target.set(0, peak * 0.2, d * 0.04); controls.update();
    controls.autoRotate = false; clearTimeout(spin); if (auto && !touched) spin = setTimeout(() => { controls.autoRotate = !touched; }, 4000);
  }

  const loop = () => { controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop); };
  if (!still) loop();
  return { show, render: () => { controls.update(); renderer.render(scene, camera); }, camera, controls };
}
