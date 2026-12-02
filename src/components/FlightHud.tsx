import React from 'react';
import { WAYPOINTS } from '../sim/solarSystemConfig';
import type { TelemetrySnapshot } from '../scene/SpaceWorldEngine';

interface FlightHudProps {
  telemetry: TelemetrySnapshot;
  muted: boolean;
  dockOpen: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onResetOrbit: () => void;
  onToggleDock: () => void;
  onJumpWaypoint: (waypointId: string) => void;
  onToggleAssist: () => void;
  onOpenGenie: () => void;
}

export const FlightHud: React.FC<FlightHudProps> = ({
  telemetry,
  muted,
  dockOpen,
  onToggleMute,
  onPause,
  onResetOrbit,
  onToggleDock,
  onJumpWaypoint,
  onToggleAssist,
  onOpenGenie,
}) => {
  const speedInt = Math.round(telemetry.speed * 10);
  const boostSegments = 8;
  const filledSegments = Math.round((telemetry.boostEnergy / 100) * boostSegments);

  const showBlackHoleWarning = telemetry.tidalPull > 0.16;
  const showRingNotice = telemetry.insideGasGiantRings;
  const showCoronaWarning = telemetry.starHeat > 0.25;

  const redShiftAlpha = Math.min(0.75, telemetry.redShift * 0.72);
  const tidalGlowAlpha = Math.min(0.45, telemetry.tidalPull * 0.36);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Peripheral tidal amber / event-horizon red-shift vignette (zero clutter at cruise) */}
      {(tidalGlowAlpha > 0.02 || redShiftAlpha > 0.02) && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none transition-opacity duration-150"
          style={{
            boxShadow: `inset 0 0 ${Math.round(90 + telemetry.redShift * 140)}px rgba(${
              telemetry.redShift > 0.2 ? '234, 62, 34' : '245, 158, 11'
            }, ${Math.max(tidalGlowAlpha, redShiftAlpha).toFixed(3)})`,
          }}
        />
      )}

      {/* Emergency Warp Recovery flash & notice */}
      {telemetry.warpRecoveryActive && (
        <div
          role="status"
          className="fixed inset-0 z-30 flex items-center justify-center pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at center, rgba(186,230,253,0.34) 0%, rgba(5,6,10,0.45) 75%)',
          }}
        >
          <div className="hud-surface-amber px-6 py-3.5 rounded-lg text-center">
            <div className="text-xs uppercase tracking-[0.2em] text-[#fbbf24] font-semibold">
              Event Horizon Proximity
            </div>
            <div className="text-lg font-semibold text-[#f8fafc] mt-0.5">
              Emergency Warp Recovery Complete
            </div>
          </div>
        </div>
      )}

      {/* Subtle center flight boresight reticle */}
      <div
        aria-hidden="true"
        className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-45"
      >
        <svg width="32" height="32" viewBox="0 0 32 32">
          <circle cx="16" cy="16" r="10" fill="none" stroke="#dbeafe" strokeWidth="1" strokeDasharray="3 5" />
          <circle cx="16" cy="16" r="1.4" fill="#fbbf24" />
        </svg>
      </div>

      {/* Top-Left Compact Telemetry Cluster */}
      <div className="fixed top-5 left-5 sm:top-6 sm:left-6 flex flex-col gap-2.5 max-w-[260px]">
        <div className="flex items-end gap-4">
          <div>
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#9aa6ba] font-medium">
              Velocity
            </div>
            <div className="flex items-baseline gap-1.5">
              <span
                data-testid="hud-speed"
                className="hud-numeral text-3xl sm:text-4xl font-bold text-[#f4f7fc] leading-none"
              >
                {speedInt}
              </span>
              <span className="hud-mono text-xs text-[#9aa6ba]">m/s</span>
            </div>
          </div>

          <div className="pb-1">
            <div className="text-[11px] uppercase tracking-[0.16em] text-[#9aa6ba] font-medium mb-1.5">
              Boost
            </div>
            <div
              className="flex items-center gap-1"
              role="meter"
              aria-label="Boost energy"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(telemetry.boostEnergy)}
            >
              {Array.from({ length: boostSegments }).map((_, i) => (
                <span
                  key={i}
                  className={`block h-2.5 w-2 rounded-[2px] transition-colors duration-100 ${
                    i < filledSegments
                      ? 'bg-[#7dd3fc]'
                      : 'bg-[#1e2636] border border-white/10'
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Unboxed clean metadata line (Zero-Pill discipline) */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#cbd5e1] hud-mono">
          <span data-testid="hud-sector" className="text-[#f8fafc] font-medium">
            {telemetry.nearestBodyName}
          </span>
          <span aria-hidden="true" className="text-[#64748b]">·</span>
          <span>{Math.round(telemetry.nearestBodyDistance)} km</span>
          <span aria-hidden="true" className="text-[#64748b]">·</span>
          <span>{telemetry.gravityG.toFixed(1)} G</span>
        </div>

        {/* Contextual physical hazard alerts (explicit text + icon, never hue-only) */}
        {showBlackHoleWarning && (
          <div
            role="alert"
            className="hud-surface-amber rounded-md px-3 py-2 text-xs text-[#fde68a] flex items-center gap-2"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" className="shrink-0">
              <path
                d="M12 3L2 20h20L12 3z"
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path d="M12 9v5M12 17h.01" stroke="#fde68a" strokeWidth="2" strokeLinecap="round" />
            </svg>
            <span className="font-medium">
              {telemetry.redShift > 0.35
                ? 'Horizon Red-Shift — Burn Boost to Escape'
                : 'Black Hole Gravity Pull — Use Boost to Slingshot'}
            </span>
          </div>
        )}

        {!showBlackHoleWarning && showRingNotice && (
          <div className="hud-surface rounded-md px-3 py-1.5 text-xs text-[#bae6fd] flex items-center gap-2">
            <svg width="15" height="15" viewBox="0 0 24 24" className="shrink-0">
              <ellipse cx="12" cy="12" rx="10" ry="4" fill="none" stroke="#7dd3fc" strokeWidth="1.8" transform="rotate(-18 12 12)" />
              <circle cx="12" cy="12" r="3" fill="#e0f2fe" />
            </svg>
            <span>Inside Boreas Ice-Rock Ring Field</span>
          </div>
        )}

        {!showBlackHoleWarning && !showRingNotice && showCoronaWarning && (
          <div className="hud-surface-amber rounded-md px-3 py-1.5 text-xs text-[#fed7aa]">
            Solis-IV Corona Proximity — High Thermal Flux
          </div>
        )}
      </div>

      {/* Top-Right Compact Utility Icon Buttons (Mute [M], Reset [R], Pause [P]) */}
      <div className="fixed top-5 right-5 sm:top-6 sm:right-6 flex items-center gap-2 pointer-events-auto">
        <button
          type="button"
          tabIndex={-1}
          aria-label={muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
          title={muted ? 'Unmute (M)' : 'Mute (M)'}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleMute();
          }}
          className="w-10 h-10 rounded-lg hud-surface hover:border-white/30 flex items-center justify-center text-[#dce4f0] transition-colors cursor-pointer"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M11 5L6 9H3v6h3l5 4V5z" strokeLinejoin="round" />
            {muted ? (
              <path d="M16 9l5 6M21 9l-5 6" strokeLinecap="round" />
            ) : (
              <path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13" strokeLinecap="round" />
            )}
          </svg>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Reset ship to Pelagia orbit (R)"
          title="Reset Orbit (R)"
          onClick={(e) => {
            e.currentTarget.blur();
            onResetOrbit();
          }}
          className="w-10 h-10 rounded-lg hud-surface hover:border-white/30 flex items-center justify-center text-[#dce4f0] transition-colors cursor-pointer"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M3 12a9 9 0 103-6.7L3 8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M3 3v5h5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>

        <button
          type="button"
          tabIndex={-1}
          aria-label="Pause simulation (P)"
          title="Pause (P)"
          onClick={(e) => {
            e.currentTarget.blur();
            onPause();
          }}
          className="w-10 h-10 rounded-lg hud-surface hover:border-white/30 flex items-center justify-center text-[#dce4f0] transition-colors cursor-pointer"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        </button>
      </div>

      {/* Unified Collapsible Bottom Flight Dock (Zero side-panel occlusion) */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 w-[min(940px,95vw)] flex flex-col items-center pointer-events-none">
        <button
          type="button"
          tabIndex={-1}
          aria-expanded={dockOpen}
          onClick={(e) => {
            e.currentTarget.blur();
            onToggleDock();
          }}
          className="pointer-events-auto mb-1.5 px-3 py-1 rounded-md hud-surface text-[11px] font-medium text-[#b8c4d8] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          {dockOpen ? 'Hide Controls (H)' : 'Show Controls (H)'}
        </button>

        {dockOpen && (
          <div className="pointer-events-auto w-full hud-surface rounded-xl px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto max-w-full pb-0.5 sm:pb-0">
              {WAYPOINTS.map((wp) => {
                const isNear = telemetry.nearestBodyId === wp.bodyId;
                return (
                  <button
                    key={wp.id}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onJumpWaypoint(wp.id);
                    }}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isNear
                        ? 'bg-[#f59e0b] text-[#090b10]'
                        : 'bg-white/[0.05] text-[#d6deeb] hover:bg-white/[0.12]'
                    }`}
                  >
                    {wp.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleAssist();
                }}
                className="px-3 py-1.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-[#d6deeb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {telemetry.flightAssist ? 'Assist: On' : 'Assist: Zero-G'}
              </button>

              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onOpenGenie();
                }}
                className="px-3.5 py-1.5 rounded-md bg-[#1e293b] hover:bg-[#334155] border border-[#f59e0b]/45 text-xs font-semibold text-[#fde68a] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Genie 4 World
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
