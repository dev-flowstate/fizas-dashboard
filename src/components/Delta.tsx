import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

/** Change against the period of the same length just before. Works on any background. */
export function Delta({ now, before, days }: { now: number; before: number | undefined; days: number }) {
  if (before === undefined) return null;
  const span = days === 1 ? "the day before" : `the ${days} days before`;
  if (now === before) return <p className="flex items-center gap-1 text-xs opacity-80"><Minus className="size-3.5" /> Same as {span}</p>;
  const up = now > before;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  // A percentage of zero, or across a change of sign, would mislead.
  const change = before > 0 && now >= 0 ? `${Math.round((Math.abs(now - before) / before) * 100).toLocaleString("en-US")}% ${up ? "more" : "less"} than` : `${up ? "Up" : "Down"} on`;
  return <p className="flex items-center gap-1 text-xs opacity-80"><Icon className="size-3.5 shrink-0" /> {change} {span}</p>;
}
