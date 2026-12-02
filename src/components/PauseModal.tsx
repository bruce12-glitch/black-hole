import React from 'react';
import type { TelemetrySnapshot } from '../scene/SpaceWorldEngine';

interface PauseModalProps {
  telemetry: TelemetrySnapshot;
  onResume: () => void;
  onResetOrbit: () => void;
  onReturnTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  telemetry,
  onResume,
  onResetOrbit,
  onReturnTitle,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
      className="fixed inset-0 z-30 flex items-center justify-center p-6"
      style={{ background: 'rgba(4, 6, 12, 0.72)' }}
    >
      <div className="hud-surface rounded-xl w-full max-w-md p-6 sm:p-7">
        <h2
          id="pause-title"
          className="text-2xl font-bold tracking-wide text-[#f8fafc]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Flight Paused
        </h2>
        <p className="text-sm text-[#9ca7ba] mt-1">
          Orbital physics and thruster loops are suspended.
        </p>

        <div className="grid grid-cols-3 gap-3 my-6 py-4 border-y border-white/10">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#94a3b8]">Velocity</div>
            <div className="hud-mono text-base font-semibold text-[#f8fafc] mt-0.5">
              {Math.round(telemetry.speed * 10)} m/s
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#94a3b8]">Sector</div>
            <div className="text-sm font-semibold text-[#f8fafc] mt-0.5 truncate">
              {telemetry.nearestBodyName}
            </div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wider text-[#94a3b8]">Black Hole</div>
            <div className="hud-mono text-base font-semibold text-[#fbbf24] mt-0.5">
              {Math.round(telemetry.blackHoleDistance)} km
            </div>
          </div>
        </div>

        <div className="text-xs text-[#9ca7ba] mb-6 leading-relaxed">
          W/S Thrust · A/D Yaw · Arrows Pitch · Q/E Roll · Shift or Space Boost · X Brake · Drag to Steer
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex-1 px-4 py-2.5 rounded-lg bg-[#f59e0b] hover:bg-[#fbbf24] text-[#090b10] font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Resume Flight
          </button>
          <button
            type="button"
            onClick={onResetOrbit}
            className="px-4 py-2.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.14] text-[#e2e8f0] font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Reset Orbit
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="px-4 py-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] text-[#cbd5e1] font-medium text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
};
