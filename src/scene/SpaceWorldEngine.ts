import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  ASTEROID_BELT_INNER,
  ASTEROID_BELT_OUTER,
  BLACK_HOLE_ACCRETION_INNER,
  BLACK_HOLE_ACCRETION_OUTER,
  BLACK_HOLE_EVENT_HORIZON_RADIUS,
  BLACK_HOLE_POS,
  CELESTIAL_BODIES,
  WAYPOINTS,
} from '../sim/solarSystemConfig';
import {
  computeAllBodyPositions,
  computeGravityField,
  computeSafeSpawnTransform,
  stepShipPhysics,
  type FlightInput,
  type GravitySample,
  type ShipPhysicsState,
} from '../sim/physics';
import {
  createCanyonWorldTextures,
  createCrateredMoonTextures,
  createDeepSpaceSkyTexture,
  createGasGiantRingTexture,
  createGasGiantTextures,
  createMagmaTextures,
  createOceanWorldTextures,
  createShipHullTextures,
  createStarSpriteTexture,
} from './textures';
import {
  createAccretionDiskMaterial,
  createAtmosphereRimMaterial,
  createBlackHoleLensingHaloMaterial,
  createRelativisticStreamMaterial,
  createStarCoronaMaterial,
  createStarPhotosphereMaterial,
} from './shaders';
import { createSpacecraft, type SpacecraftRig } from './spacecraft';
import { createOrbitalResearchStation, type OrbitalStationRig } from './orbitalStation';
import { SpaceAudioEngine } from './audio';

export type EngineMode = 'title' | 'playing' | 'paused' | 'genie';

export interface TelemetrySnapshot {
  speed: number;
  boostEnergy: number;
  gravityG: number;
  nearestBodyId: string;
  nearestBodyName: string;
  nearestBodyDistance: number;
  blackHoleDistance: number;
  tidalPull: number;
  redShift: number;
  insideGasGiantRings: boolean;
  flightAssist: boolean;
  warpRecoveryActive: boolean;
  starHeat: number;
}

export interface SpaceWorldEngineCallbacks {
  onTelemetry: (telemetry: TelemetrySnapshot) => void;
  onWebGlError?: (message: string) => void;
}

// Pre-allocated scratch math helpers (Zero GC inside render loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3();
const _camGoal = new THREE.Vector3();
const _lookGoal = new THREE.Vector3();
const _quatDelta = new THREE.Quaternion();
const _eulerDelta = new THREE.Euler(0, 0, 0, 'YXZ');
const _mat4 = new THREE.Matrix4();
const _dummyObj = new THREE.Object3D();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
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

export class SpaceWorldEngine {
  private container: HTMLElement;
  private callbacks: SpaceWorldEngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private audio = new SpaceAudioEngine();

  private mode: EngineMode = 'title';
  private elapsedSimTime = 12; // Start at pleasing planetary alignment
  private lastWallMs = 0;
  private frameId = 0;
  private destroyed = false;
  private contextLost = false;
  private telemetryTimer = 0;

  // Ship & input state
  private shipRig!: SpacecraftRig;
  private shipState!: ShipPhysicsState;
  private shipQuat = new THREE.Quaternion();
  private keys = new Set<string>();
  private pointerSteerX = 0;
  private pointerSteerY = 0;
  private pointerActive = false;
  private warpFlashTimer = 0;

  // Dynamic scene references
  private bodyGroups = new Map<string, THREE.Object3D>();
  private bodyMeshes = new Map<string, THREE.Object3D>();
  private cloudLayer: THREE.Mesh | null = null;
  private dustLayer: THREE.Mesh | null = null;
  private stationRig: OrbitalStationRig | null = null;
  private starPhotosphereMat!: THREE.ShaderMaterial;
  private starCoronaMesh!: THREE.Mesh;
  private starCoronaMat!: THREE.ShaderMaterial;
  private starSpriteTex!: THREE.CanvasTexture;
  private accretionMat!: THREE.ShaderMaterial;
  private lensingHaloMesh!: THREE.Mesh;
  private lensingHaloMat!: THREE.ShaderMaterial;
  private gasStreamMesh!: THREE.Mesh;
  private gasStreamMat!: THREE.ShaderMaterial;

  // Instanced asteroid & ring boulders
  private ringBouldersMesh!: THREE.InstancedMesh;
  private ringBoulderMeta: Array<{
    angle: number;
    radius: number;
    yOffset: number;
    speed: number;
    scale: number;
    rx: number;
    ry: number;
    rz: number;
  }> = [];

  private asteroidBeltMesh!: THREE.InstancedMesh;
  private asteroidMeta: Array<{
    angle: number;
    radius: number;
    yOffset: number;
    speed: number;
    scale: number;
    rx: number;
    ry: number;
    rz: number;
  }> = [];

  // Pooled particles (ring dust trail + black hole / boost warp streaks)
  private dustPoolCount = 140;
  private dustPositions!: Float32Array;
  private dustLife!: Float32Array;
  private dustCursor = 0;
  private dustPoints!: THREE.Points;

  private streakCount = 180;
  private streakPositions!: Float32Array;
  private streakLines!: THREE.LineSegments;
  private streakMat!: THREE.LineBasicMaterial;

  // Disposables
  private disposables: Array<{ dispose: () => void }> = [];
  private resizeObserver: ResizeObserver;

  constructor(container: HTMLElement, callbacks: SpaceWorldEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.78;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.dataset.testid = 'space-canvas';
    container.appendChild(canvas);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x030408);

    this.camera = new THREE.PerspectiveCamera(58, width / height, 0.25, 4200);

    // Subtle PBR environment reflection intensity so dark space lighting dominates
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.26;
    this.disposables.push(envTex);
    pmrem.dispose();

    // Post-processing bloom on hardware GPUs (restrained threshold so only hot plasma blooms)
    if (!this.isSoftwareGl) {
      this.composer = new EffectComposer(this.renderer);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.32,
        0.4,
        0.88,
      );
      this.composer.addPass(this.bloomPass);
    }

    this.buildLighting();
    this.buildDeepSpaceBackdrop();
    this.buildSolarSystem();
    this.buildBlackHole();
    this.buildAsteroidBelt();
    this.buildSpacecraftAndParticles();
    this.resetShipToSafeSpawn(true);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Event bindings
    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastWallMs = performance.now();
    this.tick();
  }

  private track<T extends { dispose: () => void }>(item: T): T {
    this.disposables.push(item);
    return item;
  }

  private buildLighting(): void {
    // 1. Central Starlight: calibrated cool white-gold PointLight illuminating sunward faces
    const starLight = new THREE.PointLight(0xf2f6ff, 1.65, 1450, 0.55);
    starLight.position.set(0, 0, 0);
    this.scene.add(starLight);

    // Subtle directional sunward fill for crisp hull & planetary terminator definition
    const starRimDir = new THREE.DirectionalLight(0xe4eeff, 0.52);
    starRimDir.position.set(-140, 65, 110);
    this.scene.add(starRimDir);

    // 2. Supermassive Black Hole Accretion Rim Light: restrained warm golden-amber highlight
    const blackHoleRimLight = new THREE.DirectionalLight(0xff9f38, 0.92);
    blackHoleRimLight.position.set(BLACK_HOLE_POS.x, BLACK_HOLE_POS.y + 35, BLACK_HOLE_POS.z);
    this.scene.add(blackHoleRimLight);

    // 3. Low ambient hemisphere fill preserving deep space shadows
    const hemi = new THREE.HemisphereLight(0x5b7296, 0x26170b, 0.14);
    this.scene.add(hemi);
  }

  private buildDeepSpaceBackdrop(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const skyTex = this.track(createDeepSpaceSkyTexture(maxAniso));
    const skyGeo = this.track(new THREE.SphereGeometry(2800, 32, 20));
    const skyMat = this.track(
      new THREE.MeshBasicMaterial({
        map: skyTex,
        side: THREE.BackSide,
        depthWrite: false,
      }),
    );
    const skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(skyDome);

    // Crisp parallax star clusters in 3D space
    const starCount = 2400;
    const positions = new Float32Array(starCount * 3);
    const colors = new Float32Array(starCount * 3);
    const c = new THREE.Color();

    for (let i = 0; i < starCount; i++) {
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 1150 + Math.random() * 1300;

      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const tint = Math.random();
      if (tint > 0.78) c.setHex(0xffddb0);
      else if (tint < 0.28) c.setHex(0xc8e0ff);
      else c.setHex(0xf3f6ff);

      const lum = 0.55 + Math.random() * 0.45;
      colors[i * 3] = c.r * lum;
      colors[i * 3 + 1] = c.g * lum;
      colors[i * 3 + 2] = c.b * lum;
    }

    this.starSpriteTex = this.track(createStarSpriteTexture());
    const starGeo = this.track(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const starMat = this.track(
      new THREE.PointsMaterial({
        size: 7.2,
        map: this.starSpriteTex,
        alphaTest: 0.02,
        vertexColors: true,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
        depthWrite: false,
      }),
    );
    this.scene.add(new THREE.Points(starGeo, starMat));
  }

  private buildSolarSystem(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const orbitLineMat = this.track(
      new THREE.LineBasicMaterial({
        color: 0x9cb8dc,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
      }),
    );

    const bhVec = new THREE.Vector3(BLACK_HOLE_POS.x, BLACK_HOLE_POS.y, BLACK_HOLE_POS.z);

    for (const body of CELESTIAL_BODIES) {
      if (body.kind === 'black_hole') continue;

      const group = new THREE.Group();
      this.scene.add(group);
      this.bodyGroups.set(body.id, group);

      // Translucent orbital guide arc for every primary solar-orbiting planet
      if (!body.parentId && body.orbitRadius > 0) {
        const pts: THREE.Vector3[] = [];
        const segs = 128;
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          pts.push(
            new THREE.Vector3(
              Math.cos(a) * body.orbitRadius,
              Math.sin(a + body.initialAngle) * body.orbitRadius * body.orbitInclination,
              Math.sin(a) * body.orbitRadius,
            ),
          );
        }
        const arcGeo = this.track(new THREE.BufferGeometry().setFromPoints(pts));
        const arcLoop = new THREE.LineLoop(arcGeo, orbitLineMat);
        this.scene.add(arcLoop);
      }

      if (body.kind === 'star') {
        const geo = this.track(new THREE.SphereGeometry(body.radius, 40, 28));
        this.starPhotosphereMat = this.track(createStarPhotosphereMaterial());
        const starMesh = new THREE.Mesh(geo, this.starPhotosphereMat);
        group.add(starMesh);
        this.bodyMeshes.set(body.id, starMesh);

        // Soft volumetric camera-facing solar corona billboard (no hard outer sphere edge)
        const coronaSize = body.radius * 4.35;
        const coronaGeo = this.track(new THREE.PlaneGeometry(coronaSize, coronaSize));
        this.starCoronaMat = this.track(createStarCoronaMaterial());
        this.starCoronaMesh = new THREE.Mesh(coronaGeo, this.starCoronaMat);
        group.add(this.starCoronaMesh);
      } else if (body.kind === 'magma') {
        const tex = createMagmaTextures(maxAniso);
        this.track(tex.map);
        if (tex.bumpMap) this.track(tex.bumpMap);
        if (tex.emissiveMap) this.track(tex.emissiveMap);

        const geo = this.track(new THREE.SphereGeometry(body.radius, 36, 24));
        const mat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xd8d8d8,
            map: tex.map,
            bumpMap: tex.bumpMap,
            bumpScale: 0.25,
            emissive: 0xff5a1a,
            emissiveMap: tex.emissiveMap,
            emissiveIntensity: 0.95,
            roughness: 0.88,
            metalness: 0.1,
          }),
        );
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
        this.bodyMeshes.set(body.id, mesh);

        // Scorched volcanic ember rim
        const atmoGeo = this.track(new THREE.SphereGeometry(body.radius * 1.07, 28, 20));
        const atmoMat = this.track(createAtmosphereRimMaterial(0xff9944, 0xe8641c, 0.32));
        atmoMat.uniforms.uBhPos.value.copy(bhVec);
        group.add(new THREE.Mesh(atmoGeo, atmoMat));
      } else if (body.kind === 'ocean') {
        const tex = createOceanWorldTextures(maxAniso);
        this.track(tex.map);
        if (tex.bumpMap) this.track(tex.bumpMap);
        if (tex.cloudsMap) this.track(tex.cloudsMap);

        const geo = this.track(new THREE.SphereGeometry(body.radius, 40, 28));
        const mat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xd8e0ea,
            map: tex.map,
            bumpMap: tex.bumpMap,
            bumpScale: 0.18,
            roughness: 0.56,
            metalness: 0.08,
          }),
        );
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
        this.bodyMeshes.set(body.id, mesh);

        // Swirling independent cloud deck
        const cloudGeo = this.track(new THREE.SphereGeometry(body.radius * 1.022, 36, 24));
        const cloudMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xd8e0ea,
            map: tex.cloudsMap,
            transparent: true,
            opacity: 0.78,
            roughness: 0.9,
            metalness: 0.0,
            depthWrite: false,
          }),
        );
        this.cloudLayer = new THREE.Mesh(cloudGeo, cloudMat);
        group.add(this.cloudLayer);

        // Dual-source atmospheric rim (cool azure starlight + golden-amber black hole rim)
        const atmoGeo = this.track(new THREE.SphereGeometry(body.radius * 1.08, 32, 24));
        const atmoMat = this.track(createAtmosphereRimMaterial(0x6bb8f5, 0xf09a3a, 0.42));
        atmoMat.uniforms.uBhPos.value.copy(bhVec);
        group.add(new THREE.Mesh(atmoGeo, atmoMat));
      } else if (body.kind === 'moon') {
        const tex = createCrateredMoonTextures(maxAniso);
        this.track(tex.map);
        if (tex.bumpMap) this.track(tex.bumpMap);

        const geo = this.track(new THREE.SphereGeometry(body.radius, 24, 18));
        const mat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: tex.map,
            bumpMap: tex.bumpMap,
            bumpScale: 0.22,
            roughness: 0.9,
            metalness: 0.06,
          }),
        );
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
        this.bodyMeshes.set(body.id, mesh);
      } else if (body.kind === 'station') {
        const station = createOrbitalResearchStation();
        this.stationRig = station;
        this.disposables.push(station);
        group.add(station.group);
        this.bodyMeshes.set(body.id, station.group);
      } else if (body.kind === 'canyon') {
        const tex = createCanyonWorldTextures(maxAniso);
        this.track(tex.map);
        if (tex.bumpMap) this.track(tex.bumpMap);
        if (tex.cloudsMap) this.track(tex.cloudsMap);

        const geo = this.track(new THREE.SphereGeometry(body.radius, 36, 24));
        const mat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: tex.map,
            bumpMap: tex.bumpMap,
            bumpScale: 0.28,
            roughness: 0.86,
            metalness: 0.08,
          }),
        );
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
        this.bodyMeshes.set(body.id, mesh);

        // Thin amber dust storm veil
        const dustGeo = this.track(new THREE.SphereGeometry(body.radius * 1.03, 32, 20));
        const dustMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xffffff,
            map: tex.cloudsMap,
            transparent: true,
            opacity: 0.65,
            roughness: 0.9,
            depthWrite: false,
          }),
        );
        this.dustLayer = new THREE.Mesh(dustGeo, dustMat);
        group.add(this.dustLayer);

        const atmoGeo = this.track(new THREE.SphereGeometry(body.radius * 1.07, 28, 20));
        const atmoMat = this.track(createAtmosphereRimMaterial(0xe09255, 0xe89438, 0.32));
        atmoMat.uniforms.uBhPos.value.copy(bhVec);
        group.add(new THREE.Mesh(atmoGeo, atmoMat));
      } else if (body.kind === 'gas_giant') {
        const tex = createGasGiantTextures(maxAniso);
        this.track(tex.map);

        const geo = this.track(new THREE.SphereGeometry(body.radius, 44, 30));
        const mat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xd8d2c6,
            map: tex.map,
            roughness: 0.78,
            metalness: 0.04,
          }),
        );
        const mesh = new THREE.Mesh(geo, mat);
        group.add(mesh);
        this.bodyMeshes.set(body.id, mesh);

        const atmoGeo = this.track(new THREE.SphereGeometry(body.radius * 1.055, 32, 24));
        const atmoMat = this.track(createAtmosphereRimMaterial(0xdecba8, 0xe89232, 0.34));
        atmoMat.uniforms.uBhPos.value.copy(bhVec);
        group.add(new THREE.Mesh(atmoGeo, atmoMat));

        // Dense shimmering ice-and-rock planetary rings (radial UVs mapped cleanly)
        const innerR = body.ringInnerRadius ?? 34;
        const outerR = body.ringOuterRadius ?? 68;
        const ringTex = this.track(createGasGiantRingTexture(maxAniso));
        const ringGeo = this.track(new THREE.RingGeometry(innerR, outerR, 96, 1));
        // Remap UVs so U = radial 0..1 from inner to outer edge
        const posAttr = ringGeo.attributes.position;
        const uvAttr = ringGeo.attributes.uv;
        for (let i = 0; i < posAttr.count; i++) {
          const x = posAttr.getX(i);
          const y = posAttr.getY(i);
          const r = Math.sqrt(x * x + y * y);
          const u = (r - innerR) / (outerR - innerR);
          uvAttr.setXY(i, u, 0.5);
        }
        ringGeo.rotateX(-Math.PI / 2);

        const ringMat = this.track(
          new THREE.MeshStandardMaterial({
            color: 0xc8c2b6,
            map: ringTex,
            transparent: true,
            opacity: 0.78,
            roughness: 0.68,
            metalness: 0.1,
            side: THREE.DoubleSide,
            depthWrite: false,
          }),
        );
        const ringMesh = new THREE.Mesh(ringGeo, ringMat);
        ringMesh.rotation.z = 0.12;
        group.add(ringMesh);

        // 320 instanced tumbling ice-and-rock ring boulders for flying directly through
        this.buildGasGiantRingBoulders(group, innerR, outerR);
      }
    }
  }

  private buildGasGiantRingBoulders(
    parentGroup: THREE.Group,
    innerR: number,
    outerR: number,
  ): void {
    const count = 320;
    const rockGeo = this.track(new THREE.DodecahedronGeometry(0.68, 0));
    const rockMat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xd0d4dc,
        roughness: 0.78,
        metalness: 0.18,
      }),
    );

    const mesh = new THREE.InstancedMesh(rockGeo, rockMat, count);
    mesh.frustumCulled = false;
    const tintColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.15;
      let t = Math.random();
      // Keep Cassini division slightly sparser
      if (t > 0.57 && t < 0.635) t = (t + 0.18) % 1;
      const radius = innerR + 1.5 + t * (outerR - innerR - 3);
      const yOffset = (Math.random() - 0.5) * 3.8;
      const scale = 0.45 + Math.pow(Math.random(), 1.8) * 1.45;
      const speed = 0.04 + (1 - t) * 0.08;

      this.ringBoulderMeta.push({
        angle,
        radius,
        yOffset,
        speed,
        scale,
        rx: Math.random() * Math.PI,
        ry: Math.random() * Math.PI,
        rz: Math.random() * Math.PI,
      });

      // Vary between muted sunlit ice chunks and dark dusty iron-ochre rock
      const isIce = Math.random() > 0.42;
      if (isIce) {
        tintColor.setHSL(0.56 + Math.random() * 0.05, 0.22, 0.52 + Math.random() * 0.16);
      } else {
        tintColor.setHSL(0.08 + Math.random() * 0.04, 0.22, 0.34 + Math.random() * 0.14);
      }
      mesh.setColorAt(i, tintColor);
    }

    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    parentGroup.add(mesh);
    this.ringBouldersMesh = mesh;
  }

  private buildBlackHole(): void {
    const bhGroup = new THREE.Group();
    bhGroup.position.set(BLACK_HOLE_POS.x, BLACK_HOLE_POS.y, BLACK_HOLE_POS.z);
    this.scene.add(bhGroup);
    this.bodyGroups.set('gargantua', bhGroup);

    // 1. Pitch-black spherical event horizon core
    const horizonGeo = this.track(
      new THREE.SphereGeometry(BLACK_HOLE_EVENT_HORIZON_RADIUS, 48, 32),
    );
    const horizonMat = this.track(
      new THREE.MeshBasicMaterial({
        color: 0x000000,
      }),
    );
    const horizonMesh = new THREE.Mesh(horizonGeo, horizonMat);
    bhGroup.add(horizonMesh);

    // 2. Blazing, turbulent rotating equatorial accretion disk
    const diskGeo = this.track(
      new THREE.RingGeometry(BLACK_HOLE_ACCRETION_INNER, BLACK_HOLE_ACCRETION_OUTER, 128, 8),
    );
    this.accretionMat = this.track(createAccretionDiskMaterial());
    const diskMesh = new THREE.Mesh(diskGeo, this.accretionMat);
    // Tilt slightly so the player sees dramatic perspective depth across the solar system
    diskMesh.rotation.x = Math.PI * 0.455;
    diskMesh.rotation.y = 0.18;
    bhGroup.add(diskMesh);

    // Secondary thinner hot inner plasma plane for volumetric richness
    const innerDiskMesh = new THREE.Mesh(diskGeo, this.accretionMat);
    innerDiskMesh.rotation.x = Math.PI * 0.455;
    innerDiskMesh.rotation.y = 0.18;
    innerDiskMesh.position.y = 3.5;
    innerDiskMesh.scale.set(0.92, 0.92, 1);
    bhGroup.add(innerDiskMesh);

    // 3. Camera-facing relativistic gravitational lensing halo arcing above & below shadow
    const haloSize = BLACK_HOLE_EVENT_HORIZON_RADIUS * 6.45;
    const haloGeo = this.track(new THREE.PlaneGeometry(haloSize, haloSize));
    this.lensingHaloMat = this.track(createBlackHoleLensingHaloMaterial());
    this.lensingHaloMesh = new THREE.Mesh(haloGeo, this.lensingHaloMat);
    bhGroup.add(this.lensingHaloMesh);

    // 4. Relativistic stream of gas spiraling off Boreas toward the outer accretion disk
    this.gasStreamMat = this.track(createRelativisticStreamMaterial());
    const initialCurve = this.buildGasStreamCurve(
      new THREE.Vector3(310, 0, -155),
      new THREE.Vector3(BLACK_HOLE_POS.x, BLACK_HOLE_POS.y, BLACK_HOLE_POS.z),
    );
    const streamGeo = this.track(new THREE.TubeGeometry(initialCurve, 44, 2.2, 8, false));
    this.gasStreamMesh = new THREE.Mesh(streamGeo, this.gasStreamMat);
    this.scene.add(this.gasStreamMesh);
  }

  private buildGasStreamCurve(
    fromPos: THREE.Vector3,
    bhPos: THREE.Vector3,
  ): THREE.CatmullRomCurve3 {
    const mid1 = fromPos.clone().lerp(bhPos, 0.34);
    mid1.y += 14;
    mid1.x += 18;
    const mid2 = fromPos.clone().lerp(bhPos, 0.68);
    mid2.y += 16;
    mid2.z += 58;
    // Anchor cleanly on the outer leading rim of the accretion disk so the stream
    // never crosses in front of the pitch-black event horizon shadow.
    const targetEdge = bhPos
      .clone()
      .add(new THREE.Vector3(-BLACK_HOLE_ACCRETION_INNER * 2.05, -6, 128));
    return new THREE.CatmullRomCurve3([fromPos, mid1, mid2, targetEdge]);
  }

  private buildAsteroidBelt(): void {
    const count = 220;
    const geo = this.track(new THREE.IcosahedronGeometry(1.15, 0));
    const mat = this.track(
      new THREE.MeshStandardMaterial({
        color: 0xc8ccd4,
        roughness: 0.84,
        metalness: 0.26,
      }),
    );

    const mesh = new THREE.InstancedMesh(geo, mat, count);
    mesh.frustumCulled = false;
    const tint = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const radius =
        ASTEROID_BELT_INNER +
        Math.random() * (ASTEROID_BELT_OUTER - ASTEROID_BELT_INNER);
      const yOffset = (Math.random() - 0.5) * 26;
      const scale = 0.65 + Math.pow(Math.random(), 1.6) * 2.4;
      const speed = 0.009 + Math.random() * 0.008;

      this.asteroidMeta.push({
        angle,
        radius,
        yOffset,
        speed,
        scale,
        rx: Math.random() * Math.PI,
        ry: Math.random() * Math.PI,
        rz: Math.random() * Math.PI,
      });

      const isIce = Math.random() > 0.62;
      if (isIce) {
        tint.setHSL(0.57, 0.18, 0.48 + Math.random() * 0.14);
      } else {
        tint.setHSL(0.08, 0.12, 0.24 + Math.random() * 0.16);
      }
      mesh.setColorAt(i, tint);
    }

    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    this.scene.add(mesh);
    this.asteroidBeltMesh = mesh;
  }

  private buildSpacecraftAndParticles(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const hullTex = createShipHullTextures(maxAniso);
    this.track(hullTex.map);
    this.track(hullTex.bumpMap);

    this.shipRig = createSpacecraft(hullTex.map, hullTex.bumpMap);
    this.disposables.push(this.shipRig);
    this.scene.add(this.shipRig.group);

    // Pooled ice-dust wake particles kicked up inside Boreas's rings
    this.dustPositions = new Float32Array(this.dustPoolCount * 3);
    this.dustLife = new Float32Array(this.dustPoolCount);
    for (let i = 0; i < this.dustPoolCount; i++) {
      this.dustPositions[i * 3 + 1] = -9999;
      this.dustLife[i] = 0;
    }
    const dustGeo = this.track(new THREE.BufferGeometry());
    dustGeo.setAttribute('position', new THREE.BufferAttribute(this.dustPositions, 3));
    const dustMat = this.track(
      new THREE.PointsMaterial({
        color: 0xdbeafe,
        size: 1.45,
        map: this.starSpriteTex,
        alphaTest: 0.02,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.dustPoints = new THREE.Points(dustGeo, dustMat);
    this.dustPoints.frustumCulled = false;
    this.scene.add(this.dustPoints);

    // Pooled radial stretched starlight / infalling debris streaks
    this.streakPositions = new Float32Array(this.streakCount * 6);
    const streakGeo = this.track(new THREE.BufferGeometry());
    streakGeo.setAttribute('position', new THREE.BufferAttribute(this.streakPositions, 3));
    this.streakMat = this.track(
      new THREE.LineBasicMaterial({
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.streakLines = new THREE.LineSegments(streakGeo, this.streakMat);
    this.streakLines.frustumCulled = false;
    this.scene.add(this.streakLines);
  }

  public resetShipToSafeSpawn(snapCamera = false): void {
    const spawn = computeSafeSpawnTransform(this.elapsedSimTime);
    this.shipState = {
      position: { ...spawn.position },
      velocity: { x: 0, y: 0, z: 0 },
      angularVelocity: { x: 0, y: 0, z: 0 },
      boostEnergy: 100,
      flightAssist: true,
      trauma: 0,
      warpCooldown: 1.5,
    };

    this.shipRig.group.position.set(spawn.position.x, spawn.position.y, spawn.position.z);
    _mat4.lookAt(
      this.shipRig.group.position,
      _v1.set(spawn.lookTarget.x, spawn.lookTarget.y, spawn.lookTarget.z),
      _v2.set(0, 1, 0),
    );
    this.shipQuat.setFromRotationMatrix(_mat4);
    this.shipRig.group.quaternion.copy(this.shipQuat);

    if (snapCamera) {
      this.snapChaseCamera();
    }
  }

  public jumpToWaypoint(waypointId: string): void {
    const wp = WAYPOINTS.find((w) => w.id === waypointId);
    if (!wp) return;

    const positions = computeAllBodyPositions(this.elapsedSimTime);
    const targetPos = positions[wp.bodyId];
    if (!targetPos) return;

    // Position ship cleanly facing the target body with dramatic black-hole backdrop
    const radialDir = new THREE.Vector3(targetPos.x, 0, targetPos.z);
    if (radialDir.lengthSq() < 1) {
      radialDir.set(-1, 0, 0.65);
    }
    radialDir.normalize();

    let shipX = targetPos.x - radialDir.x * wp.approachDistance;
    let shipY = targetPos.y + wp.approachElevation;
    let shipZ = targetPos.z - radialDir.z * wp.approachDistance;

    if (wp.id === 'gargantua') {
      // Approach along the sunlit rim so the entire accretion disk and lensed arcs fill view
      shipX = BLACK_HOLE_POS.x - wp.approachDistance * 0.82;
      shipY = BLACK_HOLE_POS.y + wp.approachElevation;
      shipZ = BLACK_HOLE_POS.z + wp.approachDistance * 0.56;
    }

    this.shipState.position = { x: shipX, y: shipY, z: shipZ };
    this.shipState.velocity = { x: 0, y: 0, z: 0 };
    this.shipState.angularVelocity = { x: 0, y: 0, z: 0 };
    this.shipState.warpCooldown = 1.2;

    this.shipRig.group.position.set(shipX, shipY, shipZ);
    _mat4.lookAt(
      this.shipRig.group.position,
      _v1.set(targetPos.x, targetPos.y, targetPos.z),
      _v2.set(0, 1, 0),
    );
    this.shipQuat.setFromRotationMatrix(_mat4);
    this.shipRig.group.quaternion.copy(this.shipQuat);
    this.snapChaseCamera();
    this.emitImmediateTelemetry(positions);
    this.audio.playWarpRecovery();
  }

  private emitImmediateTelemetry(
    bodyPositions: Record<string, { x: number; y: number; z: number }>,
  ): void {
    const gravity = computeGravityField(this.shipState.position, bodyPositions);
    const speed = Math.sqrt(
      this.shipState.velocity.x ** 2 +
        this.shipState.velocity.y ** 2 +
        this.shipState.velocity.z ** 2,
    );
    this.callbacks.onTelemetry({
      speed,
      boostEnergy: this.shipState.boostEnergy,
      gravityG: gravity.gravityG,
      nearestBodyId: gravity.nearestBodyId,
      nearestBodyName: gravity.nearestBodyName,
      nearestBodyDistance: gravity.nearestBodyDistance,
      blackHoleDistance: gravity.blackHoleDistance,
      tidalPull: gravity.tidalPull,
      redShift: gravity.redShift,
      insideGasGiantRings: gravity.insideGasGiantRings,
      flightAssist: this.shipState.flightAssist,
      warpRecoveryActive: this.warpFlashTimer > 0,
      starHeat: gravity.starHeat,
    });
  }

  public toggleFlightAssist(): boolean {
    this.shipState.flightAssist = !this.shipState.flightAssist;
    return this.shipState.flightAssist;
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  public unlockAudio(): void {
    this.audio.unlock();
  }

  public setMode(mode: EngineMode): void {
    const prev = this.mode;
    this.mode = mode;
    this.keys.clear();
    this.pointerActive = false;
    this.pointerSteerX = 0;
    this.pointerSteerY = 0;

    if (mode === 'playing' && prev === 'title') {
      this.snapChaseCamera();
    }
  }

  public captureSeedJpeg(): string | null {
    if (this.contextLost || this.destroyed) return null;
    try {
      // Render current frame right before reading pixels
      this.renderCurrentFrame();

      const outW = 640;
      const outH = 360;
      const offscreen = document.createElement('canvas');
      offscreen.width = outW;
      offscreen.height = outH;
      const ctx = offscreen.getContext('2d');
      if (!ctx) return null;

      ctx.drawImage(this.renderer.domElement, 0, 0, outW, outH);

      // Progressively compress JPEG so raw bytes stay under 44 KB for WebRTC DataChannel
      for (const q of [0.74, 0.62, 0.5, 0.38]) {
        const dataUrl = offscreen.toDataURL('image/jpeg', q);
        const base64 = dataUrl.replace(/^data:image\/jpeg;base64,/, '');
        const rawBytes = Math.floor((base64.length * 3) / 4);
        if (rawBytes < 44 * 1024) {
          return base64;
        }
      }
      return offscreen.toDataURL('image/jpeg', 0.3).replace(/^data:image\/jpeg;base64,/, '');
    } catch {
      return null;
    }
  }

  private snapChaseCamera(): void {
    _fwd.set(0, 0, -1).applyQuaternion(this.shipQuat);
    _up.set(0, 1, 0).applyQuaternion(this.shipQuat);
    this.camera.position
      .copy(this.shipRig.group.position)
      .addScaledVector(_fwd, -11.5)
      .addScaledVector(_up, 3.3);
    _lookGoal.copy(this.shipRig.group.position).addScaledVector(_fwd, 28);
    this.camera.lookAt(_lookGoal);
  }

  private readFlightInput(): FlightInput {
    const k = this.keys;
    const forward = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const yawKeys = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
    const pitchKeys = (k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0);
    const roll = (k.has('KeyQ') ? 1 : 0) - (k.has('KeyE') ? 1 : 0);
    const vertical = (k.has('KeyC') ? 1 : 0) - (k.has('KeyV') ? 1 : 0);
    const strafe = 0;

    const yaw = THREE.MathUtils.clamp(
      yawKeys + (this.pointerActive ? -this.pointerSteerX * 1.15 : 0),
      -1,
      1,
    );
    const pitch = THREE.MathUtils.clamp(
      pitchKeys + (this.pointerActive ? -this.pointerSteerY * 0.95 : 0),
      -1,
      1,
    );

    return {
      forward,
      strafe,
      vertical,
      yaw,
      pitch,
      roll,
      boost: k.has('ShiftLeft') || k.has('ShiftRight') || k.has('Space'),
      brake: k.has('KeyX'),
    };
  }

  private updateWorldBodies(dt: number, bodyPositions: Record<string, { x: number; y: number; z: number }>): void {
    for (const body of CELESTIAL_BODIES) {
      if (body.kind === 'black_hole') continue;
      const pos = bodyPositions[body.id];
      const group = this.bodyGroups.get(body.id);
      if (pos && group) {
        group.position.set(pos.x, pos.y, pos.z);
      }
      const mesh = this.bodyMeshes.get(body.id);
      if (mesh && body.kind !== 'station') {
        mesh.rotation.y += body.rotationSpeed * dt;
      }
    }

    if (this.cloudLayer) {
      this.cloudLayer.rotation.y += 0.27 * dt;
    }
    if (this.dustLayer) {
      this.dustLayer.rotation.y -= 0.24 * dt;
    }
    if (this.stationRig) {
      this.stationRig.ringGroup.rotation.z += 0.55 * dt;
      this.stationRig.group.lookAt(
        bodyPositions.pelagia?.x ?? 0,
        bodyPositions.pelagia?.y ?? 0,
        bodyPositions.pelagia?.z ?? 0,
      );
    }

    // Update animated custom shaders
    this.starPhotosphereMat.uniforms.uTime.value = this.elapsedSimTime;
    this.starCoronaMat.uniforms.uTime.value = this.elapsedSimTime;
    this.accretionMat.uniforms.uTime.value = this.elapsedSimTime;
    this.lensingHaloMat.uniforms.uTime.value = this.elapsedSimTime;
    this.gasStreamMat.uniforms.uTime.value = this.elapsedSimTime;

    // Orient solar corona & gravitational lensing halo billboards cleanly toward camera
    this.starCoronaMesh.lookAt(this.camera.position);
    this.lensingHaloMesh.lookAt(this.camera.position);

    // Update gas giant ring boulders
    for (let i = 0; i < this.ringBoulderMeta.length; i++) {
      const m = this.ringBoulderMeta[i];
      const a = m.angle + this.elapsedSimTime * m.speed;
      const x = Math.cos(a) * m.radius;
      const z = Math.sin(a) * m.radius;
      const y = m.yOffset + x * 0.12;
      _dummyObj.position.set(x, y, z);
      _dummyObj.rotation.set(
        m.rx + this.elapsedSimTime * 0.45,
        m.ry + this.elapsedSimTime * 0.3,
        m.rz,
      );
      _dummyObj.scale.setScalar(m.scale);
      _dummyObj.updateMatrix();
      this.ringBouldersMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.ringBouldersMesh.instanceMatrix.needsUpdate = true;

    // Update outer asteroid belt fragments
    for (let i = 0; i < this.asteroidMeta.length; i++) {
      const m = this.asteroidMeta[i];
      const a = m.angle + this.elapsedSimTime * m.speed;
      _dummyObj.position.set(Math.cos(a) * m.radius, m.yOffset, Math.sin(a) * m.radius);
      _dummyObj.rotation.set(
        m.rx + this.elapsedSimTime * 0.28,
        m.ry + this.elapsedSimTime * 0.22,
        m.rz,
      );
      _dummyObj.scale.setScalar(m.scale);
      _dummyObj.updateMatrix();
      this.asteroidBeltMesh.setMatrixAt(i, _dummyObj.matrix);
    }
    this.asteroidBeltMesh.instanceMatrix.needsUpdate = true;

    // Gently keep relativistic gas stream anchored to Boreas
    const boreasPos = bodyPositions.boreas;
    if (boreasPos && Math.floor(this.elapsedSimTime * 2) !== Math.floor((this.elapsedSimTime - dt) * 2)) {
      const nextCurve = this.buildGasStreamCurve(
        _v1.set(boreasPos.x, boreasPos.y, boreasPos.z).clone(),
        new THREE.Vector3(BLACK_HOLE_POS.x, BLACK_HOLE_POS.y, BLACK_HOLE_POS.z),
      );
      const oldGeo = this.gasStreamMesh.geometry;
      this.gasStreamMesh.geometry = new THREE.TubeGeometry(nextCurve, 36, 2.2, 7, false);
      oldGeo.dispose();
    }
  }

  private updateParticles(
    dt: number,
    gravity: GravitySample,
    speed: number,
    boosting: boolean,
  ): void {
    // 1. Ring dust trails kicked up behind the ship when flying inside Boreas's rings
    if (gravity.insideGasGiantRings && speed > 4) {
      const spawnCount = Math.min(4, Math.ceil(gravity.ringDensity * 3));
      for (let s = 0; s < spawnCount; s++) {
        const idx = this.dustCursor;
        this.dustCursor = (this.dustCursor + 1) % this.dustPoolCount;
        this.dustPositions[idx * 3] =
          this.shipRig.group.position.x + (Math.random() - 0.5) * 4.5;
        this.dustPositions[idx * 3 + 1] =
          this.shipRig.group.position.y + (Math.random() - 0.5) * 2.4;
        this.dustPositions[idx * 3 + 2] =
          this.shipRig.group.position.z + (Math.random() - 0.5) * 4.5;
        this.dustLife[idx] = 1.0;
      }
    }

    for (let i = 0; i < this.dustPoolCount; i++) {
      if (this.dustLife[i] > 0) {
        this.dustLife[i] -= dt * 0.72;
        if (this.dustLife[i] <= 0) {
          this.dustPositions[i * 3 + 1] = -9999;
        }
      }
    }
    this.dustPoints.geometry.attributes.position.needsUpdate = true;

    // 2. Stretched starlight streaks under high speed, boost, or black hole tidal pull
    const streakIntensity = THREE.MathUtils.clamp(
      (boosting ? 0.55 : 0) +
        Math.max(0, (speed - 36) / 110) * 0.45 +
        gravity.tidalPull * 0.78 +
        gravity.redShift * 0.65,
      0,
      1,
    );

    this.streakMat.opacity = streakIntensity * 0.68;
    if (gravity.redShift > 0.25) {
      this.streakMat.color.setHex(0xff8c52);
    } else if (gravity.tidalPull > 0.25) {
      this.streakMat.color.setHex(0xffd28a);
    } else {
      this.streakMat.color.setHex(0xdbeafe);
    }

    if (streakIntensity > 0.04) {
      _fwd.set(0, 0, -1).applyQuaternion(this.shipQuat);
      const streakLen = 1.8 + streakIntensity * 9.5;
      for (let i = 0; i < this.streakCount; i++) {
        const seed = i * 19.7 + Math.floor(this.elapsedSimTime * 14 + i) * 0.37;
        const angle = (seed * 1.618) % (Math.PI * 2);
        const rad = 4.5 + ((i * 7.3) % 24);
        const zOff = ((i * 13.1 + this.elapsedSimTime * (34 + speed * 0.7)) % 56) - 18;

        _right.set(1, 0, 0).applyQuaternion(this.shipQuat);
        _up.set(0, 1, 0).applyQuaternion(this.shipQuat);

        _v1
          .copy(this.shipRig.group.position)
          .addScaledVector(_fwd, zOff)
          .addScaledVector(_right, Math.cos(angle) * rad)
          .addScaledVector(_up, Math.sin(angle) * rad * 0.68);

        this.streakPositions[i * 6] = _v1.x;
        this.streakPositions[i * 6 + 1] = _v1.y;
        this.streakPositions[i * 6 + 2] = _v1.z;
        this.streakPositions[i * 6 + 3] = _v1.x - _fwd.x * streakLen;
        this.streakPositions[i * 6 + 4] = _v1.y - _fwd.y * streakLen;
        this.streakPositions[i * 6 + 5] = _v1.z - _fwd.z * streakLen;
      }
      this.streakLines.geometry.attributes.position.needsUpdate = true;
    }
  }

  private renderCurrentFrame(): void {
    if (this.contextLost) return;
    if (!this.isSoftwareGl && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.destroyed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.destroyed) return;

    const nowMs = performance.now();
    const rawDt = Math.max(0.001, (nowMs - this.lastWallMs) / 1000);
    this.lastWallMs = nowMs;
    const dt = Math.min(rawDt, 0.05);

    if (this.mode !== 'paused' && this.mode !== 'genie') {
      this.elapsedSimTime += dt;
    }

    const bodyPositions = computeAllBodyPositions(this.elapsedSimTime);
    if (this.mode !== 'paused' && this.mode !== 'genie') {
      this.updateWorldBodies(dt, bodyPositions);
    }

    if (this.mode === 'title') {
      // Live World Camera Tour: separates the luminous star (center), Pelagia + station
      // (lower center-right), weathered craft (foreground right), and colossal black hole
      // (upper right sky), leaving calm dark negative space on the left third for the title lockup.
      const tourAngle = this.elapsedSimTime * 0.055;
      const shipX = -152 + Math.cos(tourAngle) * 16;
      const shipY = 44 + Math.sin(tourAngle * 1.2) * 3.5;
      const shipZ = 158 + Math.sin(tourAngle) * 14;

      this.shipRig.group.position.set(shipX, shipY, shipZ);
      _lookGoal.set(
        BLACK_HOLE_POS.x * 0.52,
        BLACK_HOLE_POS.y * 0.65,
        BLACK_HOLE_POS.z * 0.36,
      );
      _mat4.lookAt(this.shipRig.group.position, _lookGoal, _v2.set(0, 1, 0));
      this.shipQuat.setFromRotationMatrix(_mat4);
      this.shipRig.group.quaternion.copy(this.shipQuat);

      this.shipRig.updateThrusters(
        {
          portFwd: 0,
          stbdFwd: 0,
          portAft: 0,
          stbdAft: 0,
          dorsal: 0,
          ventral: 0,
          mainThrottle: 0.45,
          boostFlame: 0,
          anyRcsActive: false,
        },
        this.elapsedSimTime,
      );

      _fwd.set(0, 0, -1).applyQuaternion(this.shipQuat);
      _right.set(1, 0, 0).applyQuaternion(this.shipQuat);
      _up.set(0, 1, 0).applyQuaternion(this.shipQuat);

      this.camera.position
        .copy(this.shipRig.group.position)
        .addScaledVector(_fwd, -14.5)
        .addScaledVector(_right, -5.8)
        .addScaledVector(_up, 4.2);
      _v3
        .copy(this.shipRig.group.position)
        .addScaledVector(_fwd, 52)
        .addScaledVector(_right, -12)
        .addScaledVector(_up, -2.5);
      this.camera.lookAt(_v3);
      this.camera.fov = 54;
      this.camera.updateProjectionMatrix();
    } else if (this.mode === 'playing') {
      const input = this.readFlightInput();
      const gravity = computeGravityField(this.shipState.position, bodyPositions);

      // Extract current local ship basis vectors
      _fwd.set(0, 0, -1).applyQuaternion(this.shipQuat);
      _right.set(1, 0, 0).applyQuaternion(this.shipQuat);
      _up.set(0, 1, 0).applyQuaternion(this.shipQuat);

      const step = stepShipPhysics(
        this.shipState,
        input,
        {
          forward: { x: _fwd.x, y: _fwd.y, z: _fwd.z },
          right: { x: _right.x, y: _right.y, z: _right.z },
          up: { x: _up.x, y: _up.y, z: _up.z },
        },
        gravity,
        dt,
      );
      this.shipState = step.nextState;

      // Apply local angular rotation quaternion smoothly
      _eulerDelta.set(
        this.shipState.angularVelocity.x * dt,
        this.shipState.angularVelocity.y * dt,
        this.shipState.angularVelocity.z * dt,
        'YXZ',
      );
      _quatDelta.setFromEuler(_eulerDelta);
      this.shipQuat.multiply(_quatDelta).normalize();

      // Emergency Warp Recovery if crossing black hole event horizon threshold
      if (gravity.eventHorizonBreach && this.shipState.warpCooldown <= 0) {
        this.warpFlashTimer = 1.6;
        this.audio.playWarpRecovery();
        this.resetShipToSafeSpawn(true);
      }

      if (this.warpFlashTimer > 0) {
        this.warpFlashTimer = Math.max(0, this.warpFlashTimer - dt);
      }

      this.shipRig.group.position.set(
        this.shipState.position.x,
        this.shipState.position.y,
        this.shipState.position.z,
      );
      this.shipRig.group.quaternion.copy(this.shipQuat);
      this.shipRig.updateThrusters(step.rcs, this.elapsedSimTime);

      // Intensify black hole accretion plasma glow subtly as the ship approaches
      const plasmaBoost = 0.76 + gravity.tidalPull * 0.42 + gravity.redShift * 0.52;
      this.accretionMat.uniforms.uIntensity.value = plasmaBoost;
      this.lensingHaloMat.uniforms.uIntensity.value = plasmaBoost;

      // Dynamic chase camera with smooth exponential damping, banking offset, and trauma shake
      _fwd.set(0, 0, -1).applyQuaternion(this.shipQuat);
      _right.set(1, 0, 0).applyQuaternion(this.shipQuat);
      _up.set(0, 1, 0).applyQuaternion(this.shipQuat);

      const followDist = 11.4 + step.rcs.boostFlame * 2.2 - gravity.tidalPull * 1.1;
      _camGoal
        .copy(this.shipRig.group.position)
        .addScaledVector(_fwd, -followDist)
        .addScaledVector(_up, 3.15)
        .addScaledVector(_right, -this.shipState.angularVelocity.y * 1.1);

      const posDamp = 1 - Math.exp(-7.5 * dt);
      this.camera.position.lerp(_camGoal, posDamp);

      // Cockpit vibration shake scaled by trauma^2
      if (this.shipState.trauma > 0.01) {
        const shake = this.shipState.trauma * this.shipState.trauma * 0.36;
        this.camera.position.x += (Math.random() - 0.5) * shake;
        this.camera.position.y += (Math.random() - 0.5) * shake;
        this.camera.position.z += (Math.random() - 0.5) * shake;
      }

      _lookGoal
        .copy(this.shipRig.group.position)
        .addScaledVector(_fwd, 28)
        .addScaledVector(_up, 1.1);
      this.camera.up.lerp(_up, 1 - Math.exp(-6.0 * dt)).normalize();
      this.camera.lookAt(_lookGoal);

      // Dynamic FOV widening on boost or black hole tidal stretch
      const targetFov =
        58 + step.rcs.boostFlame * 10 + gravity.tidalPull * 7 + gravity.redShift * 8;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.5, dt);
      this.camera.updateProjectionMatrix();

      // Update pooled particles & procedural sound
      this.updateParticles(dt, gravity, step.speed, step.rcs.boostFlame > 0.5);
      this.audio.update(step.rcs, gravity, dt, false);

      // Throttled HUD telemetry (~8 Hz to keep React reconciliation off the 60Hz loop)
      this.telemetryTimer += dt;
      if (this.telemetryTimer >= 0.12) {
        this.telemetryTimer = 0;
        this.callbacks.onTelemetry({
          speed: step.speed,
          boostEnergy: this.shipState.boostEnergy,
          gravityG: gravity.gravityG,
          nearestBodyId: gravity.nearestBodyId,
          nearestBodyName: gravity.nearestBodyName,
          nearestBodyDistance: gravity.nearestBodyDistance,
          blackHoleDistance: gravity.blackHoleDistance,
          tidalPull: gravity.tidalPull,
          redShift: gravity.redShift,
          insideGasGiantRings: gravity.insideGasGiantRings,
          flightAssist: this.shipState.flightAssist,
          warpRecoveryActive: this.warpFlashTimer > 0,
          starHeat: gravity.starHeat,
        });
      }
    } else {
      // Paused or Genie 4 mode: silence engine audio loops cleanly
      this.audio.update(
        {
          portFwd: 0,
          stbdFwd: 0,
          portAft: 0,
          stbdAft: 0,
          dorsal: 0,
          ventral: 0,
          mainThrottle: 0,
          boostFlame: 0,
          anyRcsActive: false,
        },
        computeGravityField(this.shipState.position, bodyPositions),
        dt,
        true,
      );
    }

    if (this.mode !== 'genie') {
      this.renderCurrentFrame();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private handleResize(): void {
    if (this.destroyed) return;
    const width = Math.max(this.container.clientWidth, 320);
    const height = Math.max(this.container.clientHeight, 240);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.mode !== 'playing') return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    this.audio.unlock();
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)
    ) {
      e.preventDefault();
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.pointerActive = false;
    this.pointerSteerX = 0;
    this.pointerSteerY = 0;
  };

  private onVisibilityChange = (): void => {
    if (document.hidden) {
      this.onBlur();
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (this.mode !== 'playing' || e.button !== 0) return;
    this.audio.unlock();
    this.pointerActive = true;
    this.updatePointerSteer(e);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.pointerActive || this.mode !== 'playing') return;
    this.updatePointerSteer(e);
  };

  private onPointerUp = (): void => {
    this.pointerActive = false;
    this.pointerSteerX = 0;
    this.pointerSteerY = 0;
  };

  private updatePointerSteer(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
    this.pointerSteerX = THREE.MathUtils.clamp(nx, -1, 1);
    this.pointerSteerY = THREE.MathUtils.clamp(ny, -1, 1);
  }

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.callbacks.onWebGlError?.('WebGL context lost. Attempting to restore graphics.');
  };

  private onContextRestored = (): void => {
    this.contextLost = false;
  };

  private bindEvents(): void {
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  public dispose(): void {
    this.destroyed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.audio.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.composer?.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
