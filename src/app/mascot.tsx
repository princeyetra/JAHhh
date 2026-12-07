import mascotCopy from "../data/mascot-copy.json";
import { Mascot as MascotImage, type MascotPose as ImagePose } from "./ui";

export type MascotReactionId = (typeof mascotCopy.reactions)[number]["id"];
export type MascotPose = (typeof mascotCopy.poses)[number];

type MascotVariables = Partial<Record<"name" | "score" | "n" | "topic", string>>;

function selectReaction(id: MascotReactionId, variantIndex: number, variables: MascotVariables) {
  const reaction = mascotCopy.reactions.find((item) => item.id === id);
  const variant = reaction?.variants[((variantIndex % (reaction?.variants.length ?? 1)) + (reaction?.variants.length ?? 1)) % (reaction?.variants.length ?? 1)];
  const fallback = mascotCopy.variables;
  const values = {
    name: variables.name ?? fallback.name.fallback,
    score: variables.score ?? fallback.score.fallback,
    n: variables.n ?? fallback.n.fallback,
    topic: variables.topic ?? fallback.topic.fallback,
  };
  const fill = (text: string) => text.replace(/\{(name|score|n|topic)\}/g, (_, key: keyof typeof values) => values[key]);
  return {
    pose: (reaction?.pose ?? "reading") as MascotPose,
    headline: variant ? fill(variant.headline) : "Keep going.",
    subtext: variant ? fill(variant.subtext) : "One step at a time.",
  };
}

export function MascotMessage({
  reaction,
  variantIndex = 0,
  variables,
  override,
  compact = false,
  className = "",
}: {
  reaction: MascotReactionId;
  variantIndex?: number;
  variables?: MascotVariables;
  override?: { headline: string; subtext: string };
  compact?: boolean;
  className?: string;
}) {
  const selected = selectReaction(reaction, variantIndex, variables ?? {});
  const copy = override ?? selected;
  return <div className={`mascot-message${compact ? " mascot-message-compact" : ""}${className ? ` ${className}` : ""}`} role="status" aria-live="polite">
    <MascotImage pose={imagePose(selected.pose)} loading={className.includes("hero") ? "eager" : "lazy"} className={`mascot-art mascot-pose-${selected.pose}`} />
    <span><strong>{copy.headline}</strong><small>{copy.subtext}</small></span>
  </div>;
}

function imagePose(pose: MascotPose): ImagePose {
  if (pose === "wrong" || pose === "close") return "encouraging";
  if (pose === "perfect" || pose === "win") return "celebrating";
  return "reading";
}

function MascotArt({ pose }: { pose: MascotPose }) {
  const winning = pose === "win";
  const concerned = pose === "wrong" || pose === "close";
  const reading = pose === "reading";
  const perfect = pose === "perfect";
  return <svg className={`mascot-art mascot-pose-${pose}`} viewBox="0 0 104 104" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id={`mascot-paper-${pose}`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#fff568" /><stop offset=".55" stopColor="#ffd829" /><stop offset="1" stopColor="#f3a900" /></linearGradient>
      <linearGradient id={`mascot-side-${pose}`} x1="0" y1="0" x2="1" y2="0"><stop stopColor="#e58d05" /><stop offset="1" stopColor="#f9b80c" /></linearGradient>
      <filter id={`mascot-shadow-${pose}`} x="-35%" y="-35%" width="180%" height="190%"><feDropShadow dx="0" dy="4" stdDeviation="2.4" floodColor="#5c300b" floodOpacity=".28" /></filter>
    </defs>
    <ellipse cx="54" cy="95" rx="31" ry="5" fill="#3f321b2b" />
    {winning && <g fill="#dda944"><path d="m17 21 2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6Z" /><path d="m87 32 1.5 4.5 4.5 1.5-4.5 1.5L87 44l-1.5-5.5L81 38l4.5-1.5L87 32Z" /></g>}
    <g filter={`url(#mascot-shadow-${pose})`}>
      <path d="m23 27 8-10h47l8 10v55H23Z" fill={`url(#mascot-side-${pose})`} stroke="#38203c" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="m31 17 3-4h43l4 4" fill="none" stroke="#38203c" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M29 24 34 19h44v61H29Z" fill="#e58e07" stroke="#38203c" strokeWidth="2.6" strokeLinejoin="round" />
      <path d="m33 21 4-4h43l5 6v60H34Z" fill={`url(#mascot-paper-${pose})`} stroke="#38203c" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M34 24h48" stroke="#fff5a5" strokeWidth="2" opacity=".8" />
      {[42,49,56,63].map((y) => <path key={y} d={`M43 ${y}h32`} stroke="#e9a411" strokeWidth="1.2" strokeLinecap="round" opacity=".76" />)}
      <path d="M44 37q5 3 10 0m8 0q5 3 10 0" fill="none" stroke="#42223e" strokeWidth="2.1" strokeLinecap="round" />
      <ellipse cx="51" cy="46" rx="7.1" ry="9.4" fill="#fff8ed" stroke="#462343" strokeWidth="1.4" />
      <ellipse cx="68" cy="46" rx="7.1" ry="9.4" fill="#fff8ed" stroke="#462343" strokeWidth="1.4" />
      <ellipse cx="52" cy="48" rx="4.8" ry="6.7" fill="#421e42" />
      <ellipse cx="69" cy="48" rx="4.8" ry="6.7" fill="#421e42" />
      <circle cx="53.2" cy="45.7" r="2" fill="#fff" /><circle cx="70.2" cy="45.7" r="2" fill="#fff" />
      {concerned ? <path d="M57 62q4-4 8 0" fill="none" stroke="#57213d" strokeWidth="2.4" strokeLinecap="round" /> : <path d="M56 60q6 7 12 0" fill="none" stroke="#57213d" strokeWidth="2.4" strokeLinecap="round" />}
      <g className="mascot-quill"><path d="m85 45 8-15 7-3-3 8-8 13" fill="#ee6930" stroke="#43203e" strokeWidth="2" strokeLinejoin="round" /><path d="m92 30 7-3-3 8" fill="#ffb453" stroke="#43203e" strokeWidth="1.5" strokeLinejoin="round" /></g>
      <path d="M91 47q9 2 8 10-2 7-9 5l-4-6" fill="#fff6ed" stroke="#43203e" strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M88 51q4 3 4 8m2-9q4 4 3 8" fill="none" stroke="#dab99f" strokeWidth="1.4" strokeLinecap="round" />
      <path d="m40 72 10-4 10 2 10-4 9 5-5 10H40Z" fill="#ffe15a" stroke="#43203e" strokeWidth="2" strokeLinejoin="round" />
      {[39,48,57,66,75].map((x) => <g key={x} fill="none" stroke="#43203e" strokeWidth="1.8"><path d={`M${x} 18c-4-3-4-9 0-11 4-2 8 2 7 6-1 3-3 5-5 5`} /><path d={`M${x + 3} 18c-3-4-2-8 1-9 3-1 5 2 4 5`} /></g>)}
    </g>
    {reading && <path d="m15 35 2.1 5.9L23 43l-5.9 2.1L15 51l-2.1-5.9L7 43l5.9-2.1L15 35Z" fill="#dda944" />}
    {perfect && <g fill="#dda944"><path d="m19 55 1.5 4.5L25 61l-4.5 1.5L19 67l-1.5-4.5L13 61l4.5-1.5L19 55Z" /><path d="m91 71 1.2 3.4 3.3 1.1-3.3 1.2L91 80l-1.1-3.3-3.4-1.2 3.4-1.1L91 71Z" /></g>}
  </svg>;
}
