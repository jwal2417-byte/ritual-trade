import { useEffect, useRef, useState } from "react";
import { cn } from "../utils/cn";

/**
 * A small living orb. It doesn't just breathe: it hops on its own, wanders
 * a little along the ground, squashes when it lands, and hops higher when
 * you tap it. `calm` orbs wander less, `done` orbs glow and celebrate.
 */

type Baby = {
  x: number; // px from rest (ground position)
  y: number; // px upward from the ground
  vx: number;
  vy: number;
  airborne: boolean;
  nextHop: number; // seconds until next hop
  nextWalk: number; // seconds until next walk direction
  squash: number; // current squash amount (1 = fully squashed)
  scale: number; // extra pop scale (on tap/complete)
};

const GRAVITY = 900; // px/s^2
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function MiniOrb({
  size = 22,
  done = false,
  calm = false,
  reactive = true,
  label,
  className,
  onClick,
}: {
  size?: number;
  done?: boolean;
  calm?: boolean;
  reactive?: boolean;
  label?: string;
  className?: string;
  onClick?: () => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const baby = useRef<Baby | null>(null);
  const [pressed, setPressed] = useState(false);
  const doneRef = useRef(done);
  const calmRef = useRef(calm);
  doneRef.current = done;
  calmRef.current = calm;

  // Give each orb its own personality so they don't move in sync.
  if (!baby.current) {
    const seed = Math.random();
    baby.current = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      airborne: false,
      nextHop: 0.6 + seed * 2.4,
      nextWalk: 1 + Math.random() * 3,
      squash: 0,
      scale: 1,
    };
  }

  /** Launch the orb upward. `power` 1 = normal hop. */
  const hop = (power = 1, drift = 0) => {
    const b = baby.current!;
    if (b.airborne) return;
    b.airborne = true;
    b.vy = (160 + Math.random() * 90) * Math.sqrt(size / 22) * power;
    b.vx = drift;
  };
  const hopRef = useRef(hop);
  hopRef.current = hop;

  // Physics loop — runs only while this orb is on screen.
  useEffect(() => {
    const el = ref.current;
    if (!el || reduceMotion()) return;
    let raf = 0;
    let last = performance.now();
    let visible = true;
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const b = baby.current!;
      const isCalm = calmRef.current;
      const range = size * (isCalm ? 0.9 : 1.6);
      const ground = 0;

      // Timers
      b.nextHop -= dt;
      b.nextWalk -= dt;
      if (b.nextHop <= 0 && !b.airborne) {
        const drift = (Math.random() - 0.5) * size * (isCalm ? 2.5 : 7);
        hopRef.current(isCalm ? 0.55 : 0.8 + Math.random() * 0.5, drift);
        b.nextHop = isCalm ? 1.4 + Math.random() * 1.8 : 0.7 + Math.random() * 1.6;
      }
      if (b.nextWalk <= 0) {
        // Calm orbs only shuffle close to home; lively ones roam a little.
        b.vx += (Math.random() - 0.5) * size * 3;
        b.nextWalk = 1.2 + Math.random() * 2.4;
      }

      if (b.airborne) {
        b.vy -= GRAVITY * dt * Math.sqrt(size / 22);
        b.y += b.vy * dt;
        b.x += b.vx * dt;
        if (b.y <= ground) {
          b.y = 0;
          b.airborne = false;
          b.squash = Math.min(1, Math.abs(b.vy) / 420 + 0.25);
          b.vy = 0;
          b.vx *= 0.25;
        }
      }

      // Grounded: drift back toward home, damp, decay squash.
      if (!b.airborne) {
        b.x += b.vx * dt;
        b.vx *= Math.pow(0.001, dt);
        b.x *= Math.pow(0.35, dt) * (isCalm ? 0.6 : 1);
      }
      // Keep the orb within its little territory so it never escapes its row.
      if (Math.abs(b.x) > range) {
        b.x = Math.sign(b.x) * range;
        b.vx *= -0.3;
      }
      b.squash += (0 - b.squash) * Math.min(1, dt * 10);
      b.scale += (1 - b.scale) * Math.min(1, dt * 8);

      // Airborne: stretch on the way up and down; grounded: squash.
      const stretch = b.airborne ? Math.min(0.28, Math.abs(b.vy) / 900) : 0;
      const sq = b.squash * 0.3;
      const sx = (1 + sq + b.scale - 1) * (1 - stretch * 0.6);
      const sy = (1 - sq + b.scale - 1) * (1 + stretch);
      el.style.transform = `translate3d(${b.x}px, ${-b.y}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      el.style.setProperty("--orb-lift", String(Math.min(1, b.y / (size * 1.6))));
      raf = requestAnimationFrame(step);
    };
    const loop = (now: number) => step(now);
    const io = new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was) {
        last = performance.now();
        raf = requestAnimationFrame(loop);
      } else if (!visible) {
        cancelAnimationFrame(raf);
      }
    });
    io.observe(el);
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [size]);

  // A joyful double-hop when marked done.
  useEffect(() => {
    if (!done) return;
    const b = baby.current!;
    b.scale = 1.35;
    hop(1.35, (Math.random() - 0.5) * size * 3);
    const t = setTimeout(() => hop(0.9, (Math.random() - 0.5) * size * 3), 320);
    return () => clearTimeout(t);
  }, [done, size]);

  // Hover: a small nudge hop.
  useEffect(() => {
    if (!pressed) return;
    const t = setTimeout(() => setPressed(false), 420);
    return () => clearTimeout(t);
  }, [pressed]);

  const Tag = onClick ? "button" : "span";
  return (
    <span className="inline-grid place-items-center" style={{ width: size, height: size }}>
      <Tag
        ref={ref as never}
        {...(onClick
          ? {
              type: "button" as const,
              onClick: () => {
                setPressed(true);
                hop(1.2, (Math.random() - 0.5) * size * 4);
                onClick();
              },
            }
          : { "aria-hidden": true as const })}
        aria-label={onClick ? label : undefined}
        title={label}
        onPointerEnter={() => {
          setPressed(true);
          if (!baby.current!.airborne) hop(0.6);
        }}
        style={{ width: size, height: size }}
        className={cn("mini-orb shrink-0", reactive && "is-reactive", calm && "is-calm", done && "is-done", pressed && "is-nudge", className)}
      >
        {done && <span className="orb-spark" aria-hidden />}
      </Tag>
    </span>
  );
}
