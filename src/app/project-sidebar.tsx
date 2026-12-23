"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Mascot } from "./ui";

function FolderIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/><path d="M4 10h16"/></svg>; }
function FileIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4M9 12h6M9 16h6"/></svg>; }

export default function ProjectSidebar() {
  const pathname = usePathname();
  return <aside className="project-tree-sidebar" aria-label="Project navigation">
    <Link href="/" className="project-tree-brand"><span className="project-tree-mascot"><Mascot pose="encouraging" alt=""/></span><span><b>JAH</b><small>Project files · Current workspace</small></span></Link>
    <nav className="project-tree-nav" aria-label="Current project">
      <div className="project-tree-row project-tree-folder"><span className="project-tree-chevron">⌄</span><FolderIcon/><span>Session</span></div>
      <div className="project-tree-branch-root"><div className="project-tree-row project-tree-folder"><span className="project-tree-chevron">⌄</span><FolderIcon/><span>Create</span></div>
        <Link className={`project-tree-row project-tree-leaf${pathname === "/" || pathname === "/create" || pathname.startsWith("/quiz") || pathname === "/results" ? " is-active" : ""}`} href="/create"><FileIcon/><span>Upload</span></Link>
        <Link className={`project-tree-row project-tree-leaf${pathname === "/notes" ? " is-active" : ""}`} href="/notes"><FileIcon/><span>Notes</span></Link>
      </div>
    </nav>
  </aside>;
}
