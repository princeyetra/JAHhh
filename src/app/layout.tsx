import type { Metadata } from "next";
import { StudySessionProvider } from "./study-session";
import MobilePageToolbar from "./mobile-page-toolbar";
import "./globals.css";

export const metadata: Metadata = {
  title: "JAH — Study smarter",
  description: "Turn your course materials into exam practice, get AI feedback, and challenge yourself.",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "JAH" },
  icons: { apple: "/apple-touch-icon.png" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body><StudySessionProvider>{children}<MobilePageToolbar /></StudySessionProvider></body>
    </html>
  );
}
