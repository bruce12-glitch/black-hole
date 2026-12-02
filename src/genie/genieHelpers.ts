export type GenieKeyInput =
  | 'key_w'
  | 'key_a'
  | 'key_s'
  | 'key_d'
  | 'arrow_up'
  | 'arrow_down'
  | 'arrow_left'
  | 'arrow_right';

export interface GeniePreset {
  id: string;
  label: string;
  summary: string;
  prompt: string;
}

export interface GenieManeuver {
  id: string;
  keyHint: string;
  label: string;
  steerText: string;
}

export const GENIE_MAX_SETUP_BYTES = 62 * 1024; // Stay safely under 64 KB WebRTC DataChannel cap
export const GENIE_MAX_IMAGE_RAW_BYTES = 45 * 1024;

export const GENIE_WORLD_PRESETS: GeniePreset[] = [
  {
    id: 'horizon_solar',
    label: 'Solar Rim & Black Hole',
    summary: 'Third-person flight past Pelagia, ringed gas giant, and the lensed black hole',
    prompt:
      'Continuous smooth third-person chase camera behind a sleek weathered white-and-graphite deep-space exploration spacecraft gliding forward with active blue-white RCS thruster jets firing into a living solar system on the edge of a colossal rotating supermassive black hole. A luminous yellow-white star casts crisp cool white light on one side of every hull panel and planet while the massive black hole accretion disk of white-hot gold and amber plasma casts warm golden rim lighting from the opposite half of the sky, warping starfields into luminous gravitationally lensed arcs above and below the pitch-black spherical event horizon. Ahead lie an ocean-and-cloud terrestrial planet with a rotating orbital research ring station, a banded gas giant with shimmering ice-and-rock rings, and drifting sunlit asteroids. Physically grounded hard sci-fi cinema lighting, continuous unbroken flight camera with zero cuts, crisp thruster hiss and hull airlock creak Foley.',
  },
  {
    id: 'gas_giant_rings',
    label: 'Gas Giant Ice Rings',
    summary: 'Weaving through dense shimmering ice-and-rock rings under dual rim light',
    prompt:
      'Continuous third-person chase camera following a sleek weathered white-and-graphite deep-space exploration craft banking forward through the dense shimmering ice-and-rock planetary rings of a towering banded gas giant. Tumbling sunlit ice boulders and silver dust trails sweep past the hull as crisp blue-white RCS maneuvering jets fire on the wingtips. Beyond the ring horizon looms a colossal supermassive black hole with a glowing golden-orange gravitationally lensed accretion disk and a faint relativistic gas stream spiraling off the gas giant toward the black hole. Continuous smooth flight with zero camera cuts, subtle ice crystal pattering against the hull and crisp cold-gas RCS thruster bursts.',
  },
  {
    id: 'black_hole_slingshot',
    label: 'Accretion Horizon Slingshot',
    summary: 'High-G grazing run along the incandescent golden accretion disk',
    prompt:
      'Continuous third-person chase camera locked behind a weathered white-and-graphite deep-space explorer vessel accelerating along the outer rim of a colossal supermassive black hole. The pitch-black spherical event horizon fills half the sky encircled by a blazing turbulent accretion disk of white-hot, gold, and orange plasma warped into massive upper and lower gravitationally lensed halos that bend distant star clusters. Blue-white RCS jets and twin main thrusters flare brightly as stretched starlight and glowing dust particles whip past the camera. Hard sci-fi cinema realism, continuous unbroken motion with zero cuts, crisp thruster vent bursts and structural bulkhead creaks.',
  },
];

export const GENIE_MANEUVERS: GenieManeuver[] = [
  {
    id: 'boost',
    keyHint: 'Space',
    label: 'Slingshot Boost',
    steerText:
      'Fire twin main thrusters at full afterburner with bright blue-white exhaust flares, accelerating smoothly forward past drifting starlight streaks and orbital arcs.',
  },
  {
    id: 'rings',
    keyHint: 'E',
    label: 'Dive Into Rings',
    steerText:
      'Bank smoothly into the dense shimmering ice-and-rock rings of the massive banded gas giant, weaving past tumbling boulders and kicking up subtle glowing ice dust trails.',
  },
  {
    id: 'horizon',
    keyHint: 'Q',
    label: 'Approach Black Hole',
    steerText:
      'Turn toward the colossal rotating supermassive black hole as the blazing gold-and-white gravitationally lensed accretion disk expands across the sky, intensifying warm amber rim light and stretching background stars.',
  },
  {
    id: 'warp',
    keyHint: 'R',
    label: 'Emergency Warp',
    steerText:
      'Trigger emergency warp recovery with a bright radial streak of blue-white light, snapping smoothly back into calm high orbit beside the blue ocean planet and its rotating orbital research ring station.',
  },
];

const KEY_CODE_MAP: Record<string, GenieKeyInput> = {
  KeyW: 'key_w',
  KeyA: 'key_a',
  KeyS: 'key_s',
  KeyD: 'key_d',
  ArrowUp: 'arrow_up',
  ArrowDown: 'arrow_down',
  ArrowLeft: 'arrow_left',
  ArrowRight: 'arrow_right',
};

export function mapKeyboardToGenieInput(code: string): GenieKeyInput | null {
  return KEY_CODE_MAP[code] ?? null;
}

export interface WorldSetupPayload {
  event_type: 'world_setup';
  world_prompt: { text: string };
  reference_image?: { mime_type: 'image/jpeg'; data: string };
}

export function buildWorldSetupPayload(
  promptText: string,
  base64Jpeg?: string | null,
): WorldSetupPayload {
  const cleanPrompt = promptText.trim();
  if (!cleanPrompt) {
    throw new Error('World prompt cannot be empty.');
  }

  const payload: WorldSetupPayload = {
    event_type: 'world_setup',
    world_prompt: { text: cleanPrompt },
  };

  if (base64Jpeg) {
    // Strip data URL prefix if present
    const stripped = base64Jpeg.replace(/^data:image\/jpeg;base64,/, '');
    const estimatedRawBytes = Math.floor((stripped.length * 3) / 4);
    if (estimatedRawBytes <= GENIE_MAX_IMAGE_RAW_BYTES) {
      payload.reference_image = {
        mime_type: 'image/jpeg',
        data: stripped,
      };
    }
  }

  const serializedBytes = new TextEncoder().encode(JSON.stringify(payload)).length;
  if (serializedBytes > GENIE_MAX_SETUP_BYTES) {
    // Drop optional image if combined JSON would exceed DataChannel 64 KB limit
    delete payload.reference_image;
  }

  return payload;
}

export function formatSessionCountdown(secondsRemaining: number): string {
  const clamped = Math.max(0, Math.ceil(secondsRemaining));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}
