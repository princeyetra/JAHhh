"use client";

import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { WorkspaceHeader, WorkspaceLayout } from "../workspace";

type Note = { id: string; title: string; body: string; updatedAt: number; kind?: "text" | "checklist" | "drawing"; checklist?: { text: string; checked: boolean }[]; imageData?: string; drawingData?: string; pinned?: boolean; color?: string; design?: string };
const STORAGE_KEY = "jah-notes-v1";
const NOTE_COLORS = ["#ffffff", "#f28b82", "#fbbc04", "#fff475", "#ccff90", "#a7ffeb", "#cbf0f8", "#aecbfa", "#d7aefb", "#fdcfe8", "#e6c9a8", "#e8eaed"];
const NOTE_DESIGNS = [{ id: "leaf", icon: "🌿", label: "Leaf garden" }, { id: "hills", icon: "🌄", label: "Rolling hills" }, { id: "sunset", icon: "🌅", label: "Sunset" }, { id: "forest", icon: "🌳", label: "Forest" }, { id: "sunshine", icon: "☀️", label: "Sunshine" }, { id: "meadow", icon: "🌼", label: "Meadow" }, { id: "beach", icon: "⛱️", label: "Beach" }, { id: "paper", icon: "✏️", label: "Paper" }, { id: "sparkle", icon: "✨", label: "Sparkles" }];

export default function NotesPage() {
  const [notes, setNotes] = useState<Note[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [previewNoteId, setPreviewNoteId] = useState<string | null>(null);
  const [kind, setKind] = useState<"text" | "checklist" | "drawing">("text");
  const [checklist, setChecklist] = useState<{ text: string; checked: boolean }[]>([]);
  const [imageData, setImageData] = useState("");
  const [drawingData, setDrawingData] = useState("");
  const [pinned, setPinned] = useState(false);
  const [noteColor, setNoteColor] = useState("#ffffff");
  const [noteDesign, setNoteDesign] = useState("");
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const imageInput = useRef<HTMLInputElement>(null);
  const drawingCanvas = useRef<HTMLCanvasElement>(null);
  const customizePanel = useRef<HTMLDivElement>(null);
  const isDrawing = useRef(false);
  const drawingChanged = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed: unknown = JSON.parse(saved);
          if (Array.isArray(parsed)) setNotes(parsed.filter((item): item is Note => item && typeof item.id === "string" && typeof item.title === "string" && typeof item.body === "string" && typeof item.updatedAt === "number"));
        }
      } catch { /* Ignore malformed or unavailable local data. */ }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes)); } catch { /* The notes remain available for this session. */ }
  }, [notes, ready]);

  useEffect(() => {
    if (!dialogOpen && !previewNoteId) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) { if (event.key === "Escape") { if (dialogOpen) closeComposer(); else setPreviewNoteId(null); } }
    window.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; window.removeEventListener("keydown", onKeyDown); };
  }, [dialogOpen, previewNoteId]);

  useEffect(() => {
    if (!colorPickerOpen) return;
    function closeOnOutsidePointer(event: PointerEvent) {
      if (event.target instanceof Node && !customizePanel.current?.contains(event.target)) setColorPickerOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [colorPickerOpen]);

  useEffect(() => {
    if (!dialogOpen || !editingId) return;
    const timer = window.setTimeout(() => persistCurrentNote(), 450);
    return () => window.clearTimeout(timer);
  }, [dialogOpen, editingId, title, body, checklist, imageData, drawingData, pinned, noteColor, noteDesign, kind]);

  function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = makeCurrentNote();
    if (!note) { closeComposer(false); return; }
    setNotes((current) => editingId ? current.map((item) => item.id === editingId ? note : item) : [note, ...current]);
    closeComposer(false);
  }

  function makeCurrentNote(): Note | null {
    const canvasData = kind === "drawing" && drawingChanged.current && drawingCanvas.current ? drawingCanvas.current.toDataURL("image/png") : drawingData;
    const cleanChecklist = checklist.filter((item) => item.text.trim());
    if (!title.trim() && !body.trim() && !cleanChecklist.length && !imageData && !canvasData) return null;
    return { id: editingId ?? crypto.randomUUID(), title: title.trim() || "Untitled note", body: body.trim(), updatedAt: Date.now(), kind, checklist: kind === "checklist" ? cleanChecklist : undefined, imageData: imageData || undefined, drawingData: canvasData || undefined, pinned, color: noteColor, design: noteDesign || undefined };
  }

  function persistCurrentNote() {
    if (!editingId) return;
    const note = makeCurrentNote();
    if (note) setNotes((current) => current.map((item) => item.id === editingId ? note : item));
  }

  function startComposer(nextKind: "text" | "checklist" | "drawing") {
    setDialogOpen(false); setPreviewNoteId(null); setEditingId(null); setTitle(""); setBody(""); setChecklist(nextKind === "checklist" ? [{ text: "", checked: false }] : []); setImageData(""); setDrawingData(""); drawingChanged.current = false; setKind(nextKind); setPinned(false); setNoteColor("#ffffff"); setNoteDesign(""); setColorPickerOpen(false); setComposerOpen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  function openImagePicker() { imageInput.current?.click(); }
  function loadImage(file?: File) {
    if (!file || !file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const source = new Image();
      source.onload = () => {
        const scale = Math.min(1, 1200 / Math.max(source.width, source.height));
        const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(source.width * scale)); canvas.height = Math.max(1, Math.round(source.height * scale));
        const context = canvas.getContext("2d"); if (!context) return;
        context.drawImage(source, 0, 0, canvas.width, canvas.height);
        setImageData(canvas.toDataURL("image/jpeg", .76)); setKind("text"); setComposerOpen(true);
      };
      source.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }
  function editNote(note: Note) { setPreviewNoteId(null); setEditingId(note.id); setTitle(note.title); setBody(note.body); setKind(note.kind ?? "text"); setChecklist(note.checklist ?? []); setImageData(note.imageData ?? ""); setDrawingData(note.drawingData ?? ""); drawingChanged.current = false; setPinned(Boolean(note.pinned)); setNoteColor(note.color ?? "#ffffff"); setNoteDesign(note.design ?? ""); setColorPickerOpen(false); setComposerOpen(true); setDialogOpen(true); }
  function previewNote(note: Note) { setPreviewNoteId(note.id); }
  function closeComposer(save = true) { if (save) persistCurrentNote(); setEditingId(null); setTitle(""); setBody(""); setChecklist([]); setImageData(""); setDrawingData(""); drawingChanged.current = false; setKind("text"); setPinned(false); setNoteColor("#ffffff"); setNoteDesign(""); setColorPickerOpen(false); setComposerOpen(false); setDialogOpen(false); setPreviewNoteId(null); }
  function drawAt(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = drawingCanvas.current; const context = canvas?.getContext("2d"); if (!canvas || !context) return;
    const bounds = canvas.getBoundingClientRect(); const x = (event.clientX - bounds.left) * (canvas.width / bounds.width); const y = (event.clientY - bounds.top) * (canvas.height / bounds.height);
    context.lineWidth = 3; context.lineCap = "round"; context.lineJoin = "round"; context.strokeStyle = "#5d3db7";
    if (!isDrawing.current) { context.beginPath(); context.moveTo(x, y); isDrawing.current = true; }
    else { context.lineTo(x, y); context.stroke(); }
    drawingChanged.current = true;
  }
  function toggleChecklistItem(noteId: string, itemIndex: number) {
    setNotes((current) => current.map((note) => note.id === noteId ? { ...note, updatedAt: Date.now(), checklist: note.checklist?.map((item, index) => index === itemIndex ? { ...item, checked: !item.checked } : item) } : note));
  }
  function toggleCurrentPin() {
    const nextPinned = !pinned;
    setPinned(nextPinned);
    if (editingId) setNotes((current) => current.map((note) => note.id === editingId ? { ...note, pinned: nextPinned, updatedAt: Date.now() } : note));
  }
  const pinnedNotes = notes.filter((note) => note.pinned);
  const otherNotes = notes.filter((note) => !note.pinned);
  function renderNoteCards(items: Note[]) {
    return items.map((note) => <article className={`keep-note-card${note.pinned ? " is-pinned" : ""}`} key={note.id} tabIndex={0} aria-label={`Preview note: ${note.title}`} onClick={(event) => { if (!(event.target as HTMLElement).closest("button")) previewNote(note); }} onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); previewNote(note); } }}>
      {note.pinned && <span className="keep-note-pin-indicator" aria-label="Pinned" title="Pinned"><svg viewBox="0 0 24 24"><path d="M8 4h8l-.8 5.4 2.8 3.1v1H6v-1l2.8-3.1zM12 13.5V21"/></svg></span>}
      <div className="keep-note-card-reading" data-note-design={note.design || undefined}>
        {note.checklist?.length ? <><button type="button" className="keep-note-open keep-note-title-button" onClick={() => previewNote(note)}><h2>{note.title}</h2></button><div className="keep-checklist-card">{note.checklist.map((item, index) => <button className={`keep-checklist-card-item${item.checked ? " is-checked" : ""}`} key={index} type="button" onClick={() => toggleChecklistItem(note.id, index)}><span>{item.checked ? "✓" : ""}</span>{item.text}</button>)}</div>{note.body && <p>{note.body}</p>}</> : <button type="button" className="keep-note-open" onClick={() => previewNote(note)}><h2>{note.title}</h2>{note.body && <p>{note.body}</p>}</button>}
        {note.imageData && <img className="keep-note-image" src={note.imageData} alt="Note attachment"/>}{note.drawingData && <img className="keep-note-image" src={note.drawingData} alt="Note drawing"/>}
      </div>
      <footer style={{ backgroundColor: note.color || "#ffffff" }}><div className="keep-note-card-actions"><button type="button" className={`keep-note-icon-action${note.pinned ? " is-pinned" : ""}`} aria-label={note.pinned ? "Unpin note" : "Pin note"} title={note.pinned ? "Unpin note" : "Pin note"} onClick={() => setNotes((current) => current.map((item) => item.id === note.id ? { ...item, pinned: !item.pinned, updatedAt: Date.now() } : item))}><svg viewBox="0 0 24 24"><path d="M8 4h8l-.8 5.4 2.8 3.1v1H6v-1l2.8-3.1zM12 13.5V21"/></svg></button><button type="button" className="keep-note-icon-action" aria-label="Edit note" title="Edit note" onClick={() => editNote(note)}><svg viewBox="0 0 24 24"><path d="m14 5 5 5M4 20l4.5-1 10-10a2.1 2.1 0 0 0-3-3l-10 10z"/></svg></button><button type="button" className="keep-note-icon-action is-delete" aria-label="Delete note" title="Delete note" onClick={() => setNotes((current) => current.filter((item) => item.id !== note.id))}><svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 4v5m4-5v5"/></svg></button></div></footer>
    </article>);
  }

  const noteComposer = <section className={`keep-note-composer${composerOpen ? " is-expanded" : ""}${dialogOpen ? " is-dialog" : ""}`} role={dialogOpen ? "dialog" : undefined} aria-modal={dialogOpen || undefined} aria-label={editingId ? "Edit note" : "Create a note"}>
        {!composerOpen ? <div className="keep-note-prompt-row"><button type="button" className="keep-note-prompt" onClick={() => startComposer("text")}><span className="keep-note-prompt-label">Take a note…</span></button><div className="keep-note-tools"><button type="button" aria-label="Create a checklist" title="Create a checklist" onClick={() => startComposer("checklist")}><svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="1"/><path d="m7.5 12 3 3 6-6"/></svg></button><button type="button" aria-label="Draw a note" title="Draw a note" onClick={() => startComposer("drawing")}><svg viewBox="0 0 24 24"><path d="m14 4 6 6M5 19l4.5-1 9.8-9.8a2.1 2.1 0 0 0-3-3L6.5 16zM4 21h16"/></svg></button><button type="button" aria-label="Add an image" title="Add an image" onClick={openImagePicker}><svg viewBox="0 0 24 24"><rect x="3.5" y="4" width="17" height="16" rx="1"/><circle cx="9" cy="9" r="1.4"/><path d="m4 17 5-5 3.5 3 2.5-2 5 4"/></svg></button></div></div> : <form onSubmit={saveNote}>
        <div className="keep-note-reading-area" data-note-design={noteDesign || undefined}>
        <div className="keep-note-title-row"><input className="keep-note-title" aria-label="Title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="Title" autoFocus /><button type="button" className={`keep-note-pin${pinned ? " is-pinned" : ""}`} aria-label={pinned ? "Unpin note" : "Pin note"} title={pinned ? "Unpin note" : "Pin note"} onClick={toggleCurrentPin}><svg viewBox="0 0 24 24"><path d="M8 4h8l-.8 5.4 2.8 3.1v1H6v-1l2.8-3.1zM12 13.5V21"/></svg></button></div>
          {kind === "checklist" ? <div className="keep-checklist-editor">{checklist.map((item, index) => <div className="keep-checklist-edit-row" key={index}><input type="checkbox" checked={item.checked} aria-label={`Mark item ${index + 1} complete`} onChange={() => setChecklist((current) => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, checked: !entry.checked } : entry))} /><input value={item.text} aria-label={`Checklist item ${index + 1}`} placeholder="List item" onChange={(event) => setChecklist((current) => current.map((entry, itemIndex) => itemIndex === index ? { ...entry, text: event.target.value } : entry))} /><button type="button" aria-label={`Remove item ${index + 1}`} onClick={() => setChecklist((current) => current.filter((_, itemIndex) => itemIndex !== index))}>×</button></div>)}<button type="button" className="keep-add-checklist-item" onClick={() => setChecklist((current) => [...current, { text: "", checked: false }])}>＋ Add item</button></div> : <textarea aria-label="Note" value={body} onChange={(event) => setBody(event.target.value)} maxLength={50000} rows={5} placeholder="Take a note…" />}
          {imageData && <div className="keep-note-attachment"><img src={imageData} alt="Attached to note"/><button type="button" onClick={() => setImageData("")}>Remove image</button></div>}
          {kind === "drawing" && <div className="keep-drawing-editor">{drawingData && <img src={drawingData} alt="Saved drawing"/>}<canvas ref={drawingCanvas} width={640} height={220} aria-label="Drawing canvas" onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); isDrawing.current = false; drawAt(event); }} onPointerMove={(event) => { if (event.buttons === 1) drawAt(event); }} onPointerUp={() => { isDrawing.current = false; if (drawingCanvas.current) setDrawingData(drawingCanvas.current.toDataURL("image/png")); }} onPointerCancel={() => { isDrawing.current = false; if (drawingCanvas.current) setDrawingData(drawingCanvas.current.toDataURL("image/png")); }}/><button type="button" onClick={() => { const canvas = drawingCanvas.current; canvas?.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height); drawingChanged.current = true; setDrawingData(""); }}>Clear drawing</button></div>}
          {editingId && <div className="keep-note-edited">Edited {new Date(notes.find((note) => note.id === editingId)?.updatedAt ?? Date.now()).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</div>}
        </div>
          <div className="keep-note-composer-footer" style={{ backgroundColor: noteColor }}><div className="keep-note-toolbar"><button type="button" title="Checklist" aria-label="Switch to checklist" onClick={() => { setKind("checklist"); if (!checklist.length) setChecklist([{ text: "", checked: false }]); }}><svg viewBox="0 0 24 24"><path d="M9 6h11M9 12h11M9 18h11"/><path d="m3.5 6 .8.8L6 5m-2.5 7 .8.8L6 11m-2.5 7 .8.8L6 17"/></svg></button><button type="button" title="Choose note color" aria-label="Choose note color" onClick={() => setColorPickerOpen((open) => !open)}><svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18h1.2a1.8 1.8 0 0 0 1.2-3.1 1.8 1.8 0 0 1 1.2-3.1H18a3 3 0 0 0 3-3c0-4.9-4-8.8-9-8.8Z"/><circle cx="7.5" cy="10" r=".8"/><circle cx="11" cy="6.8" r=".8"/><circle cx="16" cy="8.5" r=".8"/></svg></button><button type="button" title="Draw a note" aria-label="Switch to drawing" onClick={() => setKind("drawing")}><svg viewBox="0 0 24 24"><path d="m14 4 6 6M5 19l4.5-1 9.8-9.8a2.1 2.1 0 0 0-3-3L6.5 16zM4 21h16"/></svg></button><button type="button" title="Add image" aria-label="Add image" onClick={openImagePicker}><svg viewBox="0 0 24 24"><rect x="3.5" y="4" width="17" height="16" rx="1"/><circle cx="9" cy="9" r="1.4"/><path d="m4 17 5-5 3.5 3 2.5-2 5 4"/></svg></button>{colorPickerOpen && <div className="keep-note-customize" ref={customizePanel}><div className="keep-note-colors" aria-label="Note colors">{NOTE_COLORS.map((color) => <button key={color} type="button" aria-label={`Set note color ${color}`} title={`Color ${color}`} className={noteColor === color ? "is-selected" : ""} style={{ backgroundColor: color }} onClick={() => setNoteColor(color)}/>)}<label className="keep-custom-color" title="Choose a custom color" style={{ backgroundColor: noteColor }}><input type="color" aria-label="Choose a custom color" value={noteColor} onChange={(event) => setNoteColor(event.target.value)}/><span aria-hidden="true">＋</span></label></div><div className="keep-note-designs" aria-label="Illustrated note backgrounds">{NOTE_DESIGNS.map((design) => <button key={design.id} type="button" data-note-design={design.id} aria-label={design.label} title={design.label} className={noteDesign === design.id ? "is-selected" : ""} onClick={() => setNoteDesign((current) => current === design.id ? "" : design.id)}><span aria-hidden="true">{design.icon}</span></button>)}</div></div>}</div><button className="keep-note-close" type="submit" disabled={!ready}>Close</button></div>
        </form>}
      </section>;
  const preview = previewNoteId ? notes.find((note) => note.id === previewNoteId) : undefined;
  const previewDialog = preview ? <div className="keep-note-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewNoteId(null); }}><section className="keep-note-preview" role="dialog" aria-modal="true" aria-label={`Preview note: ${preview.title}`}><div className="keep-note-preview-reading" data-note-design={preview.design || undefined}><header><h2>{preview.title}</h2>{preview.pinned && <span className="keep-note-pin-indicator" aria-label="Pinned" title="Pinned"><svg viewBox="0 0 24 24"><path d="M8 4h8l-.8 5.4 2.8 3.1v1H6v-1l2.8-3.1zM12 13.5V21"/></svg></span>}</header>{preview.checklist?.length ? <div className="keep-note-preview-checklist">{preview.checklist.map((item, index) => <div className={item.checked ? "is-checked" : ""} key={index}><span>{item.checked ? "✓" : ""}</span>{item.text}</div>)}</div> : null}{preview.body && <p>{preview.body}</p>}{preview.imageData && <img src={preview.imageData} alt="Note attachment"/>}{preview.drawingData && <img src={preview.drawingData} alt="Note drawing"/>}</div><footer style={{ backgroundColor: preview.color || "#ffffff" }}><span>Edited {new Date(preview.updatedAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span><div><button type="button" className="keep-note-close" onClick={() => setPreviewNoteId(null)}>Close</button><button type="button" className="keep-note-close keep-note-edit-action" onClick={() => editNote(preview)}>Edit note</button></div></footer></section></div> : null;

  return <WorkspaceLayout><main className="jah-shell workspace-page">
    <WorkspaceHeader title="Notes" />
    <section className="keep-notes-canvas" aria-label="Your notes">
      <input ref={imageInput} className="visually-hidden" type="file" accept="image/*" onChange={(event) => { loadImage(event.target.files?.[0]); event.currentTarget.value = ""; }} />
      {previewDialog && createPortal(previewDialog, document.body)}
      {dialogOpen ? createPortal(<div className="keep-note-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeComposer(); }}>{noteComposer}</div>, document.body) : noteComposer}
      {!ready ? <p className="keep-notes-empty">Loading notes…</p> : !notes.length ? <></> : <div className="keep-note-groups">{pinnedNotes.length > 0 && <section className="keep-note-group"><h2>Pinned</h2><div className="keep-notes-grid">{renderNoteCards(pinnedNotes)}</div></section>}<section className="keep-note-group">{pinnedNotes.length > 0 && <h2>Others</h2>}<div className="keep-notes-grid">{renderNoteCards(otherNotes)}</div></section></div>}
    </section>
  </main></WorkspaceLayout>;
}
