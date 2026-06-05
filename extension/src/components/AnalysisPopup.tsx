// src/components/AnalysisPopup.tsx
// React component for manual username lookup in the toolbar popup

import { useState } from "react";
import type { AnalysisResult } from "~lib/types";
import { useAnalysis } from "~hooks/useAnalysis";
import { TrollBadge, ScoreBar } from "./TrollBadge";

interface AnalysisPopupProps {
  initialUsername?: string;
}

export function AnalysisPopup({ initialUsername = "" }: AnalysisPopupProps) {
  const [username, setUsername] = useState(initialUsername);
  const { result, status, error, fromCache, analyze, reset } = useAnalysis();

  function handleSubmit() {
    const clean = username.replace(/^@/, "").trim();
    if (!clean) return;
    analyze(clean);
  }

  function handleMute() {
    if (!result) return;
    window.open(
      `https://x.com/intent/mute_screen_name?screen_name=${result.username}`,
      "_blank"
    );
  }

  function handleBlock() {
    if (!result) return;
    window.open(
      `https://x.com/intent/block?screen_name=${result.username}`,
      "_blank"
    );
  }

  const ratingColors: Record<string, string> = {
    safe: "#00ba7c",
    neutral: "#f9c200",
    suspicious: "#ff8c00",
    troll: "#f4212e",
  };

  return (
    <div style={s.container}>
      {/* Search bar */}
      <div style={s.searchRow}>
        <input
          style={s.input}
          placeholder="@username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
          autoFocus
        />
        <button
          style={{
            ...s.analyzeBtn,
            opacity: status === "loading" ? 0.6 : 1,
          }}
          onClick={handleSubmit}
          disabled={status === "loading"}
        >
          {status === "loading" ? "…" : "Analyze"}
        </button>
      </div>

      {/* Loading state */}
      {status === "loading" && (
        <div style={s.loadingRow}>
          <span style={s.spinner}>⟳</span>
          <span style={s.loadingText}>Fetching account data…</span>
        </div>
      )}

      {/* Error state */}
      {status === "error" && error && (
        <div style={s.errorBox}>
          <div style={s.errorTitle}>Analysis failed</div>
          <div style={s.errorMsg}>{error}</div>
          <button style={s.retryBtn} onClick={() => analyze(username)}>
            Retry
          </button>
        </div>
      )}

      {/* Result */}
      {status === "success" && result && (
        <div style={s.result}>
          {/* Score header */}
          <div style={s.scoreHeader}>
            <div>
              <div style={s.resultUsername}>@{result.username}</div>
              {fromCache && <div style={s.cacheNote}>from cache</div>}
            </div>
            <TrollBadge
              score={result.trollScore}
              rating={result.rating}
              size="lg"
              showLabel
            />
          </div>

          {/* Confidence */}
          <div style={s.confidenceRow}>
            <span style={s.confidenceLabel}>Confidence</span>
            <ScoreBar score={result.confidence} />
          </div>

          {/* Sub-scores */}
          <div style={s.subScores}>
            {result.subScores.map((sub) => (
              <div key={sub.label} style={s.subScoreRow}>
                <ScoreBar score={sub.score} label={sub.label} />
              </div>
            ))}
          </div>

          {/* Top reasons */}
          {result.topReasons.length > 0 && (
            <div style={s.reasonsBox}>
              {result.topReasons.slice(0, 2).map((reason, i) => (
                <div key={i} style={s.reason}>
                  <span style={{ color: "#f9c200" }}>⚑</span>
                  <span style={s.reasonText}>{reason}</span>
                </div>
              ))}
            </div>
          )}

          {/* Account meta */}
          <div style={s.metaRow}>
            <span style={s.metaItem}>
              Age: <strong>{result.accountMeta.age}</strong>
            </span>
            <span style={s.metaItem}>
              Ratio: <strong>{result.accountMeta.followerRatio}</strong>
            </span>
            {result.accountMeta.isVerified && (
              <span style={{ ...s.metaItem, color: "#1d9bf0" }}>✓ Verified</span>
            )}
          </div>

          {/* Actions */}
          <div style={s.actions}>
            <button style={s.muteBtn} onClick={handleMute}>
              Mute
            </button>
            <button style={s.blockBtn} onClick={handleBlock}>
              Block
            </button>
            <button
              style={s.refreshBtn}
              onClick={() => analyze(result.username, result.userId, true)}
              title="Force re-analyze"
            >
              ↺
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

const s: Record<string, React.CSSProperties> = {
  container: {
    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    color: "#e7e9ea",
  },
  searchRow: {
    display: "flex",
    gap: 6,
    marginBottom: 10,
  },
  input: {
    flex: 1,
    background: "#2f3336",
    color: "#e7e9ea",
    border: "1px solid #3f4347",
    borderRadius: 6,
    padding: "7px 10px",
    fontSize: 13,
    outline: "none",
  },
  analyzeBtn: {
    padding: "7px 14px",
    background: "#1d9bf0",
    color: "white",
    border: "none",
    borderRadius: 6,
    cursor: "pointer",
    fontSize: 13,
    fontWeight: 700,
  },
  loadingRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "10px 0",
    color: "#71767b",
    fontSize: 13,
  },
  spinner: {
    display: "inline-block",
    animation: "spin 1s linear infinite",
    fontSize: 16,
  },
  loadingText: {
    color: "#71767b",
  },
  errorBox: {
    background: "rgba(244,33,46,0.08)",
    border: "1px solid rgba(244,33,46,0.3)",
    borderRadius: 8,
    padding: "10px 12px",
  },
  errorTitle: {
    fontWeight: 700,
    color: "#f4212e",
    marginBottom: 4,
    fontSize: 13,
  },
  errorMsg: {
    color: "#c4c7ca",
    fontSize: 12,
    marginBottom: 8,
  },
  retryBtn: {
    padding: "5px 12px",
    background: "#2f3336",
    color: "#e7e9ea",
    border: "none",
    borderRadius: 6,
    cursor: "pointer",
    fontSize: 12,
  },
  result: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
  },
  scoreHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "8px 10px",
    background: "rgba(255,255,255,0.04)",
    borderRadius: 8,
  },
  resultUsername: {
    fontWeight: 700,
    fontSize: 14,
  },
  cacheNote: {
    fontSize: 10,
    color: "#71767b",
    marginTop: 2,
  },
  confidenceRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  confidenceLabel: {
    fontSize: 11,
    color: "#71767b",
    minWidth: 70,
  },
  subScores: {
    display: "flex",
    flexDirection: "column",
    gap: 5,
  },
  subScoreRow: {},
  reasonsBox: {
    background: "rgba(255,255,255,0.03)",
    borderRadius: 6,
    padding: "6px 8px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  reason: {
    display: "flex",
    gap: 6,
    alignItems: "flex-start",
  },
  reasonText: {
    fontSize: 11,
    color: "#c4c7ca",
    lineHeight: 1.4,
  },
  metaRow: {
    display: "flex",
    gap: 10,
    flexWrap: "wrap",
  },
  metaItem: {
    fontSize: 11,
    color: "#71767b",
  },
  actions: {
    display: "flex",
    gap: 6,
    marginTop: 2,
  },
  muteBtn: {
    flex: 1,
    padding: "7px 0",
    background: "#2f3336",
    color: "#e7e9ea",
    border: "none",
    borderRadius: 20,
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 700,
  },
  blockBtn: {
    flex: 1,
    padding: "7px 0",
    background: "#f4212e",
    color: "white",
    border: "none",
    borderRadius: 20,
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 700,
  },
  refreshBtn: {
    padding: "7px 12px",
    background: "#1d9bf0",
    color: "white",
    border: "none",
    borderRadius: 20,
    cursor: "pointer",
    fontSize: 13,
  },
};
