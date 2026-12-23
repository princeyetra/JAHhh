"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { getClientUsageId, useStudySession, type Difficulty, type Grade, type Question } from "./study-session";
import { WorkspaceHeader, WorkspaceLayout } from "./workspace";
import { JahMascot } from "./jah-mascot";

const levels: Difficulty[] = ["foundation", "standard", "challenge"];
const levelNames: Record<Difficulty, string> = { foundation: "Foundation", standard: "Standard", challenge: "Challenge" };
const typeNames: Record<Question["type"], string> = { "multiple-choice": "MULTIPLE CHOICE", "short-answer": "SHORT ANSWER", "true-false": "TRUE OR FALSE", challenge: "CHALLENGE QUESTION" };
const PENDING_BUILD_KEY = "jah-pending-build";
function isExplicitUncertainty(answer: string) {
  const normalized = answer.trim().toLowerCase().replace(/[.!?]+$/, "").replace(/\s+/g, " ");
  return /^(?:no idea|i have no idea|i don't know|i do not know|i dont know|idk|not sure|i'm not sure|i am not sure|unsure|pass)(?: yet)?$/.test(normalized);
}
function localDateKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`; }

function OptionDropdown({ label, value, options, onChange }: { label: string; value: string | number; options: { value: string | number; label: string }[]; onChange: (value: string | number) => void }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, []);

  const selected = options.find((option) => option.value === value);
  return <div className="option-field custom-option-field" ref={rootRef}>
    <span>{label}</span>
    <div className="custom-dropdown">
      <button type="button" className="custom-dropdown-trigger" aria-label={label} aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((current) => !current)}>
        <span>{selected?.label}</span><span className={`custom-dropdown-chevron${open ? " is-open" : ""}`} aria-hidden="true">⌄</span>
      </button>
      {open && <div className="custom-dropdown-menu" role="listbox" aria-label={label}>{options.map((option) => <button key={option.value} type="button" role="option" aria-selected={option.value === value} className={`custom-dropdown-option${option.value === value ? " is-selected" : ""}`} onClick={() => { onChange(option.value); setOpen(false); }}>{option.label}</button>)}</div>}
    </div>
  </div>;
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
      <div className="review-companion"><JahMascot expression={isCorrect ? "happy" : "confused"} size="small" /><span>{isCorrect ? "Well done, you got it." : "Here’s the idea to take another look at."}</span></div>
      <p className="review-explanation"><strong>Why it’s correct</strong>{question.explanation}</p>
      <p><strong>Topic</strong>{question.topic}</p>
      <p><strong>Your answer</strong>{studentAnswer}</p>
      <p><strong>{uncertain ? "Starting point" : "What you got right"}</strong>{grade.strength}</p>
      <p><strong>Correct answer</strong>{question.answer}</p>
      <p><strong>Feedback</strong>{grade.feedback}</p>
      <p><strong>To level up</strong>{grade.improve}</p>
      <p><strong>Full model answer</strong>{grade.modelAnswer}</p>
      <div className="question-source-links">{(question.sourceRefs ?? question.sourcePages?.map((page) => `PDF page ${page}`) ?? []).map((ref) => { const pdfPage = ref.match(/^PDF page (\d+)$/)?.[1]; return pdfPage && pdfUrl ? <a key={ref} href={`${pdfUrl}#page=${pdfPage}`} target="_blank" rel="noreferrer">Open {ref} ↗</a> : <span key={ref}>{ref}</span>; })}</div>
      <div className="question-feedback"><button type="button" className="question-flag-toggle" aria-expanded={flagOpen} onClick={() => { setFlagOpen((open) => !open); setFeedbackMessage(""); }}>Report a question or marking issue</button>
        {flagOpen && <form className="question-flag-form" onSubmit={sendFeedback}><label>What should we review?<select value={feedbackKind} onChange={(event) => setFeedbackKind(event.target.value as "question" | "marking")}><option value="question">The question or answer is unclear</option><option value="marking">My answer was marked unfairly</option></select></label><label>Optional note<textarea value={feedbackDetails} onChange={(event) => setFeedbackDetails(event.target.value)} maxLength={1200} rows={2} placeholder="Tell us what seemed off." /></label><p>Saved privately for review. Your name and PDF are not attached.</p><div><button type="submit" className="dialog-primary" disabled={feedbackLoading}>{feedbackLoading ? "Sending…" : "Send report"}</button><button type="button" className="dialog-secondary" disabled={feedbackLoading} onClick={() => setFlagOpen(false)}>Cancel</button></div></form>}
        {feedbackMessage && <small className="question-feedback-status" role="status">{feedbackMessage}</small>}
      </div>
    </div>
  </details>;
}

export default function Home() {
  const { file, setFile, sourceText, setSourceText, studySet, setStudySet, answers, setAnswers, index, setIndex, grades, setGrades, difficulty, setDifficulty, count, setCount, modalOpen, setModalOpen, studyStats, setStudyStats, pdfUrl, fileReady } = useStudySession();
  const [loading, setLoading] = useState<"generate" | "submit" | "challenge" | "">("");
  const [error, setError] = useState("");
  const [challengeLink, setChallengeLink] = useState("");
  const [challengeNotice, setChallengeNotice] = useState("");
  const [challengeOwnerName, setChallengeOwnerName] = useState("");
  const [copyToast, setCopyToast] = useState("");
  const [inputMode, setInputMode] = useState<"upload" | "paste" | null>(null);
  const [practiceMode, setPracticeMode] = useState<"notes" | "past-paper">("notes");
  const [interruptedBuild, setInterruptedBuild] = useState(false);
  const activeInputMode = inputMode ?? (sourceText.trim() && !file ? "paste" : "upload");
  const [direction, setDirection] = useState<"next" | "previous">("next");
  const fileInput = useRef<HTMLInputElement>(null);
  const copyToastTimer = useRef<number | null>(null);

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

  async function generateSet(nextDifficulty = difficulty, nextCount = count, followUp?: Array<{ topic: string; question: string; studentAnswer: string; correctAnswer: string; explanation: string; sourceRefs: string[] }>) {
    if (activeInputMode === "upload" && !file) { fileInput.current?.click(); return; }
    if (activeInputMode === "paste" && !sourceText.trim()) {
      setError("Paste your course notes before building a study set.");
      return;
    }
    try { window.localStorage.setItem(PENDING_BUILD_KEY, JSON.stringify({ mode: studySet?.mode ?? practiceMode, difficulty: nextDifficulty, count: nextCount })); } catch { /* The build can continue without a recovery checkpoint. */ }
    setInterruptedBuild(false);
    setError(""); setLoading("generate");
    const form = new FormData();
    if (activeInputMode === "upload" && file) form.set("file", file); else form.set("text", sourceText);
    form.set("difficulty", nextDifficulty); form.set("count", String(nextCount));
    form.set("mode", studySet?.mode ?? practiceMode);
    if (followUp?.length) form.set("followUp", JSON.stringify(followUp));
    try {
      const response = await fetch("/api/study", { method: "POST", headers: { "x-jah-client-id": getClientUsageId() }, body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not make a study set.");
      window.localStorage.removeItem(PENDING_BUILD_KEY);
      setStudySet(data); setDifficulty(nextDifficulty); setCount(nextCount); setIndex(0); setAnswers({}); setGrades(null); setChallengeLink(""); setChallengeNotice(""); setError(""); setDirection("next"); setModalOpen(true);
    } catch (cause) { window.localStorage.removeItem(PENDING_BUILD_KEY); setInterruptedBuild(false); setError(cause instanceof Error ? cause.message : "Could not make a study set."); }
    finally { setLoading(""); }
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
      setGrades(nextGrades); setChallengeLink(""); setChallengeNotice("");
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

  function generateFollowUp() {
    if (missedQuestions.length) return generateSet(difficulty, 3, missedQuestions);
    return generateSet(nextDifficulty, 3);
  }
  const nextDifficulty: Difficulty = difficulty === "foundation" ? "standard" : "challenge";

  function startNewSet() {
    if (studySet) {
      setStudySet(null);
      clearFile();
      setGrades(null);
      setAnswers({});
      setError("");
    }
    window.setTimeout(() => document.getElementById("studio")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
  }



  return (
    <WorkspaceLayout>
      <main className="jah-shell" id="top">
      <WorkspaceHeader title={studySet ? "Current study set" : "Create a set"} />
      {!studySet && <nav className="create-tabbar" aria-label="Study set options">
        <div className="create-tab-group" role="tablist" aria-label="Choose study type">
          <button type="button" role="tab" aria-selected={practiceMode === "notes"} className={practiceMode === "notes" ? "active" : ""} onClick={() => setPracticeMode("notes")}>Study notes</button>
          <button type="button" role="tab" aria-selected={practiceMode === "past-paper"} className={practiceMode === "past-paper" ? "active" : ""} onClick={() => setPracticeMode("past-paper")}>Past questions</button>
        </div>
        <span className="create-tab-divider" aria-hidden="true" />
        <div className="create-tab-group" role="tablist" aria-label="Choose material input">
          <button type="button" role="tab" aria-selected={activeInputMode === "upload"} className={activeInputMode === "upload" ? "active" : ""} onClick={() => { setInputMode("upload"); setError(""); }}>Upload a file</button>
          <button type="button" role="tab" aria-selected={activeInputMode === "paste"} className={activeInputMode === "paste" ? "active" : ""} onClick={choosePasteMode}>Paste notes</button>
        </div>
      </nav>}
      {studySet && !modalOpen ? <section className="session-card redesigned-session" aria-labelledby="session-title">
        <div className="session-overview-main">
          <div className="session-overview-breadcrumb"><span>Your study sets</span><i>›</i><span>Ready to practice</span></div>
          <div className="session-overview-heading"><span className="session-overview-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 3.75h8.5L19 8.3v11.95H6z"/><path d="M14 4v4.5h4.5M9 12h7M9 15.5h7"/></svg></span><div>
            <div className="eyebrow"><span className="sparkle">✳</span> YOUR STUDY SESSION IS READY</div>
            <h1 id="session-title">{studySet.title}</h1>
            <p className="intro">{studySet.sourceName}</p>
          </div></div>
          <div className="session-overview-chips"><span>{studySet.questions.length} questions</span><span>{levelNames[studySet.difficulty]} difficulty</span><span>Untimed</span></div>
          {studySet.sourceNotice && <p className="source-notice" role="note">{studySet.sourceNotice}</p>}
        </div>
        <aside className="session-overview-side" aria-label="Session overview and actions">
          <div className="session-overview-side-heading"><span>✦</span><div><b>Session overview</b><small>Your progress on this device</small></div></div>
          <div className="session-overview-stats">
            <div><span>Day streak</span><b>{studyStats.streak}</b><small>{studyStats.streak === 1 ? "day" : "days"}</small></div>
            <div><span>Best round</span><b>{studyStats.bestPercent}%</b><small>personal best</small></div>
            <div><span>Rounds</span><b>{studyStats.completedRounds}</b><small>completed</small></div>
          </div>
          {grades && <p className="session-overview-last-score">Last round <strong>{totalScore} / {totalMarks} marks</strong></p>}
          <div className="session-actions"><button className="submit-button" onClick={() => { setError(""); setModalOpen(true); }}>{grades ? "Review your results" : "Continue practice"} <span>↗</span></button><button className="secondary-button" onClick={startNewSet}>Create another set</button></div>
          <div className="session-overview-mascot"><JahMascot expression="excited" size="small" animation /><span>JAH is ready when you are.</span></div>
        </aside>
      </section> : !studySet ? <>
        <div className="landing-grid redesigned-landing">
        <section className="workbench studio-card" id="studio" aria-label="Create a study session">
          <div className="studio-upload-column">
            <input ref={fileInput} className="visually-hidden" type="file" accept="application/pdf,.pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation,.txt,text/plain,.md,text/markdown" onChange={(event) => chooseFile(event.target.files?.[0])} />
            {activeInputMode === "upload" ? <button className={`dropzone${file ? " has-file" : ""}`} type="button" onClick={() => fileInput.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseFile(event.dataTransfer.files[0]); }}>
              <span className={`drop-mascot${loading === "generate" ? " is-thinking" : ""}`}><JahMascot expression={loading === "generate" ? "thinking" : file ? "happy" : "encouraging"} size="large" animation={loading === "generate"} />{loading === "generate" && <span className="thinking-indicator" role="status"><span>JAH is thinking</span><i aria-hidden="true"><b /><b /><b /></i></span>}</span><span className="drop-file-details"><span className="drop-copy"><strong>{file ? file.name : "Drop your course material here"}</strong><small>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · Ready to study` : "PDF, Word (.docx), PowerPoint (.pptx), .txt, or .md · up to 20 MB"}</small></span>{file && <span className="remove-file" role="button" tabIndex={0} aria-label="Remove uploaded file" title="Remove file" onClick={(event) => { event.stopPropagation(); clearFile(); setError(""); }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.stopPropagation(); clearFile(); setError(""); } }}><span aria-hidden="true">×</span></span>}</span>
            </button> : <label className="paste-notes"><span>Paste or type your course notes</span><textarea value={sourceText} onChange={(event) => setSourceText(event.target.value)} maxLength={500000} rows={7} placeholder="Copy notes from Word, Google Docs, or your course site and paste them here…" /><small>{sourceText.length.toLocaleString()} characters · Your notes are capped before being sent to AI</small></label>}
          </div>
          <div className="studio-practice-column">
            <section className="practice-settings"><div className="section-label practice-settings-label"><span>02</span> SET YOUR PRACTICE</div><p>Choose the length and level that fit your study session.</p>
              <div className="options-grid">
                <OptionDropdown label="QUESTION COUNT" value={count} options={[3, 5, 8, 10, 15].map((value) => ({ value, label: `${value} questions` }))} onChange={(value) => setCount(Number(value))} />
                <OptionDropdown label="DIFFICULTY" value={difficulty} options={levels.map((value) => ({ value, label: levelNames[value] }))} onChange={(value) => setDifficulty(value as Difficulty)} />
              </div>
            </section>
            <button className="submit-button" type="button" onClick={() => generateSet()} disabled={loading !== "" || !fileReady}>{loading === "generate" ? <><span className="spinner" /> Reading your material</> : <>{interruptedBuild ? "Resume study set" : "Build my study set"} <span>↗</span></>}</button>
            <p className="form-note">Mixed exam questions · Instant AI marking · Notes are processed for this set and not saved by JAH</p>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
        </section>
        </div>
      </> : null}
      {error && studySet && !modalOpen && <p className="error" role="alert">{error}</p>}

      {studySet && modalOpen && <section className="study-flow-page" aria-labelledby="study-dialog-title">
          <div className="study-flow-toolbar"><button className="study-flow-exit" type="button" disabled={loading !== ""} onClick={() => setModalOpen(false)}>← Back to study set</button></div>
          {!grades ? <>
            <div className="study-dialog-body dialog-workspace">
              <section className="dialog-main-panel" aria-label="Current question">
                <div className="dialog-breadcrumb"><span>Study round</span><i>›</i><span>Question {index + 1} of {studySet.questions.length}</span></div>
                <div className="study-set-heading"><span className="study-set-icon" aria-hidden="true">💼</span><div className="study-set-copy">
                  <div className="dialog-kicker">{levelNames[studySet.difficulty].toUpperCase()} PRACTICE</div>
                  <h2 id="study-dialog-title">{studySet.title}</h2><p className="dialog-subtitle">{studySet.sourceName}</p>
                  <div className="study-set-chips"><span>{studySet.questions.length} questions</span><span>{levelNames[studySet.difficulty]}</span><span>Untimed</span>{question && <span>{typeNames[question.type]}</span>}</div>
                </div>
                </div>
                <div className="study-progress-strip"><div className="dialog-progress-label"><span>QUESTION {index + 1} OF {studySet.questions.length}</span><span>{answeredCount} ANSWERED</span></div><div className="dialog-progress"><span style={{ width: `${((index + 1) / studySet.questions.length) * 100}%` }} /></div></div>
                {question && <article className={`dialog-question enter-${direction}`} key={index}>
                  <div className="study-section-heading"><span>Summary</span><b>{question.marks} {question.marks === 1 ? "MARK" : "MARKS"}</b></div>
                  <h3>{question.question}</h3>
                  {question.choices?.length ? <><div className="study-answer-heading"><b>Action items</b><span>Select one answer</span></div><div className="dialog-options" role="radiogroup" aria-label="Select your answer">{question.choices.map((choice, choiceIndex) => {
                    const letter = String.fromCharCode(65 + choiceIndex); const value = `${letter}. ${choice}`; const selected = answers[index] === value;
                    return <button key={`${letter}-${choice}`} className={`dialog-option${selected ? " selected" : ""}`} type="button" role="radio" aria-checked={selected} onClick={() => updateAnswer(index, value)}><span className="dialog-option-radio">{selected && <i />}</span><span className="dialog-option-letter">{letter}</span><span>{choice}</span></button>;
                  })}</div></> : <><div className="study-answer-heading"><b>Your answer</b><span>Write a response below</span></div><textarea className="dialog-answer" value={answers[index] ?? ""} onChange={(event) => updateAnswer(index, event.target.value)} rows={4} maxLength={4000} placeholder="Write your answer, or type ‘I don’t know’…" />{isExplicitUncertainty(answers[index] ?? "") && <p className="uncertainty-hint" role="status">No stress. I’ll explain this idea in your review and build the next practice round around it.</p>}</>}
                  {!question.choices?.length && answers[index]?.trim() && <p className="answer-live-pending" role="status">Answer saved. JAH will mark it when you submit.</p>}
                </article>}
                {error && <p className="dialog-error" role="alert">{error}</p>}
              </section>
              <aside className="dialog-side-panel" aria-label="Study round details">
                <section className="dialog-side-card dialog-question-map"><div className="dialog-side-heading"><span>✦</span><h3>Question map</h3></div><p>Jump back to an answered question.</p>
                  <nav className="question-progress-dots" aria-label="Question navigation">{studySet.questions.map((item, questionIndex) => {
                    const isAnswered = Boolean(answers[questionIndex]?.trim());
                    return <button key={questionIndex} type="button" className={`${questionIndex === index ? "current" : ""}${isAnswered ? " answered" : ""}`} onClick={() => moveTo(questionIndex)} disabled={loading !== "" || (!isAnswered && questionIndex !== index)} aria-current={questionIndex === index ? "step" : undefined} aria-label={`Question ${questionIndex + 1}${isAnswered ? ", answered" : ", not answered"}`} title={`Question ${questionIndex + 1}${isAnswered ? " · answered" : ""}`}>{questionIndex + 1}</button>;
                  })}</nav>
                  <div className="dialog-map-legend"><span><i className="is-done"/>Answered</span><span><i className="is-current"/>Current</span></div>
                </section>
                <section className="dialog-side-card dialog-round-details"><div className="dialog-side-heading"><span>◷</span><h3>Round details</h3></div>
                  <div className="dialog-detail-row"><span>Difficulty</span><b>{levelNames[studySet.difficulty]}</b></div>
                  <div className="dialog-detail-row"><span>Questions</span><b>{studySet.questions.length}</b></div>
                  <div className="dialog-detail-row"><span>Answered</span><b>{answeredCount} of {studySet.questions.length}</b></div>
                </section>
                <section className="dialog-side-tip"><span>✧</span><div><b>Keep going</b><p>Your answers are saved as you work. You can revisit completed questions anytime.</p></div></section>
              </aside>
            </div>
            <footer className="dialog-actions"><button className="dialog-secondary" onClick={() => moveTo(index - 1)} disabled={index === 0 || loading !== ""}>← Previous</button><button className="dialog-secondary" onClick={() => moveTo(index + 1)} disabled={lastQuestion || loading !== ""}>Next →</button><button className="dialog-primary" onClick={submitAnswers} disabled={!lastQuestion || !allAnswered || loading !== ""}>{loading === "submit" ? <><span className="spinner" /> Checking</> : <>Submit answers <span>✓</span></>}</button></footer>
            {lastQuestion && !allAnswered && <p className="dialog-submit-hint">Answer every question to submit your set.</p>}
          </> : <>
            <div className="study-dialog-body results-dialog-body"><div className="results-title-row"><div><div className="dialog-kicker">ROUND COMPLETE</div><h2 id="study-dialog-title">You put in the work.</h2><p className="dialog-subtitle">Your score: <strong>{totalScore} / {totalMarks}</strong> marks</p></div><JahMascot expression="celebrating" size="medium" /></div><section className="follow-up-prompt"><b>{missedQuestions.length ? "Want a few more questions on the topics you missed?" : "Feeling ready? Want a harder set to stretch your knowledge?"}</b><span>{missedQuestions.length ? `JAH will build 3 fresh questions around ${Array.from(new Set(missedQuestions.map((item) => item.topic))).slice(0, 3).join(", ")}.` : "JAH will make 3 more challenging questions from your notes."}</span></section>
              <section className="friend-challenge"><label className="challenge-name-field">Your nickname (optional)<input value={challengeOwnerName} maxLength={32} onChange={(event) => setChallengeOwnerName(event.target.value)} placeholder="Your friend" /></label><div><b>Challenge a friend</b><span>Same questions, no sign-up. Your source material stays private. Link expires in 7 days.</span></div>{challengeLink ? <div className="challenge-link-row"><input className="challenge-link-input" aria-label="Challenge link" readOnly value={challengeLink} onFocus={(event) => event.currentTarget.select()} /><button className="dialog-secondary" onClick={copyChallengeLink}>Copy link</button></div> : <button className="dialog-secondary challenge-create-button" disabled={loading !== ""} onClick={createChallengeLink}>{loading === "challenge" ? <><span className="spinner" /> Creating link</> : "Create challenge link"}</button>}{challengeNotice && <small className="challenge-notice" role="status">{challengeNotice}</small>}</section>
              <details className="results-review-details"><summary>Review topics, answers & explanations</summary>
              <section className="topic-insights" aria-label="Topic performance">
                <article className="topic-insight-card topic-strong"><div className="topic-insight-heading"><span>↗</span><div><b>STRONG TOPICS</b><small>Keep building on these</small></div></div>
                  {strongTopics.length ? strongTopics.map((topic) => <div className="topic-insight-item" key={topic.topic}><div className="topic-insight-name"><b>{topic.topic}</b><strong>{topic.percentage}% · {topic.earned}/{topic.possible}</strong></div><div className="topic-meter"><span style={{ width: `${topic.percentage}%` }} /></div><div className="topic-source-links">{topic.refs.length ? topic.refs.map((ref) => { const pdfPage = ref.match(/^PDF page (\d+)$/)?.[1]; return pdfPage && pdfUrl ? <a key={ref} href={`${pdfUrl}#page=${pdfPage}`} target="_blank" rel="noreferrer">Review {ref} ↗</a> : <span key={ref}>{ref}</span>; }) : <span>Source reference unavailable</span>}</div></div>) : <p className="topic-empty">No topic reached 70% this round. Use the review links below to strengthen the foundations.</p>}
                </article>
                <article className="topic-insight-card topic-review"><div className="topic-insight-heading"><span>↺</span><div><b>WORTH ANOTHER LOOK</b><small>Focus your next review here</small></div></div>
                  {revisitTopics.length ? revisitTopics.map((topic) => <div className="topic-insight-item" key={topic.topic}><div className="topic-insight-name"><b>{topic.topic}</b><strong>{topic.percentage}% · {topic.earned}/{topic.possible}</strong></div><div className="topic-meter"><span style={{ width: `${topic.percentage}%` }} /></div><div className="topic-source-links">{topic.refs.length ? topic.refs.map((ref) => { const pdfPage = ref.match(/^PDF page (\d+)$/)?.[1]; return pdfPage && pdfUrl ? <a key={ref} href={`${pdfUrl}#page=${pdfPage}`} target="_blank" rel="noreferrer">Review {ref} ↗</a> : <span key={ref}>{ref}</span>; }) : <span>Source reference unavailable</span>}</div></div>) : <p className="topic-empty">You scored 70% or higher on every topic. Nice work.</p>}
                </article>
              </section>
              <div className="dialog-review-list">{studySet.questions.map((item, questionIndex) => <ResultQuestionReview key={questionIndex} question={item} questionIndex={questionIndex} grade={grades[questionIndex]} studentAnswer={answers[questionIndex] ?? ""} pdfUrl={pdfUrl} openByDefault={questionIndex === firstMissedQuestion} />)}</div></details>
              {error && <p className="dialog-error" role="alert">{error}</p>}
            </div>
            <footer className="dialog-actions result-dialog-actions"><button className="dialog-secondary" onClick={() => setModalOpen(false)}>Finish for now</button><button className="dialog-primary" onClick={generateFollowUp} disabled={loading !== "" || !fileReady || (!file && !sourceText)}>{loading === "generate" ? <><span className="spinner" /> Preparing</> : !fileReady ? "Restoring your notes…" : (!file && !sourceText) ? "Source unavailable" : <>{missedQuestions.length ? "Yes, give me 3 more" : "Yes, challenge me"} <span>↗</span></>}</button></footer>
          </>}
        </section>}
      {copyToast && <div className="copy-toast" role="status" aria-live="polite"><span aria-hidden="true">✓</span>{copyToast}</div>}
      </main>
    </WorkspaceLayout>
  );
}
