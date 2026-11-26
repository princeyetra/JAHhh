"use client";

import { useEffect, useRef, useState } from "react";
import { useStudySession, type Difficulty, type Grade, type Question } from "./study-session";

const levels: Difficulty[] = ["foundation", "standard", "challenge"];
const levelNames: Record<Difficulty, string> = { foundation: "Foundation", standard: "Standard", challenge: "Challenge" };
const typeNames: Record<Question["type"], string> = { "multiple-choice": "MULTIPLE CHOICE", "short-answer": "SHORT ANSWER", "true-false": "TRUE OR FALSE", challenge: "CHALLENGE QUESTION" };

export default function Home() {
  const { file, setFile, studySet, setStudySet } = useStudySession();
  const [difficulty, setDifficulty] = useState<Difficulty>("standard");
  const [count, setCount] = useState(5);
  const [loading, setLoading] = useState<"generate" | "submit" | "challenge" | "">("");
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [grades, setGrades] = useState<Grade[] | null>(null);
  const [direction, setDirection] = useState<"next" | "previous">("next");
  const [pdfUrl, setPdfUrl] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) { setPdfUrl(""); return; }
    const url = URL.createObjectURL(file);
    setPdfUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!modalOpen) return;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = oldOverflow; };
  }, [modalOpen]);

  function chooseFile(next?: File) {
    if (!next) return;
    if (next.type !== "application/pdf" && !next.name.toLowerCase().endsWith(".pdf")) { setError("Please choose a PDF file."); return; }
    setFile(next); setStudySet(null); setGrades(null); setAnswers({}); setError(""); setModalOpen(false);
  }

  async function generateSet(nextDifficulty = difficulty, nextCount = count, followUp?: Array<{ topic: string; question: string; studentAnswer: string; correctAnswer: string; explanation: string; sourcePages: number[] }>) {
    if (!file) { fileInput.current?.click(); return; }
    setError(""); setLoading("generate");
    const form = new FormData(); form.set("file", file); form.set("difficulty", nextDifficulty); form.set("count", String(nextCount));
    if (followUp?.length) form.set("followUp", JSON.stringify(followUp));
    try {
      const response = await fetch("/api/study", { method: "POST", body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not make a study set.");
      setStudySet(data); setDifficulty(nextDifficulty); setCount(nextCount); setIndex(0); setAnswers({}); setGrades(null); setError(""); setDirection("next"); setModalOpen(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not make a study set."); }
    finally { setLoading(""); }
  }

  async function submitAnswers() {
    if (!studySet || !allAnswered) return;
    setLoading("submit"); setError("");
    const questions = studySet.questions.map((question, questionIndex) => ({ question, studentAnswer: answers[questionIndex] }));
    try {
      const response = await fetch("/api/study", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ questions }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not mark your answers.");
      setGrades(data.grades as Grade[]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not mark your answers."); }
    finally { setLoading(""); }
  }

  function moveTo(next: number) { setDirection(next > index ? "next" : "previous"); setIndex(next); setError(""); }

  const question = studySet?.questions[index];
  const lastQuestion = Boolean(studySet && index === studySet.questions.length - 1);
  const allAnswered = Boolean(studySet && studySet.questions.every((_, questionIndex) => Boolean(answers[questionIndex]?.trim())));
  const totalScore = grades?.reduce((sum, grade) => sum + grade.score, 0) ?? 0;
  const totalMarks = grades?.reduce((sum, grade) => sum + grade.maxMarks, 0) ?? 0;
  const firstMissedQuestion = grades ? Math.max(0, grades.findIndex((grade) => grade.score < grade.maxMarks)) : 0;
  const topicPerformance = studySet && grades ? (() => {
    const topics = new Map<string, { earned: number; possible: number; pages: Set<number>; count: number }>();
    studySet.questions.forEach((item, questionIndex) => {
      const topic = item.topic?.trim() || "General review";
      const current = topics.get(topic) ?? { earned: 0, possible: 0, pages: new Set<number>(), count: 0 };
      current.earned += grades[questionIndex]?.score ?? 0;
      current.possible += grades[questionIndex]?.maxMarks ?? item.marks;
      current.count += 1;
      item.sourcePages?.forEach((page) => current.pages.add(page));
      topics.set(topic, current);
    });
    return Array.from(topics, ([topic, values]) => ({ ...values, topic, percentage: values.possible ? Math.round(values.earned / values.possible * 100) : 0, pages: Array.from(values.pages).sort((a, b) => a - b) }));
  })() : [];
  const strongTopics = topicPerformance.filter((topic) => topic.percentage >= 70).sort((a, b) => b.percentage - a.percentage).slice(0, 3);
  const revisitTopics = topicPerformance.filter((topic) => topic.percentage < 70).sort((a, b) => a.percentage - b.percentage).slice(0, 3);
  const missedQuestions = studySet && grades ? studySet.questions.flatMap((item, questionIndex) => {
    const grade = grades[questionIndex];
    if (!grade || grade.score >= grade.maxMarks) return [];
    return [{ topic: item.topic, question: item.question, studentAnswer: answers[questionIndex] ?? "", correctAnswer: item.answer, explanation: item.explanation, sourcePages: item.sourcePages ?? [] }];
  }) : [];

  function generateFollowUp() {
    if (missedQuestions.length) return generateSet(difficulty, 3, missedQuestions);
    return generateSet(nextDifficulty, 3);
  }
  const nextDifficulty: Difficulty = difficulty === "foundation" ? "standard" : "challenge";

  return (
    <main className="jah-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="JAH home"><span className="brand-mark">J</span><span>JAH</span></a>
        <div className="topbar-right"><span className="status-dot" /> YOUR PERSONAL STUDY COACH</div>
      </header>

      {studySet ? <section className="session-card" id="top">
        <div className="eyebrow"><span className="sparkle">✳</span> YOUR STUDY SESSION IS READY</div>
        <h1>{studySet.title}</h1>
        <p className="intro">{studySet.sourceName} · {studySet.questions.length} questions · {levelNames[studySet.difficulty]} difficulty</p>
        {grades && <p className="session-score">Last round: <strong>{totalScore} / {totalMarks} marks</strong></p>}
        <div className="session-actions"><button className="submit-button" onClick={() => setModalOpen(true)}>{grades ? "Review your results" : "Continue practice"} <span>↗</span></button><button className="secondary-button" onClick={() => { setStudySet(null); setFile(null); setGrades(null); setAnswers({}); setError(""); }}>Create another set</button></div>
      </section> : <>
        <section className="hero" id="top">
          <div className="eyebrow"><span className="sparkle">✳</span> STUDY SMARTER. SHOW WHAT YOU KNOW.</div>
          <h1>Turn your notes<br />into <em>know-how.</em></h1>
          <p className="intro">Bring your course material. JAH will set the questions, mark your answers, and help you level up.</p>
        </section>
        <section className="workbench" aria-label="Create a study session">
          <div className="section-label"><span>01</span> ADD YOUR COURSE MATERIAL</div>
          <input ref={fileInput} className="visually-hidden" type="file" accept="application/pdf,.pdf" onChange={(event) => chooseFile(event.target.files?.[0])} />
          <button className={`dropzone${file ? " has-file" : ""}`} type="button" onClick={() => fileInput.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); chooseFile(event.dataTransfer.files[0]); }}>
            <span className="file-icon">{file ? "✓" : "↑"}</span><span className="drop-copy"><strong>{file ? file.name : "Drop your course PDF here"}</strong><small>{file ? `${(file.size / 1024 / 1024).toFixed(2)} MB · Ready to study` : "or click to browse · PDF up to 20 MB"}</small></span>
            {file && <span className="remove-file" onClick={(event) => { event.stopPropagation(); setFile(null); setError(""); }}>Remove</span>}
          </button>
          <div className="options-grid">
            <label className="option-field">QUESTION COUNT<select value={count} onChange={(event) => setCount(Number(event.target.value))}>{[3, 5, 8, 10].map((value) => <option key={value} value={value}>{value} questions</option>)}</select></label>
            <label className="option-field">DIFFICULTY<select value={difficulty} onChange={(event) => setDifficulty(event.target.value as Difficulty)}>{levels.map((value) => <option key={value} value={value}>{levelNames[value]}</option>)}</select></label>
          </div>
          <div className="form-footer"><span>Mixed exam questions · Instant AI marking · No files stored</span><button className="submit-button" type="button" onClick={() => generateSet()} disabled={loading !== ""}>{loading === "generate" ? <><span className="spinner" /> Building your set</> : <>Build my study set <span>↗</span></>}</button></div>
          {error && <p className="error" role="alert">{error}</p>}
        </section>
        <section className="how-it-works"><div className="how-title">Learn it. Test it. Own it.</div><div className="steps"><div><span>01</span><p>JAH creates exam-style questions from your notes.</p></div><div><span>02</span><p>You answer in a quick, focused practice round.</p></div><div><span>03</span><p>Get a score, clear feedback, then try a harder round.</p></div></div></section>
      </>}
      {error && studySet && <p className="error" role="alert">{error}</p>}
      <footer><span>JAH · YOUR PERSONAL STUDY COACH</span><span>Practice built from your own course material.</span></footer>

      {studySet && modalOpen && <div className="study-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !loading) setModalOpen(false); }}>
        <section className="study-dialog" role="dialog" aria-modal="true" aria-labelledby="study-dialog-title">
          <header className="dialog-art-header">
            <button className="dialog-close" aria-label="Close quiz" onClick={() => !loading && setModalOpen(false)}>×</button>
            <svg className="study-art" viewBox="0 0 180 112" role="img" aria-label="A book and pencil"><ellipse cx="90" cy="101" rx="53" ry="6" fill="#d8eae3"/><path d="M37 78c16-7 33-7 52 0v19c-19-7-36-7-52 0V78Z" fill="#fff" stroke="#81a99a" strokeWidth="2"/><path d="M89 78c17-7 34-7 53 0v19c-19-7-36-7-53 0V78Z" fill="#f8fffb" stroke="#81a99a" strokeWidth="2"/><path d="M89 79v20M49 84c11-3 21-2 31 2M101 86c11-4 21-4 31-1" fill="none" stroke="#a6c5b8" strokeWidth="2" strokeLinecap="round"/><path d="m119 30 9 4-30 39-9 5 2-10 28-38Z" fill="#e88770" stroke="#ca6f5a" strokeWidth="2"/><path d="m90 78 2-10 7 5-9 5Z" fill="#f0c58a"/><path d="M56 53c3-13 12-21 25-21" fill="none" stroke="#d6a95f" strokeWidth="2" strokeDasharray="3 5" strokeLinecap="round"/><path d="m48 46 5 3-5 3-3-5 3-1Zm89-19 4 2-4 3-3-4 3-1Z" fill="#d6a95f"/></svg>
          </header>
          {!grades ? <>
            <div className="study-dialog-body">
              <div className="dialog-kicker">{levelNames[studySet.difficulty].toUpperCase()} PRACTICE <span>·</span> {studySet.questions.length} QUESTIONS</div>
              <h2 id="study-dialog-title">{studySet.title}</h2><p className="dialog-subtitle">{studySet.sourceName}</p>
              <div className="dialog-progress-label"><span>QUESTION {index + 1} OF {studySet.questions.length}</span><span>{Object.values(answers).filter((value) => value.trim()).length} ANSWERED</span></div>
              <div className="dialog-progress"><span style={{ width: `${((index + 1) / studySet.questions.length) * 100}%` }} /></div>
              {question && <article className={`dialog-question enter-${direction}`} key={index}>
                <div className="dialog-question-meta"><span>{typeNames[question.type]}</span><b>{question.marks} {question.marks === 1 ? "MARK" : "MARKS"}</b></div>
                <h3>{question.question}</h3>
                {question.choices?.length ? <div className="dialog-options" role="radiogroup" aria-label="Select your answer">{question.choices.map((choice, choiceIndex) => {
                  const letter = String.fromCharCode(65 + choiceIndex); const value = `${letter}. ${choice}`; const selected = answers[index] === value;
                  return <button key={`${letter}-${choice}`} className={`dialog-option${selected ? " selected" : ""}`} type="button" role="radio" aria-checked={selected} onClick={() => setAnswers((current) => ({ ...current, [index]: value }))}><span className="dialog-option-radio">{selected && <i />}</span><span className="dialog-option-letter">{letter}</span><span>{choice}</span></button>;
                })}</div> : <textarea className="dialog-answer" value={answers[index] ?? ""} onChange={(event) => setAnswers((current) => ({ ...current, [index]: event.target.value }))} rows={4} maxLength={4000} placeholder="Write your answer here…" />}
              </article>}
              {error && <p className="dialog-error" role="alert">{error}</p>}
            </div>
            <footer className="dialog-actions"><button className="dialog-secondary" onClick={() => moveTo(index - 1)} disabled={index === 0 || loading !== ""}>← Previous</button><button className="dialog-secondary" onClick={() => moveTo(index + 1)} disabled={lastQuestion || loading !== ""}>Next →</button><button className="dialog-primary" onClick={submitAnswers} disabled={!lastQuestion || !allAnswered || loading !== ""}>{loading === "submit" ? <><span className="spinner" /> Checking</> : <>Submit answers <span>✓</span></>}</button></footer>
            {lastQuestion && !allAnswered && <p className="dialog-submit-hint">Answer every question to submit your set.</p>}
          </> : <>
            <div className="study-dialog-body results-dialog-body"><div className="dialog-kicker">ROUND COMPLETE</div><h2 id="study-dialog-title">You put in the work.</h2><p className="dialog-subtitle">Your score: <strong>{totalScore} / {totalMarks}</strong> marks</p><section className="follow-up-prompt"><b>{missedQuestions.length ? "Want a few more questions on the topics you missed?" : "Feeling ready? Want a harder set to stretch your knowledge?"}</b><span>{missedQuestions.length ? `JAH will build 3 fresh questions around ${Array.from(new Set(missedQuestions.map((item) => item.topic))).slice(0, 3).join(", ")}.` : "JAH will make 3 more challenging questions from your notes."}</span></section>
              <details className="results-review-details"><summary>Review topics, answers & explanations</summary>
              <section className="topic-insights" aria-label="Topic performance">
                <article className="topic-insight-card topic-strong"><div className="topic-insight-heading"><span>↗</span><div><b>STRONG TOPICS</b><small>Keep building on these</small></div></div>
                  {strongTopics.length ? strongTopics.map((topic) => <div className="topic-insight-item" key={topic.topic}><div className="topic-insight-name"><b>{topic.topic}</b><strong>{topic.percentage}% · {topic.earned}/{topic.possible}</strong></div><div className="topic-meter"><span style={{ width: `${topic.percentage}%` }} /></div><div className="topic-source-links">{topic.pages.length ? topic.pages.map((page) => pdfUrl ? <a key={page} href={`${pdfUrl}#page=${page}`} target="_blank" rel="noreferrer">Review PDF p. {page} ↗</a> : <span key={page}>PDF p. {page}</span>) : <span>Page reference unavailable</span>}</div></div>) : <p className="topic-empty">No topic reached 70% this round. Use the review links below to strengthen the foundations.</p>}
                </article>
                <article className="topic-insight-card topic-review"><div className="topic-insight-heading"><span>↺</span><div><b>WORTH ANOTHER LOOK</b><small>Focus your next review here</small></div></div>
                  {revisitTopics.length ? revisitTopics.map((topic) => <div className="topic-insight-item" key={topic.topic}><div className="topic-insight-name"><b>{topic.topic}</b><strong>{topic.percentage}% · {topic.earned}/{topic.possible}</strong></div><div className="topic-meter"><span style={{ width: `${topic.percentage}%` }} /></div><div className="topic-source-links">{topic.pages.length ? topic.pages.map((page) => pdfUrl ? <a key={page} href={`${pdfUrl}#page=${page}`} target="_blank" rel="noreferrer">Review PDF p. {page} ↗</a> : <span key={page}>PDF p. {page}</span>) : <span>Page reference unavailable</span>}</div></div>) : <p className="topic-empty">You scored 70% or higher on every topic. Nice work.</p>}
                </article>
              </section>
              <div className="dialog-review-list">{studySet.questions.map((item, questionIndex) => {
                const grade = grades[questionIndex];
                return <details className="dialog-review" key={questionIndex} open={questionIndex === firstMissedQuestion}><summary><span>Q{questionIndex + 1}</span><b>{grade.score}/{grade.maxMarks}</b><span>{item.question}</span><i>{grade.score === grade.maxMarks ? "Review" : "See answer"}</i></summary><div><p><strong>Topic</strong>{item.topic}</p><p><strong>Your answer</strong>{answers[questionIndex]}</p><p><strong>Correct answer</strong>{item.answer}</p><p><strong>Why it’s correct</strong>{item.explanation}</p><p><strong>Feedback</strong>{grade.feedback}</p><p><strong>To level up</strong>{grade.improve}</p><p><strong>Full model answer</strong>{grade.modelAnswer}</p><div className="question-source-links">{item.sourcePages?.length ? item.sourcePages.map((page) => pdfUrl ? <a key={page} href={`${pdfUrl}#page=${page}`} target="_blank" rel="noreferrer">Open PDF page {page} ↗</a> : <span key={page}>PDF page {page}</span>) : <span>Source page unavailable</span>}</div></div></details>;
              })}</div></details>
              {error && <p className="dialog-error" role="alert">{error}</p>}
            </div>
            <footer className="dialog-actions result-dialog-actions"><button className="dialog-secondary" onClick={() => setModalOpen(false)}>Finish for now</button><button className="dialog-primary" onClick={generateFollowUp} disabled={loading !== ""}>{loading === "generate" ? <><span className="spinner" /> Preparing</> : <>{missedQuestions.length ? "Yes, give me 3 more" : "Yes, challenge me"} <span>↗</span></>}</button></footer>
          </>}
        </section>
      </div>}
    </main>
  );
}
