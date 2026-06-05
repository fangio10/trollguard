// src/lib/lexicon.ts
// Maintainable crypto FUD lexicon — edit freely to tune accuracy

export const FUD_KEYWORDS = {
  // Direct attacks on Cardano/ADA
  cardano_fud: [
    "cardano dead", "ada dead", "cardano scam", "ada scam",
    "hoskinson scam", "hoskinson liar", "cardano ponzi", "ada ponzi",
    "cardano vaporware", "ada vaporware", "cardano ghost chain",
    "no developers", "no dapps", "no users", "academic bs",
    "peer reviewed trash", "ouroboros garbage", "cardano slow",
    "ada dumping", "sell ada", "dump ada", "cardano rugpull",
    "charles is lying", "iohk scam", "emurgo scam",
  ],

  // Generic FUD terms
  generic_fud: [
    "rugpull", "rug pull", "exit scam", "honeypot",
    "ponzi scheme", "pyramid scheme", "vaporware",
    "dumping bags", "exit liquidity", "bag holder",
    "gonna zero", "going to zero", "to zero",
    "shitcoin", "shit coin", "garbage coin", "useless coin",
    "no utility", "no use case", "no adoption",
  ],

  // Competitor maximalism (shill patterns)
  competitor_shill: [
    "sol is better", "solana is better", "eth is better",
    "xrp army", "xrp ripple", "btc maxi", "bitcoin maxi",
    "ethereum killer killer", "sol season", "solana season",
    "ada killer", "cardano killer",
  ],

  // Toxic behavior patterns
  toxicity: [
    "cope", "stay poor", "have fun staying poor",
    "rekt", "ngmi", "never gonna make it",
    "delusional", "cope harder", "seethe",
    "idiots", "morons", "braindead",
    "cult", "cultist", "cult followers",
    "bag holder cope", "still holding bags",
  ],

  // Coordinated FUD signals
  coordinated: [
    "fud campaign", "spread the word", "tell everyone",
    "dump it all", "mass sell", "coordinated dump",
  ],
};

// Positive/neutral signal keywords
export const POSITIVE_KEYWORDS = [
  "building", "development update", "milestone", "partnership",
  "adoption", "ecosystem", "community", "defi", "smart contract",
  "hydra", "voltaire", "catalyst", "governance", "stake pool",
  "staking", "delegation", "peer-reviewed", "research",
];

// Weight multipliers for different FUD categories
export const FUD_WEIGHTS = {
  cardano_fud: 2.5,
  generic_fud: 1.5,
  competitor_shill: 1.0,
  toxicity: 1.2,
  coordinated: 2.0,
};

// Account age suspicion thresholds (in months)
export const ACCOUNT_AGE_THRESHOLDS = {
  very_new: 1,    // +30 troll score
  new: 3,         // +15 troll score
  recent: 6,      // +5 troll score
};

// Follower/following ratio thresholds
export const RATIO_THRESHOLDS = {
  bot_like: 0.05,     // following >> followers: +25 score
  suspicious: 0.2,    // +10 score
  normal: 0.5,        // no modifier
  influencer: 2.0,    // -5 score (probably real person)
};

// Reply rate thresholds (% of tweets that are replies)
export const REPLY_RATE_THRESHOLDS = {
  very_high: 0.85,    // +20 score (reply-guy bot pattern)
  high: 0.70,         // +10 score
  normal: 0.50,       // no modifier
};

// Posting frequency during market events
export const BURST_POSTING_THRESHOLD = 20; // tweets/hour = suspicious

export const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
export const FORCE_REFRESH_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
