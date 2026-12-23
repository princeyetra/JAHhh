"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { JahMascot } from "./jah-mascot";

function TreeGlyph({ type }: { type: "folder-open" | "folder-closed" | "document" }) {
  return type === "folder-open" ? <svg className="project-tree-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v1"/><path d="M3.5 10h17l-2 8a2 2 0 0 1-2 1.5H5.5a2 2 0 0 1-2-2z"/></svg> : type === "folder-closed" ? <svg className="project-tree-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 6.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M3.8 9h16.4"/></svg> : <svg className="project-tree-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4M9 12h6M9 16h6"/></svg>;
}

const MOBILE_PAGES = [
  { href: "/create", label: "Create", icon: "M12 5v14M5 12h14" },
  { href: "/notes", label: "Notes", icon: "M7 3.5h10l3 3v14H7zM17 3.5v4h3M10 12h7M10 16h7" },
];

export function WorkspaceLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [projectOpen, setProjectOpen] = useState(true);
  const [createOpen, setCreateOpen] = useState(true);
  return <div className="workspace-layout">
    {children}
    <aside className="project-tree-sidebar" aria-label="Project navigation">
      <div className="project-tree-heading project-tree-brand"><JahMascot expression="waving" size="small" className="project-tree-mascot"/><span><b>JAH</b><small>Project files · Current workspace</small></span></div>
      <nav className="project-tree-nav" aria-label="Current project">
        <button className={`project-tree-row project-tree-folder${projectOpen ? " is-open" : ""}`} type="button" aria-expanded={projectOpen} onClick={() => setProjectOpen((open) => !open)}>
          <span className="project-tree-chevron" aria-hidden="true">›</span><TreeGlyph type={projectOpen ? "folder-open" : "folder-closed"}/><span>Session</span>
        </button>
        <div className={`project-tree-collapse project-tree-branch project-tree-branch-root${projectOpen ? " is-open" : ""}`} aria-hidden={!projectOpen} inert={!projectOpen}>
          <div className="project-tree-folder-line">
            <button className={`project-tree-row project-tree-folder${createOpen ? " is-open" : ""}`} type="button" aria-expanded={createOpen} onClick={() => setCreateOpen((open) => !open)}>
              <span className="project-tree-chevron" aria-hidden="true">›</span><TreeGlyph type={createOpen ? "folder-open" : "folder-closed"}/><span>Create</span>
            </button>
            <div className={`project-tree-collapse project-tree-branch${createOpen ? " is-open" : ""}`} aria-hidden={!createOpen} inert={!createOpen}>
              <Link className={`project-tree-row project-tree-leaf${pathname === "/create" ? " is-active" : ""}`} href="/create" aria-current={pathname === "/create" ? "page" : undefined}><span className="project-tree-branch-joint" aria-hidden="true"/><TreeGlyph type="document"/><span>Upload</span></Link>
              <Link className={`project-tree-row project-tree-leaf${pathname === "/notes" ? " is-active" : ""}`} href="/notes" aria-current={pathname === "/notes" ? "page" : undefined}><span className="project-tree-branch-joint" aria-hidden="true"/><TreeGlyph type="document"/><span>Notes</span></Link>
            </div>
          </div>
        </div>
      </nav>
    </aside>
    <nav className="mobile-page-toolbar" aria-label="Main pages">
      {MOBILE_PAGES.map((item) => <Link key={item.href} href={item.href} className={`mobile-page-link${pathname === item.href ? " is-active" : ""}`} aria-current={pathname === item.href ? "page" : undefined}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={item.icon}/></svg><span>{item.label}</span>
      </Link>)}
    </nav>
  </div>;
}

export function WorkspaceHeader({ title }: { title: string }) {
  return <header className="keep-topbar"><div className="keep-page-title"><span>{title}</span></div><div className="keep-topbar-meta">Your personal study space</div></header>;
}
