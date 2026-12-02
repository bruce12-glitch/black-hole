export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type BodyKind =
  | 'star'
  | 'magma'
  | 'ocean'
  | 'moon'
  | 'station'
  | 'canyon'
  | 'gas_giant'
  | 'black_hole';

export interface CelestialBodyDef {
  id: string;
  name: string;
  subtitle: string;
  kind: BodyKind;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number;
  initialAngle: number;
  orbitInclination: number;
  rotationSpeed: number;
  gravityMu: number;
  parentId?: string;
  ringInnerRadius?: number;
  ringOuterRadius?: number;
  /** Fixed world position for non-orbiting anchors (star & black hole) */
  fixedPosition?: Vec3;
}

export interface WaypointDef {
  id: string;
  label: string;
  bodyId: string;
  /** Offset from target body along radial/up direction in world units */
  approachDistance: number;
  approachElevation: number;
  lookTowardBlackHole?: boolean;
}

export const BLACK_HOLE_POS: Vec3 = { x: 640, y: 42, z: -480 };
export const BLACK_HOLE_EVENT_HORIZON_RADIUS = 72;
export const BLACK_HOLE_ACCRETION_INNER = 92;
export const BLACK_HOLE_ACCRETION_OUTER = 275;
export const BLACK_HOLE_TIDAL_OUTER_RADIUS = 470;
export const BLACK_HOLE_WARP_TRIGGER_RADIUS = 112;

export const ASTEROID_BELT_INNER = 250;
export const ASTEROID_BELT_OUTER = 315;

export const CELESTIAL_BODIES: CelestialBodyDef[] = [
  {
    id: 'solis',
    name: 'Solis-IV',
    subtitle: 'Yellow-White Main Star',
    kind: 'star',
    radius: 30,
    orbitRadius: 0,
    orbitSpeed: 0,
    initialAngle: 0,
    orbitInclination: 0,
    rotationSpeed: 0.08,
    gravityMu: 4200,
    fixedPosition: { x: 0, y: 0, z: 0 },
  },
  {
    id: 'pyros',
    name: 'Pyros',
    subtitle: 'Scorched Magma World',
    kind: 'magma',
    radius: 7.5,
    orbitRadius: 68,
    orbitSpeed: 0.048,
    initialAngle: 0.85,
    orbitInclination: 0.04,
    rotationSpeed: 0.14,
    gravityMu: 580,
  },
  {
    id: 'pelagia',
    name: 'Pelagia',
    subtitle: 'Ocean World & Ring Station',
    kind: 'ocean',
    radius: 12.5,
    orbitRadius: 126,
    orbitSpeed: 0.026,
    initialAngle: 2.35,
    orbitInclination: -0.02,
    rotationSpeed: 0.22,
    gravityMu: 1150,
  },
  {
    id: 'pelagia_moon',
    name: 'Selene-Minor',
    subtitle: 'Cratered Moon',
    kind: 'moon',
    radius: 3.1,
    orbitRadius: 24,
    orbitSpeed: 0.22,
    initialAngle: 0.6,
    orbitInclination: 0.12,
    rotationSpeed: 0.12,
    gravityMu: 110,
    parentId: 'pelagia',
  },
  {
    id: 'orbital_ring_station',
    name: 'Helios-3 Research Ring',
    subtitle: 'Orbital Habitat Station',
    kind: 'station',
    radius: 2.6,
    orbitRadius: 18.2,
    orbitSpeed: -0.34,
    initialAngle: 3.7,
    orbitInclination: -0.08,
    rotationSpeed: 0.45,
    gravityMu: 0,
    parentId: 'pelagia',
  },
  {
    id: 'aresis',
    name: 'Aresis',
    subtitle: 'Rust Canyon & Dust Storms',
    kind: 'canyon',
    radius: 9.8,
    orbitRadius: 186,
    orbitSpeed: 0.017,
    initialAngle: 4.15,
    orbitInclination: 0.05,
    rotationSpeed: 0.18,
    gravityMu: 760,
  },
  {
    id: 'boreas',
    name: 'Boreas',
    subtitle: 'Ringed Banded Gas Giant',
    kind: 'gas_giant',
    radius: 25,
    orbitRadius: 345,
    orbitSpeed: 0.0085,
    initialAngle: -0.48,
    orbitInclination: -0.03,
    rotationSpeed: 0.11,
    gravityMu: 3600,
    ringInnerRadius: 34,
    ringOuterRadius: 68,
  },
  {
    id: 'gargantua',
    name: 'Gargantua-IX',
    subtitle: 'Supermassive Black Hole',
    kind: 'black_hole',
    radius: BLACK_HOLE_EVENT_HORIZON_RADIUS,
    orbitRadius: 0,
    orbitSpeed: 0,
    initialAngle: 0,
    orbitInclination: 0,
    rotationSpeed: 0.15,
    gravityMu: 145000,
    fixedPosition: BLACK_HOLE_POS,
  },
];

export const WAYPOINTS: WaypointDef[] = [
  {
    id: 'pelagia',
    label: 'Pelagia & Station',
    bodyId: 'pelagia',
    approachDistance: 34,
    approachElevation: 7,
  },
  {
    id: 'pyros',
    label: 'Pyros Magma',
    bodyId: 'pyros',
    approachDistance: 24,
    approachElevation: 5,
  },
  {
    id: 'aresis',
    label: 'Aresis Canyons',
    bodyId: 'aresis',
    approachDistance: 26,
    approachElevation: 6,
  },
  {
    id: 'boreas',
    label: 'Boreas Rings',
    bodyId: 'boreas',
    approachDistance: 56,
    approachElevation: 4,
  },
  {
    id: 'solis',
    label: 'Solis Corona',
    bodyId: 'solis',
    approachDistance: 58,
    approachElevation: 12,
  },
  {
    id: 'gargantua',
    label: 'Black Hole Rim',
    bodyId: 'gargantua',
    approachDistance: 355,
    approachElevation: 26,
    lookTowardBlackHole: true,
  },
];
