"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const pages = [
  { href: "/create", label: "Create", icon: <path d="M12 5v14M5 12h14" /> },
  { href: "/notes", label: "Notes", icon: <path d="M6 3.5h9l3.5 3.5v13H6zM15 3.5V7h3.5M9 11h7M9 15h7" /> },
];

export default function MobilePageToolbar() {
  const pathname = usePathname();
  return <nav className="mobile-page-toolbar" aria-label="Main pages">
    {pages.map((page) => <Link key={page.href} href={page.href} className={`mobile-page-link${pathname === page.href || (page.href === "/create" && pathname === "/") ? " is-active" : ""}`} aria-current={pathname === page.href || (page.href === "/create" && pathname === "/") ? "page" : undefined}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{page.icon}</svg><span>{page.label}</span>
    </Link>)}
  </nav>;
}
