"use client";

import { createContext, useContext, useMemo, useState } from "react";

export type Difficulty = "foundation" | "standard" | "challenge";
export type Question = {
  type: "multiple-choice" | "short-answer" | "true-false" | "challenge";
  question: string;
  topic: string;
  sourcePages: number[];
  choices?: string[];
  marks: number;
  answer: string;
  explanation: string;
};
export type StudySet = { title: string; sourceName: string; difficulty: Difficulty; questions: Question[] };
export type Grade = { score: number; maxMarks: number; feedback: string; strength: string; improve: string; modelAnswer: string };

type StudyContextValue = {
  file: File | null;
  setFile: (file: File | null) => void;
  studySet: StudySet | null;
  setStudySet: (studySet: StudySet | null) => void;
};

const StudyContext = createContext<StudyContextValue | null>(null);

export function StudySessionProvider({ children }: { children: React.ReactNode }) {
  const [file, setFile] = useState<File | null>(null);
  const [studySet, setStudySet] = useState<StudySet | null>(null);
  const value = useMemo(() => ({ file, setFile, studySet, setStudySet }), [file, studySet]);
  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudySession() {
  const context = useContext(StudyContext);
  if (!context) throw new Error("useStudySession must be used inside StudySessionProvider.");
  return context;
}
