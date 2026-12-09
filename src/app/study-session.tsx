"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

export type Difficulty = "foundation" | "standard" | "challenge";
export type Question = {
  type: "multiple-choice" | "short-answer" | "true-false" | "challenge";
  question: string;
  topic: string;
  sourceRefs?: string[];
  sourcePages?: number[];
  choices?: string[];
  marks: number;
  answer: string;
  explanation: string;
};
export type StudySet = { title: string; sourceName: string; sourceType?: "pdf" | "docx" | "pptx" | "txt" | "md" | "image" | "pasted"; sourceNotice?: string; unreadablePages?: number[]; visionAvailable?: boolean; mode?: "notes" | "past-paper"; difficulty: Difficulty; questions: Question[]; expectedQuestionCount?: number; generationComplete?: boolean };
export type Grade = { score: number; maxMarks: number; feedback: string; strength: string; improve: string; modelAnswer: string };
export type StudyStats = { streak: number; lastPracticeDay: string; bestPercent: number; completedRounds: number };
const emptyStudyStats: StudyStats = { streak: 0, lastPracticeDay: "", bestPercent: 0, completedRounds: 0 };

type SavedStudyState = {
  studySet: StudySet | null;
  answers: Record<number, string>;
  index: number;
  grades: Grade[] | null;
  difficulty: Difficulty;
  count: number;
  modalOpen: boolean;
  resultVariant: number;
  studyStats?: StudyStats;
};

type StudyContextValue = SavedStudyState & {
  studyStats: StudyStats;
  file: File | null;
  pdfUrl: string;
  ready: boolean;
  fileReady: boolean;
  setFile: (file: File | null) => void;
  sourceText: string;
  setSourceText: (text: string) => void;
  restoreNotice: string;
  setRestoreNotice: (notice: string) => void;
  setStudySet: React.Dispatch<React.SetStateAction<StudySet | null>>;
  setAnswers: React.Dispatch<React.SetStateAction<Record<number, string>>>;
  setIndex: React.Dispatch<React.SetStateAction<number>>;
  setGrades: React.Dispatch<React.SetStateAction<Grade[] | null>>;
  setDifficulty: React.Dispatch<React.SetStateAction<Difficulty>>;
  setCount: React.Dispatch<React.SetStateAction<number>>;
  setModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setResultVariant: React.Dispatch<React.SetStateAction<number>>;
  setStudyStats: React.Dispatch<React.SetStateAction<StudyStats>>;
};

const DATABASE_NAME = "jah-study-session";
const STORE_NAME = "active-session";
const LOCAL_SESSION_KEY = "jah-active-study-state";
const CLIENT_USAGE_KEY = "jah-client-usage-id";
let databasePromise: Promise<IDBDatabase> | null = null;

export function getClientUsageId() {
  if (typeof window === "undefined") return "";
  try {
    let clientId = window.localStorage.getItem(CLIENT_USAGE_KEY);
    if (!clientId) {
      clientId = window.crypto.randomUUID();
      window.localStorage.setItem(CLIENT_USAGE_KEY, clientId);
    }
    return clientId;
  } catch {
    return "";
  }
}

function openDatabase() {
  if (typeof indexedDB === "undefined") return Promise.reject(new Error("Browser storage is unavailable."));
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DATABASE_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
      request.onsuccess = () => {
        request.result.onversionchange = () => { request.result.close(); databasePromise = null; };
        resolve(request.result);
      };
      request.onerror = () => { databasePromise = null; reject(request.error ?? new Error("Could not open browser storage.")); };
      request.onblocked = () => { databasePromise = null; reject(new Error("Browser storage is busy.")); };
    });
  }
  return databasePromise;
}

async function readRecord<T>(key: string): Promise<T | undefined> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const request = transaction.objectStore(STORE_NAME).get(key);
    request.onsuccess = () => resolve(request.result as T | undefined);
    request.onerror = () => reject(request.error ?? new Error("Could not read the saved study session."));
  });
}

async function writeRecord(key: string, value: unknown) {
  const database = await openDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    if (value === undefined) transaction.objectStore(STORE_NAME).delete(key);
    else transaction.objectStore(STORE_NAME).put(value, key);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the study session."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Saving the study session was interrupted."));
  });
}

const StudyContext = createContext<StudyContextValue | null>(null);

export function StudySessionProvider({ children }: { children: React.ReactNode }) {
  const [file, setFileState] = useState<File | null>(null);
  const [sourceText, setSourceTextState] = useState("");
  const [pdfUrl, setPdfUrl] = useState("");
  const [studySet, setStudySet] = useState<StudySet | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [index, setIndex] = useState(0);
  const [grades, setGrades] = useState<Grade[] | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>("standard");
  const [count, setCount] = useState(5);
  const [modalOpen, setModalOpen] = useState(false);
  const [resultVariant, setResultVariant] = useState(0);
  const [studyStats, setStudyStats] = useState<StudyStats>(emptyStudyStats);
  const [ready, setReady] = useState(false);
  const [fileReady, setFileReady] = useState(false);
  const [restoreNotice, setRestoreNotice] = useState("");
  const currentObjectUrl = useRef("");
  const userFileChanged = useRef(false);

  const setFile = useCallback((nextFile: File | null) => {
    userFileChanged.current = true;
    if (currentObjectUrl.current) URL.revokeObjectURL(currentObjectUrl.current);
    currentObjectUrl.current = nextFile ? URL.createObjectURL(nextFile) : "";
    setFileState(nextFile);
    setPdfUrl(currentObjectUrl.current);
  }, []);

  useEffect(() => {
    let active = true;
    const restoreState = window.setTimeout(() => {
      try {
        const raw = window.localStorage.getItem(LOCAL_SESSION_KEY);
        if (raw) {
          const saved = JSON.parse(raw) as SavedStudyState;
          const restoredCount = saved.count ?? 5;
          const restoredSet = saved.studySet ?? null;
          const incomplete = Boolean(restoredSet && (
            restoredSet.generationComplete === false ||
            (restoredSet.expectedQuestionCount !== undefined && restoredSet.questions.length !== restoredSet.expectedQuestionCount) ||
            (restoredSet.generationComplete === undefined && restoredSet.expectedQuestionCount === undefined && restoredSet.mode !== "past-paper" && restoredSet.questions.length < restoredCount)
          ));
          if (incomplete && restoredSet) {
            const expected = restoredSet.expectedQuestionCount ?? restoredCount;
            setRestoreNotice(`A saved quiz was incomplete (${restoredSet.questions.length} of ${expected} questions). Your file is still here; build a fresh set before exporting.`);
          }
          setStudySet(incomplete ? null : restoredSet);
          setAnswers(incomplete ? {} : saved.answers ?? {});
          setIndex(incomplete ? 0 : saved.index ?? 0);
          setGrades(incomplete ? null : saved.grades ?? null);
          setDifficulty(saved.difficulty ?? "standard");
          setCount([5, 10, 15].includes(restoredCount) ? restoredCount : restoredCount <= 5 ? 5 : restoredCount <= 10 ? 10 : 15);
          setResultVariant(saved.resultVariant ?? 0);
          setStudyStats(saved.studyStats ?? emptyStudyStats);
          setModalOpen(Boolean(!incomplete && saved.modalOpen && saved.studySet));
        }
      } catch (error) {
        console.warn("JAH could not restore the saved study state:", error);
      } finally {
        if (active) setReady(true);
      }
      void readRecord<File>("file").then((savedFile) => {
        if (active && !userFileChanged.current) setFile(savedFile instanceof File ? savedFile : null);
      }).catch((error) => {
        console.warn("JAH could not restore the local PDF:", error);
      }).finally(() => {
        void readRecord<string>("sourceText").then((savedText) => {
          if (active) setSourceTextState(typeof savedText === "string" ? savedText : "");
        }).catch((error) => {
          console.warn("JAH could not restore the pasted notes:", error);
        }).finally(() => {
          if (active) setFileReady(true);
        });
      });
    }, 0);
    return () => { active = false; window.clearTimeout(restoreState); };
  }, [setFile]);

  useEffect(() => () => {
    if (currentObjectUrl.current) URL.revokeObjectURL(currentObjectUrl.current);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const saved: SavedStudyState = { studySet, answers, index, grades, difficulty, count, modalOpen, resultVariant, studyStats };
    const saveNow = () => {
      try { window.localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify(saved)); }
      catch (error) { console.warn("JAH could not save your study progress:", error); }
    };
    const timer = window.setTimeout(saveNow, 100);
    window.addEventListener("pagehide", saveNow);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", saveNow);
    };
  }, [ready, studySet, answers, index, grades, difficulty, count, modalOpen, resultVariant, studyStats]);

  useEffect(() => {
    if (!fileReady) return;
    void writeRecord("file", file ?? undefined).catch((error) => console.warn("JAH could not keep the local PDF available:", error));
  }, [fileReady, file]);

  useEffect(() => {
    if (!fileReady) return;
    const timer = window.setTimeout(() => {
      void writeRecord("sourceText", sourceText || undefined).catch((error) => console.warn("JAH could not keep the pasted notes available:", error));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [fileReady, sourceText]);

  const value = useMemo(() => ({
    file, pdfUrl, studySet, answers, index, grades, difficulty, count, modalOpen, resultVariant, studyStats, ready, fileReady, sourceText, restoreNotice, setRestoreNotice,
    setFile, setStudySet, setAnswers, setIndex, setGrades, setDifficulty, setCount, setModalOpen,
    setResultVariant, setStudyStats, setSourceText: setSourceTextState,
  }), [file, pdfUrl, studySet, answers, index, grades, difficulty, count, modalOpen, resultVariant, studyStats, ready, fileReady, sourceText, restoreNotice, setFile, setSourceTextState]);

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>;
}

export function useStudySession() {
  const context = useContext(StudyContext);
  if (!context) throw new Error("useStudySession must be used inside StudySessionProvider.");
  return context;
}
