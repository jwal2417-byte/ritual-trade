import { RotateCcw } from "lucide-react";
import { useActions } from "./actions";
import { Button, Sheet } from "./ui";

/** Coming back after a gap: no red numbers, no lecture. One tap restarts the chain. */
export function ComebackSheet({ days }: { days: number }) {
  const actions = useActions();
  return (
    <Sheet
      title="Welcome back"
      onClose={actions.close}
      footer={
        <Button variant="primary" size="xl" className="w-full" onClick={actions.close}>
          <RotateCcw className="h-6 w-6" /> Restart the chain
        </Button>
      }
    >
      <div className="py-2 text-center">
        <p className="font-display text-6xl font-extrabold tracking-tighter text-gradient">{days}</p>
        <p className="text-sm font-semibold uppercase tracking-[0.16em] text-muted">{days === 1 ? "day away" : "days away"}</p>
        <p className="mt-4 font-display text-2xl font-bold leading-tight">No red numbers. No lecture.</p>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
          A break is not a break of character. The Orb kept your seat warm. Log one thing today — a rehearsal, a check, even a single trade — and the chain starts again.
        </p>
      </div>
    </Sheet>
  );
}
