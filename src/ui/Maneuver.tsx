import type { ManeuverType } from "../routing/instructions";

/** Freccia della manovra (SVG, ruotata in base al tipo di svolta). */
const ROT: Partial<Record<ManeuverType, number>> = {
  straight: 0,
  start: 0,
  "slight-left": -45,
  left: -90,
  "sharp-left": -135,
  "slight-right": 45,
  right: 90,
  "sharp-right": 135,
};

export function ManeuverIcon({ type, className }: { type: ManeuverType; className?: string }) {
  if (type === "elevator")
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <rect x="5" y="3" width="22" height="26" rx="4" fill="currentColor" />
        <path d="M12 13l4-5 4 5zM12 19l4 5 4-5z" fill="#fff" />
      </svg>
    );
  if (type === "escalator" || type === "stairs" || type === "ramp")
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <path d={type === "ramp" ? "M4 26 28 10v16z" : "M4 26h6v-5h5v-5h5v-5h8"} fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    );
  if (type === "arrive")
    return (
      <svg viewBox="0 0 32 32" className={className} aria-hidden>
        <path d="M16 3c-5 0-9 4-9 9 0 7 9 17 9 17s9-10 9-17c0-5-4-9-9-9z" fill="#d23b2f" />
        <circle cx="16" cy="12" r="3.5" fill="#fff" />
      </svg>
    );
  const r = ROT[type] ?? 0;
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <g transform={`rotate(${r} 16 16)`}>
        <path d="M16 4l8 9h-5v15h-6V13H8z" fill="currentColor" />
      </g>
    </svg>
  );
}
