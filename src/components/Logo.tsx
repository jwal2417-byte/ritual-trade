import { useId } from "react";
import { cn } from "../utils/cn";

/** The Ritual mark: a 3D orb matching the app's living Orb. */
export function Logo({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 512 512" className={cn("h-9 w-9", className)} aria-hidden>
      <defs>
        <radialGradient id={`${id}-body`} cx="0.35" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#fff6d5" />
          <stop offset="0.18" stopColor="#ffd76b" />
          <stop offset="0.45" stopColor="#ff8f1f" />
          <stop offset="0.7" stopColor="#ff3d81" />
          <stop offset="1" stopColor="#6d28d9" />
        </radialGradient>
        <radialGradient id={`${id}-glint`} cx="0.35" cy="0.35" r="0.5">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx="256" cy="256" r="200" fill={`url(#${id}-body)`} />
      <ellipse cx="196" cy="190" rx="70" ry="48" fill="#fff" opacity="0.42" transform="rotate(-30 196 190)" />
    </svg>
  );
}
