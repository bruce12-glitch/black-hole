import { GoogleGenAI } from '@google/genai';
import {
  buildWorldSetupPayload,
  type GenieKeyInput,
} from './genieHelpers';

export interface GenieSessionController {
  interactionId: string;
  sendKey: (action: 'key_down' | 'key_up', input: GenieKeyInput) => Promise<void>;
  steerWorld: (text: string) => Promise<boolean>;
  stop: () => Promise<void>;
}

export interface StartGenieWorldOptions {
  videoEl: HTMLVideoElement;
  worldPrompt: string;
  seedJpegBase64?: string | null;
  onError: (message: string, code?: string) => void;
  onEnded: () => void;
}

export async function startGenieWorld(
  options: StartGenieWorldOptions,
): Promise<GenieSessionController> {
  const { videoEl, worldPrompt, seedJpegBase64, onError, onEnded } = options;

  // 1. Mint short-lived ephemeral auth token on the server (never expose GEMINI_API_KEY)
  const abort = new AbortController();
  const timer = window.setTimeout(() => abort.abort(), 15000);
  let resp: Response;
  try {
    resp = await fetch('/api/genie/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: abort.signal,
    });
  } catch (err) {
    window.clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'Genie 4 session request timed out. Check your network and verify that a paid GEMINI_API_KEY is configured in Settings > Secrets.',
      );
    }
    throw err;
  }
  window.clearTimeout(timer);

  const data = (await resp.json().catch(() => ({}))) as {
    interactionId?: string;
    authToken?: string;
    error?: string;
    code?: string;
  };

  if (!resp.ok || !data.interactionId || !data.authToken) {
    const msg =
      data.error ||
      `Genie 4 session creation failed (HTTP ${resp.status}).`;
    const err = new Error(msg) as Error & { code?: string };
    err.code = data.code;
    throw err;
  }

  const { interactionId, authToken } = data;

  // 2. Connect browser WebRTC media client using ephemeral token with v1beta
  const clientAi = new GoogleGenAI({
    apiKey: authToken,
    apiVersion: 'v1beta',
  });

  const session = await clientAi.interactions.connect(interactionId, {
    transport: 'webrtc',
  });
  session.transport.setVideoElement(videoEl);

  let closed = false;

  // Always drain server events for safety/quota errors and 120s completion
  const ended = (async () => {
    try {
      for await (const event of session.receive()) {
        if (event.event_type === 'error') {
          onError(event.error?.message ?? 'Genie 4 session error.');
        } else if (event.event_type === 'interaction.completed') {
          closed = true;
          onEnded();
        }
      }
    } catch (err) {
      if (!closed) {
        onError(err instanceof Error ? err.message : String(err));
      }
    }
  })();

  // 3. Send mandatory world_setup first event (strict protobuf JSON schema)
  const setupPayload = buildWorldSetupPayload(worldPrompt, seedJpegBase64);
  await session.send(setupPayload);

  const sendKey = async (
    action: 'key_down' | 'key_up',
    input: GenieKeyInput,
  ) => {
    if (closed) return;
    await session.send({
      event_type: 'user_action',
      action,
      input,
    });
  };

  // Mid-session world steering: repeat 10x at 150ms across planner steps with 2s cooldown
  let cooldownUntil = 0;
  const steerWorld = async (text: string): Promise<boolean> => {
    if (closed) return false;
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (Date.now() < cooldownUntil) return false;
    cooldownUntil = Date.now() + 2000;

    for (let i = 0; i < 10; i++) {
      if (closed) break;
      await session.send(trimmed);
      await new Promise((r) => setTimeout(r, 150));
    }
    return true;
  };

  // Explicitly complete session to stop server-side billing
  const stop = async () => {
    if (closed) return;
    closed = true;
    try {
      await session.complete();
      await ended;
    } catch {
      session.detach();
    }
  };

  return {
    interactionId,
    sendKey,
    steerWorld,
    stop,
  };
}
