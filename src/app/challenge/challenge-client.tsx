"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { PublicChallenge } from "@/lib/challenges";
import type { Grade } from "../study-session";
import { MascotMessage, type MascotReactionId } from "../mascot";
import { getClientUsageId } from "../study-session";

type ReviewItem = { question: string; topic: string; answer: string; explanation: string };
type ChallengeResult = { grades: Grade[]; ownerScore: number; ownerMaxMarks: number; ownerName: string; playerName: string; review: ReviewItem[] };

export default function ChallengeClient() {
  const [token, setToken] = useState("");
  const [challenge, setChallenge] = useState<PublicChallenge | null>(null);
  const [challengeLoading, setChallengeLoading] = useState(true);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [playerName, setPlayerName] = useState("");
  const [result, setResult] = useState<ChallengeResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function loadChallenge() {
      const sharedToken = window.location.hash.slice(1);
      if (!sharedToken) {
        setError("This challenge link is missing its private token. Ask your friend to create a new one.");
        setChallengeLoading(false);
        return;
      }
      setToken(sharedToken);
      try {
        const response = await fetch("/api/challenges", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "open", token: sharedToken }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "This challenge link is invalid or has expired.");
        if (active) {
          setChallenge(data as PublicChallenge);
          setAnswers((data as PublicChallenge).questions.map(() => ""));
        }
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Could not open this challenge link.");
      } finally {
        if (active) setChallengeLoading(false);
      }
    }
    void loadChallenge();
    return () => { active = false; };
  }, []);

  async function submit() {
    if (!challenge || answers.some((answer) => !answer.trim())) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/study", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-jah-client-id": getClientUsageId() },
        body: JSON.stringify({ challengeToken: token, answers, playerName }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not mark this challenge.");
      setResult(data as ChallengeResult);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not mark this challenge.");
    } finally {
      setLoading(false);
    }
  }

  if (!challenge) {
    return <main className="challenge-page"><section className="challenge-card challenge-message">
      <Link className="brand" href="/" aria-label="JAH home"><span className="brand-mark">J</span><span>JAH</span></Link>
      <p className="dialog-kicker">CHALLENGE LINK</p><h1>{challengeLoading ? "Opening your challenge…" : "We can’t open this challenge."}</h1><p>{challengeLoading ? "Checking the link and loading the questions." : error || "Ask your friend for a fresh challenge link."}</p>
      {!challengeLoading && <Link className="challenge-home-link" href="/">Go to JAH</Link>}
    </section></main>;
  }

  const question = challenge.questions[index];
  const lastQuestion = index === challenge.questions.length - 1;
  const totalScore = result?.grades.reduce((total, grade) => total + grade.score, 0) ?? 0;
  const totalMarks = result?.grades.reduce((total, grade) => total + grade.maxMarks, 0) ?? 0;
  const scoreGap = result ? Math.abs(totalScore - result.ownerScore) : 0;
  const challengeReaction: MascotReactionId | null = result
    ? totalScore > result.ownerScore ? "challenge_win" : totalScore === result.ownerScore ? "challenge_tie" : "challenge_close_loss"
    : null;
  const challengeReactionVariant = challengeReaction === "challenge_close_loss" && scoreGap > 1 ? 1 : 0;

  return <main className="challenge-page">
    <header className="challenge-topbar"><Link className="brand" href="/" aria-label="JAH home"><span className="brand-mark">J</span><span>JAH</span></Link><span>YOUR FRIEND SENT YOU A CHALLENGE</span></header>
    <section className="challenge-card" aria-labelledby="challenge-title">
      <header className="challenge-card-top"><span className="brand-mark">J</span><div><b>Study round</b><small>Challenge a friend · no sign-up</small></div></header>
      {result ? <div className="challenge-content">
        <p className="dialog-kicker">ROUND COMPLETE</p><h1 id="challenge-title">Score comparison</h1>{challengeReaction && <MascotMessage reaction={challengeReaction} variantIndex={challengeReactionVariant} variables={{ n: String(scoreGap), score: `${totalScore}–${result.ownerScore}` }} className="challenge-result-mascot" override={totalScore > result.ownerScore ? { headline: "You beat your friend!", subtext: "Send another challenge and defend your lead." } : totalScore === result.ownerScore ? { headline: "Dead heat.", subtext: "You and your friend are even. Rematch?" } : { headline: scoreGap <= 1 ? "So close." : "Good round.", subtext: `You missed by ${scoreGap} ${scoreGap === 1 ? "mark" : "marks"}. Rematch?` }} />}
        <p className="challenge-score-line">{result.playerName} scored <strong>{totalScore}/{totalMarks}</strong> · {result.ownerName} scored <strong>{result.ownerScore}/{result.ownerMaxMarks}</strong></p>
        <p className="challenge-score-note">{result.playerName} versus {result.ownerName}. Your answers were marked by JAH. Here’s what to take away from the round.</p>
        <div className="challenge-review-list">{result.review.map((item, questionIndex) => <details className="challenge-review" key={questionIndex}>
          <summary><span>Q{questionIndex + 1}</span><b>{result.grades[questionIndex].score}/{result.grades[questionIndex].maxMarks}</b><span>{item.question}</span></summary>
          <div><p><strong>Topic</strong>{item.topic}</p><p><strong>Correct answer</strong>{item.answer}</p><p><strong>Why it’s correct</strong>{item.explanation}</p><p><strong>Your feedback</strong>{result.grades[questionIndex].feedback}</p></div>
        </details>)}</div>
        <button type="button" className="challenge-home-link challenge-rematch" onClick={() => { setResult(null); setAnswers(challenge.questions.map(() => "")); setIndex(0); setError(""); }}>Rematch this set</button>
        <Link className="challenge-home-link" href="/">Make your own study set</Link>
      </div> : <div className="challenge-content">
        <p className="dialog-kicker">FRIEND CHALLENGE <span>·</span> {challenge.questions.length} QUESTIONS</p>
        <h1 id="challenge-title">{challenge.title}</h1>
        <p className="challenge-intro">Take the same questions and see how your score compares. Your friend’s course PDF is never shared.</p>
        <label className="challenge-name-field">Your nickname (optional)<input value={playerName} maxLength={32} onChange={(event) => setPlayerName(event.target.value)} placeholder="You" /></label>
        <div className="challenge-progress-label"><span>QUESTION {index + 1} OF {challenge.questions.length}</span><span>{answers.filter((answer) => answer.trim()).length} ANSWERED</span></div>
        <div className="dialog-progress"><span style={{ width: `${((index + 1) / challenge.questions.length) * 100}%` }} /></div>
        <article className="challenge-question" key={index}>
          <div className="dialog-question-meta"><span>{question.type === "multiple-choice" ? "MULTIPLE CHOICE" : question.type === "true-false" ? "TRUE OR FALSE" : question.type === "challenge" ? "CHALLENGE QUESTION" : "SHORT ANSWER"}</span><b>{question.marks} {question.marks === 1 ? "MARK" : "MARKS"}</b></div>
          <h2>{question.question}</h2>
          {question.choices?.length ? <div className="dialog-options" role="radiogroup" aria-label="Select your answer">{question.choices.map((choice, choiceIndex) => {
            const letter = String.fromCharCode(65 + choiceIndex);
            const value = `${letter}. ${choice}`;
            const selected = answers[index] === value;
            return <button type="button" role="radio" aria-checked={selected} className={`dialog-option${selected ? " selected" : ""}`} key={`${letter}-${choice}`} onClick={() => setAnswers((current) => current.map((answer, answerIndex) => answerIndex === index ? value : answer))}>
              <span className="dialog-option-radio">{selected && <i />}</span><span className="dialog-option-letter">{letter}</span><span>{choice}</span>
            </button>;
          })}</div> : <textarea className="dialog-answer" rows={4} maxLength={4000} value={answers[index] ?? ""} onChange={(event) => setAnswers((current) => current.map((answer, answerIndex) => answerIndex === index ? event.target.value : answer))} placeholder="Write your answer, or type ‘I don’t know’…" />}
        </article>
        {error && <p className="error" role="alert">{error}</p>}
        <footer className={`challenge-actions${lastQuestion ? " challenge-actions-last" : ""}`}><button type="button" className="dialog-secondary" disabled={index === 0 || loading} onClick={() => { setIndex((current) => current - 1); setError(""); }}>← Previous</button>
          {lastQuestion ? <button type="button" className="dialog-primary" disabled={loading || answers.some((answer) => !answer.trim())} onClick={submit}>{loading ? <><span className="spinner" /> Marking</> : <>Submit answers <span>✓</span></>}</button> : <button type="button" className="dialog-primary" disabled={loading} onClick={() => { setIndex((current) => current + 1); setError(""); }}>Next →</button>}
        </footer>
        {!answers[index]?.trim() && <p className="challenge-hint">Answer each question to finish the challenge.</p>}
      </div>}
    </section>
    <footer className="challenge-page-footer"><span>JAH · YOUR PERSONAL STUDY COACH</span><span>Questions only · no course files shared</span></footer>
  </main>;
}
