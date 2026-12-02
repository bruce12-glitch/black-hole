import React from 'react';

interface TitleOverlayProps {
  onStartFlight: () => void;
  onOpenGenie: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  onStartFlight,
  onOpenGenie,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 sm:p-10 md:p-14">
      {/* Subtle left-side contrast scrim so typography reads crisply over deep space */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-0 left-0 w-full max-w-2xl"
        style={{
          background:
            'linear-gradient(90deg, rgba(5,6,10,0.88) 0%, rgba(5,6,10,0.58) 62%, rgba(5,6,10,0) 100%)',
        }}
      />

      {/* Top safe spacer */}
      <div className="relative z-10" />

      {/* Left-third negative-space anchor: bespoke SVG emblem + clear actions */}
      <main className="relative z-10 max-w-lg pointer-events-auto">
        <div className="mb-5">
          {/* Custom inline SVG hard-sci-fi title emblem with gravitationally lensed horizon arc */}
          <svg
            viewBox="0 0 420 112"
            className="w-full max-w-[390px] h-auto overflow-visible"
            role="img"
            aria-label="Eventide Reach"
          >
            <defs>
              <linearGradient id="horizonArc" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#93c5fd" stopOpacity="0.2" />
                <stop offset="48%" stopColor="#fde68a" stopOpacity="0.95" />
                <stop offset="76%" stopColor="#f59e0b" stopOpacity="0.95" />
                <stop offset="100%" stopColor="#ea580c" stopOpacity="0.15" />
              </linearGradient>
            </defs>
            {/* Gravitational lensing crescent emblem */}
            <path
              d="M 10 20 Q 112 2 222 18"
              fill="none"
              stroke="url(#horizonArc)"
              strokeWidth="2.2"
              strokeLinecap="round"
            />
            <circle cx="48" cy="14" r="5" fill="#05060a" stroke="#f59e0b" strokeWidth="1.6" />
            <text
              x="6"
              y="66"
              fill="#f3f6fb"
              fontFamily="Oxanium, sans-serif"
              fontWeight="700"
              fontSize="44"
              letterSpacing="5.5"
            >
              EVENTIDE
            </text>
            <text
              x="8"
              y="102"
              fill="#f5b963"
              fontFamily="Oxanium, sans-serif"
              fontWeight="600"
              fontSize="26"
              letterSpacing="11.5"
            >
              REACH
            </text>
          </svg>
        </div>

        <p className="text-[15px] leading-relaxed text-[#cfd6e3] max-w-md mb-8">
          Pilot an orbital scout across a living solar system anchored on the edge of a
          supermassive black hole. Weave through ice rings, feel tidal gravity pull, or
          launch a live Genie 4 generative world.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStartFlight();
            }}
            className="px-6 py-3 rounded-lg bg-[#f59e0b] hover:bg-[#fbbf24] active:bg-[#d97706] text-[#090b10] font-semibold text-sm tracking-wide transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#fbbf24]"
          >
            Launch Flight
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenGenie();
            }}
            className="px-5 py-3 rounded-lg hud-surface hover:border-[#f59e0b]/60 text-[#eef1f7] font-medium text-sm tracking-wide transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93c5fd]"
          >
            Genie 4 Live World
          </button>
        </div>
      </main>

      {/* Bottom safe-margin flat borderless inline control hint with subtle bottom scrim */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 h-24"
        style={{
          background:
            'linear-gradient(0deg, rgba(5,6,10,0.88) 0%, rgba(5,6,10,0.4) 55%, rgba(5,6,10,0) 100%)',
        }}
      />
      <div className="relative z-10 text-xs text-[#b5c0d4] tracking-wide flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>W/S Thrust</span>
        <span aria-hidden="true">·</span>
        <span>A/D Yaw</span>
        <span aria-hidden="true">·</span>
        <span>Arrows Pitch</span>
        <span aria-hidden="true">·</span>
        <span>Q/E Roll</span>
        <span aria-hidden="true">·</span>
        <span>Shift / Space Boost</span>
        <span aria-hidden="true">·</span>
        <span>Drag Steer</span>
        <span aria-hidden="true">·</span>
        <span>Enter Start</span>
      </div>
    </div>
  );
};
