import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  GENIE_MANEUVERS,
  GENIE_WORLD_PRESETS,
  formatSessionCountdown,
  mapKeyboardToGenieInput,
  type GenieKeyInput,
} from '../genie/genieHelpers';
import {
  startGenieWorld,
  type GenieSessionController,
} from '../genie/genieClient';

interface GenieWorldModalProps {
  captureSeedFrame: () => string | null;
  onClose: () => void;
}

type StreamStatus = 'idle' | 'connecting' | 'live' | 'ended' | 'error';

export const GenieWorldModal: React.FC<GenieWorldModalProps> = ({
  captureSeedFrame,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controllerRef = useRef<GenieSessionController | null>(null);
  const heldKeysRef = useRef<Set<GenieKeyInput>>(new Set());

  const [selectedPresetId, setSelectedPresetId] = useState(GENIE_WORLD_PRESETS[0].id);
  const [worldPrompt, setWorldPrompt] = useState(GENIE_WORLD_PRESETS[0].prompt);
  const [useViewportSeed, setUseViewportSeed] = useState(true);
  const [seedPreviewUrl, setSeedPreviewUrl] = useState<string | null>(null);
  const [seedBase64, setSeedBase64] = useState<string | null>(null);

  const [status, setStatus] = useState<StreamStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(120);
  const [customSteer, setCustomSteer] = useState('');
  const [steerStatus, setSteerStatus] = useState<string | null>(null);

  const captureCurrentView = useCallback(() => {
    const b64 = captureSeedFrame();
    if (b64) {
      setSeedBase64(b64);
      setSeedPreviewUrl(`data:image/jpeg;base64,${b64}`);
    }
  }, [captureSeedFrame]);

  useEffect(() => {
    captureCurrentView();
  }, [captureCurrentView]);

  const stopActiveSession = useCallback(async () => {
    const active = controllerRef.current;
    controllerRef.current = null;
    heldKeysRef.current.clear();
    if (active) {
      await active.stop();
    }
  }, []);

  // Guarantee session.complete() on unmount or browser pagehide so billing stops immediately
  useEffect(() => {
    const handlePageHide = () => {
      const active = controllerRef.current;
      controllerRef.current = null;
      if (active) {
        void active.stop();
      }
    };
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      void stopActiveSession();
    };
  }, [stopActiveSession]);

  // 120s Genie 4 session countdown timer
  useEffect(() => {
    if (status !== 'live') return;
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          void stopActiveSession();
          setStatus('ended');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [status, stopActiveSession]);

  const triggerSteer = useCallback(async (text: string, label?: string) => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    setSteerStatus(label ? `Steering: ${label}` : 'Steering world...');
    const sent = await ctrl.steerWorld(text);
    if (!sent) {
      setSteerStatus('Cooldown active (2s between maneuvers)');
    }
    window.setTimeout(() => setSteerStatus(null), 1800);
  }, []);

  // Forward trained WASD & Arrow keys directly to Genie 4 user_action, and bind
  // Space / E / Q / R to mid-session steerWorld prompts.
  useEffect(() => {
    if (status !== 'live') return;

    const releaseAllKeys = () => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      for (const key of heldKeysRef.current) {
        void ctrl.sendKey('key_up', key);
      }
      heldKeysRef.current.clear();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.repeat) return;

      const mapped = mapKeyboardToGenieInput(e.code);
      if (mapped) {
        e.preventDefault();
        if (!heldKeysRef.current.has(mapped)) {
          heldKeysRef.current.add(mapped);
          void controllerRef.current?.sendKey('key_down', mapped);
        }
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        const m = GENIE_MANEUVERS.find((item) => item.id === 'boost');
        if (m) void triggerSteer(m.steerText, m.label);
      } else if (e.code === 'KeyE') {
        const m = GENIE_MANEUVERS.find((item) => item.id === 'rings');
        if (m) void triggerSteer(m.steerText, m.label);
      } else if (e.code === 'KeyQ') {
        const m = GENIE_MANEUVERS.find((item) => item.id === 'horizon');
        if (m) void triggerSteer(m.steerText, m.label);
      } else if (e.code === 'KeyR') {
        const m = GENIE_MANEUVERS.find((item) => item.id === 'warp');
        if (m) void triggerSteer(m.steerText, m.label);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const mapped = mapKeyboardToGenieInput(e.code);
      if (mapped && heldKeysRef.current.has(mapped)) {
        heldKeysRef.current.delete(mapped);
        void controllerRef.current?.sendKey('key_up', mapped);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseAllKeys);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseAllKeys);
      releaseAllKeys();
    };
  }, [status, triggerSteer]);

  const handleStartStream = async () => {
    if (!videoRef.current) return;
    setErrorMessage(null);
    setStatus('connecting');
    setSecondsLeft(120);

    try {
      await stopActiveSession();
      const ctrl = await startGenieWorld({
        videoEl: videoRef.current,
        worldPrompt,
        seedJpegBase64: useViewportSeed ? seedBase64 : null,
        onError: (msg) => {
          setErrorMessage(msg);
          setStatus('error');
        },
        onEnded: () => {
          controllerRef.current = null;
          setStatus('ended');
        },
      });
      controllerRef.current = ctrl;
      setStatus('live');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorMessage(msg);
      setStatus('error');
    }
  };

  const handleStopStream = async () => {
    await stopActiveSession();
    setStatus('ended');
  };

  const handleClose = async () => {
    await stopActiveSession();
    onClose();
  };

  const handleCustomSteerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customSteer.trim()) return;
    void triggerSteer(customSteer.trim(), 'Custom Course');
    setCustomSteer('');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="genie-modal-title"
      className="fixed inset-0 z-40 bg-[#05060a] flex flex-col justify-between"
    >
      {/* Full-viewport 16:9 WebRTC video element */}
      <div className="relative flex-1 flex items-center justify-center overflow-hidden bg-[#030408]">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          data-testid="genie-video"
          className={`w-full h-full object-contain transition-opacity duration-300 ${
            status === 'live' ? 'opacity-100' : 'opacity-25'
          }`}
        />

        {/* Top bar inside Genie 4 workspace */}
        <div className="absolute top-0 inset-x-0 p-4 sm:p-6 flex items-center justify-between gap-4 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-3">
            <h2
              id="genie-modal-title"
              className="text-base sm:text-lg font-bold tracking-wide text-[#f8fafc]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Genie 4 Live World
            </h2>
            {status === 'live' && (
              <span className="hud-mono text-xs text-[#fde68a]">
                {formatSessionCountdown(secondsLeft)} remaining
              </span>
            )}
          </div>

          <div className="pointer-events-auto flex items-center gap-2">
            {status === 'live' && (
              <button
                type="button"
                onClick={handleStopStream}
                className="px-4 py-2 rounded-lg bg-[#dc2626] hover:bg-[#ef4444] text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Stop Session
              </button>
            )}
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-lg hud-surface hover:border-white/30 text-[#e2e8f0] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Return to 3D Flight
            </button>
          </div>
        </div>

        {/* Pre-launch / Error / Ended setup panel */}
        {status !== 'live' && (
          <div className="absolute inset-0 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            <div className="hud-surface rounded-xl w-full max-w-2xl p-6 sm:p-7 my-auto">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                <div>
                  <h3 className="text-lg font-semibold text-[#f8fafc]">
                    Real-Time Interactive World Stream
                  </h3>
                  <p className="text-xs text-[#9ca7ba] mt-0.5">
                    720p @ 24 fps video + 48 kHz stereo audio via Live Interactions WebRTC · 120s max per session
                  </p>
                </div>
              </div>

              {status === 'error' && errorMessage && (
                <div
                  role="alert"
                  data-testid="genie-error-banner"
                  className="mb-4 rounded-lg border border-[#ef4444]/45 bg-[#2a0f12] px-4 py-3 text-xs text-[#fecaca] leading-relaxed"
                >
                  <div className="font-semibold text-[#fca5a5] mb-1">
                    Unable to Start Genie 4 Session
                  </div>
                  <div>{errorMessage}</div>
                </div>
              )}

              {status === 'ended' && (
                <div
                  role="status"
                  className="mb-4 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs text-[#cbd5e1]"
                >
                  Session completed cleanly. Start a new session below or return to the real-time 3D solar system.
                </div>
              )}

              {/* Scene Presets */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-4">
                {GENIE_WORLD_PRESETS.map((preset) => {
                  const active = preset.id === selectedPresetId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setSelectedPresetId(preset.id);
                        setWorldPrompt(preset.prompt);
                      }}
                      className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#f59e0b]/15 border-[#f59e0b]/60 text-[#f8fafc]'
                          : 'bg-white/[0.03] border-white/10 text-[#cbd5e1] hover:border-white/25'
                      }`}
                    >
                      <div className="text-xs font-semibold">{preset.label}</div>
                      <div className="text-[11px] text-[#94a3b8] mt-1 leading-snug">
                        {preset.summary}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* World Prompt Editor */}
              <label
                htmlFor="genie-world-prompt"
                className="block text-xs font-medium text-[#cbd5e1] mb-1.5"
              >
                World Prompt
              </label>
              <textarea
                id="genie-world-prompt"
                rows={3}
                value={worldPrompt}
                onChange={(e) => setWorldPrompt(e.target.value)}
                className="w-full rounded-lg bg-[#090c14] border border-white/15 px-3 py-2 text-xs text-[#e2e8f0] leading-relaxed focus:outline-none focus:border-[#f59e0b]"
              />

              {/* Optional Seed Image captured from the live 3D Solar System */}
              <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-white/10">
                <div className="flex items-center gap-3">
                  {seedPreviewUrl && (
                    <img
                      src={seedPreviewUrl}
                      alt="Captured 3D solar system seed view"
                      className="w-24 h-14 object-cover rounded border border-white/15 shrink-0"
                    />
                  )}
                  <div>
                    <label className="flex items-center gap-2 text-xs text-[#e2e8f0] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useViewportSeed}
                        onChange={(e) => setUseViewportSeed(e.target.checked)}
                        className="accent-[#f59e0b]"
                      />
                      <span>Seed from current 3D solar system frame</span>
                    </label>
                    <div className="text-[11px] text-[#94a3b8] mt-0.5">
                      Compressed 16:9 JPEG (&lt; 45 KB) sent in world_setup
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={captureCurrentView}
                    className="px-3 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-xs text-[#cbd5e1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Recapture Frame
                  </button>
                  <button
                    type="button"
                    disabled={status === 'connecting' || !worldPrompt.trim()}
                    onClick={handleStartStream}
                    className="px-5 py-2.5 rounded-lg bg-[#f59e0b] hover:bg-[#fbbf24] disabled:opacity-50 text-[#090b10] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {status === 'connecting' ? 'Connecting WebRTC...' : 'Start Genie 4 Stream'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Active Live Steering Dock */}
        {status === 'live' && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[min(920px,95vw)] hud-surface rounded-xl p-3 flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {GENIE_MANEUVERS.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => void triggerSteer(m.steerText, m.label)}
                    className="px-3 py-1.5 rounded-md bg-white/[0.07] hover:bg-[#f59e0b]/25 border border-white/10 text-xs text-[#e2e8f0] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <span className="hud-mono text-[#fbbf24] mr-1.5">[{m.keyHint}]</span>
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="text-[11px] text-[#94a3b8]">
                {steerStatus ?? 'WASD Move · Arrows Look · Space/E/Q/R Maneuvers'}
              </div>
            </div>

            <form onSubmit={handleCustomSteerSubmit} className="flex items-center gap-2">
              <label htmlFor="genie-steer-input" className="sr-only">
                Custom world steering prompt
              </label>
              <input
                id="genie-steer-input"
                type="text"
                value={customSteer}
                onChange={(e) => setCustomSteer(e.target.value)}
                placeholder="Steer the live world (e.g. 'Bank left toward the glowing magma planet')"
                className="flex-1 rounded-lg bg-[#090c14] border border-white/15 px-3 py-1.5 text-xs text-[#f1f5f9] placeholder:text-[#64748b] focus:outline-none focus:border-[#f59e0b]"
              />
              <button
                type="submit"
                disabled={!customSteer.trim()}
                className="px-4 py-1.5 rounded-lg bg-[#f59e0b] hover:bg-[#fbbf24] disabled:opacity-45 text-[#090b10] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Steer
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
