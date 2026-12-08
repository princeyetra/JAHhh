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
