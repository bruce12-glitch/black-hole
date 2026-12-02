import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SpaceWorldEngine,
  type EngineMode,
  type TelemetrySnapshot,
} from './scene/SpaceWorldEngine';
import { TitleOverlay } from './components/TitleOverlay';
import { FlightHud } from './components/FlightHud';
import { PauseModal } from './components/PauseModal';
import { GenieWorldModal } from './components/GenieWorldModal';

const INITIAL_TELEMETRY: TelemetrySnapshot = {
  speed: 0,
  boostEnergy: 100,
  gravityG: 0.2,
  nearestBodyId: 'pelagia',
  nearestBodyName: 'Pelagia',
  nearestBodyDistance: 34,
  blackHoleDistance: 840,
  tidalPull: 0,
  redShift: 0,
  insideGasGiantRings: false,
  flightAssist: true,
  warpRecoveryActive: false,
  starHeat: 0,
};

function getInitialMode(): EngineMode {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      return 'playing';
    }
  }
  return 'title';
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<SpaceWorldEngine | null>(null);
  const previousModeRef = useRef<EngineMode>('title');

  const [mode, setMode] = useState<EngineMode>(getInitialMode);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(INITIAL_TELEMETRY);
  const [muted, setMuted] = useState(false);
  const [dockOpen, setDockOpen] = useState(true);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Keep document.body.dataset.state synced with the active game state machine
  useEffect(() => {
    const bodyState = mode === 'genie' ? 'playing' : mode;
    document.body.dataset.state = bodyState;
  }, [mode]);

  // Mount Three.js engine once inside an isolated sibling ref container
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new SpaceWorldEngine(el, {
      onTelemetry: (next) => setTelemetry(next),
      onWebGlError: (msg) => setWebglError(msg),
    });
    engineRef.current = engine;

    if (getInitialMode() === 'playing') {
      engine.setMode('playing');
    }

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push mode changes cleanly into the running engine without tearing down WebGL
  useEffect(() => {
    engineRef.current?.setMode(mode);
  }, [mode]);

  const handleStartFlight = useCallback(() => {
    engineRef.current?.unlockAudio();
    document.body.dataset.state = 'playing';
    setMode('playing');
  }, []);

  const handleOpenGenie = useCallback(() => {
    previousModeRef.current = mode === 'genie' ? 'playing' : mode;
    setMode('genie');
  }, [mode]);

  const handleCloseGenie = useCallback(() => {
    const next = previousModeRef.current === 'title' ? 'title' : 'playing';
    setMode(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleResetOrbit = useCallback(() => {
    engineRef.current?.resetShipToSafeSpawn(true);
    if (mode === 'paused') {
      setMode('playing');
    }
  }, [mode]);

  const handleJumpWaypoint = useCallback((waypointId: string) => {
    engineRef.current?.jumpToWaypoint(waypointId);
  }, []);

  const handleToggleAssist = useCallback(() => {
    const nextAssist = engineRef.current?.toggleFlightAssist();
    if (typeof nextAssist === 'boolean') {
      setTelemetry((prev) => ({ ...prev, flightAssist: nextAssist }));
    }
  }, []);

  const handleCaptureSeed = useCallback(() => {
    return engineRef.current?.captureSeedJpeg() ?? null;
  }, []);

  // Global keyboard shortcuts (Title Enter/Space start, Playing P/Esc pause, M mute, H dock, R reset)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (mode === 'title') {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          handleStartFlight();
        }
        return;
      }

      if (mode === 'playing') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          setMode('paused');
        } else if (e.code === 'KeyM') {
          e.preventDefault();
          handleToggleMute();
        } else if (e.code === 'KeyH') {
          e.preventDefault();
          setDockOpen((prev) => !prev);
        } else if (e.code === 'KeyR') {
          e.preventDefault();
          handleResetOrbit();
        }
        return;
      }

      if (mode === 'paused') {
        if (e.code === 'Escape' || e.code === 'KeyP') {
          e.preventDefault();
          setMode('playing');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, handleStartFlight, handleToggleMute, handleResetOrbit]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#05060a]">
      {/* Isolated WebGL canvas mount — never re-mounts on HUD state updates */}
      <div
        ref={mountRef}
        className="fixed inset-0 w-full h-full"
        aria-label="3D solar system and supermassive black hole flight viewport"
      />

      {webglError && (
        <div
          role="alert"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-50 hud-surface-amber rounded-lg px-4 py-2 text-xs text-[#fde68a]"
        >
          {webglError}
        </div>
      )}

      {mode === 'title' && (
        <TitleOverlay
          onStartFlight={handleStartFlight}
          onOpenGenie={handleOpenGenie}
        />
      )}

      {mode === 'playing' && (
        <FlightHud
          telemetry={telemetry}
          muted={muted}
          dockOpen={dockOpen}
          onToggleMute={handleToggleMute}
          onPause={() => setMode('paused')}
          onResetOrbit={handleResetOrbit}
          onToggleDock={() => setDockOpen((prev) => !prev)}
          onJumpWaypoint={handleJumpWaypoint}
          onToggleAssist={handleToggleAssist}
          onOpenGenie={handleOpenGenie}
        />
      )}

      {mode === 'paused' && (
        <PauseModal
          telemetry={telemetry}
          onResume={() => setMode('playing')}
          onResetOrbit={handleResetOrbit}
          onReturnTitle={() => {
            engineRef.current?.resetShipToSafeSpawn(true);
            setMode('title');
          }}
        />
      )}

      {mode === 'genie' && (
        <GenieWorldModal
          captureSeedFrame={handleCaptureSeed}
          onClose={handleCloseGenie}
        />
      )}
    </div>
  );
}
