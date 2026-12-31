import { useEffect, useState } from "react";
import { cn } from "../utils/cn";

/**
 * A small living orb used wherever a section needs checking.
 * It breathes on its own and reacts to hover, press and completion.
 */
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
  const [pressed, setPressed] = useState(false);
  useEffect(() => {
    if (!pressed) return;
    const t = setTimeout(() => setPressed(false), 420);
    return () => clearTimeout(t);
  }, [pressed]);
  const Tag = onClick ? "button" : "span";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick: () => { setPressed(true); onClick(); } } : { "aria-hidden": true })}
      aria-label={onClick ? label : undefined}
      title={label}
      onPointerEnter={() => setPressed(true)}
      style={{ width: size, height: size, animationDelay: `${(size % 7) * -0.31}s, ${(size % 5) * -0.47}s` }}
      className={cn("mini-orb shrink-0", reactive && "is-reactive", calm && "is-calm", done && "is-done", pressed && "scale-125", className)}
    />
  );
}
