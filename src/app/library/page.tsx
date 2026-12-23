"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { WorkspaceHeader, WorkspaceLayout } from "../workspace";
import { useStudySession } from "../study-session";

export default function LibraryPage() {
  const { ready, studySet, grades } = useStudySession();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  useEffect(() => {
    const syncFilter = () => {
      const folder = window.location.hash;
      setFilter(folder === "#study-notes" ? "notes" : folder === "#past-questions" ? "past-paper" : "all");
    };
    const timer = window.setTimeout(syncFilter, 0);
    window.addEventListener("hashchange", syncFilter);
    return () => { window.clearTimeout(timer); window.removeEventListener("hashchange", syncFilter); };
  }, []);
  const visibleSet = useMemo(() => {
    if (!studySet) return false;
    const matchesQuery = `${studySet.title} ${studySet.sourceName}`.toLowerCase().includes(query.trim().toLowerCase());
    const matchesFilter = filter === "all" || (filter === "notes" ? studySet.mode !== "past-paper" : studySet.mode === "past-paper");
    return matchesQuery && matchesFilter;
  }, [filter, query, studySet]);

  return <WorkspaceLayout><main className="jah-shell workspace-page">
    <WorkspaceHeader title="Library" />
    <section className="workspace-page-intro">
      <p className="workspace-kicker">YOUR STUDY SPACE</p>
      <h1>Library</h1>
      <p>Your active study set is saved on this device and ready whenever you are.</p>
    </section>
    {ready && studySet && <div className="library-controls"><label><span>Search library</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search study sets or materials" /></label><label><span>Filter by type</span><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All materials</option><option value="notes">Study notes</option><option value="past-paper">Past questions</option></select></label><span className="library-count">{visibleSet ? "1 set" : "0 sets"}</span></div>}
    {!ready ? <p className="workspace-loading">Loading your study space…</p> : studySet && visibleSet ? <article className="library-set-card">
      <div className="library-set-symbol" aria-hidden="true">▤</div>
      <div className="library-set-details">
        <span className="library-set-type">{studySet.mode === "past-paper" ? "PAST QUESTIONS" : "STUDY NOTES"}</span>
        <h2>{studySet.title}</h2>
        <p>{studySet.sourceName}</p>
        <div className="library-set-meta"><span>{studySet.questions.length} questions</span><span>{studySet.difficulty} difficulty</span><span>{grades ? "Round reviewed" : "Ready to practice"}</span></div>
      </div>
      <Link className="workspace-action" href="/create">{grades ? "Review results" : "Continue study"}<span aria-hidden="true">→</span></Link>
    </article> : ready && studySet ? <section className="workspace-empty-state"><span aria-hidden="true">⌕</span><h2>No matching study sets</h2><p>Try another search or change the material filter.</p><button className="dialog-secondary" type="button" onClick={() => { setQuery(""); setFilter("all"); }}>Clear filters</button></section> : <section className="workspace-empty-state">
      <span aria-hidden="true">▤</span>
      <h2>Your library is ready for its first set</h2>
      <p>Create a set from your notes or bring in a past paper. It will appear here while it is saved on this device.</p>
      <Link className="workspace-action" href="/create">Create a study set <span aria-hidden="true">→</span></Link>
    </section>}
    <section className="library-summary-row" aria-label="Study library summary">
      <div><span>Active set</span><strong>{ready && studySet ? "1" : "0"}</strong></div>
    </section>
  </main></WorkspaceLayout>;
}
