// src/options.tsx
// Full settings / options page

import { useState, useEffect } from "react";
import type { Settings } from "~lib/types";
import { DEFAULT_SETTINGS } from "~lib/types";
import { loadSettings, saveSettings } from "~lib/settings";
import { getCacheStats, clearExpiredCache } from "~lib/cache";

export default function Options() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const [activeTab, setActiveTab] = useState<"general" | "coins" | "advanced" | "about">("general");
  const [cacheStats, setCacheStats] = useState<{ totalEntries: number } | null>(null);
  const [newKeyword, setNewKeyword] = useState("");
  const [newCoin, setNewCoin] = useState("");

  useEffect(() => {
    loadSettings().then(setSettings);
    getCacheStats().then(setCacheStats);
  }, []);

  async function handleSave() {
    await saveSettings(settings);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  async function handleClearCache() {
    const deleted = await clearExpiredCache();
    setCacheStats({ totalEntries: Math.max(0, (cacheStats?.totalEntries || 0) - deleted) });
    alert(`Cleared ${deleted} expired cache entries.`);
  }

  function addKeyword() {
    const kw = newKeyword.trim().toLowerCase();
    if (kw && !settings.customKeywords.includes(kw)) {
      setSettings({ ...settings, customKeywords: [...settings.customKeywords, kw] });
      setNewKeyword("");
    }
  }

  function removeKeyword(kw: string) {
    setSettings({
      ...settings,
      customKeywords: settings.customKeywords.filter((k) => k !== kw),
    });
  }

  function addCoin() {
    const coin = newCoin.trim().toUpperCase();
    if (coin && !settings.targetCoins.includes(coin)) {
      setSettings({ ...settings, targetCoins: [...settings.targetCoins, coin] });
      setNewCoin("");
    }
  }

  function removeCoin(coin: string) {
    setSettings({
      ...settings,
      targetCoins: settings.targetCoins.filter((c) => c !== coin),
    });
  }

  return (
    <div style={s.page}>
      <div style={s.sidebar}>
        <div style={s.sidebarLogo}>
          <span style={{ fontSize: 28 }}>🛡</span>
          <div>
            <div style={s.sidebarTitle}>TrollGuard</div>
            <div style={s.sidebarSub}>Crypto FUD Blocker</div>
          </div>
        </div>

        {(["general", "coins", "advanced", "about"] as const).map((tab) => (
          <button
            key={tab}
            style={{
              ...s.navBtn,
              ...(activeTab === tab ? s.navBtnActive : {}),
            }}
            onClick={() => setActiveTab(tab)}
          >
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
          </button>
        ))}
      </div>

      <div style={s.content}>
        {activeTab === "general" && (
          <div>
            <h2 style={s.h2}>General Settings</h2>

            <div style={s.card}>
              <div style={s.cardTitle}>Extension Status</div>
              <div style={s.row}>
                <label style={s.label}>Enable TrollGuard</label>
                <input
                  type="checkbox"
                  checked={settings.enabled}
                  onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
                  style={s.checkbox}
                />
              </div>
            </div>

            <div style={s.card}>
              <div style={s.cardTitle}>Detection Sensitivity</div>
              <p style={s.hint}>
                Lower value = more aggressive (more flagged). Higher = conservative (fewer flags).
                Recommended: 60-70.
              </p>
              <div style={s.row}>
                <label style={s.label}>
                  Threshold: <strong style={{ color: "#1d9bf0" }}>{settings.sensitivityThreshold}</strong>
                </label>
                <input
                  type="range"
                  min={20}
                  max={90}
                  value={settings.sensitivityThreshold}
                  onChange={(e) =>
                    setSettings({ ...settings, sensitivityThreshold: parseInt(e.target.value) })
                  }
                  style={s.slider}
                />
              </div>

              <div style={s.ratingGuide}>
                <span style={{ ...s.ratingPill, background: "rgba(0,186,124,0.2)", color: "#00ba7c" }}>
                  Safe: 0–24
                </span>
                <span style={{ ...s.ratingPill, background: "rgba(249,194,0,0.2)", color: "#b8860b" }}>
                  Neutral: 25–49
                </span>
                <span style={{ ...s.ratingPill, background: "rgba(255,140,0,0.2)", color: "#e07000" }}>
                  Suspicious: 50–69
                </span>
                <span style={{ ...s.ratingPill, background: "rgba(244,33,46,0.2)", color: "#f4212e" }}>
                  Troll: 70+
                </span>
              </div>
            </div>

            <div style={s.card}>
              <div style={s.cardTitle}>Badge Display</div>
              <div style={s.row}>
                <label style={s.label}>Show badges on</label>
                <select
                  style={s.select}
                  value={settings.showBadgesOn}
                  onChange={(e) =>
                    setSettings({ ...settings, showBadgesOn: e.target.value as Settings["showBadgesOn"] })
                  }
                >
                  <option value="all">All accounts</option>
                  <option value="replies">Replies only</option>
                  <option value="mentions">Mentions only</option>
                </select>
              </div>
              <div style={s.checkRow}>
                <input
                  type="checkbox"
                  checked={settings.analyzeOnHover}
                  onChange={(e) => setSettings({ ...settings, analyzeOnHover: e.target.checked })}
                  id="hover"
                />
                <label htmlFor="hover" style={s.checkLabel}>Analyze accounts on hover</label>
              </div>
              <div style={s.checkRow}>
                <input
                  type="checkbox"
                  checked={settings.showConfidence}
                  onChange={(e) => setSettings({ ...settings, showConfidence: e.target.checked })}
                  id="conf"
                />
                <label htmlFor="conf" style={s.checkLabel}>Show confidence percentage in popup</label>
              </div>
            </div>

            <div style={s.card}>
              <div style={s.cardTitle}>Auto-Block</div>
              <p style={s.hint}>
                Automatically open the block dialog for accounts above this score.
                Set to 0 to disable.
              </p>
              <div style={s.row}>
                <label style={s.label}>
                  Auto-block threshold: <strong style={{ color: "#f4212e" }}>
                    {settings.autoBlockThreshold === 0 ? "Disabled" : settings.autoBlockThreshold}
                  </strong>
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={settings.autoBlockThreshold}
                  onChange={(e) =>
                    setSettings({ ...settings, autoBlockThreshold: parseInt(e.target.value) })
                  }
                  style={s.slider}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === "coins" && (
          <div>
            <h2 style={s.h2}>Target Coins</h2>
            <div style={s.card}>
              <div style={s.cardTitle}>Monitored Cryptocurrencies</div>
              <p style={s.hint}>
                TrollGuard looks for negative sentiment toward these coins. Add any coins you hold or care about.
              </p>
              <div style={s.tagList}>
                {settings.targetCoins.map((coin) => (
                  <span key={coin} style={s.tag}>
                    {coin}
                    <button style={s.tagRemove} onClick={() => removeCoin(coin)}>✕</button>
                  </span>
                ))}
              </div>
              <div style={s.addRow}>
                <input
                  style={s.input}
                  placeholder="Add coin (e.g. DOT)"
                  value={newCoin}
                  onChange={(e) => setNewCoin(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addCoin()}
                />
                <button style={s.addBtn} onClick={addCoin}>Add</button>
              </div>
            </div>

            <div style={s.card}>
              <div style={s.cardTitle}>Custom Keywords</div>
              <p style={s.hint}>
                Additional keywords to watch for. Tweets containing these will increase the troll score.
              </p>
              <div style={s.tagList}>
                {settings.customKeywords.map((kw) => (
                  <span key={kw} style={{ ...s.tag, background: "rgba(244,33,46,0.1)", borderColor: "rgba(244,33,46,0.3)" }}>
                    {kw}
                    <button style={s.tagRemove} onClick={() => removeKeyword(kw)}>✕</button>
                  </span>
                ))}
              </div>
              <div style={s.addRow}>
                <input
                  style={s.input}
                  placeholder="Add keyword"
                  value={newKeyword}
                  onChange={(e) => setNewKeyword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && addKeyword()}
                />
                <button style={s.addBtn} onClick={addKeyword}>Add</button>
              </div>
            </div>
          </div>
        )}

        {activeTab === "advanced" && (
          <div>
            <h2 style={s.h2}>Advanced</h2>

            <div style={s.card}>
              <div style={s.cardTitle}>Cache Management</div>
              <p style={s.hint}>
                TrollGuard caches analysis results locally for 24 hours to avoid redundant requests.
                {cacheStats && ` Currently ${cacheStats.totalEntries} profiles cached.`}
              </p>
              <button style={s.dangerBtn} onClick={handleClearCache}>
                Clear Expired Cache
              </button>
            </div>

            <div style={s.card}>
              <div style={s.cardTitle}>Shared Cache (Optional)</div>
              <p style={s.hint}>
                Opt in to share anonymized analysis results with the community.
                Requires a free Supabase account.
              </p>
              <div style={s.checkRow}>
                <input
                  type="checkbox"
                  checked={settings.sharedCacheEnabled}
                  onChange={(e) =>
                    setSettings({ ...settings, sharedCacheEnabled: e.target.checked })
                  }
                  id="shared"
                />
                <label htmlFor="shared" style={s.checkLabel}>Enable shared community cache</label>
              </div>
              {settings.sharedCacheEnabled && (
                <>
                  <div style={{ marginTop: 12 }}>
                    <label style={s.label}>Supabase URL</label>
                    <input
                      style={s.input}
                      placeholder="https://xxx.supabase.co"
                      value={settings.supabaseUrl || ""}
                      onChange={(e) => setSettings({ ...settings, supabaseUrl: e.target.value })}
                    />
                  </div>
                  <div style={{ marginTop: 8 }}>
                    <label style={s.label}>Supabase Anon Key</label>
                    <input
                      style={s.input}
                      type="password"
                      placeholder="eyJ..."
                      value={settings.supabaseKey || ""}
                      onChange={(e) => setSettings({ ...settings, supabaseKey: e.target.value })}
                    />
                  </div>
                </>
              )}
            </div>

            <div style={s.card}>
              <div style={s.cardTitle}>Reset to Defaults</div>
              <button
                style={s.dangerBtn}
                onClick={() => {
                  if (confirm("Reset all settings to defaults?")) {
                    setSettings(DEFAULT_SETTINGS);
                  }
                }}
              >
                Reset All Settings
              </button>
            </div>
          </div>
        )}

        {activeTab === "about" && (
          <div>
            <h2 style={s.h2}>About TrollGuard</h2>
            <div style={s.card}>
              <div style={s.cardTitle}>What TrollGuard Does</div>
              <p style={s.hint}>
                TrollGuard analyzes X.com accounts and assigns a troll probability score (0-100) based on:
              </p>
              <ul style={s.list}>
                <li>Sentiment analysis of recent tweets toward your target coins</li>
                <li>FUD keyword detection (customizable lexicon)</li>
                <li>Behavioral patterns (reply rates, posting bursts)</li>
                <li>Account metadata (age, follower ratio)</li>
              </ul>
            </div>
            <div style={s.card}>
              <div style={s.cardTitle}>Privacy</div>
              <p style={s.hint}>
                All analysis runs locally in your browser. No data is sent to any server by default.
                The optional shared cache is opt-in and anonymized.
                TrollGuard is open source — you can audit every line of code.
              </p>
            </div>
            <div style={s.card}>
              <div style={s.cardTitle}>Disclaimer</div>
              <p style={s.hint}>
                TrollGuard is for personal use only. It may produce false positives.
                Always verify before blocking real humans. Use responsibly.
                This tool does not use X's official API.
              </p>
            </div>
          </div>
        )}

        <div style={s.saveBar}>
          <button style={s.saveBtn} onClick={handleSave}>
            {saved ? "✓ Saved!" : "Save Settings"}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────

const s = {
  page: {
    display: "flex",
    minHeight: "100vh",
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    background: "#0f1923",
    color: "#e7e9ea",
    fontSize: 14,
  } as React.CSSProperties,
  sidebar: {
    width: 200,
    background: "#15202b",
    padding: 20,
    borderRight: "1px solid #2f3336",
    display: "flex",
    flexDirection: "column" as const,
    gap: 4,
  } as React.CSSProperties,
  sidebarLogo: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    marginBottom: 24,
  } as React.CSSProperties,
  sidebarTitle: {
    fontWeight: 800,
    fontSize: 16,
  } as React.CSSProperties,
  sidebarSub: {
    fontSize: 11,
    color: "#71767b",
  } as React.CSSProperties,
  navBtn: {
    padding: "10px 14px",
    borderRadius: 8,
    border: "none",
    background: "transparent",
    color: "#71767b",
    cursor: "pointer",
    textAlign: "left" as const,
    fontSize: 14,
    fontWeight: 500,
    textTransform: "capitalize" as const,
  } as React.CSSProperties,
  navBtnActive: {
    background: "rgba(29,155,240,0.15)",
    color: "#1d9bf0",
    fontWeight: 700,
  } as React.CSSProperties,
  content: {
    flex: 1,
    padding: "32px 40px",
    maxWidth: 700,
  } as React.CSSProperties,
  h2: {
    fontSize: 22,
    fontWeight: 800,
    marginBottom: 20,
    color: "#e7e9ea",
  } as React.CSSProperties,
  card: {
    background: "#15202b",
    border: "1px solid #2f3336",
    borderRadius: 12,
    padding: "18px 20px",
    marginBottom: 16,
  } as React.CSSProperties,
  cardTitle: {
    fontWeight: 700,
    fontSize: 15,
    marginBottom: 8,
    color: "#e7e9ea",
  } as React.CSSProperties,
  hint: {
    color: "#71767b",
    fontSize: 13,
    lineHeight: 1.6,
    margin: "0 0 12px",
  } as React.CSSProperties,
  row: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 16,
    marginBottom: 10,
  } as React.CSSProperties,
  label: {
    color: "#c4c7ca",
    fontSize: 13,
  } as React.CSSProperties,
  slider: {
    width: "60%",
    accentColor: "#1d9bf0",
  } as React.CSSProperties,
  checkbox: {
    width: 18,
    height: 18,
    accentColor: "#1d9bf0",
  } as React.CSSProperties,
  select: {
    background: "#2f3336",
    color: "#e7e9ea",
    border: "1px solid #3f4347",
    borderRadius: 6,
    padding: "6px 10px",
    fontSize: 13,
    cursor: "pointer",
  } as React.CSSProperties,
  checkRow: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    marginBottom: 10,
  } as React.CSSProperties,
  checkLabel: {
    color: "#c4c7ca",
    cursor: "pointer",
    fontSize: 13,
  } as React.CSSProperties,
  ratingGuide: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap" as const,
    marginTop: 8,
  } as React.CSSProperties,
  ratingPill: {
    padding: "3px 10px",
    borderRadius: 12,
    fontSize: 12,
    fontWeight: 600,
  } as React.CSSProperties,
  tagList: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: 8,
    marginBottom: 12,
  } as React.CSSProperties,
  tag: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 10px",
    background: "rgba(29,155,240,0.1)",
    border: "1px solid rgba(29,155,240,0.3)",
    borderRadius: 20,
    fontSize: 12,
    fontWeight: 600,
    color: "#1d9bf0",
  } as React.CSSProperties,
  tagRemove: {
    background: "none",
    border: "none",
    color: "#71767b",
    cursor: "pointer",
    fontSize: 11,
    padding: 0,
  } as React.CSSProperties,
  addRow: {
    display: "flex",
    gap: 8,
  } as React.CSSProperties,
  input: {
    flex: 1,
    background: "#2f3336",
    color: "#e7e9ea",
    border: "1px solid #3f4347",
    borderRadius: 6,
    padding: "7px 12px",
    fontSize: 13,
  } as React.CSSProperties,
  addBtn: {
    padding: "7px 16px",
    background: "#1d9bf0",
    color: "white",
    border: "none",
    borderRadius: 6,
    cursor: "pointer",
    fontWeight: 600,
    fontSize: 13,
  } as React.CSSProperties,
  dangerBtn: {
    padding: "8px 16px",
    background: "rgba(244,33,46,0.1)",
    color: "#f4212e",
    border: "1px solid rgba(244,33,46,0.3)",
    borderRadius: 6,
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 600,
  } as React.CSSProperties,
  list: {
    color: "#c4c7ca",
    fontSize: 13,
    lineHeight: 2,
    paddingLeft: 20,
    margin: 0,
  } as React.CSSProperties,
  saveBar: {
    marginTop: 24,
    paddingTop: 16,
    borderTop: "1px solid #2f3336",
  } as React.CSSProperties,
  saveBtn: {
    padding: "10px 28px",
    background: "#1d9bf0",
    color: "white",
    border: "none",
    borderRadius: 20,
    cursor: "pointer",
    fontSize: 14,
    fontWeight: 700,
  } as React.CSSProperties,
};
