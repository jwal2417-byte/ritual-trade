import { Copy, Share2 } from "lucide-react";
import { weeklyLetter } from "../lib/letter";
import { download } from "../lib/files";
import { dayKey } from "../lib/date";
import { useData } from "../lib/store";
import { useActions } from "./actions";
import { Button, Sheet } from "./ui";

/** The Weekly Letter — a page written to you, not a dashboard. */
export function LetterSheet() {
  const data = useData();
  const actions = useActions();
  const letter = weeklyLetter(data);

  const asText = () =>
    [
      `Ritual — Weekly Letter (${letter.period})`,
      "",
      letter.greeting,
      "",
      ...letter.paras.flatMap((p) => [p, ""]),
      `Question: ${letter.question}`,
      "",
      letter.signature,
    ].join("\n");

  const share = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: `Ritual — ${letter.period}`, text: asText() });
        return;
      }
      await navigator.clipboard.writeText(asText());
      actions.toast("Letter copied. Paste it to your partner.");
    } catch {
      /* cancelled */
    }
  };

  return (
    <Sheet
      title="Weekly Letter"
      onClose={actions.close}
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Button variant="primary" size="lg" onClick={() => void share()}>
            <Share2 className="h-5 w-5" /> Share
          </Button>
          <Button size="lg" onClick={() => download(`ritual-letter-${dayKey()}.txt`, new Blob([asText()], { type: "text/plain;charset=utf-8" }))}>
            <Copy className="h-5 w-5" /> Save as text
          </Button>
        </div>
      }
    >
      <article className="relative overflow-hidden rounded-[26px] border border-line bg-surface-2/60 p-5">
        <span aria-hidden className="absolute -right-10 -top-10 h-36 w-36 rounded-full bg-[radial-gradient(circle,var(--a1),transparent_70%)] opacity-25" />
        <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-muted">Ritual · {letter.period}</p>
        <p className="mt-3 font-display text-2xl font-extrabold tracking-tight">{letter.greeting}</p>
        <div className="serif mt-2 space-y-3 text-[17px] leading-relaxed">
          {letter.paras.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </div>
        <div className="mt-4 rounded-2xl bg-surface p-3">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted">This week's question</p>
          <p className="mt-1 font-display text-lg font-bold leading-snug">{letter.question}</p>
        </div>
        <div className="mt-4 flex items-end justify-between gap-3">
          <p className="serif text-sm text-muted">{letter.signature}</p>
          <div className="text-right">
            <p className="font-display text-3xl font-extrabold leading-none tracking-tight text-gradient">{letter.number.value}</p>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-muted">{letter.number.label}</p>
          </div>
        </div>
      </article>
      <p className="mt-3 text-center text-xs text-muted">Same week, same letter. It changes when you do.</p>
    </Sheet>
  );
}
