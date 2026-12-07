"use client";

import Image from "next/image";
import type { ButtonHTMLAttributes, DragEventHandler, KeyboardEventHandler, ReactNode } from "react";

export type IconName = "arrow" | "arrowLeft" | "arrowRight" | "check" | "close" | "copy" | "download" | "edit" | "file" | "spark" | "upload" | "warning";

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, ReactNode> = {
    arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
    arrowLeft: <><path d="M19 12H5"/><path d="m11 18-6-6 6-6"/></>,
    arrowRight: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    close: <><path d="m18 6-12 12"/><path d="m6 6 12 12"/></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
    download: <><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/></>,
    edit: <><path d="m15 5 4 4"/><path d="M4 20h4l11-11a2.8 2.8 0 0 0-4-4L4 16v4Z"/></>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h8"/></>,
    spark: <><path d="m12 3 1.7 5.3L19 10l-5.3 1.7L12 17l-1.7-5.3L5 10l5.3-1.7L12 3Z"/><path d="m19 16 .8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16Z"/></>,
    upload: <><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M20 16.5v3A1.5 1.5 0 0 1 18.5 21h-13A1.5 1.5 0 0 1 4 19.5v-3"/></>,
    warning: <><path d="m10.3 3.9-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3.1l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></>,
  };
  return <svg className="jah-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{paths[name]}</svg>;
}

type ButtonVariant = "primary" | "secondary" | "quiet" | "icon";
export function Button({ variant = "primary", className = "", children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant }) {
  return <button {...props} className={`jah-button jah-button-${variant} ${className}`.trim()}>{children}</button>;
}

export function Chip({ selected = false, className = "", children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return <button {...props} aria-pressed={selected} className={`jah-chip${selected ? " is-selected" : ""} ${className}`.trim()}>{children}</button>;
}

export function Card({ className = "", children, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={`jah-card ${className}`.trim()}>{children}</div>;
}

export function AnswerOption({ letter, selected, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { letter: string; selected: boolean }) {
  return <button {...props} type="button" aria-pressed={selected} className={`jah-answer-option${selected ? " is-selected" : ""} ${props.className ?? ""}`.trim()}><span className="jah-answer-radio" aria-hidden="true">{selected && <Icon name="check" size={16}/>}</span><span className="jah-answer-letter">{letter}</span><span className="jah-answer-copy">{children}</span></button>;
}

export function ProgressDots({ total, current, answered = [], onSelect, canVisit }: { total: number; current: number; answered?: number[]; onSelect?: (index: number) => void; canVisit?: (index: number) => boolean }) {
  return <nav className="jah-progress-dots" aria-label="Question navigation">{Array.from({ length: total }, (_, index) => <button key={index} type="button" className={`${index === current ? "is-current" : ""}${answered.includes(index) ? " is-answered" : ""}`} aria-current={index === current ? "step" : undefined} aria-label={`Question ${index + 1}${answered.includes(index) ? ", answered" : ", not answered"}`} onClick={() => onSelect?.(index)} disabled={!onSelect || Boolean(canVisit && !canVisit(index))}>{index + 1}</button>)}</nav>;
}

export function Dropzone({ className = "", hasFile = false, onDragOver, onDrop, onKeyDown, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { hasFile?: boolean; onDragOver?: DragEventHandler<HTMLButtonElement>; onDrop?: DragEventHandler<HTMLButtonElement>; onKeyDown?: KeyboardEventHandler<HTMLButtonElement> }) {
  return <button {...props} type="button" onDragOver={onDragOver} onDrop={onDrop} onKeyDown={onKeyDown} className={`dropzone jah-dropzone${hasFile ? " has-file" : ""} ${className}`.trim()}>{children}</button>;
}

export function Toast({ message }: { message: string }) {
  return message ? <div className="copy-toast jah-toast" role="status" aria-live="polite"><span><Icon name="check" size={18}/></span>{message}</div> : null;
}

export function Modal({ label, onClose, children, footer, className = "" }: { label: string; onClose: () => void; children: ReactNode; footer?: ReactNode; className?: string }) {
  return <div className="study-dialog-backdrop jah-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className={`study-dialog jah-modal ${className}`.trim()} role="dialog" aria-modal="true" aria-label={label}>{children}{footer}</section></div>;
}

export function ScoreRing({ score, max, className = "" }: { score: number; max: number; className?: string }) {
  const percent = max ? Math.min(100, Math.max(0, Math.round((score / max) * 100))) : 0;
  return <div className={`jah-score-ring ${className}`.trim()} style={{ "--score-percent": `${percent}%` } as React.CSSProperties} role="img" aria-label={`Score ${score} out of ${max}, ${percent} percent`}><span className="jah-score-ring-inner"><strong>{score}<i>/</i>{max}</strong><small>marks</small></span></div>;
}

export type MascotPose = "challenging" | "celebrating" | "encouraging" | "reading";
const mascotAlt: Record<MascotPose, string> = {
  challenging: "JAH’s note mascot cheering you on in a challenge.",
  celebrating: "JAH’s note mascot celebrating your progress.",
  encouraging: "JAH’s note mascot encouraging you to keep learning.",
  reading: "JAH’s note mascot reading course material.",
};
export function Mascot({ pose, loading = "lazy", className = "", alt }: { pose: MascotPose; loading?: "eager" | "lazy"; className?: string; alt?: string }) {
  return <Image src={`/mascot/${pose}.webp`} width={500} height={500} alt={alt ?? mascotAlt[pose]} loading={loading} sizes="(max-width: 580px) 96px, 160px" className={`jah-mascot ${className}`.trim()} />;
}
