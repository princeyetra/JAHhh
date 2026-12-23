"use client";

import { useEffect, useState } from "react";
import { WorkspaceHeader, WorkspaceLayout } from "../workspace";

const SETTINGS_KEY = "jah-preferences-v1";
type Preferences = { compact: boolean; reduceMotion: boolean };
const defaults: Preferences = { compact: false, reduceMotion: false };

export default function SettingsPage() {
  const [preferences, setPreferences] = useState(defaults);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(SETTINGS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<Preferences>;
          setPreferences({ compact: parsed.compact === true, reduceMotion: parsed.reduceMotion === true });
        }
      } catch { /* Preferences can use the defaults when local storage is unavailable. */ }
      setReady(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!ready) return;
    document.documentElement.dataset.density = preferences.compact ? "compact" : "comfortable";
    document.documentElement.dataset.reduceMotion = preferences.reduceMotion ? "true" : "false";
    try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(preferences)); } catch { /* Current session preferences still apply. */ }
  }, [preferences, ready]);

  function update(key: keyof Preferences, value: boolean) {
    setPreferences((current) => ({ ...current, [key]: value }));
  }

  return <WorkspaceLayout><main className="jah-shell workspace-page settings-page">
    <WorkspaceHeader title="Settings" />
    <section className="workspace-page-intro"><p className="workspace-kicker">YOUR WORKSPACE</p><h1>Make JAH work for you.</h1><p>Choose how your study space looks and moves. Preferences are saved in this browser.</p></section>
    <div className="settings-sections">
      <section className="settings-section"><div className="settings-section-heading"><span className="settings-section-icon">◉</span><div><h2>Workspace</h2><p>Your JAH workspace is personal and stored on this device.</p></div></div><div className="settings-info-row"><span><b>Workspace type</b><small>Personal</small></span><span><b>Study data</b><small>Saved locally in this browser</small></span></div></section>
      <section className="settings-section"><div className="settings-section-heading"><span className="settings-section-icon">◐</span><div><h2>Appearance & accessibility</h2><p>Adjust the density and motion of the interface.</p></div></div><label className="settings-toggle-row"><span><b>Compact layout</b><small>Reduce vertical spacing across workspace pages.</small></span><input type="checkbox" checked={preferences.compact} disabled={!ready} onChange={(event) => update("compact", event.target.checked)} /></label><label className="settings-toggle-row"><span><b>Reduce motion</b><small>Limit interface and mascot movement.</small></span><input type="checkbox" checked={preferences.reduceMotion} disabled={!ready} onChange={(event) => update("reduceMotion", event.target.checked)} /></label></section>
    </div>
  </main></WorkspaceLayout>;
}
