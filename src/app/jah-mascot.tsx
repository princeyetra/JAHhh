import Image from "next/image";

export type JahExpression = "happy" | "thinking" | "excited" | "sleepy" | "confused" | "encouraging" | "celebrating" | "waving";
type Props = { expression?: JahExpression; size?: "small" | "medium" | "large"; animation?: boolean; className?: string };

const altText: Record<JahExpression, string> = {
  happy: "JAH, smiling warmly", thinking: "JAH, thinking", excited: "JAH, looking excited", sleepy: "JAH, looking sleepy",
  confused: "JAH, looking confused", encouraging: "JAH, offering encouragement", celebrating: "JAH, celebrating", waving: "JAH, waving hello",
};

export function JahMascot({ expression = "happy", size = "medium", animation = false, className = "" }: Props) {
  const dimensions = { small: 64, medium: 96, large: 136 };
  const motion = expression === "waving" ? " jah-mascot-wave" : expression === "celebrating" ? " jah-mascot-celebrate" : animation ? " jah-mascot-float" : "";
  return <span className={`jah-mascot jah-mascot-${size}${motion}${className ? ` ${className}` : ""}`}>
    <Image src={`/mascot/jah-${expression}.png`} alt={altText[expression]} width={dimensions[size]} height={dimensions[size]} priority={size === "large"} />
  </span>;
}
