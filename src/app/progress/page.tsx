"use client";

import Link from "next/link";
import { WorkspaceHeader, WorkspaceLayout } from "../workspace";
import { useStudySession } from "../study-session";

export default function ProgressPage() {
  const { ready, studySet, grades, studyStats } = useStudySession();
  const totalScore = grades?.reduce((sum, grade) => sum + grade.score, 0) ?? 0;
  const totalMarks = grades?.reduce((sum, grade) => sum + grade.maxMarks, 0) ?? 0;
  const accuracy = totalMarks ? Math.round(totalScore / totalMarks * 100) : studyStats.bestPercent;
  const topics = studySet && grades ? studySet.questions.map((question, index) => ({ topic: question.topic, score: grades[index]?.score ?? 0, max: grades[index]?.maxMarks ?? question.marks })).reduce<{ topic: string; score: number; max: number }[]>((all, item) => {
    const match = all.find((topic) => topic.topic === item.topic);
    if (match) { match.score += item.score; match.max += item.max; } else all.push({ ...item });
    return all;
  }, []).sort((a, b) => b.score / b.max - a.score / a.max) : [];

  return <WorkspaceLayout><main className="jah-shell workspace-page progress-page"><WorkspaceHeader title="My progress" />
    <section className="workspace-page-intro"><p className="workspace-kicker">YOUR LEARNING</p><h1>Progress, at your pace.</h1><p>See how your practice is adding up. Your progress is saved on this device.</p></section>
    {!ready ? <p className="workspace-loading">Loading your progress…</p> : studyStats.completedRounds === 0 ? <section className="workspace-empty-state"><span aria-hidden="true">↗</span><h2>Your learning progress starts with a practice round</h2><p>Complete a study session to see your accuracy, sessions, and topic results here.</p><Link className="workspace-action" href="/create">Create a study set <span>→</span></Link></section> : <>
      <section className="progress-overview-grid" aria-label="Practice summary"><article><span>BEST ACCURACY</span><strong>{accuracy}%</strong><small>{grades ? "Latest completed round" : "Across completed rounds"}</small></article><article><span>COMPLETED SESSIONS</span><strong>{studyStats.completedRounds}</strong><small>Practice rounds completed</small></article><article><span>DAY STREAK</span><strong>{studyStats.streak}</strong><small>{studyStats.streak === 1 ? "day" : "days"} in a row</small></article></section>
      {grades && studySet ? <section className="progress-topics"><div className="panel-heading"><div><p className="workspace-kicker">LATEST COMPLETED ROUND</p><h2>{studySet.title}</h2></div><span className="progress-round-score">{accuracy}% accuracy</span></div><div className="progress-topic-list">{topics.map((topic) => { const percent = Math.round(topic.score / Math.max(1, topic.max) * 100); return <article className="progress-topic" key={topic.topic}><div><b>{topic.topic}</b><span>{topic.score}/{topic.max} marks · {percent}%</span></div><div className="progress-topic-track"><i style={{ width: `${percent}%` }}/></div></article>; })}</div><p className="progress-data-note">Topic results come from your latest completed round. JAH does not yet store a session history on this device.</p></section> : <section className="progress-topics"><h2>Keep your rhythm</h2><p>You have completed {studyStats.completedRounds} {studyStats.completedRounds === 1 ? "round" : "rounds"}. Finish your current set to see topic-level results.</p></section>}
    </>}
  </main></WorkspaceLayout>;
}
