"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { getClientUsageId, useStudySession, type Difficulty, type Grade, type Question, type StudySet } from "./study-session";
import { MascotMessage } from "./mascot";
import { PwaRegister } from "./pwa-register";
import { AnswerOption, Button, Card, Chip, Dropzone, Icon, Modal, ProgressDots, ScoreRing, Toast } from "./ui";

const levels: Difficulty[] = ["foundation", "standard", "challenge"];
const levelNames: Record<Difficulty, string> = { foundation: "Foundation", standard: "Standard", challenge: "Challenge" };
const typeNames: Record<Question["type"], string> = { "multiple-choice": "MULTIPLE CHOICE", "short-answer": "SHORT ANSWER", "true-false": "TRUE OR FALSE", challenge: "CHALLENGE QUESTION" };
const PENDING_BUILD_KEY = "jah-pending-build";
function isExplicitUncertainty(answer: string) {
  const normalized = answer.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  return /^(?:no idea|i have no idea|i don't know|i do not know|i dont know|idk|not sure|i'm not sure|i am not sure|unsure|pass)(?: yet)?$/.test(normalized);
}
function localDateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }
function pdfPageNumber(ref: string) { return ref.match(/^(?:PDF )?Page (\d+)(?:, diagram)?$/i)?.[1]; }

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
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save the report.");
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
  const download = () => window.print();
  return <Modal label="Export as PDF" onClose={onClose} className="export-sheet">
    <header className="export-sheet-header"><div><p className="dialog-kicker">TAKE YOUR PRACTICE WITH YOU</p><h2>Export as PDF</h2><p className="dialog-subtitle">{studySet.sourceName} · {studySet.questions.length} questions</p></div><Button variant="icon" aria-label="Close export sheet" onClick={onClose}><Icon name="close"/></Button></header>
    <div className="export-sheet-body"><fieldset><legend>Choose what to include</legend>
      {([ ["questions", "Questions only"], ["inline", "Questions with answers"], ["key", "Questions first with an answer key at the end"] ] as const).map(([value, label]) => <label key={value} className={`export-choice${format === value ? " selected" : ""}`}><input type="radio" name="export-format" value={value} checked={format === value} onChange={() => setFormat(value)}/><span>{label}</span></label>)}
      </fieldset><label className="export-checkbox"><input type="checkbox" checked={includeAnswers} onChange={(event) => setIncludeAnswers(event.target.checked)}/><span>Include my answers</span></label><div className="export-preview"><strong>Preview</strong><p>{format === "questions" ? "Questions only" : format === "inline" ? "Questions with answers" : "Questions + answer key at end"}</p><small>{includeAnswers ? "Your submitted responses will appear with the questions." : "Your responses will not appear in the PDF."}</small><span>{studySet.questions.length} questions · {studySet.questions.reduce((sum, item) => sum + item.marks, 0)} marks</span></div></div>
    <footer className="export-sheet-actions"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button onClick={download}><Icon name="download"/> Download / Print</Button></footer>
    <div className="jah-print-document" aria-hidden="true"><h1>{studySet.title}</h1><p>{studySet.sourceName}</p>{studySet.questions.map((question, index) => <article key={index}><small>QUESTION {index + 1} · {question.marks} {question.marks === 1 ? "MARK" : "MARKS"}</small><h2>{question.question}</h2>{question.choices?.map((choice, choiceIndex) => <p key={choiceIndex}>{String.fromCharCode(65 + choiceIndex)}. {choice}</p>)}{includeAnswers && answers[index] && <p><b>Your answer:</b> {answers[index]}</p>}{format === "inline" && <p><b>Answer:</b> {question.answer}<br/><b>Explanation:</b> {question.explanation}</p>}</article>)}{format === "key" && <section className="print-answer-key"><h2>Answer key</h2>{studySet.questions.map((question, index) => <p key={index}><b>{index + 1}. {question.answer}</b> — {question.explanation}</p>)}</section>}</div>
  </Modal>;
}

export default function Home() {
  const { file, setFile, sourceText, setSourceText, studySet, setStudySet, answers, setAnswers, index, setIndex, grades, setGrades, difficulty, setDifficulty, count, setCount, modalOpen, setModalOpen, resultVariant, setResultVariant, studyStats, setStudyStats, pdfUrl, fileReady } = useStudySession();
  const [loading, setLoading] = useState<"generate" | "submit" | "challenge" | "">("");
  const [error, setError] = useState("");
  const [challengeLink, setChallengeLink] = useState("");
  const [challengeNotice, setChallengeNotice] = useState("");
  const [challengeOwnerName, setChallengeOwnerName] = useState("");
  const [copyToast, setCopyToast] = useState("");
  const [processingStep, setProcessingStep] = useState(0);
  const [inputMode, setInputMode] = useState<"upload" | "paste" | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [practiceMode, setPracticeMode] = useState<"notes" | "past-paper">("notes");
  const [interruptedBuild, setInterruptedBuild] = useState(false);
  const activeInputMode = inputMode ?? (sourceText.trim() && !file ? "paste" : "upload");
  const [direction, setDirection] = useState<"next" | "previous">("next");
  const fileInput = useRef<HTMLInputElement>(null);
  const copyToastTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!modalOpen) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = oldOverflow; };
  }, [modalOpen]);

  useEffect(() => {
    if (!fileReady) return;
    try {
      const raw = window.localStorage.getItem(PENDING_BUILD_KEY);
      if (!raw) return;
      const pending = JSON.parse(raw) as { mode?: unknown; difficulty?: unknown; count?: unknown };
      const timer = window.setTimeout(() => {
        if (pending.mode === "notes" || pending.mode === "past-paper") setPracticeMode(pending.mode);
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
    if (!extension || !["pdf", "docx", "pptx", "txt", "md"].includes(extension)) { setError("Choose a PDF, Word (.docx), PowerPoint (.pptx), .txt, or .md file."); return; }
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
    try { window.localStorage.setItem(PENDING_BUILD_KEY, JSON.stringify({ mode: studySet?.mode ?? practiceMode, difficulty: nextDifficulty, count: nextCount })); } catch { /* The build can continue without a recovery checkpoint. */ }
    setInterruptedBuild(false);
    setError(""); setProcessingStep(0); setLoading("generate");
    const form = new FormData();
    if (activeInputMode === "upload" && file) form.set("file", file); else form.set("text", sourceText);
    form.set("difficulty", nextDifficulty); form.set("count", String(nextCount));
    form.set("mode", studySet?.mode ?? practiceMode);
    if (followUp?.length) form.set("followUp", JSON.stringify(followUp));
    if (visionPages?.length) form.set("visionPages", JSON.stringify(visionPages));
    try {
      const response = await fetch("/api/study", { method: "POST", headers: { "x-jah-client-id": getClientUsageId() }, body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not make a study set.");
      window.localStorage.removeItem(PENDING_BUILD_KEY);
      setStudySet(data); setDifficulty(nextDifficulty); setCount(nextCount); setIndex(0); setAnswers({}); setGrades(null); setChallengeLink(""); setChallengeNotice(""); setError(""); setDirection("next"); setModalOpen(true);
    } catch (cause) { window.localStorage.removeItem(PENDING_BUILD_KEY); setInterruptedBuild(false); setError(cause instanceof Error ? cause.message : "Could not make a study set."); }
    finally { setLoading(""); }
  }

  function readImagesMoreCarefully() {
    if (!studySet?.unreadablePages?.length || !studySet.visionAvailable) return;
    void generateSet(difficulty, studySet.questions.length, undefined, studySet.unreadablePages);
  }

  async function submitAnswers() {
    if (!studySet || !allAnswered) return;
    setLoading("submit"); setError("");
    const questions = studySet.questions.map((question, questionIndex) => ({ question, studentAnswer: answers[questionIndex] }));
    try {
      const response = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json", "x-jah-client-id": getClientUsageId() }, body: JSON.stringify({ questions }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not mark your answers.");
      const nextGrades = data.grades as Grade[];
      const today = localDateKey(new Date());
      const yesterdayDate = new Date(); yesterdayDate.setDate(yesterdayDate.getDate() - 1);
      const yesterday = localDateKey(yesterdayDate);
      const percent = Math.round(nextGrades.reduce((sum, grade) => sum + grade.score, 0) / Math.max(1, nextGrades.reduce((sum, grade) => sum + grade.maxMarks, 0)) * 100);
      setStudyStats((current) => ({ streak: current.lastPracticeDay === today ? current.streak : current.lastPracticeDay === yesterday ? current.streak + 1 : 1, lastPracticeDay: today, bestPercent: Math.max(current.bestPercent, percent), completedRounds: current.completedRounds + 1 }));
      setGrades(nextGrades); setResultVariant((current) => current + 1); setChallengeLink(""); setChallengeNotice("");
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
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not create a challenge link.");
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

  function moveTo(next: number) { setDirection(next > index ? "next" : "previous"); setIndex(next); setError(""); }
  function updateAnswer(questionIndex: number, value: string) {
    setAnswers((current) => ({ ...current, [questionIndex]: value }));
    setError("");
  }

  const question = studySet?.questions[index];
  const lastQuestion = Boolean(studySet && index === studySet.questions.length - 1);
  const allAnswered = Boolean(studySet && studySet.questions.every((_, questionIndex) => Boolean(answers[questionIndex]?.trim())));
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
    <main className="jah-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="JAH home"><span className="brand-mark">J</span><span>JAH</span></a>
        <div className="topbar-right"><span className="status-dot" /> YOUR PERSONAL STUDY COACH<PwaRegister /></div>
      </header>

      {studySet ? <section className="session-card" id="top">
        <div className="eyebrow"><span className="sparkle">✳</span> YOUR STUDY SESSION IS READY</div>
        <h1>{studySet.title}</h1>
        <p className="intro">{studySet.sourceName} · {studySet.questions.length} {studySet.mode === "past-paper" ? "structured answers" : `questions · ${levelNames[studySet.difficulty]} difficulty`}</p>
        {studyStats.completedRounds > 0 && <p className="session-stats"><strong>{studyStats.streak} day streak</strong><span>Best round {studyStats.bestPercent}%</span><span>{studyStats.completedRounds} rounds practiced on this device</span></p>}
        <ImageReadWarning studySet={studySet} onRetry={readImagesMoreCarefully} busy={loading !== "" || !fileReady} />
        {grades && <p className="session-score">Last round: <strong>{totalScore} / {totalMarks} marks</strong></p>}
        <div className="session-actions"><button className="submit-button" onClick={() => { setError(""); setModalOpen(true); }}>{studySet.mode === "past-paper" ? "Open answer guide" : grades ? "Review your results" : "Continue practice"} <span>↗</span></button><button className="secondary-button" onClick={() => { setStudySet(null); clearFile(); setGrades(null); setAnswers({}); setError(""); }}>Create another set</button></div>
      </section> : <>
        <div className="landing-grid">
        <section className="hero" id="top">
          <div className="eyebrow"><span className="sparkle">✳</span> READY TO SPARK?</div>
          <h1>Make your notes<br />work <em>harder.</em></h1>
          <p className="intro">Bring your course material. JAH turns it into exam-style practice, clear feedback, and a smarter next round.</p>
          <MascotMessage reaction="reading" className="hero-mascot" override={{ headline: "Ready when you are.", subtext: "Your notes become practice you can learn from." }} />
        </section>
        <Card className="workbench" aria-label="Create a study session">
          <div className="section-label"><span>01</span> {practiceMode === "past-paper" ? "ADD A PAST QUESTION PAPER" : "ADD YOUR COURSE MATERIAL"}</div>
          <div className="material-mode" role="group" aria-label="Choose study mode">
            <Chip type="button" selected={practiceMode === "notes"} onClick={() => setPracticeMode("notes")}>Study notes</Chip>
            <Chip type="button" selected={practiceMode === "past-paper"} onClick={() => setPracticeMode("past-paper")}>Past questions</Chip>
          </div>
          <p className="mode-description">{practiceMode === "past-paper" ? "Upload a past paper and JAH will give you structured answers, working, and explanations for its questions." : "Upload notes or course material and JAH will build a fresh exam-style practice set."}</p>
          <div className="material-mode input-mode" role="group" aria-label="Choose course material input">
            <Chip type="button" selected={activeInputMode === "upload"} onClick={() => { setInputMode("upload"); setError(""); }}>Upload a file</Chip>
            <Chip type="button" selected={activeInputMode === "paste"} onClick={choosePasteMode}>Paste notes</Chip>
          </div>
          <input ref={fileInput} className="visually-hidden" type="file" accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation,.txt,text/plain,.md,text/markdown" onChange={(event) => chooseFile(event.target.files?.[0])} />
          {activeInputMode === "upload" ? <Dropzone hasFile={Boolean(file)} onClick={() => fileInput.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseFile(event.dataTransfer.files[0]); }}>
            <span className="file-icon"><Icon name={file ? "check" : "upload"} size={24}/></span><span className="drop-copy"><strong>{file ? file.name : "Drop your course material here"}</strong><small>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · Ready to study` : "PDF, Word (.docx), PowerPoint (.pptx), .txt, or .md · up to 20 MB"}</small></span>
            {file && <span className="remove-file" onClick={(event) => { event.stopPropagation(); clearFile(); setError(""); }}>Remove</span>}
          </Dropzone> : <label className="paste-notes"><span>Paste or type your course notes</span><textarea value={sourceText} onChange={(event) => setSourceText(event.target.value)} maxLength={500000} rows={7} placeholder="Copy notes from Word, Google Docs, or your course site and paste them here…" /><small>{sourceText.length.toLocaleString()} characters · Your notes are capped before being sent to AI</small></label>}
          <p className="material-note">JAH reads printed English text in images. If needed, page images may be sent to the configured AI provider for reading. Images are processed temporarily and not stored.</p>
          <div className={`options-grid${practiceMode === "past-paper" ? " options-single" : ""}`}>
            <label className="option-field">{practiceMode === "past-paper" ? "QUESTIONS TO ANSWER" : "QUESTION COUNT"}<select value={count} onChange={(event) => setCount(Number(event.target.value))}>{[3, 5, 8, 10, 15].map((value) => <option key={value} value={value}>{value} questions</option>)}</select></label>
            {practiceMode !== "past-paper" && <label className="option-field">DIFFICULTY<select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)}>{levels.map((value) => <option key={value} value={value}>{levelNames[value]}</option>)}</select></label>}
          </div>
          <div className="form-footer"><span>{practiceMode === "past-paper" ? "Structured answers · Clear working · Source references" : "Mixed exam questions · Instant AI marking · Notes processed for this set, not saved by JAH"}</span><Button className="submit-button" type="button" onClick={() => generateSet()} disabled={loading !== "" || !fileReady}>{loading === "generate" ? <><span className="spinner" /> {practiceMode === "past-paper" ? "Preparing answers" : "Reading your material"}</> : <>{interruptedBuild ? "Resume" : practiceMode === "past-paper" ? "Build answer guide" : "Build my study set"} <span>↗</span></>}</Button></div>
          {loading === "generate" && <MascotMessage reaction="processing" variantIndex={processingStep} className="mascot-processing" />}
          {error && <p className="error" role="alert">{error}</p>}
        </Card>
        </div>
        <section className="how-it-works"><div className="how-title">A better way through your notes</div><div className="steps"><div><span>01</span><p><b>Build</b> a question set from your course material.</p></div><div><span>02</span><p><b>Practice</b> one focused question at a time.</p></div><div><span>03</span><p><b>Review</b> explanations, then take another round.</p></div></div></section>
      </>}
      {error && studySet && <p className="error" role="alert">{error}</p>}
      <footer><span>JAH · YOUR PERSONAL STUDY COACH</span><span>Practice built from your own course material.</span></footer>

      {studySet && modalOpen && <div className="study-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !loading) setModalOpen(false); }}>
        <section className="study-dialog" role="dialog" aria-modal="true" aria-labelledby="study-dialog-title">
          <header className="dialog-art-header">
            <div className="dialog-brand"><span className="brand-mark">J</span><span><b>{studySet.mode === "past-paper" ? "Answer guide" : "Study round"}</b><small>{studySet.mode === "past-paper" ? "Past questions" : `${levelNames[studySet.difficulty]} practice`}</small></span></div>
            <button className="dialog-close" aria-label="Close quiz" onClick={() => !loading && setModalOpen(false)}>×</button>
            <svg className="study-art" viewBox="0 0 180 112" role="img" aria-label="A book and pencil"><ellipse cx="90" cy="101" rx="53" ry="6" fill="#d8eae3"/><path d="M37 78c16-7 33-7 52 0v19c-19-7-36-7-52 0V78Z" fill="#fff" stroke="#81a99a" strokeWidth="2"/><path d="M89 78c17-7 34-7 53 0v19c-19-7-36-7-53 0V78Z" fill="#f8fffb" stroke="#81a99a" strokeWidth="2"/><path d="M89 79v20M49 84c11-3 21-2 31 2M101 86c11-4 21-4 31-1" fill="none" stroke="#a6c5b8" strokeWidth="2" strokeLinecap="round"/><path d="m119 30 9 4-30 39-9 5 2-10 28-38Z" fill="#e88770" stroke="#ca6f5a" strokeWidth="2"/><path d="m90 78 2-10 7 5-9 5Z" fill="#f0c58a"/><path d="M56 53c3-13 12-21 25-21" fill="none" stroke="#d6a95f" strokeWidth="2" strokeDasharray="3 5" strokeLinecap="round"/><path d="m48 46 5 3-5 3-3-5 3-1Zm89-19 4 2-4 3-3-4 3-1Z" fill="#d6a95f"/></svg>
          </header>
          {studySet.mode === "past-paper" ? <>
            <PastPaperAnswerGuide questions={studySet.questions} pdfUrl={pdfUrl} />
            <ImageReadWarning studySet={studySet} onRetry={readImagesMoreCarefully} busy={loading !== "" || !fileReady} />
            <footer className="dialog-actions answer-guide-actions"><button className="dialog-secondary" onClick={() => setModalOpen(false)}>Close answer guide</button></footer>
          </> : !grades ? <>
            <div className="study-dialog-body">
              <div className="dialog-kicker">{levelNames[studySet.difficulty].toUpperCase()} PRACTICE <span>·</span> {studySet.questions.length} QUESTIONS</div>
              <h2 id="study-dialog-title">{studySet.title}</h2><p className="dialog-subtitle">{studySet.sourceName}</p>
              <ImageReadWarning studySet={studySet} onRetry={readImagesMoreCarefully} busy={loading !== "" || !fileReady} />
              <div className="dialog-progress-label"><span>QUESTION {index + 1} OF {studySet.questions.length}</span><span>UNTIMED <i>·</i> {answeredCount} ANSWERED</span></div>
              <div className="dialog-progress"><span style={{ width: `${((index + 1) / studySet.questions.length) * 100}%` }} /></div>
              <ProgressDots total={studySet.questions.length} current={index} answered={studySet.questions.map((_, questionIndex) => questionIndex).filter((questionIndex) => Boolean(answers[questionIndex]?.trim()))} onSelect={(questionIndex) => moveTo(questionIndex)} canVisit={(questionIndex) => Boolean(answers[questionIndex]?.trim()) || questionIndex === index} />
              {question && <article className={`dialog-question enter-${direction}`} key={index}>
                <div className="dialog-question-meta"><span>{typeNames[question.type]}</span><b>{question.marks} {question.marks === 1 ? "MARK" : "MARKS"}</b></div>
                <h3>{question.question}</h3>
                {question.choices?.length ? <div className="dialog-options" role="group" aria-label="Select your answer">{question.choices.map((choice, choiceIndex) => {
                  const letter = String.fromCharCode(65 + choiceIndex); const value = `${letter}. ${choice}`; const selected = answers[index] === value;
                  return <AnswerOption key={`${letter}-${choice}`} letter={letter} selected={selected} className={`dialog-option${selected ? " selected" : ""}`} onClick={() => updateAnswer(index, value)}>{choice}</AnswerOption>;
                })}</div> : <><textarea className="dialog-answer" value={answers[index] ?? ""} onChange={(event) => updateAnswer(index, event.target.value)} rows={4} maxLength={4000} placeholder="Write your answer, or type ‘I don’t know’…" />{isExplicitUncertainty(answers[index] ?? "") && <p className="uncertainty-hint" role="status">No stress. I’ll explain this idea in your review and build the next practice round around it.</p>}</>}
                {!question.choices?.length && answers[index]?.trim() && <p className="answer-live-pending" role="status">Answer saved. JAH will mark it when you submit.</p>}
              </article>}
              {error && <p className="dialog-error" role="alert">{error}</p>}
            </div>
            <footer className="dialog-actions"><button className="dialog-secondary" onClick={() => moveTo(index - 1)} disabled={index === 0 || loading !== ""}>← Previous</button><button className="dialog-secondary" onClick={() => moveTo(index + 1)} disabled={lastQuestion || loading !== ""}>Next →</button><button className="dialog-primary" onClick={submitAnswers} disabled={!lastQuestion || !allAnswered || loading !== ""}>{loading === "submit" ? <><span className="spinner" /> Checking</> : <>Submit answers <span>✓</span></>}</button></footer>
            {lastQuestion && !allAnswered && <p className="dialog-submit-hint">Answer every question to submit your set.</p>}
          </> : <>
            <div className="study-dialog-body results-dialog-body"><div className="results-title-row"><div><div className="dialog-kicker">ROUND COMPLETE</div><h2 id="study-dialog-title">You put in the work.</h2><p className="dialog-subtitle">Your score: <strong>{totalScore} / {totalMarks}</strong> marks</p></div><div className="results-side"><ScoreRing score={totalScore} max={totalMarks}/><MascotMessage reaction={resultMascotReaction} variantIndex={resultVariant} variables={{ score: `${totalScore}/${totalMarks}`, n: `${scorePercent}%` }} className="results-mascot" /></div></div><ImageReadWarning studySet={studySet} onRetry={readImagesMoreCarefully} busy={loading !== "" || !fileReady} /><section className="follow-up-prompt"><b>{missedQuestions.length ? "Want a few more questions on the topics you missed?" : "Feeling ready? Want a harder set to stretch your knowledge?"}</b><span>{missedQuestions.length ? `JAH will build 3 fresh questions around ${Array.from(new Set(missedQuestions.map((item) => item.topic))).slice(0, 3).join(", ")}.` : "JAH will make 3 more challenging questions from your notes."}</span></section>
              <section className="friend-challenge"><label className="challenge-name-field">Your nickname (optional)<input value={challengeOwnerName} maxLength={32} onChange={(event) => setChallengeOwnerName(event.target.value)} placeholder="Your friend" /></label><div><b>Challenge a friend</b><span>Same questions, no sign-up. Your source material stays private. Link expires in 7 days.</span></div>{challengeLink ? <div className="challenge-link-row"><input className="challenge-link-input" aria-label="Challenge link" readOnly value={challengeLink} onFocus={(event) => event.currentTarget.select()} /><button className="dialog-secondary" onClick={copyChallengeLink}>Copy link</button></div> : <button className="dialog-secondary challenge-create-button" disabled={loading !== ""} onClick={createChallengeLink}>{loading === "challenge" ? <><span className="spinner" /> Creating link</> : "Create challenge link"}</button>}{challengeNotice && <small className="challenge-notice" role="status">{challengeNotice}</small>}</section>
              <details className="results-review-details"><summary>Review topics, answers & explanations</summary>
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
            <footer className="dialog-actions result-dialog-actions"><button className="dialog-secondary" onClick={() => setModalOpen(false)}>Finish for now</button><button className="dialog-secondary export-open-button" onClick={() => setExportOpen(true)}><Icon name="download"/> Export PDF</button><button className="dialog-primary" onClick={generateFollowUp} disabled={loading !== "" || !fileReady || (!file && !sourceText)}>{loading === "generate" ? <><span className="spinner" /> Preparing</> : !fileReady ? "Restoring your notes…" : (!file && !sourceText) ? "Source unavailable" : <>{missedQuestions.length ? "Yes, give me 3 more" : "Yes, challenge me"} <span>↗</span></>}</button></footer>
          </>}
        </section>
      </div>}
      {studySet && exportOpen && <ExportSheet studySet={studySet} answers={answers} onClose={() => setExportOpen(false)} />}
      <Toast message={copyToast} />
    </main>
  );
}
