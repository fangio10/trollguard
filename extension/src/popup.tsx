// src/popup.tsx
// Extension toolbar popup — includes quick toggle + manual username lookup

import { useState, useEffect } from "react";
import type { Settings } from "~lib/types";
import { DEFAULT_SETTINGS } from "~lib/types";
import { loadSettings, saveSettings } from "~lib/settings";
import { getCacheStats } from "~lib/cache";
import { AnalysisPopup } from "~components/AnalysisPopup";

type View = "home" | "lookup";

export default function Popup() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [view, setView] = useState<View>("home");
  const [cacheCount, setCacheCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadSettings().then((s) => {
      setSettings(s);
      setLoading(false);
    });
    getCacheStats().then((s) => setCacheCount(s.totalEntries));
  }, []);

  async function toggleEnabled() {
    const updated = { ...settings, enabled: !settings.enabled };
    setSettings(updated);
    await saveSettings(updated);
  }

  async function updateSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
    const updated = { ...settings, [key]: value };
    setSettings(updated);
    await saveSettings(updated);
  }

  function openOptions() {
    chrome.runtime.openOptionsPage();
  }

  if (loading) {
    return (
      <div style={s.container}>
        <div style={s.centerText}>Loading…</div>
      </div>
    );
  }

  return (
    <div style={s.container}>
      {/* Header */}
      <div style={s.header}>
        <div style={s.logo}>
          <span style={s.logoIcon}>🛡</span>
          <div>
            <div style={s.logoTitle}>TrollGuard</div>
            <div style={s.logoSub}>Crypto FUD Blocker</div>
          </div>
        </div>
        <button
          style={{ ...s.toggle, background: settings.enabled ? "#1d9bf0" : "#3f4347" }}
          onClick={toggleEnabled}
          title={settings.enabled ? "Click to disable" : "Click to enable"}
        >
          {settings.enabled ? "ON" : "OFF"}
        </button>
      </div>

      {/* Nav tabs */}
      <div style={s.tabs}>
        <button
          style={{ ...s.tab, ...(view === "home" ? s.tabActive : {}) }}
          onClick={() => setView("home")}
        >
          Overview
        </button>
        <button
          style={{ ...s.tab, ...(view === "lookup" ? s.tabActive : {}) }}
          onClick={() => setView("lookup")}
        >
          Lookup
        </button>
      </div>

      {/* Home view */}
      {view === "home" && (
        <div>
          {/* Status card */}
          <div style={s.statusCard}>
            <div style={s.statusDotRow}>
              <span
                style={{
                  ...s.dot,
                  background: settings.enabled ? "#00ba7c" : "#3f4347",
                  boxShadow: settings.enabled ? "0 0 6px rgba(0,186,124,0.5)" : "none",
                }}
              />
              <span style={s.statusText}>
                {settings.enabled ? "Monitoring X.com" : "Monitoring disabled"}
              </span>
            </div>
            <div style={s.statRow}>
              <span style={s.statLabel}>Profiles cached</span>
              <span style={s.statVal}>{cacheCount}</span>
            </div>
            <div style={s.statRow}>
              <span style={s.statLabel}>Sensitivity</span>
              <span style={s.statVal}>{settings.sensitivityThreshold}</span>
            </div>
            <div style={s.statRow}>
              <span style={s.statLabel}>Target coins</span>
              <span style={s.statVal}>{settings.targetCoins.slice(0, 3).join(", ")}{settings.targetCoins.length > 3 ? "…" : ""}</span>
            </div>
          </div>

          {/* Quick toggles */}
          <div style={s.section}>
            <div style={s.sectionLabel}>Quick Settings</div>

            <div style={s.quickRow}>
              <label style={s.quickLabel}>Sensitivity</label>
              <div style={s.sliderWrap}>
                <input
                  type="range"
                  min={20}
                  max={90}
                  value={settings.sensitivityThreshold}
                  onChange={(e) => updateSetting("sensitivityThreshold", parseInt(e.target.value))}
                  style={s.slider}
                />
                <span style={s.sliderVal}>{settings.sensitivityThreshold}</span>
              </div>
            </div>

            <div style={s.quickRow}>
              <label style={s.quickLabel}>Badge scope</label>
              <select
                style={s.select}
                value={settings.showBadgesOn}
                onChange={(e) => updateSetting("showBadgesOn", e.target.value as Settings["showBadgesOn"])}
              >
                <option value="all">All accounts</option>
                <option value="replies">Replies only</option>
                <option value="mentions">Mentions only</option>
              </select>
            </div>

            <div style={s.checkRow}>
              <input
                type="checkbox"
                id="hover"
                checked={settings.analyzeOnHover}
                onChange={(e) => updateSetting("analyzeOnHover", e.target.checked)}
              />
              <label htmlFor="hover" style={s.checkLabel}>Analyze on hover</label>
            </div>
          </div>

          <button style={s.optionsBtn} onClick={openOptions}>
            ⚙ Full Settings
          </button>
        </div>
      )}

      {/* Lookup view */}
      {view === "lookup" && (
        <div>
          <div style={s.lookupHint}>
            Manually analyze any X.com account
          </div>
          <AnalysisPopup />
        </div>
      )}

      <div style={s.footer}>TrollGuard v1.0 · Open Source</div>
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  container: {
    width: 300,
    padding: 16,
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    background: "#15202b",
    color: "#e7e9ea",
    fontSize: 13,
  },
  centerText: {
    textAlign: "center",
    padding: 20,
    color: "#71767b",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  logo: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  logoIcon: { fontSize: 22 },
  logoTitle: { fontWeight: 800, fontSize: 15, lineHeight: 1.2 },
  logoSub: { fontSize: 10, color: "#71767b" },
  toggle: {
    padding: "5px 14px",
    borderRadius: 20,
    border: "none",
    color: "white",
    fontWeight: 800,
    cursor: "pointer",
    fontSize: 12,
    transition: "background 0.2s",
  },
  tabs: {
    display: "flex",
    background: "rgba(255,255,255,0.05)",
    borderRadius: 8,
    padding: 3,
    marginBottom: 12,
    gap: 3,
  },
  tab: {
    flex: 1,
    padding: "5px 0",
    border: "none",
    background: "transparent",
    color: "#71767b",
    cursor: "pointer",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 600,
  },
  tabActive: {
    background: "#2f3336",
    color: "#e7e9ea",
  },
  statusCard: {
    background: "rgba(255,255,255,0.04)",
    border: "1px solid #2f3336",
    borderRadius: 8,
    padding: "10px 12px",
    marginBottom: 12,
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  statusDotRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    flexShrink: 0,
    transition: "background 0.2s",
  },
  statusText: { fontSize: 12, color: "#c4c7ca" },
  statRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  statLabel: { fontSize: 11, color: "#71767b" },
  statVal: { fontSize: 11, fontWeight: 700, color: "#1d9bf0" },
  section: { marginBottom: 12 },
  sectionLabel: {
    fontSize: 10,
    color: "#71767b",
    textTransform: "uppercase",
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  quickRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
  },
  quickLabel: { fontSize: 12, color: "#c4c7ca" },
  sliderWrap: { display: "flex", alignItems: "center", gap: 6 },
  slider: { width: 110, accentColor: "#1d9bf0" },
  sliderVal: { fontSize: 11, fontWeight: 700, color: "#1d9bf0", minWidth: 22, textAlign: "right" },
  select: {
    background: "#2f3336",
    color: "#e7e9ea",
    border: "1px solid #3f4347",
    borderRadius: 5,
    padding: "4px 6px",
    fontSize: 11,
    cursor: "pointer",
  },
  checkRow: { display: "flex", alignItems: "center", gap: 8, marginBottom: 6 },
  checkLabel: { fontSize: 12, color: "#c4c7ca", cursor: "pointer" },
  optionsBtn: {
    width: "100%",
    padding: "8px 0",
    background: "#2f3336",
    color: "#e7e9ea",
    border: "none",
    borderRadius: 8,
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 600,
  },
  lookupHint: {
    fontSize: 11,
    color: "#71767b",
    marginBottom: 10,
  },
  footer: {
    marginTop: 14,
    textAlign: "center",
    fontSize: 10,
    color: "#3f4347",
  },
};
