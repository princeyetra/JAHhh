"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

type Note = { id: string; title: string; text: string; updatedAt: number };
const storageKey = "jah-notes-v1";

export default function NotesPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as unknown;
        if (Array.isArray(parsed)) {
  const restored = parsed.flatMap((value): Note[] => {
    if (!value || typeof value !== "object") return [];
    const note = value as Record<string, unknown>;
    const text = typeof note.text === "string" ? note.text : note.body;

    if (
      typeof note.id !== "string" ||
      typeof note.title !== "string" ||
      typeof text !== "string"
    ) return [];

    return [{
      id: note.id,
      title: note.title,
      text,
      updatedAt: typeof note.updatedAt === "number" ? note.updatedAt : Date.now(),
    }];
  });
  setNotes(restored);
}
      }
    } catch { /* Keep notes usable when browser storage is unavailable. */ }
    setReady(true);
  }, []);
  useEffect(() => { if (ready) localStorage.setItem(storageKey, JSON.stringify(notes.map((note) => ({ id: note.id, title: note.title, body: note.text, updatedAt: note.updatedAt })))); }, [notes, ready]);
  function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!text.trim()) return;
    const now = Date.now();
    setNotes((current) => [{ id: crypto.randomUUID(), title: title.trim() || "Untitled note", text: text.trim(), updatedAt: now }, ...current]);
    setTitle(""); setText("");
  }
  return <main className="notes-page">
    <header className="notes-page-header"><div><Link href="/" className="notes-back">← Create</Link><p className="notes-eyebrow">YOUR STUDY SPACE</p><h1>Notes</h1><p>Keep useful study notes close at hand.</p></div></header>
    <div className="notes-page-grid">
      <form className="notes-composer" onSubmit={saveNote}><label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Biology — cell structure" maxLength={120}/></label><label>Note<textarea value={text} onChange={(event) => setText(event.target.value)} placeholder="Write or paste a note…" rows={8} maxLength={50000}/></label><button type="submit" disabled={!text.trim()}>Save note <span>↗</span></button></form>
      <section className="notes-list" aria-label="Saved notes"><div className="notes-list-heading"><h2>Saved notes</h2><span>{notes.length}</span></div>{notes.length ? notes.map((note) => <article className="notes-item" key={note.id}><div><h3>{note.title}</h3><p>{note.text}</p><small>{new Date(note.updatedAt).toLocaleDateString()}</small></div><button type="button" aria-label={`Delete ${note.title}`} onClick={() => setNotes((current) => current.filter((item) => item.id !== note.id))}>×</button></article>) : <div className="notes-empty"><span>✎</span><h3>No notes yet</h3><p>Add a note here and it will be saved on this device.</p></div>}</section>
    </div>
  </main>;
}
