// src/components/TrollBadge.tsx
// Reusable React badge component (used in popup previews, not DOM injection)
// Note: DOM injection uses the vanilla badge.ts — this is for React UIs only.

import type { TrollRating, AnalysisResult } from "~lib/types";

interface TrollBadgeProps {
  score: number;
  rating: TrollRating;
  size?: "sm" | "md" | "lg";
  showLabel?: boolean;
  onClick?: () => void;
}

const RATING_CONFIG: Record<
  TrollRating,
  { color: string; bg: string; border: string; emoji: string; label: string }
> = {
  safe: {
    color: "#00ba7c",
    bg: "rgba(0,186,124,0.12)",
    border: "rgba(0,186,124,0.3)",
    emoji: "✓",
    label: "Safe",
  },
  neutral: {
    color: "#b8860b",
    bg: "rgba(249,194,0,0.12)",
    border: "rgba(249,194,0,0.3)",
    emoji: "~",
    label: "Neutral",
  },
  suspicious: {
    color: "#e07000",
    bg: "rgba(255,140,0,0.12)",
    border: "rgba(255,140,0,0.3)",
    emoji: "⚠",
    label: "Suspicious",
  },
  troll: {
    color: "#f4212e",
    bg: "rgba(244,33,46,0.12)",
    border: "rgba(244,33,46,0.35)",
    emoji: "🚫",
    label: "Troll",
  },
};

const SIZE_STYLES = {
  sm: { fontSize: 10, padding: "1px 5px", gap: 2 },
  md: { fontSize: 12, padding: "2px 8px", gap: 4 },
  lg: { fontSize: 14, padding: "4px 12px", gap: 6 },
};

export function TrollBadge({
  score,
  rating,
  size = "md",
  showLabel = false,
  onClick,
}: TrollBadgeProps) {
  const cfg = RATING_CONFIG[rating];
  const sz = SIZE_STYLES[size];

  return (
    <span
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: sz.gap,
        padding: sz.padding,
        borderRadius: 20,
        border: `1px solid ${cfg.border}`,
        background: cfg.bg,
        color: cfg.color,
        fontSize: sz.fontSize,
        fontWeight: 700,
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        cursor: onClick ? "pointer" : "default",
        userSelect: "none",
        transition: "opacity 0.15s, transform 0.1s",
        whiteSpace: "nowrap",
      }}
      title={`TrollGuard: ${cfg.label} (${score}/100)`}
    >
      <span>{cfg.emoji}</span>
      <span>{score}</span>
      {showLabel && <span>{cfg.label}</span>}
    </span>
  );
}

// ─── Score bar ────────────────────────────────────────────────────────────────

interface ScoreBarProps {
  score: number;
  label?: string;
  showValue?: boolean;
}

export function ScoreBar({ score, label, showValue = true }: ScoreBarProps) {
  const color =
    score < 25
      ? "#00ba7c"
      : score < 50
      ? "#f9c200"
      : score < 70
      ? "#ff8c00"
      : "#f4212e";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      {label && (
        <span
          style={{
            minWidth: 110,
            fontSize: 11,
            color: "#71767b",
            fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          }}
        >
          {label}
        </span>
      )}
      <div
        style={{
          flex: 1,
          height: 5,
          background: "#2f3336",
          borderRadius: 3,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${score}%`,
            height: "100%",
            background: color,
            borderRadius: 3,
            transition: "width 0.5s ease",
          }}
        />
      </div>
      {showValue && (
        <span
          style={{
            minWidth: 28,
            textAlign: "right",
            fontSize: 11,
            fontWeight: 700,
            color,
            fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
          }}
        >
          {score}
        </span>
      )}
    </div>
  );
}

// ─── Mini result card ─────────────────────────────────────────────────────────

interface ResultCardProps {
  result: AnalysisResult;
  compact?: boolean;
}

export function ResultCard({ result, compact = false }: ResultCardProps) {
  const cfg = RATING_CONFIG[result.rating];

  return (
    <div
      style={{
        background: "#15202b",
        border: `1px solid ${cfg.border}`,
        borderRadius: 10,
        padding: compact ? "10px 12px" : "14px 16px",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        color: "#e7e9ea",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 8,
        }}
      >
        <span style={{ fontWeight: 700, fontSize: 14 }}>
          @{result.username}
        </span>
        <TrollBadge score={result.trollScore} rating={result.rating} showLabel />
      </div>

      {!compact && (
        <>
          <div style={{ marginBottom: 8 }}>
            {result.subScores.map((sub) => (
              <div key={sub.label} style={{ marginBottom: 5 }}>
                <ScoreBar score={sub.score} label={sub.label} />
              </div>
            ))}
          </div>

          {result.topReasons.length > 0 && (
            <div
              style={{
                fontSize: 11,
                color: "#71767b",
                borderTop: "1px solid #2f3336",
                paddingTop: 8,
              }}
            >
              {result.topReasons[0]}
            </div>
          )}
        </>
      )}
    </div>
  );
}
