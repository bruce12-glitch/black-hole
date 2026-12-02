import * as THREE from 'three';
import type { RcsThrusterState } from '../sim/physics';

export interface SpacecraftRig {
  group: THREE.Group;
  updateThrusters: (rcs: RcsThrusterState, elapsedTime: number) => void;
  dispose: () => void;
}

export function createSpacecraft(
  hullMap: THREE.CanvasTexture,
  hullBump: THREE.CanvasTexture,
): SpacecraftRig {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Materials with clear roughness/metalness contrast (>= 0.25 delta between adjacent surfaces)
  const hullWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb6becb,
      map: hullMap,
      bumpMap: hullBump,
      bumpScale: 0.045,
      roughness: 0.68,
      metalness: 0.16,
    }),
  );

  const graphiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x22262f,
      roughness: 0.38,
      metalness: 0.72,
    }),
  );

  const titaniumMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x565e6b,
      roughness: 0.32,
      metalness: 0.82,
    }),
  );

  const canopyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x121824,
      emissive: 0x101826,
      emissiveIntensity: 0.18,
      roughness: 0.12,
      metalness: 0.82,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    }),
  );

  const amberStripMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0xb45309,
      emissiveIntensity: 0.65,
      roughness: 0.35,
      metalness: 0.4,
    }),
  );

  // 1. Primary forward fuselage (beveled extruded delta-arrow cross-section oriented along -Z forward)
  const fuselageShape = new THREE.Shape();
  fuselageShape.moveTo(0, 2.35);
  fuselageShape.lineTo(0.74, 0.35);
  fuselageShape.lineTo(0.92, -1.65);
  fuselageShape.lineTo(0.45, -2.05);
  fuselageShape.lineTo(-0.45, -2.05);
  fuselageShape.lineTo(-0.92, -1.65);
  fuselageShape.lineTo(-0.74, 0.35);
  fuselageShape.closePath();

  const fuselageGeo = trackGeo(
    new THREE.ExtrudeGeometry(fuselageShape, {
      depth: 0.48,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.14,
      bevelSegments: 2,
    }),
  );
  fuselageGeo.rotateX(-Math.PI / 2);
  fuselageGeo.translate(0, -0.24, 0);
  const fuselage = new THREE.Mesh(fuselageGeo, hullWhiteMat);
  group.add(fuselage);

  // 2. Graphite dorsal spine & sensor housing
  const spineGeo = trackGeo(new THREE.BoxGeometry(0.56, 0.34, 3.1));
  const spine = new THREE.Mesh(spineGeo, graphiteMat);
  spine.position.set(0, 0.32, 0.25);
  group.add(spine);

  // 3. Recessed sleek cockpit canopy
  const canopyGeo = trackGeo(new THREE.SphereGeometry(0.54, 18, 12));
  canopyGeo.scale(0.88, 0.56, 1.95);
  const canopy = new THREE.Mesh(canopyGeo, canopyMat);
  canopy.position.set(0, 0.34, -0.82);
  group.add(canopy);

  // 4. Swept weathered white & graphite wing nacelles (port & starboard)
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0.45);
  wingShape.lineTo(2.05, -0.65);
  wingShape.lineTo(2.2, -1.35);
  wingShape.lineTo(0.5, -1.35);
  wingShape.lineTo(0, -0.95);
  wingShape.closePath();

  const wingGeo = trackGeo(
    new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.12,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.05,
      bevelSegments: 1,
    }),
  );
  wingGeo.rotateX(-Math.PI / 2);

  const stbdWing = new THREE.Mesh(wingGeo, hullWhiteMat);
  stbdWing.position.set(0.72, -0.05, 0.55);
  group.add(stbdWing);

  const portWing = new THREE.Mesh(wingGeo, hullWhiteMat);
  portWing.scale.x = -1;
  portWing.position.set(-0.72, -0.05, 0.55);
  group.add(portWing);

  // 5. Graphite wingtip RCS thruster pods & angled vertical stabilizers
  const podGeo = trackGeo(new THREE.BoxGeometry(0.28, 0.26, 1.15));
  const finGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.65, 0.92));

  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(podGeo, graphiteMat);
    pod.position.set(side * 2.82, -0.02, 1.48);
    group.add(pod);

    const fin = new THREE.Mesh(finGeo, graphiteMat);
    fin.position.set(side * 1.15, 0.42, 1.38);
    fin.rotation.z = side * -0.34;
    group.add(fin);

    // Subtle amber navigation accent strips
    const stripGeo = trackGeo(new THREE.BoxGeometry(0.06, 0.06, 0.42));
    const strip = new THREE.Mesh(stripGeo, amberStripMat);
    strip.position.set(side * 2.95, 0.02, 1.35);
    group.add(strip);

    // Dark graphite radiator slat stripes across upper wing surface
    const wingStripeGeo = trackGeo(new THREE.BoxGeometry(1.15, 0.04, 0.22));
    const wingStripe = new THREE.Mesh(wingStripeGeo, graphiteMat);
    wingStripe.position.set(side * 1.65, 0.14, 1.32);
    wingStripe.rotation.y = side * -0.18;
    group.add(wingStripe);
  }

  // 5b. Recessed dark graphite aft engine bulkhead framing the twin ion bells
  const bulkheadGeo = trackGeo(new THREE.BoxGeometry(1.36, 0.56, 0.36));
  const bulkhead = new THREE.Mesh(bulkheadGeo, graphiteMat);
  bulkhead.position.set(0, 0.0, 1.94);
  group.add(bulkhead);

  // 6. Forward deep-space sensor mast & graphite chin intake
  const mastGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.07, 0.95, 8));
  mastGeo.rotateX(Math.PI / 2);
  const mast = new THREE.Mesh(mastGeo, titaniumMat);
  mast.position.set(0, -0.04, -2.62);
  group.add(mast);

  // 7. Twin main ion engine bells (LatheGeometry) + incandescent plasma cores
  const bellPoints = [
    new THREE.Vector2(0.18, 0),
    new THREE.Vector2(0.29, 0.12),
    new THREE.Vector2(0.36, 0.42),
    new THREE.Vector2(0.32, 0.62),
  ];
  const bellGeo = trackGeo(new THREE.LatheGeometry(bellPoints, 16));
  bellGeo.rotateX(-Math.PI / 2);

  const mainFlameGeo = trackGeo(new THREE.ConeGeometry(0.26, 2.3, 14, 1, true));
  mainFlameGeo.rotateX(Math.PI / 2);
  mainFlameGeo.translate(0, 0, 1.15);

  const mainFlameMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const coreGlowGeo = trackGeo(new THREE.CircleGeometry(0.24, 14));
  const coreGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const mainFlames: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const bell = new THREE.Mesh(bellGeo, titaniumMat);
    bell.position.set(side * 0.46, 0.0, 2.02);
    group.add(bell);

    const core = new THREE.Mesh(coreGlowGeo, coreGlowMat);
    core.position.set(side * 0.46, 0.0, 2.38);
    group.add(core);

    const flame = new THREE.Mesh(mainFlameGeo, mainFlameMat);
    flame.position.set(side * 0.46, 0.0, 2.36);
    group.add(flame);
    mainFlames.push(flame);
  }

  // 8. Dynamic blue-white RCS maneuvering thruster plumes
  const rcsGeo = trackGeo(new THREE.ConeGeometry(0.085, 0.95, 8, 1, true));
  rcsGeo.translate(0, 0.475, 0);

  const makeRcsPlume = (
    pos: [number, number, number],
    rot: [number, number, number],
  ): { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial } => {
    const mat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xbae6fd,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const mesh = new THREE.Mesh(rcsGeo, mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    group.add(mesh);
    return { mesh, mat };
  };

  // Nose lateral & retro thrusters + wingtip aft lateral + dorsal/ventral pitch/roll thrusters
  const rcsPlumes = {
    portFwd: makeRcsPlume([-0.74, 0.02, -1.22], [0, 0, Math.PI / 2]),
    stbdFwd: makeRcsPlume([0.74, 0.02, -1.22], [0, 0, -Math.PI / 2]),
    portAft: makeRcsPlume([-2.92, 0.0, 1.55], [0, 0, Math.PI / 2]),
    stbdAft: makeRcsPlume([2.92, 0.0, 1.55], [0, 0, -Math.PI / 2]),
    dorsalPort: makeRcsPlume([-2.72, 0.16, 1.35], [0, 0, 0]),
    dorsalStbd: makeRcsPlume([2.72, 0.16, 1.35], [0, 0, 0]),
    ventralPort: makeRcsPlume([-2.72, -0.18, 1.35], [Math.PI, 0, 0]),
    ventralStbd: makeRcsPlume([2.72, -0.18, 1.35], [Math.PI, 0, 0]),
  };

  const updateThrusters = (rcs: RcsThrusterState, elapsedTime: number) => {
    const flicker = 0.88 + 0.12 * Math.sin(elapsedTime * 52.0);
    const throttle = Math.max(0.16, rcs.mainThrottle);
    const boostScale = 1 + rcs.boostFlame * 0.95;

    for (const flame of mainFlames) {
      flame.scale.set(
        0.75 + throttle * 0.32,
        0.75 + throttle * 0.32,
        (0.32 + throttle * 1.15) * boostScale * flicker,
      );
    }
    mainFlameMat.opacity = Math.min(0.72, 0.24 + throttle * 0.32 + rcs.boostFlame * 0.2);
    mainFlameMat.color.setHex(rcs.boostFlame > 0.5 ? 0xbae6fd : 0x5ec2f7);
    coreGlowMat.opacity = Math.min(0.76, 0.36 + throttle * 0.32);

    const applyPlume = (
      plume: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial },
      strength: number,
    ) => {
      const active = strength > 0.05;
      plume.mesh.visible = active;
      if (!active) return;
      const pulse = 0.84 + 0.16 * Math.sin(elapsedTime * 68.0 + plume.mesh.position.x * 5);
      plume.mat.opacity = Math.min(0.92, strength * 0.85 * pulse);
      plume.mesh.scale.set(0.7 + strength * 0.45, (0.45 + strength * 1.05) * pulse, 0.7 + strength * 0.45);
    };

    applyPlume(rcsPlumes.portFwd, rcs.portFwd);
    applyPlume(rcsPlumes.stbdFwd, rcs.stbdFwd);
    applyPlume(rcsPlumes.portAft, rcs.portAft);
    applyPlume(rcsPlumes.stbdAft, rcs.stbdAft);
    applyPlume(rcsPlumes.dorsalPort, rcs.dorsal);
    applyPlume(rcsPlumes.dorsalStbd, rcs.dorsal);
    applyPlume(rcsPlumes.ventralPort, rcs.ventral);
    applyPlume(rcsPlumes.ventralStbd, rcs.ventral);
  };

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return { group, updateThrusters, dispose };
}
