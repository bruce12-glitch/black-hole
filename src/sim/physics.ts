import {
  BLACK_HOLE_EVENT_HORIZON_RADIUS,
  BLACK_HOLE_POS,
  BLACK_HOLE_TIDAL_OUTER_RADIUS,
  BLACK_HOLE_WARP_TRIGGER_RADIUS,
  CELESTIAL_BODIES,
  type CelestialBodyDef,
  type Vec3,
} from './solarSystemConfig';

export interface FlightInput {
  forward: number; // -1..1 (S / W)
  strafe: number; // -1..1 (Q / E or A/D in strafe)
  vertical: number; // -1..1 (Ctrl / C or vertical RCS)
  yaw: number; // -1..1 (Right / Left)
  pitch: number; // -1..1 (Down / Up)
  roll: number; // -1..1 (E / Q)
  boost: boolean; // Shift / Space
  brake: boolean; // X / B
}

export interface RcsThrusterState {
  portFwd: number;
  stbdFwd: number;
  portAft: number;
  stbdAft: number;
  dorsal: number;
  ventral: number;
  mainThrottle: number;
  boostFlame: number;
  anyRcsActive: boolean;
}

export interface GravitySample {
  accel: Vec3;
  gravityG: number;
  nearestBodyId: string;
  nearestBodyName: string;
  nearestBodyDistance: number;
  blackHoleDistance: number;
  tidalPull: number; // 0..1 intensity in black hole outer gravity well
  redShift: number; // 0..1 visual distortion approaching event horizon
  insideGasGiantRings: boolean;
  ringDensity: number; // 0..1
  eventHorizonBreach: boolean;
  starHeat: number; // 0..1 near Solis-IV corona
}

export interface ShipPhysicsState {
  position: Vec3;
  velocity: Vec3;
  angularVelocity: Vec3; // local pitch, yaw, roll rad/s
  boostEnergy: number; // 0..100
  flightAssist: boolean;
  trauma: number; // 0..1 cockpit shake
  warpCooldown: number;
}

export interface ShipStepResult {
  nextState: ShipPhysicsState;
  speed: number;
  rcs: RcsThrusterState;
}

export function vecLength(v: Vec3): number {
  return Math.sqrt(v.x * v.x + v.y * v.y + v.z * v.z);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function computeAllBodyPositions(
  elapsedSeconds: number,
  bodies: readonly CelestialBodyDef[] = CELESTIAL_BODIES,
): Record<string, Vec3> {
  const positions: Record<string, Vec3> = {};

  // Pass 1: primary anchors and solar-orbiting bodies
  for (const body of bodies) {
    if (body.parentId) continue;
    if (body.fixedPosition) {
      positions[body.id] = { ...body.fixedPosition };
    } else {
      const angle = body.initialAngle + elapsedSeconds * body.orbitSpeed;
      const x = Math.cos(angle) * body.orbitRadius;
      const z = Math.sin(angle) * body.orbitRadius;
      const y = Math.sin(angle * 1.0 + body.initialAngle) * body.orbitRadius * body.orbitInclination;
      positions[body.id] = { x, y, z };
    }
  }

  // Pass 2: moons and orbital stations around parent planets
  for (const body of bodies) {
    if (!body.parentId) continue;
    const parentPos = positions[body.parentId] ?? { x: 0, y: 0, z: 0 };
    const angle = body.initialAngle + elapsedSeconds * body.orbitSpeed;
    const rx = Math.cos(angle) * body.orbitRadius;
    const rz = Math.sin(angle) * body.orbitRadius;
    const ry = Math.sin(angle) * body.orbitRadius * body.orbitInclination;
    positions[body.id] = {
      x: parentPos.x + rx,
      y: parentPos.y + ry,
      z: parentPos.z + rz,
    };
  }

  return positions;
}

export function computeGravityField(
  shipPos: Vec3,
  bodyPositions: Record<string, Vec3>,
  bodies: readonly CelestialBodyDef[] = CELESTIAL_BODIES,
): GravitySample {
  let ax = 0;
  let ay = 0;
  let az = 0;

  let nearestBodyId = 'solis';
  let nearestBodyName = 'Solis-IV';
  let nearestSurfaceDist = Number.POSITIVE_INFINITY;

  let blackHoleDistance = 1000;
  let insideGasGiantRings = false;
  let ringDensity = 0;
  let starHeat = 0;

  for (const body of bodies) {
    const pos = bodyPositions[body.id];
    if (!pos) continue;

    const dx = pos.x - shipPos.x;
    const dy = pos.y - shipPos.y;
    const dz = pos.z - shipPos.z;
    const distSq = dx * dx + dy * dy + dz * dz;
    const dist = Math.sqrt(distSq);

    const surfaceDist = Math.max(0, dist - body.radius);
    if (surfaceDist < nearestSurfaceDist) {
      nearestSurfaceDist = surfaceDist;
      nearestBodyId = body.id;
      nearestBodyName = body.name;
    }

    if (body.kind === 'black_hole') {
      blackHoleDistance = dist;
    }

    if (body.kind === 'star') {
      starHeat = clamp(1 - (dist - body.radius - 8) / 48, 0, 1);
    }

    if (
      body.kind === 'gas_giant' &&
      body.ringInnerRadius !== undefined &&
      body.ringOuterRadius !== undefined
    ) {
      // Rings lie tilted slightly around the gas giant equatorial plane
      const radialXZ = Math.sqrt(dx * dx + dz * dz);
      const planeHeight = Math.abs(dy - dx * 0.12);
      if (
        radialXZ >= body.ringInnerRadius &&
        radialXZ <= body.ringOuterRadius &&
        planeHeight <= 6.5
      ) {
        insideGasGiantRings = true;
        const radialMid = (body.ringInnerRadius + body.ringOuterRadius) * 0.5;
        const radialHalf = (body.ringOuterRadius - body.ringInnerRadius) * 0.5;
        const radialWeight = 1 - Math.abs(radialXZ - radialMid) / radialHalf;
        const verticalWeight = 1 - planeHeight / 6.5;
        ringDensity = clamp(radialWeight * verticalWeight * 1.4, 0.15, 1);
      }
    }

    if (body.gravityMu > 0) {
      const minSoftDist = Math.max(body.radius * 1.15, 12);
      const effectiveDistSq = Math.max(distSq, minSoftDist * minSoftDist);
      const invDist = dist > 0.0001 ? 1 / dist : 0;

      // Scale black hole pull so outer solar system stays gently navigable while
      // entering its tidal zone creates strong orbital drift requiring boost.
      let pullFactor = 1.0;
      if (body.kind === 'black_hole') {
        const outerRatio = clamp(
          1 - (dist - BLACK_HOLE_EVENT_HORIZON_RADIUS) / (BLACK_HOLE_TIDAL_OUTER_RADIUS - BLACK_HOLE_EVENT_HORIZON_RADIUS),
          0,
          1,
        );
        pullFactor = 0.03 + outerRatio * outerRatio * 2.2;
      } else {
        pullFactor = 0.28;
      }

      const mag = (body.gravityMu / effectiveDistSq) * pullFactor;
      ax += dx * invDist * mag;
      ay += dy * invDist * mag;
      az += dz * invDist * mag;

      // Subtle frame-dragging tangential orbital swirl near the rotating black hole
      if (body.kind === 'black_hole' && dist < BLACK_HOLE_TIDAL_OUTER_RADIUS) {
        const dragStrength =
          clamp(1 - (dist - BLACK_HOLE_WARP_TRIGGER_RADIUS) / (BLACK_HOLE_TIDAL_OUTER_RADIUS - BLACK_HOLE_WARP_TRIGGER_RADIUS), 0, 1) *
          10.5;
        const horizLen = Math.sqrt(dx * dx + dz * dz) || 1;
        // Tangential counterclockwise swirl around black hole spin axis
        ax += (-dz / horizLen) * dragStrength;
        az += (dx / horizLen) * dragStrength;
      }
    }
  }

  const tidalPull = clamp(
    1 -
      (blackHoleDistance - BLACK_HOLE_WARP_TRIGGER_RADIUS) /
        (BLACK_HOLE_TIDAL_OUTER_RADIUS - BLACK_HOLE_WARP_TRIGGER_RADIUS),
    0,
    1,
  );

  const redShift = clamp(
    1 -
      (blackHoleDistance - BLACK_HOLE_WARP_TRIGGER_RADIUS) /
        (BLACK_HOLE_WARP_TRIGGER_RADIUS * 1.2),
    0,
    1,
  );

  const eventHorizonBreach = blackHoleDistance <= BLACK_HOLE_WARP_TRIGGER_RADIUS;

  const accelMag = Math.sqrt(ax * ax + ay * ay + az * az);
  const gravityG = accelMag / 9.81;

  return {
    accel: { x: ax, y: ay, z: az },
    gravityG,
    nearestBodyId,
    nearestBodyName,
    nearestBodyDistance: nearestSurfaceDist,
    blackHoleDistance,
    tidalPull,
    redShift,
    insideGasGiantRings,
    ringDensity,
    eventHorizonBreach,
    starHeat,
  };
}

export function computeRcsThrusters(input: FlightInput, boostEnergy: number): RcsThrusterState {
  const canBoost = input.boost && boostEnergy > 2;
  const fwd = clamp(input.forward, -1, 1);
  const yaw = clamp(input.yaw, -1, 1);
  const pitch = clamp(input.pitch, -1, 1);
  const roll = clamp(input.roll, -1, 1);
  const strafe = clamp(input.strafe, -1, 1);
  const vert = clamp(input.vertical, -1, 1);

  const mainThrottle = clamp(Math.max(0, fwd) * 0.72 + (canBoost ? 0.55 : 0), 0, 1.25);
  const boostFlame = canBoost ? 1 : 0;

  // Map yaw/roll/strafe/reverse to directional blue-white RCS pods
  const portFwd = clamp(
    Math.max(0, -fwd) * 0.9 + Math.max(0, -yaw) * 0.85 + Math.max(0, strafe) * 0.7,
    0,
    1,
  );
  const stbdFwd = clamp(
    Math.max(0, -fwd) * 0.9 + Math.max(0, yaw) * 0.85 + Math.max(0, -strafe) * 0.7,
    0,
    1,
  );
  const portAft = clamp(Math.max(0, yaw) * 0.85 + Math.max(0, strafe) * 0.7, 0, 1);
  const stbdAft = clamp(Math.max(0, -yaw) * 0.85 + Math.max(0, -strafe) * 0.7, 0, 1);
  const dorsal = clamp(
    Math.max(0, -pitch) * 0.85 + Math.max(0, -vert) * 0.8 + Math.abs(roll) * 0.65,
    0,
    1,
  );
  const ventral = clamp(
    Math.max(0, pitch) * 0.85 + Math.max(0, vert) * 0.8 + Math.abs(roll) * 0.65,
    0,
    1,
  );

  const anyRcsActive =
    portFwd > 0.08 ||
    stbdFwd > 0.08 ||
    portAft > 0.08 ||
    stbdAft > 0.08 ||
    dorsal > 0.08 ||
    ventral > 0.08;

  return {
    portFwd,
    stbdFwd,
    portAft,
    stbdAft,
    dorsal,
    ventral,
    mainThrottle,
    boostFlame,
    anyRcsActive,
  };
}

export interface BasisVectors {
  forward: Vec3;
  right: Vec3;
  up: Vec3;
}

export function stepShipPhysics(
  state: ShipPhysicsState,
  input: FlightInput,
  basis: BasisVectors,
  gravity: GravitySample,
  rawDt: number,
): ShipStepResult {
  const dt = clamp(rawDt, 0.001, 0.05);
  const canBoost = input.boost && state.boostEnergy > 2;
  const rcs = computeRcsThrusters(input, state.boostEnergy);

  const baseThrust = input.forward >= 0 ? 44 : 28;
  const boostThrust = canBoost ? 78 : 0;
  const forwardAccel = input.forward * baseThrust + boostThrust;
  const strafeAccel = input.strafe * 26;
  const vertAccel = input.vertical * 26;

  let vx =
    state.velocity.x +
    (basis.forward.x * forwardAccel +
      basis.right.x * strafeAccel +
      basis.up.x * vertAccel +
      gravity.accel.x) *
      dt;
  let vy =
    state.velocity.y +
    (basis.forward.y * forwardAccel +
      basis.right.y * strafeAccel +
      basis.up.y * vertAccel +
      gravity.accel.y) *
      dt;
  let vz =
    state.velocity.z +
    (basis.forward.z * forwardAccel +
      basis.right.z * strafeAccel +
      basis.up.z * vertAccel +
      gravity.accel.z) *
      dt;

  // Smooth zero-G inertia: gentle flight-assist damping or active spacebrake
  const dampingRate = input.brake ? 3.2 : state.flightAssist ? 0.62 : 0.06;
  const dampFactor = Math.exp(-dampingRate * dt);
  vx *= dampFactor;
  vy *= dampFactor;
  vz *= dampFactor;

  const maxSpeed = canBoost ? 148 : 88;
  const speedSq = vx * vx + vy * vy + vz * vz;
  let speed = Math.sqrt(speedSq);
  if (speed > maxSpeed) {
    const scale = maxSpeed / speed;
    vx *= scale;
    vy *= scale;
    vz *= scale;
    speed = maxSpeed;
  }

  // Smooth rotational inertia for pitch, yaw, roll
  const targetPitchVel = input.pitch * 1.45;
  const targetYawVel = input.yaw * 1.55;
  const targetRollVel = input.roll * 1.95;
  const rotSmooth = 1 - Math.exp(-6.5 * dt);

  const angX = state.angularVelocity.x + (targetPitchVel - state.angularVelocity.x) * rotSmooth;
  const angY = state.angularVelocity.y + (targetYawVel - state.angularVelocity.y) * rotSmooth;
  const angZ = state.angularVelocity.z + (targetRollVel - state.angularVelocity.z) * rotSmooth;

  // Boost capacitor drain & regeneration
  const nextBoostEnergy = clamp(
    state.boostEnergy + (canBoost ? -26 : 16) * dt,
    0,
    100,
  );

  // Cockpit vibration trauma rises smoothly with black hole tidal pull, boost, and ring impacts
  const targetTrauma = clamp(
    gravity.tidalPull * 0.7 +
      gravity.redShift * 0.55 +
      (canBoost ? 0.18 : 0) +
      (gravity.insideGasGiantRings ? 0.14 * gravity.ringDensity : 0),
    0,
    1,
  );
  const trauma = state.trauma + (targetTrauma - state.trauma) * (1 - Math.exp(-5.0 * dt));

  return {
    nextState: {
      position: {
        x: state.position.x + vx * dt,
        y: state.position.y + vy * dt,
        z: state.position.z + vz * dt,
      },
      velocity: { x: vx, y: vy, z: vz },
      angularVelocity: { x: angX, y: angY, z: angZ },
      boostEnergy: nextBoostEnergy,
      flightAssist: state.flightAssist,
      trauma,
      warpCooldown: Math.max(0, state.warpCooldown - dt),
    },
    speed,
    rcs,
  };
}

export function computeSafeSpawnTransform(elapsedSeconds: number): {
  position: Vec3;
  lookTarget: Vec3;
} {
  const positions = computeAllBodyPositions(elapsedSeconds);
  const pelagia = positions['pelagia'] ?? { x: -90, y: 0, z: 88 };
  // Spawn just outside Pelagia & its orbital research ring, looking across the
  // central solar system toward the colossal black hole dominating the outer sky.
  const position: Vec3 = {
    x: pelagia.x - 32,
    y: pelagia.y + 10,
    z: pelagia.z + 24,
  };
  const lookTarget: Vec3 = {
    x: (pelagia.x * 0.45 + BLACK_HOLE_POS.x * 0.55) * 0.35,
    y: pelagia.y + 4,
    z: (pelagia.z * 0.45 + BLACK_HOLE_POS.z * 0.55) * 0.35,
  };
  return { position, lookTarget };
}
