import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { CLANS, terrainHeight } from "../core/catalog";
import type { World, Person } from "../core/model";

export class WorldView {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(43, 1, 0.4, 2400);
  readonly renderer: T.WebGLRenderer;
  readonly controls: OrbitControls;
  private terrain: T.Mesh;
  private sun: T.DirectionalLight;
  private ambient: T.HemisphereLight;
  private nodeMeshes: T.InstancedMesh[] = [];
  private nodeRefs: {
    id: string;
    index: number;
    kind: string;
    x: number;
    z: number;
    size: number;
  }[] = [];
  private parts: Record<string, T.InstancedMesh> = {};
  private buildingMeshes = new Map<string, T.Group>();
  private dummy = new T.Object3D();
  private target: T.Vector3 | null = null;
  private follow: string | null = null;
  private rain: T.Points;
  private clock = new T.Clock();
  private world: World | null = null;
  private animation = 0;
  private simulationSpeed = 1;
  private motionTime = 0;
  private visualPositions = new Map<string, T.Vector2>();
  private selectedId: string | null = null;
  private headings = new Map<string, number>();
  private select: (id: string) => void;
  private ray = new T.Raycaster();
  private pointer = new T.Vector2();
  private press = { x: 0, y: 0 };
  private events = new AbortController();
  private observer: ResizeObserver;
  private selectedRing: T.Mesh;
  private markers: HTMLDivElement[] = [];
  constructor(
    private host: HTMLElement,
    onSelect: (id: string) => void,
  ) {
    this.select = onSelect;
    this.renderer = new T.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    host.appendChild(this.renderer.domElement);
    this.scene.background = new T.Color("#b2cac5");
    this.scene.fog = new T.FogExp2("#b2cac5", 0.00095);
    this.ambient = new T.HemisphereLight("#e3f1db", "#596348", 2.5);
    this.scene.add(this.ambient);
    this.sun = new T.DirectionalLight("#fff1ce", 3.7);
    this.sun.position.set(-100, 300, -170);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.left = -220;
    this.sun.shadow.camera.right = 220;
    this.sun.shadow.camera.top = 220;
    this.sun.shadow.camera.bottom = -220;
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 900;
    this.sun.shadow.bias = -0.0004;
    this.scene.add(this.sun, this.sun.target);
    const geometry = new T.PlaneGeometry(1200, 1200, 160, 160);
    geometry.rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const color = new T.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        z = pos.getZ(i),
        h = terrainHeight(x, z);
      pos.setY(i, h);
      const river = Math.abs(z - Math.sin(x * 0.007) * 45);
      color.set(
        h < -3
          ? "#9b9c71"
          : river < 36
            ? "#b7ac7d"
            : h > 12
              ? "#81966a"
              : "#779467",
      );
      color.offsetHSL(0, 0, Math.sin(x * 0.08 + z * 0.06) * 0.018);
      color.toArray(colors, i * 3);
    }
    geometry.setAttribute("color", new T.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    this.terrain = new T.Mesh(
      geometry,
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 1,
        flatShading: true,
        side: T.DoubleSide,
      }),
    );
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
    const water = new T.Mesh(
      new T.PlaneGeometry(1200, 1200),
      new T.MeshStandardMaterial({
        color: "#659f9f",
        roughness: 0.26,
        metalness: 0.32,
        transparent: true,
        opacity: 0.86,
      }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.y = -5;
    this.scene.add(water);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.065;
    this.controls.minDistance = 8;
    this.controls.maxDistance = 1050;
    this.controls.maxPolarAngle = Math.PI * 0.95;
    this.controls.target.set(-215, 3, -200);
    this.camera.position.set(-65, 225, 40);
    this.controls.update();
    this.controls.addEventListener("start", () => {
      this.target = null;
      this.follow = null;
    });
    this.selectedRing = new T.Mesh(
      new T.RingGeometry(2.4, 2.8, 32),
      new T.MeshBasicMaterial({
        color: "#fff2bd",
        side: T.DoubleSide,
        depthTest: false,
      }),
    );
    this.selectedRing.rotation.x = -Math.PI / 2;
    this.selectedRing.visible = false;
    this.scene.add(this.selectedRing);
    const drops = new Float32Array(1800 * 3);
    for (let i = 0; i < drops.length; i++)
      drops[i] = (Math.random() - 0.5) * 400;
    const rg = new T.BufferGeometry();
    rg.setAttribute("position", new T.BufferAttribute(drops, 3));
    this.rain = new T.Points(
      rg,
      new T.PointsMaterial({
        color: "#d1e6eb",
        size: 0.6,
        transparent: true,
        opacity: 0.65,
      }),
    );
    this.rain.visible = false;
    this.scene.add(this.rain);
    const mat = (color: string) =>
      new T.MeshStandardMaterial({ color, roughness: 0.92, flatShading: true });
    const specs: [string, T.BufferGeometry, T.Material][] = [
      ["body", new T.CylinderGeometry(0.62, 0.77, 1.7, 6), mat("#ffffff")],
      ["head", new T.IcosahedronGeometry(0.5, 1), mat("#e4bb8c")],
      [
        "hair",
        new T.SphereGeometry(0.52, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.6),
        mat("#3d352e"),
      ],
      ["leftLeg", new T.BoxGeometry(0.43, 1.15, 0.5), mat("#3d4942")],
      ["rightLeg", new T.BoxGeometry(0.43, 1.15, 0.5), mat("#3d4942")],
      ["leftArm", new T.BoxGeometry(0.34, 1.3, 0.38), mat("#ffffff")],
      ["rightArm", new T.BoxGeometry(0.34, 1.3, 0.38), mat("#ffffff")],
      ["pack", new T.BoxGeometry(0.9, 0.85, 0.7), mat("#ae8e59")],
      ["crown", new T.ConeGeometry(0.65, 0.6, 5), mat("#efcd78")],
    ];
    for (const [key, g, m] of specs) {
      const mesh = new T.InstancedMesh(g, m, 100);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.parts[key] = mesh;
      this.scene.add(mesh);
    }
    host.addEventListener(
      "pointerdown",
      (e) => {
        this.press = { x: e.clientX, y: e.clientY };
      },
      { signal: this.events.signal },
    );
    host.addEventListener(
      "pointerup",
      (e) => {
        if (Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > 5)
          return;
        const rect = host.getBoundingClientRect();
        this.pointer.set(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          (-(e.clientY - rect.top) / rect.height) * 2 + 1,
        );
        this.ray.setFromCamera(this.pointer, this.camera);
        const hit = this.ray.intersectObject(this.parts.body)[0];
        if (hit?.instanceId !== undefined && this.world)
          this.select(this.world.people[hit.instanceId].id);
      },
      { signal: this.events.signal },
    );
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.animation = requestAnimationFrame(() => this.frame());
  }
  private resize() {
    const { width, height } = this.host.getBoundingClientRect();
    this.renderer.setSize(width, height);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }
  private initNodes(w: World) {
    const treeMat = new T.MeshStandardMaterial({
      color: "#ffffff",
      flatShading: true,
      roughness: 1,
    });
    const meshes = [
      new T.InstancedMesh(
        new T.CylinderGeometry(0.5, 0.85, 6, 5),
        new T.MeshStandardMaterial({ color: "#76634b" }),
        w.nodes.length,
      ),
      new T.InstancedMesh(
        new T.ConeGeometry(5, 13, 7),
        treeMat,
        w.nodes.length,
      ),
      new T.InstancedMesh(
        new T.ConeGeometry(3.8, 10, 7),
        treeMat.clone(),
        w.nodes.length,
      ),
      new T.InstancedMesh(
        new T.IcosahedronGeometry(3.8, 0),
        new T.MeshStandardMaterial({ color: "#9c9b88", flatShading: true }),
        w.nodes.length,
      ),
      new T.InstancedMesh(
        new T.IcosahedronGeometry(2.4, 1),
        new T.MeshStandardMaterial({ color: "#5d7c48", flatShading: true }),
        w.nodes.length,
      ),
      new T.InstancedMesh(
        new T.CylinderGeometry(4.5, 4.5, 0.25, 16),
        new T.MeshStandardMaterial({
          color: "#76acb1",
          metalness: 0.15,
          roughness: 0.3,
        }),
        w.nodes.length,
      ),
    ];
    this.nodeMeshes = meshes;
    for (const m of meshes) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.scene.add(m);
    }
    this.nodeRefs = w.nodes.map((n, index) => ({
      id: n.id,
      index,
      kind: n.kind,
      x: n.x,
      z: n.z,
      size: 0.75 + ((index * 137) % 100) / 160,
    }));
    w.nodes.forEach((n, i) => {
      const c = new T.Color(
        n.kind === "food"
          ? "#78974f"
          : i % 3 === 0
            ? "#3e674c"
            : i % 3 === 1
              ? "#5b7b50"
              : "#74865a",
      );
      meshes[1].setColorAt(i, c);
      meshes[2].setColorAt(i, c);
    });
    for (let c = 0; c < 4; c++) {
      const clan = CLANS[c],
        base = terrainHeight(clan.x, clan.z);
      const clearing = new T.Mesh(
        new T.CylinderGeometry(24, 24, 0.24, 40),
        new T.MeshStandardMaterial({ color: "#b2a17b", roughness: 1 }),
      );
      clearing.position.set(clan.x, base + 0.1, clan.z);
      clearing.receiveShadow = true;
      this.scene.add(clearing);
      const pole = new T.Mesh(
        new T.CylinderGeometry(0.35, 0.45, 13, 6),
        new T.MeshStandardMaterial({ color: "#62533f" }),
      );
      pole.position.set(clan.x, base + 6.5, clan.z);
      pole.castShadow = true;
      this.scene.add(pole);
      const flag = new T.Mesh(
        new T.BoxGeometry(7, 3.6, 0.16),
        new T.MeshStandardMaterial({ color: clan.color }),
      );
      flag.position.set(clan.x + 3.5, base + 11, clan.z);
      flag.castShadow = true;
      this.scene.add(flag);
      // Physical location of the central resource reserve.
      for (let k = 0; k < 3; k++) {
        const crate = new T.Mesh(
          new T.BoxGeometry(3, 2.5, 3),
          new T.MeshStandardMaterial({ color: "#9a7950", roughness: 1 }),
        );
        crate.position.set(clan.x - 7 + k * 3.2, base + 1.3, clan.z + 6);
        crate.castShadow = true;
        this.scene.add(crate);
      }
      const label = document.createElement("div");
      label.className = "world-label";
      label.innerHTML = `<i style="background:${clan.color}"></i>${clan.name}<small>PREMIER CAMPEMENT</small>`;
      this.host.appendChild(label);
      this.markers.push(label);
    }
  }
  private updateNodes(w: World) {
    w.nodes.forEach((n, i) => {
      const ref = this.nodeRefs[i],
        h = terrainHeight(n.x, n.z),
        s = n.quantity > 0 ? ref.size : 0;
      this.nodeMeshes.forEach((m, k) => {
        this.dummy.position.set(n.x, h, n.z);
        this.dummy.rotation.set(0, i * 2.39, 0);
        this.dummy.scale.setScalar(0);
        if (n.kind === "wood" && k < 3) {
          this.dummy.scale.setScalar(s);
          this.dummy.position.y = h + [3, 10, 16][k] * s;
        }
        if (n.kind === "stone" && k === 3) {
          this.dummy.scale.set(s * 1.3, s * 0.7, s);
          this.dummy.position.y = h + 1.3 * s;
        }
        if (n.kind === "food" && k === 4) {
          this.dummy.scale.set(s, s * 0.7, s);
          this.dummy.position.y = h + s;
        }
        if (n.kind === "water" && k === 5) {
          this.dummy.scale.setScalar(1);
          this.dummy.position.y = h + 0.2;
        }
        this.dummy.updateMatrix();
        m.setMatrixAt(i, this.dummy.matrix);
      });
    });
    for (const m of this.nodeMeshes) m.instanceMatrix.needsUpdate = true;
  }
  private makeHouse() {
    const g = new T.Group();
    const add = (
      geo: T.BufferGeometry,
      color: string,
      x: number,
      y: number,
      z: number,
    ) => {
      const m = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({ color, roughness: 1, flatShading: true }),
      );
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
      return m;
    };
    add(new T.BoxGeometry(14, 1, 12), "#969080", 0, 0.5, 0);
    add(new T.BoxGeometry(12, 7, 10), "#d4c6a4", 0, 4.4, 0);
    const roof = add(
      new T.CylinderGeometry(0, 10.4, 5, 4),
      "#645f49",
      0,
      10.2,
      0,
    );
    roof.rotation.y = Math.PI / 4;
    roof.scale.z = 0.84;
    add(new T.BoxGeometry(2.5, 4, 0.2), "#695442", 0, 3, -5.1);
    add(new T.BoxGeometry(2, 2, 0.25), "#788e82", -3.5, 5, -5.15);
    add(new T.BoxGeometry(2, 2, 0.25), "#788e82", 3.5, 5, -5.15);
    return g;
  }
  update(w: World) {
    this.world = w;
    if (!this.nodeMeshes.length) this.initNodes(w);
    this.updateNodes(w);
    for (const [id, group] of this.buildingMeshes)
      if (!w.buildings.some((b) => b.id === id)) {
        this.scene.remove(group);
        group.traverse((o) => {
          if (o instanceof T.Mesh) {
            o.geometry.dispose();
            (o.material as T.Material).dispose();
          }
        });
        this.buildingMeshes.delete(id);
      }
    for (const b of w.buildings) {
      let group = this.buildingMeshes.get(b.id);
      if (!group) {
        group = this.makeHouse();
        this.scene.add(group);
        this.buildingMeshes.set(b.id, group);
      }
      group.position.set(b.x, terrainHeight(b.x, b.z), b.z);
      group.children.forEach((m, i) => {
        m.visible = i === 0 || b.progress > Math.min(0.95, i * 0.14);
      });
    }
  }
  private drawPeople(w: World, t: number, dt: number) {
    w.people.forEach((source, i) => {
      let position = this.visualPositions.get(source.id);
      if (!position) {
        position = new T.Vector2(source.x, source.z);
        this.visualPositions.set(source.id, position);
      }
      const dx = source.x - position.x,
        dz = source.z - position.y;
      if (Math.hypot(dx, dz) > 0.04)
        this.headings.set(source.id, Math.atan2(dx, dz));
      position.lerp(new T.Vector2(source.x, source.z), 1 - Math.exp(-dt * 14));
      const p = { ...source, x: position.x, z: position.y };
      const working = ["work", "build"].includes(p.phase),
        moving = ["travel", "return", "deliver", "supply"].includes(p.phase),
        phase = t * (moving ? 9 : 3) + i,
        walk = moving ? Math.sin(phase) * 0.6 : 0;
      const y = terrainHeight(p.x, p.z),
        yaw = this.headings.get(p.id) ?? i;
      const bag = w.inventories.find((v) => v.id === p.id);
      const carrying = bag && Object.values(bag.stock).some((v) => v > 0);
      const parts: [string, number, number, number, number, boolean][] = [
        ["body", 0, 2, 0, 0, true],
        ["head", 0, 3.45, 0, 0, true],
        ["hair", 0, 3.55, 0, 0, true],
        ["leftLeg", -0.3, 0.6, 0, walk, true],
        ["rightLeg", 0.3, 0.6, 0, -walk, true],
        [
          "leftArm",
          -0.9,
          2.1,
          0,
          working ? Math.sin(phase * 2) * 1.1 : -walk,
          true,
        ],
        [
          "rightArm",
          0.9,
          2.1,
          0,
          working ? -Math.sin(phase * 2) * 1.1 : walk,
          true,
        ],
        ["pack", 0, 2, -0.75, 0, !!carrying],
        ["crown", 0, 4.1, 0, 0, p.leader],
      ];
      for (const [key, x, h, z, rotation, visible] of parts) {
        this.dummy.position.set(
          p.x + Math.cos(yaw) * x + Math.sin(yaw) * z,
          y + h + (moving ? Math.abs(Math.sin(phase)) * 0.13 : 0),
          p.z - Math.sin(yaw) * x + Math.cos(yaw) * z,
        );
        this.dummy.rotation.set(rotation, yaw, 0);
        this.dummy.scale.setScalar(
          p.alive && visible ? (p.leader ? 1.13 : 1) : 0,
        );
        this.dummy.updateMatrix();
        this.parts[key].setMatrixAt(i, this.dummy.matrix);
        if (key === "body" || key.includes("Arm"))
          this.parts[key].setColorAt(
            i,
            new T.Color(CLANS[p.clan].color).multiplyScalar(
              0.8 + (i % 5) * 0.065,
            ),
          );
      }
    });
    for (const m of Object.values(this.parts)) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }
  private frame() {
    this.animation = requestAnimationFrame(() => this.frame());
    const dt = Math.min(this.clock.getDelta(), 0.1),
      t = this.clock.elapsedTime;
    const w = this.world;
    if (w) {
      this.motionTime += dt * this.simulationSpeed;
      this.drawPeople(w, this.motionTime, dt);
      if (this.selectedId) {
        const p = w.people.find((p) => p.id === this.selectedId);
        if (p)
          this.selectedRing.position.set(
            p.x,
            terrainHeight(p.x, p.z) + 0.2,
            p.z,
          );
      }
      if (this.follow) {
        const p = w.people.find((p) => p.id === this.follow);
        if (p) this.target = new T.Vector3(p.x, terrainHeight(p.x, p.z), p.z);
      }
      if (this.target) {
        const delta = this.target
          .clone()
          .sub(this.controls.target)
          .multiplyScalar(1 - Math.exp(-dt * 3));
        this.controls.target.add(delta);
        this.camera.position.add(delta);
        if (delta.length() < 0.02 && !this.follow) this.target = null;
      }
      const daylight = Math.max(0.12, Math.sin(((w.hour - 6) / 12) * Math.PI));
      const gloomy =
        w.weather === "storm" ? 0.48 : w.weather === "rain" ? 0.76 : 1;
      this.sun.intensity = 3.7 * daylight * gloomy;
      this.ambient.intensity = (0.6 + daylight * 1.9) * gloomy;
      const bg = new T.Color("#192b38").lerp(
        new T.Color("#b2cac5"),
        daylight * gloomy,
      );
      this.scene.background = bg;
      (this.scene.fog as T.FogExp2).color.copy(bg);
      this.sun.position.set(
        this.controls.target.x - 140,
        this.controls.target.y + 300,
        this.controls.target.z - 170,
      );
      this.sun.target.position.copy(this.controls.target);
      this.rain.visible =
        w.weather === "rain" || w.weather === "storm" || w.weather === "snow";
      if (this.rain.visible) {
        this.rain.position.copy(this.controls.target);
        const a = this.rain.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) {
          a.setY(i, a.getY(i) - dt * (w.weather === "snow" ? 5 : 70));
          if (a.getY(i) < 0) a.setY(i, 180);
        }
        a.needsUpdate = true;
      }
      this.markers.forEach((el, c) => {
        const clan = CLANS[c],
          v = new T.Vector3(
            clan.x,
            terrainHeight(clan.x, clan.z) + 21,
            clan.z,
          ).project(this.camera);
        el.style.display =
          v.z > 1 || v.x < -1 || v.x > 1 || v.y < -1 || v.y > 1
            ? "none"
            : "block";
        el.style.left = `${(v.x * 0.5 + 0.5) * this.host.clientWidth}px`;
        el.style.top = `${(-v.y * 0.5 + 0.5) * this.host.clientHeight}px`;
      });
    }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }
  goClan(c: number) {
    this.follow = null;
    this.target = new T.Vector3(
      CLANS[c].x,
      terrainHeight(CLANS[c].x, CLANS[c].z),
      CLANS[c].z,
    );
  }
  goOverview() {
    this.follow = null;
    this.target = null;
    this.controls.target.set(0, 0, 0);
    this.camera.position.set(750, 780, 900);
  }
  followPerson(p: Person) {
    this.selectedId = p.id;
    this.follow = p.id;
    this.target = new T.Vector3(p.x, terrainHeight(p.x, p.z), p.z);
    const direction = this.camera.position
      .clone()
      .sub(this.controls.target)
      .normalize()
      .multiplyScalar(37);
    this.camera.position.copy(this.controls.target).add(direction);
    this.selectedRing.visible = true;
    this.selectedRing.position.set(p.x, terrainHeight(p.x, p.z) + 0.2, p.z);
  }
  setSpeed(speed: number) {
    this.simulationSpeed = speed;
  }
  selectPerson(p: Person) {
    this.selectedId = p.id;
    this.selectedRing.visible = true;
    this.selectedRing.position.set(p.x, terrainHeight(p.x, p.z) + 0.2, p.z);
  }
  setCutaway(enabled: boolean) {
    (this.terrain.material as T.MeshStandardMaterial).wireframe = enabled;
  }
  dispose() {
    cancelAnimationFrame(this.animation);
    this.observer.disconnect();
    this.events.abort();
    this.sun.shadow.dispose();
    this.controls.dispose();
    this.scene.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.Points) {
        o.geometry.dispose();
        const materials = Array.isArray(o.material) ? o.material : [o.material];
        materials.forEach((m) => m.dispose());
      }
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
