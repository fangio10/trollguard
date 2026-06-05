// src/content/badge.ts
// Renders TrollGuard badges next to usernames in X.com DOM

import type { AnalysisResult, Settings, TrollRating } from "~lib/types";

const BADGE_CLASS = "trollguard-badge";
const BADGE_CONTAINER_CLASS = "trollguard-container";
const POPUP_CLASS = "trollguard-popup";

// ─── Styles (injected once) ───────────────────────────────────────────────

let stylesInjected = false;

function injectStyles() {
  if (stylesInjected) return;
  stylesInjected = true;

  const style = document.createElement("style");
  style.textContent = `
    /* TrollGuard Badge Styles */
    .${BADGE_CONTAINER_CLASS} {
      display: inline-flex;
      align-items: center;
      margin-left: 4px;
      position: relative;
      vertical-align: middle;
    }

    .${BADGE_CLASS} {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 1px 6px;
      border-radius: 10px;
      font-size: 11px;
      font-weight: 600;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      cursor: pointer;
      transition: opacity 0.15s, transform 0.1s;
      user-select: none;
      border: 1px solid transparent;
      line-height: 1.4;
    }

    .${BADGE_CLASS}:hover {
      opacity: 0.85;
      transform: scale(1.05);
    }

    .trollguard-loading {
      background: rgba(100,100,100,0.15);
      color: #666;
      border-color: rgba(100,100,100,0.2);
      animation: trollguard-pulse 1.2s ease-in-out infinite;
    }

    .trollguard-safe {
      background: rgba(0,186,124,0.12);
      color: #00ba7c;
      border-color: rgba(0,186,124,0.25);
    }

    .trollguard-neutral {
      background: rgba(249,194,0,0.12);
      color: #b8860b;
      border-color: rgba(249,194,0,0.25);
    }

    .trollguard-suspicious {
      background: rgba(255,140,0,0.12);
      color: #e07000;
      border-color: rgba(255,140,0,0.25);
    }

    .trollguard-troll {
      background: rgba(244,33,46,0.12);
      color: #f4212e;
      border-color: rgba(244,33,46,0.3);
      animation: trollguard-alert 2s ease-in-out infinite;
    }

    @keyframes trollguard-pulse {
      0%, 100% { opacity: 0.5; }
      50% { opacity: 1; }
    }

    @keyframes trollguard-alert {
      0%, 100% { border-color: rgba(244,33,46,0.3); }
      50% { border-color: rgba(244,33,46,0.7); }
    }

    /* Popup */
    .${POPUP_CLASS} {
      position: fixed;
      z-index: 99999;
      background: #15202b;
      color: #e7e9ea;
      border: 1px solid #2f3336;
      border-radius: 12px;
      padding: 16px;
      width: 300px;
      box-shadow: 0 8px 32px rgba(0,0,0,0.5);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 13px;
      line-height: 1.5;
      pointer-events: all;
    }

    .trollguard-popup-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
    }

    .trollguard-popup-title {
      font-size: 15px;
      font-weight: 700;
      color: #e7e9ea;
    }

    .trollguard-popup-username {
      color: #71767b;
      font-size: 13px;
    }

    .trollguard-score-ring {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 12px;
      background: rgba(255,255,255,0.05);
      border-radius: 8px;
      margin-bottom: 12px;
    }

    .trollguard-score-number {
      font-size: 32px;
      font-weight: 800;
      line-height: 1;
      min-width: 52px;
    }

    .trollguard-score-label {
      font-size: 11px;
      color: #71767b;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .trollguard-score-safe { color: #00ba7c; }
    .trollguard-score-neutral { color: #f9c200; }
    .trollguard-score-suspicious { color: #ff8c00; }
    .trollguard-score-troll { color: #f4212e; }

    .trollguard-confidence {
      font-size: 12px;
      color: #71767b;
    }

    .trollguard-reasons {
      margin: 10px 0;
    }

    .trollguard-reason {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      padding: 4px 0;
      border-bottom: 1px solid #2f3336;
      font-size: 12px;
      color: #c4c7ca;
    }

    .trollguard-reason:last-child {
      border-bottom: none;
    }

    .trollguard-reason-icon {
      margin-top: 2px;
      flex-shrink: 0;
    }

    .trollguard-sub-scores {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 10px 0;
    }

    .trollguard-sub-score {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .trollguard-sub-label {
      font-size: 11px;
      color: #71767b;
      min-width: 110px;
    }

    .trollguard-sub-bar-bg {
      flex: 1;
      height: 4px;
      background: #2f3336;
      border-radius: 2px;
      overflow: hidden;
    }

    .trollguard-sub-bar-fill {
      height: 100%;
      border-radius: 2px;
      transition: width 0.4s ease;
    }

    .trollguard-sub-value {
      font-size: 11px;
      font-weight: 600;
      min-width: 28px;
      text-align: right;
    }

    .trollguard-actions {
      display: flex;
      gap: 8px;
      margin-top: 14px;
    }

    .trollguard-btn {
      flex: 1;
      padding: 7px 0;
      border-radius: 20px;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
      border: none;
      transition: opacity 0.15s, transform 0.1s;
    }

    .trollguard-btn:hover {
      opacity: 0.85;
      transform: scale(0.98);
    }

    .trollguard-btn-mute {
      background: #2f3336;
      color: #e7e9ea;
    }

    .trollguard-btn-block {
      background: #f4212e;
      color: white;
    }

    .trollguard-btn-refresh {
      flex: 0;
      padding: 7px 12px;
      background: #1d9bf0;
      color: white;
    }

    .trollguard-footer {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 10px;
      padding-top: 8px;
      border-top: 1px solid #2f3336;
      font-size: 11px;
      color: #71767b;
    }

    .trollguard-tweet-samples {
      margin-top: 10px;
    }

    .trollguard-tweet-sample {
      padding: 6px 8px;
      background: rgba(255,255,255,0.04);
      border-radius: 6px;
      margin-bottom: 4px;
      font-size: 11px;
      color: #c4c7ca;
      border-left: 3px solid transparent;
    }

    .trollguard-tweet-sample.flagged {
      border-left-color: #f4212e;
    }

    .trollguard-close {
      position: absolute;
      top: 10px;
      right: 10px;
      background: none;
      border: none;
      color: #71767b;
      cursor: pointer;
      font-size: 16px;
      padding: 2px 6px;
      border-radius: 4px;
    }

    .trollguard-close:hover {
      background: rgba(255,255,255,0.1);
    }

    .trollguard-meta {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      margin: 8px 0;
    }

    .trollguard-meta-item {
      font-size: 11px;
      color: #71767b;
    }

    .trollguard-meta-value {
      color: #e7e9ea;
      font-weight: 600;
    }
  `;

  document.head.appendChild(style);
}

// ─── Score color helpers ───────────────────────────────────────────────────

function getRatingColor(rating: TrollRating): string {
  const colors: Record<TrollRating, string> = {
    safe: "#00ba7c",
    neutral: "#f9c200",
    suspicious: "#ff8c00",
    troll: "#f4212e",
  };
  return colors[rating];
}

function getSubScoreColor(score: number): string {
  if (score < 25) return "#00ba7c";
  if (score < 50) return "#f9c200";
  if (score < 70) return "#ff8c00";
  return "#f4212e";
}

function getRatingEmoji(rating: TrollRating): string {
  const emojis: Record<TrollRating, string> = {
    safe: "✓",
    neutral: "~",
    suspicious: "⚠",
    troll: "🚫",
  };
  return emojis[rating];
}

function getRatingLabel(rating: TrollRating): string {
  const labels: Record<TrollRating, string> = {
    safe: "SAFE",
    neutral: "NEUTRAL",
    suspicious: "SUSPICIOUS",
    troll: "TROLL",
  };
  return labels[rating];
}

// ─── Badge rendering ──────────────────────────────────────────────────────

export function renderBadge(
  anchor: Element,
  result: AnalysisResult,
  settings: Settings,
  isLoading = false
) {
  injectStyles();

  // Remove existing badge for this anchor
  removeBadge(anchor);

  const container = document.createElement("span");
  container.className = BADGE_CONTAINER_CLASS;
  container.setAttribute("data-trollguard-username", result.username);

  const badge = document.createElement("span");
  badge.className = `${BADGE_CLASS} ${isLoading ? "trollguard-loading" : `trollguard-${result.rating}`}`;

  if (isLoading) {
    badge.textContent = "⟳";
  } else {
    const emoji = getRatingEmoji(result.rating);
    const score = result.trollScore;
    badge.innerHTML = `<span>${emoji}</span><span>${score}</span>`;

    if (result.rating !== "safe" && result.rating !== "neutral") {
      badge.title = result.topReasons[0] || "Potential troll detected";
    }

    badge.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      showPopup(badge, result, settings);
    });
  }

  container.appendChild(badge);

  // Insert after the anchor element
  const parent = anchor.parentElement;
  if (parent) {
    parent.insertBefore(container, anchor.nextSibling);
  }
}

export function updateBadge(
  anchor: Element,
  result: AnalysisResult,
  settings: Settings
) {
  // Find existing badge container for this element
  const parent = anchor.parentElement;
  if (!parent) return;

  const existing = parent.querySelector(
    `[data-trollguard-username="${result.username}"]`
  );
  if (existing) {
    // Update in place
    const badge = existing.querySelector(`.${BADGE_CLASS}`);
    if (badge) {
      badge.className = `${BADGE_CLASS} trollguard-${result.rating}`;
      const emoji = getRatingEmoji(result.rating);
      badge.innerHTML = `<span>${emoji}</span><span>${result.trollScore}</span>`;

      badge.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        showPopup(badge as HTMLElement, result, settings);
      });
    }
  } else {
    renderBadge(anchor, result, settings);
  }
}

export function removeBadge(anchor: Element) {
  const parent = anchor.parentElement;
  if (!parent) return;
  const containers = parent.querySelectorAll(`.${BADGE_CONTAINER_CLASS}`);
  containers.forEach((c) => c.remove());
}

// ─── Popup ────────────────────────────────────────────────────────────────

let currentPopup: HTMLElement | null = null;

function closeCurrentPopup() {
  if (currentPopup) {
    currentPopup.remove();
    currentPopup = null;
  }
}

function showPopup(
  anchor: Element,
  result: AnalysisResult,
  settings: Settings
) {
  closeCurrentPopup();

  const popup = document.createElement("div");
  popup.className = POPUP_CLASS;

  const color = getRatingColor(result.rating);
  const ratingLabel = getRatingLabel(result.rating);
  const analyzedDate = new Date(result.analyzedAt).toLocaleDateString();

  // Determine which samples are flagged
  const flaggedSamples = result.tweetSamples.filter((t) => t.flagged).slice(0, 3);

  popup.innerHTML = `
    <button class="trollguard-close" id="tg-close">✕</button>

    <div class="trollguard-popup-header">
      <div>
        <div class="trollguard-popup-title">TrollGuard Analysis</div>
        <div class="trollguard-popup-username">@${result.username}</div>
      </div>
    </div>

    <div class="trollguard-score-ring">
      <div class="trollguard-score-number trollguard-score-${result.rating}"
           style="color: ${color}">
        ${result.trollScore}
      </div>
      <div>
        <div style="font-weight: 700; color: ${color}; font-size: 14px;">
          ${ratingLabel}
        </div>
        <div class="trollguard-confidence">
          ${settings.showConfidence ? `${result.confidence}% confidence` : ''}
          ${result.cacheHit ? ' · cached' : ''}
        </div>
        <div class="trollguard-score-label">Troll Score / 100</div>
      </div>
    </div>

    <div class="trollguard-meta">
      <div class="trollguard-meta-item">
        Account age: <span class="trollguard-meta-value">${result.accountMeta.age}</span>
      </div>
      <div class="trollguard-meta-item">
        Follower ratio: <span class="trollguard-meta-value">${result.accountMeta.followerRatio}</span>
      </div>
      ${result.accountMeta.isVerified ? '<div class="trollguard-meta-item"><span class="trollguard-meta-value">✓ Verified</span></div>' : ''}
    </div>

    <div class="trollguard-reasons">
      ${result.topReasons
        .slice(0, 3)
        .map(
          (reason) => `
        <div class="trollguard-reason">
          <span class="trollguard-reason-icon">⚑</span>
          <span>${reason}</span>
        </div>`
        )
        .join("")}
    </div>

    <div class="trollguard-sub-scores">
      ${result.subScores
        .map(
          (sub) => `
        <div class="trollguard-sub-score">
          <span class="trollguard-sub-label">${sub.label}</span>
          <div class="trollguard-sub-bar-bg">
            <div class="trollguard-sub-bar-fill"
                 style="width: ${sub.score}%; background: ${getSubScoreColor(sub.score)}">
            </div>
          </div>
          <span class="trollguard-sub-value" style="color: ${getSubScoreColor(sub.score)}">
            ${sub.score}
          </span>
        </div>`
        )
        .join("")}
    </div>

    ${
      flaggedSamples.length > 0
        ? `
      <details style="margin-top: 8px;">
        <summary style="cursor: pointer; font-size: 12px; color: #71767b; padding: 4px 0;">
          ${flaggedSamples.length} flagged tweet${flaggedSamples.length > 1 ? "s" : ""}
        </summary>
        <div class="trollguard-tweet-samples">
          ${flaggedSamples
            .map(
              (t) => `
            <div class="trollguard-tweet-sample flagged">
              ${t.reason ? `<div style="font-size: 10px; color: #f4212e; margin-bottom: 2px;">${t.reason}</div>` : ""}
              ${t.text.slice(0, 120)}${t.text.length > 120 ? "…" : ""}
            </div>`
            )
            .join("")}
        </div>
      </details>`
        : ""
    }

    <div class="trollguard-actions">
      <button class="trollguard-btn trollguard-btn-mute" id="tg-mute">
        Mute
      </button>
      <button class="trollguard-btn trollguard-btn-block" id="tg-block">
        Block
      </button>
      <button class="trollguard-btn trollguard-btn-refresh" id="tg-refresh" title="Re-analyze">
        ↺
      </button>
    </div>

    <div class="trollguard-footer">
      <span>Analyzed ${analyzedDate}</span>
      <span style="color: #1d9bf0; cursor: pointer;" id="tg-report">
        Report false positive
      </span>
    </div>
  `;

  // Position popup
  const rect = anchor.getBoundingClientRect();
  const popupWidth = 300;
  const viewportWidth = window.innerWidth;

  let left = rect.left + rect.width / 2 - popupWidth / 2;
  left = Math.max(8, Math.min(left, viewportWidth - popupWidth - 8));

  let top = rect.bottom + 8;
  if (top + 400 > window.innerHeight) {
    top = rect.top - 400 - 8;
  }

  popup.style.left = `${left + window.scrollX}px`;
  popup.style.top = `${top + window.scrollY}px`;

  document.body.appendChild(popup);
  currentPopup = popup;

  // Event listeners
  popup.querySelector("#tg-close")?.addEventListener("click", closeCurrentPopup);

  popup.querySelector("#tg-mute")?.addEventListener("click", () => {
    window.open(`https://x.com/intent/mute_screen_name?screen_name=${result.username}`, '_blank');
    closeCurrentPopup();
  });

  popup.querySelector("#tg-block")?.addEventListener("click", () => {
    window.open(`https://x.com/intent/block?screen_name=${result.username}`, '_blank');
    closeCurrentPopup();
  });

  popup.querySelector("#tg-refresh")?.addEventListener("click", async () => {
    closeCurrentPopup();
    // Re-analyze with force refresh
    chrome.runtime.sendMessage({
      type: "ANALYZE_USER",
      payload: { username: result.username, forceRefresh: true },
    });
  });

  popup.querySelector("#tg-report")?.addEventListener("click", () => {
    // Open feedback form or just log for now
    console.log("[TrollGuard] False positive reported:", result.username);
    closeCurrentPopup();
  });

  // Close on outside click
  setTimeout(() => {
    document.addEventListener("click", (e) => {
      if (!popup.contains(e.target as Node)) {
        closeCurrentPopup();
      }
    }, { once: true });
  }, 100);
}
