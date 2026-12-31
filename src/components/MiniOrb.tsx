import { useEffect, useRef, useState } from "react";
import { cn } from "../utils/cn";

/**
 * A little living orb — the Companion's baby sibling.
 *
 * It is a tiny sun that behaves like a puppy: it hops around on its own,
 * lands with a squash, wags when it lands, wanders a little, comes running
 * when you touch it, and pops little bubbles when it's happy.
 *
 * Same look as the Companion: warm lit-from-inside surface, glass highlight,
 * soft glow bleeding past the edge. Every circle in the app uses this.
 */

type Puppy = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  air: boolean;
  wag: number;
  sq: number;
  nextHop: number;
  nextWander: number;
  mood: number;
  moodLeft: number;
  blink: number;
  blinky: number;
};

export function MiniOrb({
  size = 22,
  done = false,
  calm = false,
  reactive = true,
  label,
  tone,
  color,
  className,
  onClick,
}: {
  size?: number;
  done?: boolean;
  calm?: boolean;
  reactive?: boolean;
  label?: string;
  tone?: string;
  /** Custom solid colour (e.g. a session colour) — overrides the tone palette. */
  color?: string;
  className?: string;
  onClick?: () => void;
}) {
  const ref = useRef<HTMLElement | null>(null);
  const wolf = useRef<Puppy | null>(null);
  const [pressed, setPressed] = useState(false);
  const [spark, setSpark] = useState(0);
  const alive = useRef({ done, calm });
  alive.current = { done, calm };
  const burstCount = useRef(0);

  if (!wolf.current) {
    const seed = Math.random();
    wolf.current = {
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      air: false,
      wag: 0,
      sq: 0,
      nextHop: 0.35 + seed * 1.9,
      nextWander: 0.8 + Math.random() * 2.6,
      mood: seed > 0.65 ? 2 : seed > 0.3 ? 1 : 0,
      moodLeft: 2 + Math.random() * 4,
      blink: 0.8 + Math.random() * 3,
      blinky: 0,
    };
  }

  const jump = (power = 1, sideways = 0) => {
    const p = wolf.current!;
    if (p.air) return;
    p.air = true;
    p.vy = (150 + Math.random() * 80) * Math.sqrt(size / 20) * power;
    p.vx = sideways;
  };
  const jumpRef = useRef(jump);
  jumpRef.current = jump;

  const burst = (n = 3) => {
    burstCount.current = n;
    setSpark((s) => s + 1);
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let last = performance.now();
    let visible = true;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const p = wolf.current!;
      const { done: isDone, calm: isCalm } = alive.current;
      const G = 900 * Math.sqrt(size / 20);
      const range = size * (isCalm ? 0.8 : 1.7);

      p.moodLeft -= dt;
      if (p.moodLeft <= 0) {
        const r = Math.random();
        p.mood = isDone ? 2 : r > 0.6 ? 2 : r > 0.28 ? 1 : 0;
        p.moodLeft = p.mood === 2 ? 1.6 + Math.random() * 2.4 : 2.2 + Math.random() * 3.4;
      }

      p.nextHop -= dt;
      if (p.nextHop <= 0 && !p.air) {
        const playful = p.mood === 2 || isDone;
        const power = isDone ? 1.25 + Math.random() * 0.35 : isCalm ? 0.5 + Math.random() * 0.2 : playful ? 0.9 + Math.random() * 0.5 : 0.65 + Math.random() * 0.35;
        const drift = (Math.random() - 0.5) * size * (isCalm ? 2.2 : 6);
        jumpRef.current(power, drift);
        p.nextHop = isDone ? 0.9 + Math.random() * 1.1 : isCalm ? 1.6 + Math.random() * 1.8 : playful ? 0.55 + Math.random() * 0.9 : 1.2 + Math.random() * 1.8;
        p.wag = (Math.random() - 0.5) * 18;
      }

      p.nextWander -= dt;
      if (p.nextWander <= 0 && !p.air) {
        p.vx += (Math.random() - 0.5) * size * 2.4;
        p.nextWander = 1 + Math.random() * 2.4;
      }

      if (p.air) {
        p.vy -= G * dt;
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        if (p.y <= 0) {
          p.y = 0;
          p.air = false;
          p.sq = Math.min(1, Math.abs(p.vy) / 420 + 0.28);
          p.vy = 0;
          p.vx *= 0.25;
          p.wag = (Math.random() > 0.5 ? 1 : -1) * (6 + Math.random() * 10);
        }
      }

      if (!p.air) {
        p.x += p.vx * dt;
        p.vx *= Math.pow(0.002, dt);
        p.x *= Math.pow(0.32, dt) * (isCalm ? 0.6 : 1);
      }
      if (Math.abs(p.x) > range) {
        p.x = Math.sign(p.x) * range;
        p.vx *= -0.35;
      }

      p.sq += (0 - p.sq) * Math.min(1, dt * 9);
      p.wag += (0 - p.wag) * Math.min(1, dt * 6);

      p.blink -= dt;
      if (p.blink <= 0) {
        p.blinky = 0.14;
        p.blink = 1 + Math.random() * 4;
      }
      if (p.blinky > 0) p.blinky = Math.max(0, p.blinky - dt);

      const stretch = p.air ? Math.min(0.3, Math.abs(p.vy) / 900) : 0;
      const sq = p.sq * 0.32;
      const sx = 1 + sq - stretch * 0.55;
      const sy = 1 - sq + stretch;
      el.style.transform = `translate3d(${p.x.toFixed(2)}px, ${(-p.y).toFixed(2)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)}) rotate(${p.wag.toFixed(1)}deg)`;
      el.style.setProperty("--orb-lift", String(Math.min(1, p.y / (size * 1.7))));
      el.dataset.air = String(p.air);
      raf = requestAnimationFrame(step);
    };

    const io = new IntersectionObserver(([entry]) => {
      const was = visible;
      visible = entry.isIntersecting;
      if (visible && !was) {
        last = performance.now();
        raf = requestAnimationFrame(step);
      } else if (!visible) {
        cancelAnimationFrame(raf);
      }
    });
    io.observe(el);
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [size]);

  useEffect(() => {
    if (!done) return;
    const p = wolf.current!;
    p.mood = 2;
    jump(1.3, (Math.random() - 0.5) * size * 3);
    burst(4);
    const t1 = setTimeout(() => jump(0.95, (Math.random() - 0.5) * size * 3), 320);
    return () => clearTimeout(t1);
  }, [done, size]);

  useEffect(() => {
    if (!pressed) return;
    const t = setTimeout(() => setPressed(false), 420);
    return () => clearTimeout(t);
  }, [pressed]);

  const Tag = onClick ? "button" : "span";
  const bubbles = Array.from({ length: Math.min(4, burstCount.current) });

  return (
    <span className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <Tag
        ref={ref as never}
        {...(onClick
          ? {
              type: "button" as const,
              onClick: () => {
                setPressed(true);
                jump(1.2, (Math.random() - 0.5) * size * 4);
                burst(2);
                onClick();
              },
            }
          : { "aria-hidden": true as const })}
        aria-label={onClick ? label : undefined}
        title={label}
        onPointerEnter={() => {
          setPressed(true);
          if (!wolf.current!.air) jump(0.65);
        }}
        style={{ width: size, height: size, ...(color ? { background: `radial-gradient(circle at 33% 28%, #fff 0%, ${color} 34%, ${color} 60%, rgba(0,0,0,0.35) 100%)` } : null) }}
        className={cn(
          "orb orb-puppy",
          done && "is-done is-spark",
          calm && "is-calm",
          reactive && "is-reactive",
          tone && `is-${tone}`,
          pressed && "is-nudge",
          className,
        )}
      >
        {done && <span className="orb-spark" aria-hidden />}
      </Tag>
      {bubbles.map((_, i) => (
        <span
          key={`${spark}-${i}`}
          className="orb-bubble"
          style={{ left: `${22 + i * 18}%`, ["--bx" as string]: `${(i - 1.5) * size * 0.5}px`, animationDelay: `${i * 60}ms` }}
          aria-hidden
        />
      ))}
    </span>
  );
}
