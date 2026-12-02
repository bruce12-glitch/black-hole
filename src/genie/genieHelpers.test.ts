import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENIE_MAX_SETUP_BYTES,
  GENIE_WORLD_PRESETS,
  buildWorldSetupPayload,
  formatSessionCountdown,
  mapKeyboardToGenieInput,
} from './genieHelpers';

test('maps trained WASD and Arrow keys to Genie 4 inputs and rejects untrained keys', () => {
  assert.equal(mapKeyboardToGenieInput('KeyW'), 'key_w');
  assert.equal(mapKeyboardToGenieInput('KeyA'), 'key_a');
  assert.equal(mapKeyboardToGenieInput('KeyS'), 'key_s');
  assert.equal(mapKeyboardToGenieInput('KeyD'), 'key_d');
  assert.equal(mapKeyboardToGenieInput('ArrowUp'), 'arrow_up');
  assert.equal(mapKeyboardToGenieInput('ArrowDown'), 'arrow_down');
  assert.equal(mapKeyboardToGenieInput('ArrowLeft'), 'arrow_left');
  assert.equal(mapKeyboardToGenieInput('ArrowRight'), 'arrow_right');

  // Untrained keys must not map to raw user_action inputs
  assert.equal(mapKeyboardToGenieInput('Space'), null);
  assert.equal(mapKeyboardToGenieInput('KeyE'), null);
  assert.equal(mapKeyboardToGenieInput('KeyQ'), null);
});

test('world_setup payload omits forbidden type fields and stays under 64 KB cap', () => {
  const smallJpeg = 'data:image/jpeg;base64,' + 'A'.repeat(1200);
  const payload = buildWorldSetupPayload(GENIE_WORLD_PRESETS[0].prompt, smallJpeg);

  assert.equal(payload.event_type, 'world_setup');
  assert.equal('type' in payload.world_prompt, false);
  assert.ok(payload.reference_image);
  assert.equal('type' in payload.reference_image, false);
  assert.equal(payload.reference_image.mime_type, 'image/jpeg');
  assert.equal(payload.reference_image.data.startsWith('data:'), false);

  const oversizedJpeg = 'A'.repeat(90_000);
  const cappedPayload = buildWorldSetupPayload(GENIE_WORLD_PRESETS[0].prompt, oversizedJpeg);
  assert.equal(cappedPayload.reference_image, undefined);
  assert.ok(
    new TextEncoder().encode(JSON.stringify(cappedPayload)).length <= GENIE_MAX_SETUP_BYTES,
  );
});

test('formats 120s Genie session countdown cleanly', () => {
  assert.equal(formatSessionCountdown(120), '2:00');
  assert.equal(formatSessionCountdown(65), '1:05');
  assert.equal(formatSessionCountdown(0), '0:00');
  assert.equal(formatSessionCountdown(-4), '0:00');
});
