import * as THREE from 'three';

export interface OrbitalStationRig {
  group: THREE.Group;
  ringGroup: THREE.Group;
  dispose: () => void;
}

export function createOrbitalResearchStation(): OrbitalStationRig {
  const group = new THREE.Group();
  const ringGroup = new THREE.Group();
  group.add(ringGroup);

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

  const ceramicWhiteMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.52,
      metalness: 0.25,
    }),
  );

  const trussDarkMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x333a47,
      roughness: 0.36,
      metalness: 0.78,
    }),
  );

  const solarGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xb4843a,
      roughness: 0.22,
      metalness: 0.85,
    }),
  );

  const windowGlowMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xfef3c7,
    }),
  );

  const beaconMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
    }),
  );

  // 1. Primary rotating habitat torus ring
  const mainRingGeo = trackGeo(new THREE.TorusGeometry(2.3, 0.24, 12, 42));
  const mainRing = new THREE.Mesh(mainRingGeo, ceramicWhiteMat);
  ringGroup.add(mainRing);

  // 2. Inner lit observation deck ring band
  const windowBandGeo = trackGeo(new THREE.TorusGeometry(2.08, 0.045, 8, 36));
  const windowBand = new THREE.Mesh(windowBandGeo, windowGlowMat);
  ringGroup.add(windowBand);

  // 3. Four structural graphite docking spokes connecting ring to central hub
  const spokeGeo = trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 4.4, 8));
  for (let i = 0; i < 2; i++) {
    const spoke = new THREE.Mesh(spokeGeo, trussDarkMat);
    spoke.rotation.z = (i * Math.PI) / 2;
    ringGroup.add(spoke);
  }

  // 4. Non-rotating central docking spire & research core
  const hubGeo = trackGeo(new THREE.CylinderGeometry(0.45, 0.52, 2.2, 14));
  hubGeo.rotateX(Math.PI / 2);
  const hub = new THREE.Mesh(hubGeo, ceramicWhiteMat);
  group.add(hub);

  const dockingCollarGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 0.9, 12));
  dockingCollarGeo.rotateX(Math.PI / 2);
  const collar = new THREE.Mesh(dockingCollarGeo, trussDarkMat);
  collar.position.z = 1.45;
  group.add(collar);

  // 5. Dual golden photovoltaic radiator wing arrays on aft spire
  const panelGeo = trackGeo(new THREE.BoxGeometry(2.8, 0.05, 0.85));
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(panelGeo, solarGoldMat);
    panel.position.set(side * 1.9, 0, -1.25);
    group.add(panel);
  }

  // 6. Crisp navigation beacons on hub tips
  const beaconGeo = trackGeo(new THREE.SphereGeometry(0.1, 8, 8));
  const frontBeacon = new THREE.Mesh(beaconGeo, beaconMat);
  frontBeacon.position.z = 1.98;
  group.add(frontBeacon);

  const dispose = () => {
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
  };

  return { group, ringGroup, dispose };
}
