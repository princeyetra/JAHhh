"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { getClientUsageId, useStudySession, type Difficulty, type Grade, type Question, type StudySet } from "./study-session";
import { MascotMessage } from "./mascot";
import { PwaRegister } from "./pwa-register";
import { AnswerOption, Button, Card, Chip, Dropzone, Icon, Mascot, Modal, ProgressDots, ScoreRing, Toast } from "./ui";
import { apiErrorMessage, readApiJson } from "@/lib/api-response";

const levels: Difficulty[] = ["foundation", "standard", "challenge"];
const levelNames: Record<Difficulty, string> = { foundation: "Foundation", standard: "Standard", challenge: "Challenge" };
const typeNames: Record<Question["type"], string> = { "multiple-choice": "MULTIPLE CHOICE", "short-answer": "SHORT ANSWER", "true-false": "TRUE OR FALSE", challenge: "CHALLENGE QUESTION" };
const buildProgressCopy = {
  auto: [
    { headline: "Reading your material", subtext: "Checking whether it is notes or a question paper." },
    { headline: "Preparing your study set", subtext: "Choosing practice questions or structured answers." },
    { headline: "Checking every answer", subtext: "Reviewing explanations and source references." },
  ],
  notes: [
    { headline: "Reading your material", subtext: "Checking pages and notes for the key ideas." },
    { headline: "Building your study set", subtext: "Writing questions from your course material." },
    { headline: "Checking every answer", subtext: "Reviewing explanations and source references." },
  ],
  "past-paper": [
    { headline: "Reading every page", subtext: "Finding the original questions and subparts." },
    { headline: "Preparing structured answers", subtext: "Keeping each answer with its question." },
    { headline: "Checking every answer", subtext: "Reviewing the working and explanations." },
  ],
};
const PENDING_BUILD_KEY = "jah-pending-build";
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
function screenForPath(path: string) { if (path.startsWith("/quiz/")) return "quiz"; if (path === "/building") return "building"; if (path === "/results") return "results"; if (path === "/review") return "review"; if (path.startsWith("/challenge")) return "challenge"; return "home"; }
function isExplicitUncertainty(answer: string) {
  const normalized = answer.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  return /^(?:no idea|i have no idea|i don't know|i do not know|i dont know|idk|not sure|i'm not sure|i am not sure|unsure|pass)(?: yet)?$/.test(normalized);
}
function localDateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function pdfPageNumber(ref: string) { return ref.match(/^(?:PDF )?Page (\d+)(?:, diagram)?$/i)?.[1]; }
function exactChoiceGrade(question: Question, selected: string): Grade {
  const answerLetter = question.answer.trim().match(/^([A-D])(?:[.)]\s*|$)/i)?.[1]?.toUpperCase();
  const selectedLetter = selected.trim().match(/^([A-D])(?:[.)]\s*|$)/i)?.[1]?.toUpperCase();
  const normalize = (value: string) => value.replace(/^[A-D][.)]\s+/i, "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
  const answerChoice = question.choices?.find((choice) => normalize(choice) === normalize(question.answer));
  const correct = answerLetter ? answerLetter === selectedLetter : answerChoice ? normalize(answerChoice) === normalize(selected) : normalize(question.answer) === normalize(selected);
  return { score: correct ? question.marks : 0, maxMarks: question.marks, feedback: correct ? "That’s right." : "Not quite yet.", strength: correct ? "You selected the keyed answer." : "Use the explanation to revisit this idea.", improve: correct ? "Keep applying this concept." : `Review: ${question.answer}`, modelAnswer: question.answer };
}

function ImageReadWarning({ studySet, onRetry, busy }: { studySet: StudySet; onRetry: () => void; busy: boolean }) {
  if (!studySet.sourceNotice) return null;
  return <div className="source-notice-wrap"><p className="source-notice" role="note">{studySet.sourceNotice}</p>{studySet.unreadablePages?.length && studySet.visionAvailable && <button className="source-retry-button" type="button" onClick={onRetry} disabled={busy}>{busy ? <><span className="spinner" /> Reading images</> : "Read images more carefully"}</button>}</div>;
}

function ResultQuestionReview({
  question,
  questionIndex,
  grade,
  studentAnswer,
  pdfUrl,
  openByDefault,
}: {
  question: Question;
  questionIndex: number;
  grade: Grade;
  studentAnswer: string;
  pdfUrl: string;
  openByDefault: boolean;
}) {
  const [flagOpen, setFlagOpen] = useState(false);
  const [feedbackKind, setFeedbackKind] = useState<"question" | "marking">("question");
  const [feedbackDetails, setFeedbackDetails] = useState("");
  const [feedbackLoading, setFeedbackLoading] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState("");
  const uncertain = isExplicitUncertainty(studentAnswer);
  const isCorrect = grade.score === grade.maxMarks;

  async function sendFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFeedbackLoading(true);
    setFeedbackMessage("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: feedbackKind, topic: question.topic, question: question.question, details: feedbackDetails }),
      });
      await readApiJson<{ success?: boolean }>(response, "Could not save the report.");
      setFeedbackMessage("Thanks. Your report is saved for review.");
      setFeedbackDetails("");
      setFlagOpen(false);
    } catch (cause) {
      setFeedbackMessage(cause instanceof Error ? cause.message : "Could not save the report. Please try again.");
    } finally {
      setFeedbackLoading(false);
    }
  }

  return <details className={`dialog-review ${isCorrect ? "review-correct" : "review-needs-work"}`} open={openByDefault}>
    <summary><span>Q{questionIndex + 1}</span><b>{grade.score}/{grade.maxMarks}</b><span>{question.question}</span><i>{isCorrect ? "Nailed it" : "Review answer"}</i></summary>
    <div>
      <p className="review-explanation"><strong>Why it’s correct</strong>{question.explanation}</p>
      <MascotMessage reaction={isCorrect ? "correct" : "wrong"} variantIndex={questionIndex} compact className="mascot-answer-reaction" override={uncertain ? { headline: "Let’s learn this one.", subtext: "You were honest. Here’s the key idea." } : undefined} />
      <p><strong>Topic</strong>{question.topic}</p>
      <p><strong>Your answer</strong>{studentAnswer}</p>
      <p><strong>{uncertain ? "Starting point" : "What you got right"}</strong>{grade.strength}</p>
      <p><strong>Correct answer</strong>{question.answer}</p>
      <p><strong>Feedback</strong>{grade.feedback}</p>
      <p><strong>To level up</strong>{grade.improve}</p>
      <p><strong>Full model answer</strong>{grade.modelAnswer}</p>
      <div className="question-source-links">{(question.sourceRefs ?? question.sourcePages?.map((page) => `PDF page ${page}`) ?? []).map((ref) => { const pdfPage = pdfPageNumber(ref); return pdfPage && pdfUrl ? <a key={ref} href={`${pdfUrl}#page=${pdfPage}`} target="_blank" rel="noreferrer">Open {ref} ↗</a> : <span key={ref}>{ref}</span>; })}</div>
      <div className="question-feedback"><button type="button" className="question-flag-toggle" aria-expanded={flagOpen} onClick={() => { setFlagOpen((open) => !open); setFeedbackMessage(""); }}>Report a question or marking issue</button>
        {flagOpen && <form className="question-flag-form" onSubmit={sendFeedback}><label>What should we review?<select value={feedbackKind} onChange={(event) => setFeedbackKind(event.target.value as "question" | "marking")}><option value="question">The question or answer is unclear</option><option value="marking">My answer was marked unfairly</option></select></label><label>Optional note<textarea value={feedbackDetails} onChange={(event) => setFeedbackDetails(event.target.value)} maxLength={1200} rows={2} placeholder="Tell us what seemed off." /></label><p>Saved privately for review. Your name and PDF are not attached.</p><div><button type="submit" className="dialog-primary" disabled={feedbackLoading}>{feedbackLoading ? "Sending…" : "Send report"}</button><button type="button" className="dialog-secondary" disabled={feedbackLoading} onClick={() => setFlagOpen(false)}>Cancel</button></div></form>}
        {feedbackMessage && <small className="question-feedback-status" role="status">{feedbackMessage}</small>}
      </div>
    </div>
  </details>;
}

function PastPaperAnswerGuide({ questions, pdfUrl }: { questions: Question[]; pdfUrl: string }) {
  return <div className="study-dialog-body answer-guide-body">
    <div className="dialog-kicker">PAST PAPER ANSWER GUIDE <span>·</span> {questions.length} ANSWERS</div>
    <p className="answer-guide-intro">Work through the answers and reasoning, then revisit the linked pages in your paper.</p>
    <div className="answer-guide-list">{questions.map((item, index) => <article className="answer-guide-item" key={`${index}-${item.topic}`}>
      <div className="answer-guide-meta"><span>ANSWER {index + 1} · {item.topic}</span><b>{item.marks} {item.marks === 1 ? "MARK" : "MARKS"}</b></div>
      <h3>{item.question}</h3>
      {item.choices?.length ? <ol className="answer-guide-choices" type="A">{item.choices.map((choice) => <li key={choice}>{choice}</li>)}</ol> : null}
      <section className="answer-guide-answer"><strong>STRUCTURED ANSWER</strong><p>{item.answer}</p></section>
      <section className="answer-guide-reasoning"><strong>WHY</strong><p>{item.explanation}</p></section>
      <div className="question-source-links">{(item.sourceRefs ?? item.sourcePages?.map((page) => `PDF page ${page}`) ?? []).map((ref) => { const pdfPage = pdfPageNumber(ref); return pdfPage && pdfUrl ? <a key={ref} href={`${pdfUrl}#page=${pdfPage}`} target="_blank" rel="noreferrer">Open {ref} ↗</a> : <span key={ref}>{ref}</span>; })}</div>
    </article>)}</div>
  </div>;
}

function ExportSheet({ studySet, answers, onClose }: { studySet: StudySet; answers: Record<number, string>; onClose: () => void }) {
  const [format, setFormat] = useState<"questions" | "inline" | "key">("inline");
  const [includeAnswers, setIncludeAnswers] = useState(false);
  const isAnswerGuide = studySet.mode === "past-paper";
  const download = () => window.print();
  return <Modal label="Export as PDF" onClose={onClose} className="export-sheet">
    <header className="export-sheet-header"><div><p className="dialog-kicker">{isAnswerGuide ? "SAVE YOUR ANSWER GUIDE" : "TAKE YOUR PRACTICE WITH YOU"}</p><h2>{isAnswerGuide ? "Download answer guide" : "Export as PDF"}</h2><p className="dialog-subtitle">{studySet.sourceName} · {studySet.questions.length} {isAnswerGuide ? "answers" : "questions"}</p></div><Button variant="icon" aria-label="Close export sheet" onClick={onClose}><Icon name="close"/></Button></header>
    <div className="export-sheet-body"><fieldset><legend>{isAnswerGuide ? "Your PDF includes" : "Choose what to include"}</legend>
      {isAnswerGuide ? <div className="export-choice selected"><Icon name="check"/><span>Every question, structured answer, and explanation</span></div> : <>
      {([ ["questions", "Questions only"], ["inline", "Questions with answers"], ["key", "Questions first with an answer key at the end"] ] as const).map(([value, label]) => <label key={value} className={`export-choice${format === value ? " selected" : ""}`}><input type="radio" name="export-format" value={value} checked={format === value} onChange={() => setFormat(value)}/><span>{label}</span></label>)}
      </>}
      </fieldset>{!isAnswerGuide && <label className="export-checkbox"><input type="checkbox" checked={includeAnswers} onChange={(event) => setIncludeAnswers(event.target.checked)}/><span>Include my answers</span></label>}<div className="export-preview"><strong>Preview</strong><p>{isAnswerGuide ? "Complete answer guide" : format === "questions" ? "Questions only" : format === "inline" ? "Questions with answers" : "Questions + answer key at end"}</p><small>{isAnswerGuide ? "Structured answers and explanations are included." : includeAnswers ? "Your submitted responses will appear with the questions." : "Your responses will not appear in the PDF."}</small><span>{studySet.questions.length} {isAnswerGuide ? "answers" : "questions"} · {studySet.questions.reduce((sum, item) => sum + item.marks, 0)} marks</span></div></div>
    <footer className="export-sheet-actions"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={download}><Icon name="download"/> {isAnswerGuide ? "Download PDF" : "Download / Print"}</Button></footer>
    <div className="jah-print-document" aria-hidden="true">
      <header className="print-document-header"><span>JAH · STUDY SMARTER</span><span>{isAnswerGuide ? "Past paper answer guide" : `${studySet.difficulty} practice · ${studySet.questions.length} questions`}</span></header>
      <h1>{studySet.title}</h1><p className="print-document-source">{studySet.sourceName}</p>
      <div className="print-document-rule" />
      {studySet.questions.map((question, index) => <article className="print-question" key={`${index}-${question.question}`}>
        <div className="print-question-meta"><span>{isAnswerGuide ? "ANSWER" : "QUESTION"} {index + 1}</span><span>{question.marks} {question.marks === 1 ? "MARK" : "MARKS"}</span></div>
        <h2>{question.question}</h2>
        {question.choices?.length ? <ol className="print-choices" type="A">{question.choices.map((choice, choiceIndex) => <li key={choiceIndex}>{choice}</li>)}</ol> : null}
        {includeAnswers && answers[index] && <p className="print-student-answer"><b>Your answer</b><br/>{answers[index]}</p>}
        {(isAnswerGuide || format === "inline") && <div className="print-model-answer"><p><b>{isAnswerGuide ? "Structured answer" : "Answer"}</b><br/>{question.answer}</p><p><b>Explanation</b><br/>{question.explanation}</p></div>}
      </article>)}
      {!isAnswerGuide && format === "key" && <section className="print-answer-key"><h2>Answer key and explanations</h2>{studySet.questions.map((question, index) => <article key={index}><h3>Question {index + 1}</h3><p><b>Answer:</b> {question.answer}</p><p><b>Explanation:</b> {question.explanation}</p></article>)}</section>}
      <footer className="print-document-footer"><span>JAH · Your personal study coach</span><span>{studySet.questions.length} questions · {studySet.questions.reduce((sum, question) => sum + question.marks, 0)} marks</span></footer>
    </div>
  </Modal>;
}

export default function Home() {
  const { file, setFile, sourceText, setSourceText, studySet, setStudySet, answers, setAnswers, index, setIndex, grades, setGrades, difficulty, setDifficulty, count, setCount, modalOpen, setModalOpen, resultVariant, setResultVariant, studyStats, setStudyStats, pdfUrl, fileReady, restoreNotice, setRestoreNotice } = useStudySession();
  const [loading, setLoading] = useState<"generate" | "submit" | "challenge" | "">("");
  const [error, setError] = useState("");
  const [challengeLink, setChallengeLink] = useState("");
  const [challengeNotice, setChallengeNotice] = useState("");
  const [challengeOwnerName, setChallengeOwnerName] = useState("");
  const [copyToast, setCopyToast] = useState("");
  const [processingStep, setProcessingStep] = useState(0);
  const [inputMode, setInputMode] = useState<"upload" | "paste" | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [practiceMode, setPracticeMode] = useState<"auto" | "notes" | "past-paper">("auto");
  const [interruptedBuild, setInterruptedBuild] = useState(false);
  const [routePath, setRoutePath] = useState("/");
  const [buildingRest, setBuildingRest] = useState(false);
  const routePathRef = useRef("/");
  const lastScreenRef = useRef("home");
  const screenStartedAt = useRef(0);
  const generationStartedAt = useRef(0);
  const activeInputMode = inputMode ?? (sourceText.trim() && !file ? "paste" : "upload");
  const [direction, setDirection] = useState<"next" | "previous">("next");
  const fileInput = useRef<HTMLInputElement>(null);
  const copyToastTimer = useRef<number | null>(null);

  const sendAnonymousEvent = useCallback((type: "screen_exit" | "first_question", screen: string, elapsedMs: number) => {
    try { void fetch("/api/events", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, screen, elapsedMs: Math.max(0, Math.round(elapsedMs)) }), keepalive: true }).catch(() => undefined); } catch { /* Analytics never blocks study. */ }
  }, []);

  const navigateTo = useCallback((path: string, replace = false) => {
    if (typeof window === "undefined") return;
    const nextScreen = screenForPath(path);
    if (lastScreenRef.current !== nextScreen && screenStartedAt.current) sendAnonymousEvent("screen_exit", lastScreenRef.current, performance.now() - screenStartedAt.current);
    lastScreenRef.current = nextScreen;
    screenStartedAt.current = performance.now();
    if (replace) window.history.replaceState({}, "", path); else if (window.location.pathname !== path) window.history.pushState({}, "", path);
    routePathRef.current = path;
    setRoutePath(path);
  }, [sendAnonymousEvent]);

  useEffect(() => {
    const initialPath = window.location.pathname;
    routePathRef.current = initialPath;
    const initialRouteTimer = window.setTimeout(() => setRoutePath(initialPath), 0);
    const handlePopState = () => {
      const nextPath = window.location.pathname;
      const previousPath = routePathRef.current;
      if (screenForPath(previousPath) === "quiz" && screenForPath(nextPath) !== "quiz" && !window.confirm("Leave? Your progress is saved.")) {
        window.history.pushState({}, "", previousPath);
        return;
      }
      const nextScreen = screenForPath(nextPath);
      if (lastScreenRef.current !== nextScreen && screenStartedAt.current) sendAnonymousEvent("screen_exit", lastScreenRef.current, performance.now() - screenStartedAt.current);
      lastScreenRef.current = nextScreen; screenStartedAt.current = performance.now();
      setRoutePath(nextPath);
      routePathRef.current = nextPath;
    };
    window.addEventListener("popstate", handlePopState);
    return () => { window.clearTimeout(initialRouteTimer); window.removeEventListener("popstate", handlePopState); };
  }, [sendAnonymousEvent]);

  useEffect(() => {
    if (!restoreNotice) return;
    const timer = window.setTimeout(() => {
      setError(restoreNotice);
      setRestoreNotice("");
      navigateTo("/");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [restoreNotice, setRestoreNotice, navigateTo]);

  useEffect(() => {
    if (routePath === "/") {
      void fetch("/health", { cache: "no-store" }).catch(() => undefined);
    }
  }, [routePath]);

  useEffect(() => {
    if (!studySet) return;
    const screen = screenForPath(routePath);
    const nextScreenStart = performance.now();
    if (!screenStartedAt.current) screenStartedAt.current = nextScreenStart;
    lastScreenRef.current = screen;
    if (screen === "quiz") {
      const parsedIndex = Number(routePath.split("/").pop()) - 1;
      if (Number.isInteger(parsedIndex) && parsedIndex >= 0 && parsedIndex < studySet.questions.length) setIndex(parsedIndex);
      setModalOpen(true);
    } else if (screen === "results" || screen === "review") setModalOpen(true);
    else setModalOpen(false);
  }, [routePath, studySet, setIndex, setModalOpen]);

  useEffect(() => {
    if (!modalOpen || !studySet || grades || screenForPath(routePath) !== "quiz") return;
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.matches("input, textarea, select, button, [contenteditable=true]")) return;
      if (event.key === "ArrowLeft" && index > 0) { event.preventDefault(); moveTo(index - 1); }
      else if (event.key === "ArrowRight" && index < studySet.questions.length - 1) { event.preventDefault(); moveTo(index + 1); }
      else if (/^[a-d]$/i.test(event.key) && question?.choices?.length) {
        const choiceIndex = event.key.toUpperCase().charCodeAt(0) - 65;
        if (choiceIndex < question.choices.length) { event.preventDefault(); updateAnswer(index, `${event.key.toUpperCase()}. ${question.choices[choiceIndex]}`); }
      } else if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        if (lastQuestion) void submitAnswers(); else if (index < studySet.questions.length - 1) moveTo(index + 1);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  });

  useEffect(() => {
    const onPageHide = () => {
      if (screenStartedAt.current) sendAnonymousEvent("screen_exit", lastScreenRef.current, performance.now() - screenStartedAt.current);
    };
    window.addEventListener("pagehide", onPageHide);
    return () => window.removeEventListener("pagehide", onPageHide);
  }, [sendAnonymousEvent]);

  useEffect(() => {
    if (!fileReady) return;
    try {
      const raw = window.localStorage.getItem(PENDING_BUILD_KEY);
      if (!raw) return;
      const pending = JSON.parse(raw) as { mode?: unknown; difficulty?: unknown; count?: unknown };
      const timer = window.setTimeout(() => {
        if (pending.mode === "auto" || pending.mode === "notes" || pending.mode === "past-paper") setPracticeMode(pending.mode);
        if (levels.includes(pending.difficulty as Difficulty)) setDifficulty(pending.difficulty as Difficulty);
        if ([3, 5, 8, 10, 15].includes(Number(pending.count))) setCount(Number(pending.count));
        setInterruptedBuild(true);
        setError("Your previous build was interrupted. Your material is restored; you can resume when you’re ready.");
      }, 0);
      return () => window.clearTimeout(timer);
    } catch {
      window.localStorage.removeItem(PENDING_BUILD_KEY);
    }
  }, [fileReady, setCount, setDifficulty]);

  useEffect(() => {
    if (loading !== "generate") return;
    const interval = window.setInterval(() => setProcessingStep((step) => step + 1), 6500);
    return () => window.clearInterval(interval);
  }, [loading]);

  useEffect(() => () => {
    if (copyToastTimer.current !== null) window.clearTimeout(copyToastTimer.current);
  }, []);

  function showCopyToast(message: string) {
    setCopyToast(message);
    if (copyToastTimer.current !== null) window.clearTimeout(copyToastTimer.current);
    copyToastTimer.current = window.setTimeout(() => {
      setCopyToast("");
      copyToastTimer.current = null;
    }, 2400);
  }

  function chooseFile(next?: File) {
    if (!next) return;
    const extension = next.name.toLowerCase().split(".").pop();
    const acceptedMime: Record<string, string[]> = { pdf: ["application/pdf", ""], docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/zip", "application/octet-stream", ""], pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/zip", "application/octet-stream", ""], txt: ["text/plain", "application/octet-stream", ""], md: ["text/markdown", "text/plain", "application/octet-stream", ""], png: ["image/png", "application/octet-stream", ""], jpg: ["image/jpeg", "application/octet-stream", ""], jpeg: ["image/jpeg", "application/octet-stream", ""], webp: ["image/webp", "application/octet-stream", ""] };
    if (!extension || !acceptedMime[extension] || !acceptedMime[extension].includes(next.type)) { setError("That file type isn’t supported. Choose a PDF, Word or PowerPoint file, JPG, PNG, WebP, .txt, or .md file."); return; }
    if (next.size > MAX_UPLOAD_BYTES) { setError("That file is over 20 MB. Choose a smaller file to continue."); return; }
    setFile(next); setSourceText(""); setStudySet(null); setGrades(null); setAnswers({}); setError(""); setModalOpen(false);
  }

  function clearFile() {
    setFile(null);
    window.localStorage.removeItem(PENDING_BUILD_KEY);
    setInterruptedBuild(false);
  }

  function choosePasteMode() {
    setInputMode("paste");
    setFile(null);
    setError("");
  }

  async function generateSet(nextDifficulty = difficulty, nextCount = count, followUp?: Array<{ topic: string; question: string; studentAnswer: string; correctAnswer: string; explanation: string; sourceRefs: string[] }>, visionPages?: number[]) {
    if (activeInputMode === "upload" && !file) { fileInput.current?.click(); return; }
    if (activeInputMode === "paste" && !sourceText.trim()) {
      setError("Paste your course notes before building a study set.");
      return;
    }
    const selectedMode = studySet?.mode ?? practiceMode;
    const requestCount = selectedMode === "past-paper" ? 15 : nextCount;
    try { window.localStorage.setItem(PENDING_BUILD_KEY, JSON.stringify({ mode: selectedMode, difficulty: nextDifficulty, count: requestCount })); } catch { /* The build can continue without a recovery checkpoint. */ }
    setInterruptedBuild(false);
    setError(""); setProcessingStep(0); setLoading("generate"); setBuildingRest(false); generationStartedAt.current = performance.now();
    navigateTo("/building");
    const form = new FormData();
    if (activeInputMode === "upload" && file) form.set("file", file); else form.set("text", sourceText);
    form.set("difficulty", nextDifficulty); form.set("count", String(requestCount));
    form.set("mode", selectedMode);
    if (followUp?.length) form.set("followUp", JSON.stringify(followUp));
    if (visionPages?.length) form.set("visionPages", JSON.stringify(visionPages));
    form.set("stream", "ndjson");
    let streamStarted = false;
    let streamExpected = 0;
    let streamComplete = false;
    const receivedQuestionIndexes = new Set<number>();
    try {
      const response = await fetch("/api/study", { method: "POST", headers: { "x-jah-client-id": getClientUsageId() }, body: form });
      if (!response.ok) throw new Error(await apiErrorMessage(response, "Could not make a study set."));
      if (!response.headers.get("content-type")?.includes("application/x-ndjson")) throw new Error(await apiErrorMessage(response, "JAH returned an unexpected response. Please try again."));
      if (!response.body) throw new Error("Your browser could not open the study stream. Please try again.");
      window.localStorage.removeItem(PENDING_BUILD_KEY);
      setDifficulty(nextDifficulty); if (!followUp && !visionPages && [5, 10, 15].includes(nextCount)) setCount(nextCount); setIndex(0); setAnswers({}); setGrades(null); setChallengeLink(""); setChallengeNotice(""); setError(""); setDirection("next");
      const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ""; let first = true;
      while (true) {
        const { value, done } = await reader.read(); buffer += value ? decoder.decode(value, { stream: !done }) : done ? decoder.decode() : "";
        const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
        if (done && buffer.trim()) { lines.push(buffer); buffer = ""; }
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as { type: string; stage?: string; resolvedMode?: "notes" | "past-paper"; error?: string; studySet?: StudySet; question?: Question; index?: number; total?: number };
          if (event.type === "progress") {
            const stageIndex: Record<string, number> = { reading: 0, drafting: 1, checking: 2 };
            if (event.stage && event.stage in stageIndex) setProcessingStep(stageIndex[event.stage]);
            if (event.resolvedMode && practiceMode === "auto") setPracticeMode(event.resolvedMode);
          }
          if (event.type === "error") throw new Error(event.error || "Could not make a study set.");
          if (event.type === "meta" && event.studySet) { streamStarted = true; streamExpected = event.total ?? 0; receivedQuestionIndexes.clear(); setStudySet({ ...event.studySet, questions: [], expectedQuestionCount: streamExpected, generationComplete: false }); setModalOpen(true); setBuildingRest(true); }
          if (event.type === "question" && event.question) {
            const questionIndex = Number.isInteger(event.index) ? event.index! : receivedQuestionIndexes.size;
            if (questionIndex < 0 || questionIndex >= streamExpected || receivedQuestionIndexes.has(questionIndex)) throw new Error("JAH received a duplicated or out-of-order question. Your course material is still here; build a fresh set before exporting.");
            receivedQuestionIndexes.add(questionIndex);
            setStudySet((current) => current ? { ...current, questions: [...current.questions, event.question!] } : current);
            if (first) { first = false; navigateTo("/quiz/1"); sendAnonymousEvent("first_question", "quiz", performance.now() - generationStartedAt.current); }
          }
          if (event.type === "complete") {
            if (streamExpected > 0 && receivedQuestionIndexes.size === streamExpected) {
              streamComplete = true;
              setStudySet((current) => current ? { ...current, generationComplete: true } : current);
            }
            setBuildingRest(false);
          }
        }
        if (done) break;
      }
      if (!streamComplete || !streamExpected || receivedQuestionIndexes.size !== streamExpected) {
        throw new Error("JAH received only part of the question set. Your course material is still here; build a fresh set before exporting.");
      }
    } catch (cause) {
      window.localStorage.removeItem(PENDING_BUILD_KEY);
      setInterruptedBuild(false);
      if (streamStarted) { setStudySet(null); setModalOpen(false); setGrades(null); setAnswers({}); }
      if (streamStarted || routePath === "/building") navigateTo("/");
      setError(cause instanceof Error ? cause.message : "Could not make a study set.");
    }
    finally { setBuildingRest(false); setLoading(""); }
  }

  function readImagesMoreCarefully() {
    if (!studySet?.unreadablePages?.length || !studySet.visionAvailable) return;
    void generateSet(difficulty, studySet.questions.length, undefined, studySet.unreadablePages);
  }

  async function submitAnswers() {
    if (!studySet || !allAnswered) return;
    setLoading("submit"); setError("");
    try {
      const nextGrades: Grade[] = studySet.questions.map((item, questionIndex) => item.choices?.length ? exactChoiceGrade(item, answers[questionIndex] ?? "") : { score: 0, maxMarks: item.marks, feedback: "", strength: "", improve: "", modelAnswer: "" });
      const manual = studySet.questions.map((question, questionIndex) => ({ question, studentAnswer: answers[questionIndex] ?? "", originalIndex: questionIndex })).filter(({ question }) => !question.choices?.length);
      if (manual.length) {
        const response = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json", "x-jah-client-id": getClientUsageId() }, body: JSON.stringify({ questions: manual.map(({ question, studentAnswer }) => ({ question, studentAnswer })) }) });
        const data = await readApiJson<{ grades: Grade[] }>(response, "Could not mark your answers.");
        (data.grades as Grade[]).forEach((grade, gradeIndex) => { nextGrades[manual[gradeIndex].originalIndex] = grade; });
      }
      const today = localDateKey(new Date());
      const yesterdayDate = new Date(); yesterdayDate.setDate(yesterdayDate.getDate() - 1);
      const yesterday = localDateKey(yesterdayDate);
      const percent = Math.round(nextGrades.reduce((sum, grade) => sum + grade.score, 0) / Math.max(1, nextGrades.reduce((sum, grade) => sum + grade.maxMarks, 0)) * 100);
      setStudyStats((current) => ({ streak: current.lastPracticeDay === today ? current.streak : current.lastPracticeDay === yesterday ? current.streak + 1 : 1, lastPracticeDay: today, bestPercent: Math.max(current.bestPercent, percent), completedRounds: current.completedRounds + 1 }));
      setGrades(nextGrades); setResultVariant((current) => current + 1); setChallengeLink(""); setChallengeNotice(""); navigateTo("/results");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not mark your answers."); }
    finally { setLoading(""); }
  }

  async function createChallengeLink() {
    if (!studySet || !grades) return;
    setLoading("challenge");
    setError("");
    setChallengeNotice("");
    try {
      const response = await fetch("/api/challenges", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "create", title: studySet.title, ownerName: challengeOwnerName, ownerScore: totalScore, questions: studySet.questions }),
      });
      const data = await readApiJson<{ link: string }>(response, "Could not create a challenge link.");
      setChallengeLink(data.link as string);
      try {
        await navigator.clipboard.writeText(data.link as string);
        setChallengeNotice("Link stays active for 7 days.");
        showCopyToast("Link copied");
      } catch {
        setChallengeNotice("Your link is ready. Use Copy link or select the link to copy it.");
        showCopyToast("Your link is ready to copy");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create a challenge link.");
    } finally {
      setLoading("");
    }
  }

  async function copyChallengeLink() {
    if (!challengeLink) return;
    try {
      await navigator.clipboard.writeText(challengeLink);
      showCopyToast("Link copied");
    } catch {
      const input = document.querySelector<HTMLInputElement>(".challenge-link-input");
      input?.focus();
      input?.select();
      setChallengeNotice("The link is selected. Copy it and send it to your friend.");
      showCopyToast("Select the link to copy it");
    }
  }

  function moveTo(next: number) { if (next < 0 || !studySet || next >= studySet.questions.length) return; setDirection(next > index ? "next" : "previous"); setIndex(next); setError(""); navigateTo(`/quiz/${next + 1}`); }
  function closeStudyScreen() {
    if (screenForPath(routePath) === "quiz" && !window.confirm("Leave? Your progress is saved.")) return;
    setModalOpen(false); navigateTo("/");
  }
  function updateAnswer(questionIndex: number, value: string) {
    setAnswers((current) => ({ ...current, [questionIndex]: value }));
    setError("");
  }

  const question = studySet?.questions[index];
  const lastQuestion = Boolean(studySet && !buildingRest && index === studySet.questions.length - 1);
  const allAnswered = Boolean(studySet && !buildingRest && studySet.questions.every((_, questionIndex) => Boolean(answers[questionIndex]?.trim())));
  const answeredCount = studySet?.questions.filter((_, questionIndex) => Boolean(answers[questionIndex]?.trim())).length ?? 0;
  const totalScore = grades?.reduce((sum, grade) => sum + grade.score, 0) ?? 0;
  const totalMarks = grades?.reduce((sum, grade) => sum + grade.maxMarks, 0) ?? 0;
  const firstUncertainQuestion = studySet?.questions.findIndex((_, questionIndex) => isExplicitUncertainty(answers[questionIndex] ?? "")) ?? -1;
  const firstMissedQuestion = grades ? Math.max(0, firstUncertainQuestion >= 0 ? firstUncertainQuestion : grades.findIndex((grade) => grade.score < grade.maxMarks)) : 0;
  const topicPerformance = studySet && grades ? (() => {
    const topics = new Map<string, { earned: number; possible: number; refs: Set<string>; count: number }>();
    studySet.questions.forEach((item, questionIndex) => {
      const topic = item.topic?.trim() || "General review";
      const current = topics.get(topic) ?? { earned: 0, possible: 0, refs: new Set<string>(), count: 0 };
      current.earned += grades[questionIndex]?.score ?? 0;
      current.possible += grades[questionIndex]?.maxMarks ?? item.marks;
      current.count += 1;
      (item.sourceRefs ?? item.sourcePages?.map((page) => `PDF page ${page}`) ?? []).forEach((ref) => current.refs.add(ref));
      topics.set(topic, current);
    });
    return Array.from(topics, ([topic, values]) => ({ ...values, topic, percentage: values.possible ? Math.round(values.earned / values.possible * 100) : 0, refs: Array.from(values.refs) }));
  })() : [];
  const strongTopics = topicPerformance.filter((topic) => topic.percentage >= 70).sort((a, b) => b.percentage - a.percentage).slice(0, 3);
  const revisitTopics = topicPerformance.filter((topic) => topic.percentage < 70).sort((a, b) => a.percentage - b.percentage).slice(0, 3);
  const missedQuestions = studySet && grades ? studySet.questions.flatMap((item, questionIndex) => {
    const grade = grades[questionIndex];
    if (!grade || grade.score >= grade.maxMarks) return [];
    return [{ topic: item.topic, question: item.question, studentAnswer: answers[questionIndex] ?? "", correctAnswer: item.answer, explanation: item.explanation, sourceRefs: item.sourceRefs ?? item.sourcePages?.map((page) => `PDF page ${page}`) ?? [] }];
  }) : [];
  const scorePercent = totalMarks > 0 ? Math.round(totalScore / totalMarks * 100) : 0;
  const resultMascotReaction = scorePercent === 100 ? "perfect_score" : scorePercent < 30 ? "results_start" : scorePercent < 50 ? "results_building" : scorePercent < 70 ? "results_growing" : "results_strong";

  function generateFollowUp() {
    if (missedQuestions.length) return generateSet(difficulty, 3, missedQuestions);
    return generateSet(nextDifficulty, 3);
  }
  const nextDifficulty: Difficulty = difficulty === "foundation" ? "standard" : "challenge";

  return (
    <main className={`jah-shell${studySet ? " study-session-shell" : " create-page-shell"}${studySet && modalOpen ? " is-study-active" : ""}`}>
      <header className="topbar">
        <strong className="workspace-page-title">{studySet ? "Current study set" : "Create a set"}</strong>
        <div className="topbar-right"><span className="desktop-status">Your personal study space</span><PwaRegister /></div>
      </header>

      {!studySet && <nav className="create-tabbar" aria-label="Study set options">
        <div className="create-tab-group" role="group" aria-label="Choose study type">
          <Chip type="button" selected={practiceMode === "notes"} onClick={() => setPracticeMode("notes")}>Study notes</Chip>
          <Chip type="button" selected={practiceMode === "past-paper"} onClick={() => setPracticeMode("past-paper")}>Past questions</Chip>
        </div>
        <span className="create-tab-divider" aria-hidden="true" />
        <div className="create-tab-group" role="group" aria-label="Choose material input">
          <Chip type="button" selected={activeInputMode === "upload"} onClick={() => { setInputMode("upload"); setError(""); }}>Upload a file</Chip>
          <Chip type="button" selected={activeInputMode === "paste"} onClick={choosePasteMode}>Paste notes</Chip>
        </div>
      </nav>}

      {studySet ? <section className="session-card redesigned-session" id="top" aria-labelledby="session-title">
        <div className="session-overview-main">
          <div className="session-overview-breadcrumb"><span>Your study sets</span><i>›</i><span>Ready to practice</span></div>
          <div className="session-overview-heading"><span className="session-overview-icon" aria-hidden="true">✦</span><div><div className="eyebrow"><span className="sparkle">✳</span> YOUR STUDY SESSION IS READY</div><h1 id="session-title">{studySet.title}</h1><p className="intro">{studySet.sourceName}</p></div></div>
          <div className="session-overview-chips"><span>{studySet.questions.length} {studySet.mode === "past-paper" ? "structured answers" : "questions"}</span><span>{levelNames[studySet.difficulty]} difficulty</span><span>Untimed</span></div>
          <ImageReadWarning studySet={studySet} onRetry={readImagesMoreCarefully} busy={loading !== "" || !fileReady} />
        </div>
        <aside className="session-overview-side" aria-label="Session overview and actions">
          <div className="session-overview-side-heading"><span>✦</span><div><b>Session overview</b><small>Your progress on this device</small></div></div>
          <div className="session-overview-stats"><div><span>Day streak</span><b>{studyStats.streak}</b><small>{studyStats.streak === 1 ? "day" : "days"}</small></div><div><span>Best round</span><b>{studyStats.bestPercent}%</b><small>personal best</small></div><div><span>Rounds</span><b>{studyStats.completedRounds}</b><small>completed</small></div></div>
          {grades && <p className="session-overview-last-score">Last round <strong>{totalScore} / {totalMarks} marks</strong></p>}
          <div className="session-actions"><button className="submit-button" onClick={() => { setError(""); setModalOpen(true); navigateTo(studySet.mode === "past-paper" ? "/review" : grades ? "/results" : `/quiz/${index + 1}`); }}>{studySet.mode === "past-paper" ? "Open answer guide" : grades ? "Review your results" : "Continue practice"} <span>↗</span></button><button className="secondary-button" onClick={() => { setStudySet(null); clearFile(); setGrades(null); setAnswers({}); setPracticeMode("auto"); setError(""); navigateTo("/"); }}>Create another set</button></div>
          <div className="session-overview-mascot"><Mascot pose="reading" loading="lazy" alt="JAH is ready to help"/><span>JAH is ready when you are.</span></div>
        </aside>
      </section> : <>
        <div className="landing-grid create-workbench-layout">
        <section className="hero" id="top">
          <div className="eyebrow"><span className="sparkle">✳</span> READY TO SPARK?</div>
          <div className="hero-heading-row"><div className="hero-mascot-frame"><Mascot pose="reading" loading="eager" alt="JAH, a cheerful yellow spiral notepad mascot reading a textbook"/><span className="hero-mascot-spark">✦</span></div><h1>Make your notes work harder.</h1></div>
          <p className="intro">Turn your notes into practice. Build on what you miss.</p>
        </section>
        <Card className="workbench studio-card" aria-label="Create a study session">
          <div className="studio-upload-column">
          <input ref={fileInput} className="visually-hidden" type="file" accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation,.png,image/png,.jpg,.jpeg,image/jpeg,.webp,image/webp,.txt,text/plain,.md,text/markdown" onChange={(event) => chooseFile(event.target.files?.[0])} />
          {activeInputMode === "upload" ? <Dropzone hasFile={Boolean(file)} onClick={() => fileInput.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseFile(event.dataTransfer.files[0]); }}>
            <Mascot className="studio-upload-mascot" pose={loading === "generate" ? "challenging" : file ? "celebrating" : "encouraging"} alt=""/><span className="drop-copy"><strong>{file ? file.name : "Drop your course material here"}</strong><small>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · Ready to study` : "PDF, DOCX, PPTX, JPG, PNG, WebP, TXT or MD · max 20 MB"}</small></span>
            {file && <span className="remove-file" onClick={(event) => { event.stopPropagation(); clearFile(); setError(""); }}>Remove</span>}
          </Dropzone> : <label className="paste-notes"><span>Paste or type your course notes</span><textarea value={sourceText} onChange={(event) => setSourceText(event.target.value)} maxLength={500000} rows={7} placeholder="Copy notes from Word, Google Docs, or your course site and paste them here…" /><small>{sourceText.length.toLocaleString()} characters · Your notes are capped before being sent to AI</small></label>}
          <p className="material-note"><span className="desktop-privacy">JAH reads printed English in images. Page images may be sent temporarily to our AI provider for OCR; images aren’t stored.</span><span className="mobile-privacy">Notes aren’t saved. Images sent for OCR aren’t stored.</span></p>
          </div>
          <div className="studio-practice-column">
          <p className="mode-description">{practiceMode === "past-paper" ? "JAH will provide structured answers for every readable question in the paper." : practiceMode === "notes" ? "JAH will build a fresh exam-style practice set from your notes." : "JAH will detect notes or a past paper and choose the right study format."}</p>
          <div className="studio-settings-heading"><span>02</span> SET YOUR PRACTICE</div><p className="studio-settings-copy">Choose the length and level that fit your study session.</p>
          <div className="stitch-settings">
            {practiceMode === "past-paper" ? <div className="past-paper-all-count"><span className="stitch-setting-label">ANSWER GUIDE</span><p>All readable questions · Up to 15 per set</p></div> : <>
              <label className="stitch-setting"><span className="stitch-setting-label">QUESTION COUNT</span><select value={count} onChange={(event) => setCount(Number(event.target.value))}>{[3, 5, 8, 10, 15].map((value) => <option key={value} value={value}>{value} questions</option>)}</select></label>
              <label className="stitch-setting"><span className="stitch-setting-label">DIFFICULTY</span><select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)}>{levels.map((value) => <option key={value} value={value}>{levelNames[value]}</option>)}</select></label>
            </>}
          </div>
          <div className="form-footer"><span>{practiceMode === "past-paper" ? "Structured answers · Clear working · Source references" : "Mixed exam questions · Notes processed for this set, not saved by JAH"}</span><Button className="submit-button" type="button" onClick={() => generateSet()} disabled={loading !== "" || !fileReady}>{loading === "generate" ? <><span className="spinner" /> {practiceMode === "past-paper" ? "Preparing answers" : "Reading your material"}</> : <>{interruptedBuild ? "Resume" : practiceMode === "past-paper" ? "Build answer guide" : "Build my study set"} <span>↗</span></>}</Button></div>
          {loading === "generate" && <MascotMessage reaction="processing" variantIndex={processingStep} override={buildProgressCopy[practiceMode][processingStep] ?? buildProgressCopy[practiceMode][2]} className="mascot-processing" />}
          {error && <p className="error" role="alert">{error}</p>}
          </div>
        </Card>
        </div>
        <section className="how-it-works"><div className="how-title">Learn it. Test it. Own it.</div><div className="steps"><div><span>01</span><p><b>Upload</b> lecture notes or past questions.</p></div><div><span>02</span><p><b>Practise</b> one focused question at a time.</p></div><div><span>03</span><p><b>Review</b> clear feedback and strengthen weak topics.</p></div></div></section>
      </>}
      {error && studySet && <p className="error" role="alert">{error}</p>}
      <footer><span>JAH · STUDY COMPANION</span><span>Built for late-night revision across UG, KNUST, UCC, and beyond.</span></footer>

      {studySet && modalOpen && <div className="study-dialog-backdrop">
        <div className="study-page-topbar"><button type="button" onClick={() => !loading && closeStudyScreen()}>← Back to study set</button></div>
        <section className={`study-dialog ${studySet.mode === "past-paper" ? "is-answer-guide" : grades ? "is-results-screen" : "is-quiz-screen"}`} aria-labelledby="study-dialog-title">
          <header className="dialog-art-header">
            <div className="dialog-brand"><span className="brand-mark">J</span><span><b>{studySet.mode === "past-paper" ? "Answer guide" : "Study round"}</b><small>{studySet.mode === "past-paper" ? "Past questions" : `${levelNames[studySet.difficulty]} practice`}</small></span></div>
            <div className="dialog-screen-meta">{studySet.mode === "past-paper" ? "Past paper answer guide" : grades ? "Round complete" : `Question ${index + 1} of ${studySet.questions.length}`}<span>{grades ? "Results" : studySet.mode === "past-paper" ? "Structured answers" : "Untimed"}</span></div>
            <button className="dialog-close" aria-label="Back to study set" onClick={() => !loading && closeStudyScreen()}>←</button>
            <svg className="study-art" viewBox="0 0 180 112" role="img" aria-label="A book and pencil"><ellipse cx="90" cy="101" rx="53" ry="6" fill="#d8eae3"/><path d="M37 78c16-7 33-7 52 0v19c-19-7-36-7-52 0V78Z" fill="#fff" stroke="#81a99a" strokeWidth="2"/><path d="M89 78c17-7 34-7 53 0v19c-19-7-36-7-53 0V78Z" fill="#f8fffb" stroke="#81a99a" strokeWidth="2"/><path d="M89 79v20M49 84c11-3 21-2 31 2M101 86c11-4 21-4 31-1" fill="none" stroke="#a6c5b8" strokeWidth="2" strokeLinecap="round"/><path d="m119 30 9 4-30 39-9 5 2-10 28-38Z" fill="#e88770" stroke="#ca6f5a" strokeWidth="2"/><path d="m90 78 2-10 7 5-9 5Z" fill="#f0c58a"/><path d="M56 53c3-13 12-21 25-21" fill="none" stroke="#d6a95f" strokeWidth="2" strokeDasharray="3 5" strokeLinecap="round"/><path d="m48 46 5 3-5 3-3-5 3-1Zm89-19 4 2-4 3-3-4 3-1Z" fill="#d6a95f"/></svg>
          </header>
          {studySet.mode === "past-paper" ? <>
            <PastPaperAnswerGuide questions={studySet.questions} pdfUrl={pdfUrl} />
            <ImageReadWarning studySet={studySet} onRetry={readImagesMoreCarefully} busy={loading !== "" || !fileReady} />
            <footer className="dialog-actions answer-guide-actions"><button className="dialog-secondary" onClick={() => setExportOpen(true)}><Icon name="download"/> Download PDF</button><button className="dialog-secondary" onClick={closeStudyScreen}>Close guide</button></footer>
          </> : !grades ? <>
            <div className="study-dialog-body dialog-workspace">
              <section className="dialog-main-panel" aria-label="Current question">
              <div className="dialog-breadcrumb"><span>Study round</span><i>›</i><span>Question {index + 1} of {studySet.questions.length}</span></div>
              <div className="dialog-kicker">{levelNames[studySet.difficulty].toUpperCase()} PRACTICE <span>·</span> {buildingRest ? "BUILDING THE REST" : `${studySet.questions.length} QUESTIONS`}</div>
              <h2 id="study-dialog-title">{studySet.title}</h2><p className="dialog-subtitle">{studySet.sourceName}</p>
              <ImageReadWarning studySet={studySet} onRetry={readImagesMoreCarefully} busy={loading !== "" || !fileReady} />
              <div className="dialog-progress-label"><span>QUESTION {index + 1} OF {studySet.questions.length}</span><span>UNTIMED <i>·</i> {answeredCount} ANSWERED</span></div>
              <div className="dialog-progress"><span style={{ width: `${((index + 1) / studySet.questions.length) * 100}%` }} /></div>
              {question && <article className={`dialog-question enter-${direction}`} key={index}>
                <div className="dialog-question-meta"><span>Summary</span><b>{question.marks} {question.marks === 1 ? "MARK" : "MARKS"}</b></div>
                <h3>{question.question}</h3>
                {question.choices?.length ? <><div className="study-answer-heading"><b>Action items</b><span>Select one answer</span></div><div className="dialog-options" role="group" aria-label="Select your answer">{question.choices.map((choice, choiceIndex) => {
                  const letter = String.fromCharCode(65 + choiceIndex); const value = `${letter}. ${choice}`; const selected = answers[index] === value;
                  return <AnswerOption key={`${letter}-${choice}`} letter={letter} selected={selected} className={`dialog-option${selected ? " selected" : ""}`} onClick={() => updateAnswer(index, value)}>{choice}</AnswerOption>;
                })}</div></> : <><div className="study-answer-heading"><b>Your answer</b><span>Write a response below</span></div><textarea className="dialog-answer" value={answers[index] ?? ""} onChange={(event) => updateAnswer(index, event.target.value)} rows={4} maxLength={4000} placeholder="Write your answer, or type ‘I don’t know’…" />{isExplicitUncertainty(answers[index] ?? "") && <p className="uncertainty-hint" role="status">No stress. I’ll explain this idea in your review and build the next practice round around it.</p>}</>}
                {!question.choices?.length && answers[index]?.trim() && <p className="answer-live-pending" role="status">Answer saved. JAH will mark it when you submit.</p>}
              </article>}
              <ProgressDots total={studySet.questions.length} current={index} answered={studySet.questions.map((_, questionIndex) => questionIndex).filter((questionIndex) => Boolean(answers[questionIndex]?.trim()))} onSelect={(questionIndex) => moveTo(questionIndex)} canVisit={(questionIndex) => Boolean(answers[questionIndex]?.trim()) || questionIndex === index} />
              {buildingRest && <p className="answer-live-pending" role="status"><span className="spinner" /> Building the rest of your questions…</p>}
              {error && <p className="dialog-error" role="alert">{error}</p>}
              </section>
              <aside className="dialog-side-panel" aria-label="Study round details">
                <section className="dialog-side-card dialog-question-map"><div className="dialog-side-heading"><span>✦</span><h3>Question map</h3></div><p>Jump back to an answered question.</p>
                  <nav className="question-progress-dots" aria-label="Question navigation">{studySet.questions.map((_, questionIndex) => { const isAnswered = Boolean(answers[questionIndex]?.trim()); return <button key={questionIndex} type="button" className={`${questionIndex === index ? "current" : ""}${isAnswered ? " answered" : ""}`} onClick={() => moveTo(questionIndex)} disabled={loading !== "" || (!isAnswered && questionIndex !== index)} aria-current={questionIndex === index ? "step" : undefined} aria-label={`Question ${questionIndex + 1}${isAnswered ? ", answered" : ", not answered"}`}>{questionIndex + 1}</button>; })}</nav>
                  <div className="dialog-map-legend"><span><i className="is-done"/>Answered</span><span><i className="is-current"/>Current</span></div>
                </section>
                <section className="dialog-side-card dialog-round-details"><div className="dialog-side-heading"><span>◷</span><h3>Round details</h3></div><div className="dialog-detail-row"><span>Difficulty</span><b>{levelNames[studySet.difficulty]}</b></div><div className="dialog-detail-row"><span>Questions</span><b>{studySet.questions.length}</b></div><div className="dialog-detail-row"><span>Answered</span><b>{answeredCount} of {studySet.questions.length}</b></div></section>
                <section className="dialog-side-tip"><span>✧</span><div><b>Keep going</b><p>Your answers are saved as you work. You can revisit completed questions anytime.</p></div></section>
              </aside>
            </div>
            <footer className="dialog-actions"><button className="dialog-secondary" onClick={() => moveTo(index - 1)} disabled={index === 0 || loading === "submit"}>← Previous</button><button className="dialog-secondary" onClick={() => moveTo(index + 1)} disabled={lastQuestion || loading === "submit"}>Next →</button><button className="dialog-primary" onClick={submitAnswers} disabled={!lastQuestion || !allAnswered || loading !== ""}>{loading === "submit" ? <><span className="spinner" /> Checking</> : <>Submit answers <span>✓</span></>}</button></footer>
            {lastQuestion && !allAnswered && <p className="dialog-submit-hint">Answer every question to submit your set.</p>}
          </> : <>
            <div className="study-dialog-body results-dialog-body"><div className="results-title-row"><div><div className="dialog-kicker">ROUND COMPLETE</div><h2 id="study-dialog-title">{scorePercent >= 70 ? "Solid progress!" : scorePercent >= 40 ? "You’re building momentum." : "A fresh start."}</h2><p className="dialog-subtitle">Your score: <strong>{totalScore} / {totalMarks}</strong> marks</p></div><div className="results-side"><ScoreRing score={totalScore} max={totalMarks}/><MascotMessage reaction={resultMascotReaction} variantIndex={resultVariant} variables={{ score: `${totalScore}/${totalMarks}`, n: `${scorePercent}%` }} className="results-mascot" /></div></div><ImageReadWarning studySet={studySet} onRetry={readImagesMoreCarefully} busy={loading !== "" || !fileReady} /><section className="follow-up-prompt"><b>{missedQuestions.length ? "Want a few more questions on the topics you missed?" : "Feeling ready? Want a harder set to stretch your knowledge?"}</b><span>{missedQuestions.length ? `JAH will build 3 fresh questions around ${Array.from(new Set(missedQuestions.map((item) => item.topic))).slice(0, 3).join(", ")}.` : "JAH will make 3 more challenging questions from your notes."}</span></section>
              <section className="friend-challenge"><label className="challenge-name-field">Your nickname (optional)<input value={challengeOwnerName} maxLength={32} onChange={(event) => setChallengeOwnerName(event.target.value)} placeholder="Your friend" /></label><div><b>Challenge a friend</b><span>Same questions, no sign-up. Your source material stays private. Link expires in 7 days.</span></div>{challengeLink ? <div className="challenge-link-row"><input className="challenge-link-input" aria-label="Challenge link" readOnly value={challengeLink} onFocus={(event) => event.currentTarget.select()} /><button className="dialog-secondary" onClick={copyChallengeLink}>Copy link</button></div> : <button className="dialog-secondary challenge-create-button" disabled={loading !== ""} onClick={createChallengeLink}>{loading === "challenge" ? <><span className="spinner" /> Creating link</> : "Create challenge link"}</button>}{challengeNotice && <small className="challenge-notice" role="status">{challengeNotice}</small>}</section>
              <details className="results-review-details" open={routePath === "/review"} onToggle={(event) => { if (event.currentTarget.open && routePath === "/results") navigateTo("/review"); else if (!event.currentTarget.open && routePath === "/review") navigateTo("/results"); }}><summary>Review topics, answers & explanations</summary>
              <section className="topic-insights" aria-label="Topic performance">
                <article className="topic-insight-card topic-strong"><div className="topic-insight-heading"><span>↗</span><div><b>STRONG TOPICS</b><small>Keep building on these</small></div></div>
                  {strongTopics.length ? strongTopics.map((topic) => <div className="topic-insight-item" key={topic.topic}><div className="topic-insight-name"><b>{topic.topic}</b><strong>{topic.percentage}% · {topic.earned}/{topic.possible}</strong></div><div className="topic-meter"><span style={{ width: `${topic.percentage}%` }} /></div><div className="topic-source-links">{topic.refs.length ? topic.refs.map((ref) => { const pdfPage = pdfPageNumber(ref); return pdfPage && pdfUrl ? <a key={ref} href={`${pdfUrl}#page=${pdfPage}`} target="_blank" rel="noreferrer">Review {ref} ↗</a> : <span key={ref}>{ref}</span>; }) : <span>Source reference unavailable</span>}</div></div>) : <p className="topic-empty">No topic reached 70% this round. Use the review links below to strengthen the foundations.</p>}
                </article>
                <article className="topic-insight-card topic-review"><div className="topic-insight-heading"><span>↺</span><div><b>WORTH ANOTHER LOOK</b><small>Focus your next review here</small></div></div>
                  {revisitTopics.length ? revisitTopics.map((topic) => <div className="topic-insight-item" key={topic.topic}><div className="topic-insight-name"><b>{topic.topic}</b><strong>{topic.percentage}% · {topic.earned}/{topic.possible}</strong></div><div className="topic-meter"><span style={{ width: `${topic.percentage}%` }} /></div><div className="topic-source-links">{topic.refs.length ? topic.refs.map((ref) => { const pdfPage = pdfPageNumber(ref); return pdfPage && pdfUrl ? <a key={ref} href={`${pdfUrl}#page=${pdfPage}`} target="_blank" rel="noreferrer">Review {ref} ↗</a> : <span key={ref}>{ref}</span>; }) : <span>Source reference unavailable</span>}</div></div>) : <p className="topic-empty">You scored 70% or higher on every topic. Nice work.</p>}
                </article>
              </section>
              <div className="dialog-review-list">{studySet.questions.map((item, questionIndex) => <ResultQuestionReview key={questionIndex} question={item} questionIndex={questionIndex} grade={grades[questionIndex]} studentAnswer={answers[questionIndex] ?? ""} pdfUrl={pdfUrl} openByDefault={questionIndex === firstMissedQuestion} />)}</div></details>
              {error && <p className="dialog-error" role="alert">{error}</p>}
            </div>
            <footer className="dialog-actions result-dialog-actions"><button className="dialog-secondary" onClick={closeStudyScreen}>Finish for now</button><button className="dialog-secondary export-open-button" onClick={() => setExportOpen(true)}><Icon name="download"/> Export PDF</button><button className="dialog-primary" onClick={generateFollowUp} disabled={loading !== "" || !fileReady || (!file && !sourceText)}>{loading === "generate" ? <><span className="spinner" /> Preparing</> : !fileReady ? "Restoring your notes…" : (!file && !sourceText) ? "Source unavailable" : <>{missedQuestions.length ? "Yes, give me 3 more" : "Yes, challenge me"} <span>↗</span></>}</button></footer>
          </>}
        </section>
      </div>}
      {studySet && exportOpen && <ExportSheet studySet={studySet} answers={answers} onClose={() => setExportOpen(false)} />}
      <Toast message={copyToast} />
    </main>
  );
}
