# 🛡 TrollGuard — Crypto FUD Blocker

A free, open-source, privacy-first browser extension that automatically detects crypto troll/FUD accounts on X.com and shows a troll probability score directly in the UI.

---

## Features

- **Real-time badge overlays** on usernames with color-coded troll scores
- **Detailed analysis popup** with sub-scores, reasons, and flagged tweets
- **One-click mute/block** actions
- **Local-first caching** — 24-hour cache in IndexedDB, near-instant on repeat visits
- **Zero API keys required** — uses X's internal GraphQL with your own session
- **Privacy-preserving** — all analysis runs in your browser
- **Configurable** — sensitivity threshold, target coins, custom keywords

---

## Quick Start

### Browser Extension (Recommended)

**Requirements:** Node.js 18+

```bash
cd extension
npm install
npm run dev
```

Then in Chrome:
1. Go to `chrome://extensions/`
2. Enable "Developer mode"
3. Click "Load unpacked" → select `extension/.plasmo/chrome-mv3-dev`

### Python CLI (for power users / batch analysis)

```bash
cd backend
pip install -r requirements.txt

# Set up scraper accounts (see setup guide below)
python analyzer.py setup-scraper

# Analyze a single account
python analyzer.py analyze @username

# Batch analyze
python analyzer.py batch @user1 @user2 @user3

# JSON output
python analyzer.py analyze @username --json-output

# Force refresh (skip cache)
python analyzer.py analyze @username --force

# Custom coins and keywords
python analyzer.py analyze @username -c "ADA,DOT,ATOM" -k "my project,my coin"
```

---

## Scraper Setup (CLI only)

The CLI uses [twscrape](https://github.com/vladkens/twscrape) to fetch tweets.

```bash
pip install twscrape

# Add accounts (use alt/burner accounts)
twscrape add_accounts accounts.txt login:password
twscrape login_all

# Or add individual accounts
twscrape add_account --username myalt --password mypass --email myalt@email.com
```

> **Note:** The browser extension uses your existing X.com session — no additional setup required.

---

## How It Works

### Scoring Algorithm

TrollGuard computes a composite **Troll Score (0–100)** from four weighted sub-scores:

| Sub-Score | Weight | What it measures |
|---|---|---|
| **Sentiment Analysis** | 35% | % of coin-related tweets that are negative/FUD |
| **Account Profile** | 25% | Account age, follower ratio, activity patterns |
| **Behavioral Patterns** | 20% | Reply rate, burst posting, engagement farming |
| **Keyword Analysis** | 20% | FUD keyword frequency with category weighting |

### Rating Tiers

| Score | Rating | Badge |
|---|---|---|
| 0–24 | Safe | 🟢 |
| 25–49 | Neutral | 🟡 |
| 50–69 | Suspicious | 🟠 |
| 70–100 | Troll | 🔴 |

### FUD Detection Categories

- **Cardano FUD** (2.5x weight) — Direct attacks on Cardano/ADA
- **Generic FUD** (1.5x weight) — General crypto FUD language
- **Competitor Shilling** (1.0x weight) — Maximalist/tribalism patterns
- **Toxicity** (1.2x weight) — Abusive language patterns

---

## Configuration

### Extension Settings

Access via the toolbar popup or `Options` page:

- **Sensitivity Threshold** — Score above which accounts are flagged (default: 65)
- **Target Coins** — Coins to monitor sentiment for (default: ADA, SOL, ETH, BTC)
- **Custom Keywords** — Additional terms that increase troll score
- **Badge Display** — Show on all accounts, replies only, or mentions only
- **Analyze on Hover** — Trigger analysis when hovering over usernames
- **Auto-Block Threshold** — Automatically open block dialog above this score (0 = disabled)

### Customizing the Lexicon

Edit `extension/src/lib/lexicon.ts` to customize the FUD keyword lists and their weights. The lexicon is designed to be easily maintainable:

```typescript
export const FUD_KEYWORDS = {
  cardano_fud: [
    "your new keyword here",
    // ...
  ],
};
```

---

## Project Structure

```
trollguard/
├── extension/                  # Plasmo browser extension
│   └── src/
│       ├── lib/
│       │   ├── types.ts        # TypeScript interfaces
│       │   ├── lexicon.ts      # FUD keyword lists
│       │   ├── scorer.ts       # Core scoring engine
│       │   ├── scraper.ts      # X.com data fetcher
│       │   ├── analyzer.ts     # Analysis orchestrator
│       │   ├── cache.ts        # IndexedDB cache
│       │   └── settings.ts     # Settings management
│       ├── content/
│       │   ├── index.tsx       # DOM injection & badge logic
│       │   └── badge.ts        # Badge/popup rendering
│       ├── background/
│       │   └── index.ts        # Service worker
│       ├── popup.tsx           # Toolbar popup UI
│       └── options.tsx         # Full settings page
│
└── backend/                    # Python CLI tool
    ├── analyzer.py             # CLI + scoring engine
    └── requirements.txt
```

---

## Building for Production

```bash
cd extension
npm run build
npm run package
```

This creates a `trollguard.zip` in `extension/build/` ready to submit to the Chrome Web Store (or install directly).

---

## Privacy & Legal

- **Local by default** — All processing happens in your browser. No data leaves your machine unless you opt into the shared cache.
- **Personal use only** — This extension is for personal use. Do not use it for mass data collection.
- **Not affiliated with X/Twitter** — This tool operates on your behalf using your own session.
- **Open source** — Audit every line of code.
- **False positives** — The tool can make mistakes. Use the "Report false positive" button to help improve accuracy.

---

## Roadmap

- [ ] Phase 3: Transformers.js in-browser NLP for better sentiment
- [ ] Phase 4: Optional shared community cache via Supabase
- [ ] Export/import troll lists
- [ ] Firefox support
- [ ] Multi-language FUD detection

---

## Contributing

PRs welcome! Priority areas:
1. Improving the FUD lexicon
2. Better sentiment scoring
3. Firefox compatibility
4. UI improvements

---

## Disclaimer

TrollGuard may produce false positives. Always verify before blocking real users. The developers are not responsible for misuse. Use responsibly and in accordance with X's Terms of Service.
