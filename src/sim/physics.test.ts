import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAllBodyPositions,
  computeGravityField,
  computeRcsThrusters,
  stepShipPhysics,
  type FlightInput,
  type ShipPhysicsState,
} from './physics';
import {
  BLACK_HOLE_POS,
  BLACK_HOLE_WARP_TRIGGER_RADIUS,
} from './solarSystemConfig';

const NEUTRAL_INPUT: FlightInput = {
  forward: 0,
  strafe: 0,
  vertical: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  boost: false,
  brake: false,
};

const IDENTITY_BASIS = {
  forward: { x: 0, y: 0, z: -1 },
  right: { x: 1, y: 0, z: 0 },
  up: { x: 0, y: 1, z: 0 },
};

test('orbital bodies advance smoothly over time while anchors remain fixed', () => {
  const t0 = computeAllBodyPositions(0);
  const t10 = computeAllBodyPositions(10);

  assert.deepEqual(t0.solis, { x: 0, y: 0, z: 0 });
  assert.deepEqual(t10.gargantua, BLACK_HOLE_POS);

  assert.notEqual(t0.pelagia.x, t10.pelagia.x);
  assert.notEqual(t0.orbital_ring_station.z, t10.orbital_ring_station.z);
});

test('gravity intensifies near the black hole and triggers emergency warp at event horizon threshold', () => {
  const bodies = computeAllBodyPositions(0);

  const farSample = computeGravityField({ x: -120, y: 10, z: 120 }, bodies);
  const tidalSample = computeGravityField(
    { x: BLACK_HOLE_POS.x - 240, y: BLACK_HOLE_POS.y, z: BLACK_HOLE_POS.z },
    bodies,
  );
  const breachSample = computeGravityField(
    {
      x: BLACK_HOLE_POS.x - (BLACK_HOLE_WARP_TRIGGER_RADIUS - 10),
      y: BLACK_HOLE_POS.y,
      z: BLACK_HOLE_POS.z,
    },
    bodies,
  );

  assert.equal(farSample.tidalPull, 0);
  assert.equal(farSample.eventHorizonBreach, false);
  assert.ok(tidalSample.tidalPull > 0.4, 'tidal pull should be strong inside ergosphere');
  assert.ok(tidalSample.gravityG > farSample.gravityG, 'gravity should rise near black hole');
  assert.equal(breachSample.eventHorizonBreach, true);
  assert.ok(breachSample.redShift > 0.9, 'red shift should peak near event horizon');
});

test('flying inside Boreas ice-and-rock rings detects ring density accurately', () => {
  const bodies = computeAllBodyPositions(0);
  const boreas = bodies.boreas;

  const insideRing = computeGravityField(
    { x: boreas.x + 50, y: boreas.y + 6, z: boreas.z },
    bodies,
  );
  const outsideRing = computeGravityField(
    { x: boreas.x + 120, y: boreas.y + 40, z: boreas.z },
    bodies,
  );

  assert.equal(insideRing.insideGasGiantRings, true);
  assert.ok(insideRing.ringDensity > 0.2);
  assert.equal(outsideRing.insideGasGiantRings, false);
  assert.equal(outsideRing.ringDensity, 0);
});

test('RCS thrusters fire dynamically on yaw, pitch, roll, and boost', () => {
  const idle = computeRcsThrusters(NEUTRAL_INPUT, 100);
  assert.equal(idle.anyRcsActive, false);
  assert.equal(idle.boostFlame, 0);

  const yawRight = computeRcsThrusters({ ...NEUTRAL_INPUT, yaw: 1 }, 100);
  assert.equal(yawRight.anyRcsActive, true);
  assert.ok(yawRight.stbdFwd > 0.5 && yawRight.portAft > 0.5);

  const boosting = computeRcsThrusters({ ...NEUTRAL_INPUT, forward: 1, boost: true }, 50);
  assert.equal(boosting.boostFlame, 1);
  assert.ok(boosting.mainThrottle > 1.0);

  const depletedBoost = computeRcsThrusters({ ...NEUTRAL_INPUT, forward: 1, boost: true }, 0);
  assert.equal(depletedBoost.boostFlame, 0);
});

test('zero-G flight physics preserves inertia and drains boost capacitor', () => {
  const bodies = computeAllBodyPositions(0);
  const startState: ShipPhysicsState = {
    position: { x: -120, y: 12, z: 90 },
    velocity: { x: 0, y: 0, z: 0 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    boostEnergy: 100,
    flightAssist: false,
    trauma: 0,
    warpCooldown: 0,
  };

  const gravity = computeGravityField(startState.position, bodies);
  const boosted = stepShipPhysics(
    startState,
    { ...NEUTRAL_INPUT, forward: 1, boost: true },
    IDENTITY_BASIS,
    gravity,
    0.04,
  );

  assert.ok(boosted.speed > 4, 'ship should accelerate rapidly under boost');
  assert.ok(boosted.nextState.boostEnergy < 100, 'boost energy should drain');

  // Coast without thrust: zero-G inertia retains nearly all speed
  const coasted = stepShipPhysics(
    boosted.nextState,
    NEUTRAL_INPUT,
    IDENTITY_BASIS,
    gravity,
    0.04,
  );
  assert.ok(coasted.speed > boosted.speed * 0.9, 'zero-G coast should preserve momentum');
});
