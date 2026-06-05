// src/lib/scorer.ts
// Core troll scoring engine

import type { AnalysisResult, SubScore, TweetSample, TrollRating } from "./types";
import {
  FUD_KEYWORDS,
  FUD_WEIGHTS,
  POSITIVE_KEYWORDS,
  ACCOUNT_AGE_THRESHOLDS,
  RATIO_THRESHOLDS,
  REPLY_RATE_THRESHOLDS,
  BURST_POSTING_THRESHOLD,
} from "./lexicon";

export interface RawTweetData {
  text: string;
  createdAt: string;
  isReply: boolean;
  likeCount: number;
  retweetCount: number;
}

export interface RawAccountData {
  username: string;
  userId: string;
  displayName: string;
  bio: string;
  followersCount: number;
  followingCount: number;
  tweetCount: number;
  createdAt: string;
  isVerified: boolean;
  isBlueVerified: boolean;
  tweets: RawTweetData[];
}

// ─── Sentiment helpers ──────────────────────────────────────────────────────

function detectTweetSentiment(
  text: string,
  targetCoins: string[]
): "positive" | "neutral" | "negative" {
  const lower = text.toLowerCase();

  // Check for FUD keywords
  for (const [category, keywords] of Object.entries(FUD_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw)) return "negative";
    }
  }

  // Check for positive keywords
  for (const kw of POSITIVE_KEYWORDS) {
    if (lower.includes(kw.toLowerCase())) return "positive";
  }

  // Check coin mentions with sentiment
  const coinsMentioned = targetCoins.some(
    (coin) =>
      lower.includes(coin.toLowerCase()) ||
      lower.includes(`$${coin.toLowerCase()}`)
  );

  if (!coinsMentioned) return "neutral";

  // Simple valence check for coin-related tweets
  const negativeWords = [
    "dump", "crash", "fall", "fail", "bad", "worst", "horrible",
    "terrible", "awful", "hate", "garbage", "trash", "worthless",
    "dead", "dying", "rip", "scam", "fraud", "fake",
  ];
  const positiveWords = [
    "bull", "moon", "pump", "rise", "up", "good", "great",
    "amazing", "best", "love", "buy", "accumulate", "hodl", "hold",
    "gem", "undervalued", "opportunity",
  ];

  let negCount = 0;
  let posCount = 0;

  for (const w of negativeWords) {
    if (lower.includes(w)) negCount++;
  }
  for (const w of positiveWords) {
    if (lower.includes(w)) posCount++;
  }

  if (negCount > posCount) return "negative";
  if (posCount > negCount) return "positive";
  return "neutral";
}

function findFlagReason(text: string): string | undefined {
  const lower = text.toLowerCase();
  for (const [category, keywords] of Object.entries(FUD_KEYWORDS)) {
    for (const kw of keywords) {
      if (lower.includes(kw)) {
        const categoryLabel: Record<string, string> = {
          cardano_fud: "Direct Cardano FUD",
          generic_fud: "Generic crypto FUD",
          competitor_shill: "Competitor shilling",
          toxicity: "Toxic language",
          coordinated: "Coordinated attack pattern",
        };
        return `${categoryLabel[category]}: "${kw}"`;
      }
    }
  }
  return undefined;
}

// ─── Sub-score calculators ──────────────────────────────────────────────────

function scoreSentiment(
  tweets: RawTweetData[],
  targetCoins: string[]
): SubScore {
  if (tweets.length === 0) {
    return {
      label: "Sentiment",
      score: 20,
      weight: 0.3,
      description: "No tweets to analyze",
    };
  }

  const relevantTweets = tweets.filter((t) => {
    const lower = t.text.toLowerCase();
    return targetCoins.some(
      (coin) =>
        lower.includes(coin.toLowerCase()) ||
        lower.includes(`$${coin.toLowerCase()}`)
    );
  });

  if (relevantTweets.length === 0) {
    return {
      label: "Sentiment",
      score: 10,
      weight: 0.3,
      description: "No relevant coin mentions found",
    };
  }

  const sentiments = relevantTweets.map((t) =>
    detectTweetSentiment(t.text, targetCoins)
  );
  const negativeCount = sentiments.filter((s) => s === "negative").length;
  const negativeRatio = negativeCount / relevantTweets.length;

  // Apply FUD keyword multipliers
  let fudScore = 0;
  for (const tweet of relevantTweets) {
    const lower = tweet.text.toLowerCase();
    for (const [category, keywords] of Object.entries(FUD_KEYWORDS)) {
      for (const kw of keywords) {
        if (lower.includes(kw)) {
          fudScore += FUD_WEIGHTS[category as keyof typeof FUD_WEIGHTS] || 1;
        }
      }
    }
  }

  const baseScore = negativeRatio * 80;
  const fudBonus = Math.min(fudScore * 3, 30);
  const finalScore = Math.min(baseScore + fudBonus, 100);

  return {
    label: "Sentiment Analysis",
    score: Math.round(finalScore),
    weight: 0.35,
    description: `${Math.round(negativeRatio * 100)}% negative on target coins (${relevantTweets.length} relevant tweets)`,
  };
}

function scoreBehavior(tweets: RawTweetData[]): SubScore {
  if (tweets.length === 0) {
    return { label: "Behavior", score: 20, weight: 0.2, description: "No data" };
  }

  let score = 0;
  const reasons: string[] = [];

  // Reply rate
  const replyCount = tweets.filter((t) => t.isReply).length;
  const replyRate = replyCount / tweets.length;

  if (replyRate >= REPLY_RATE_THRESHOLDS.very_high) {
    score += 25;
    reasons.push(`Very high reply rate (${Math.round(replyRate * 100)}%)`);
  } else if (replyRate >= REPLY_RATE_THRESHOLDS.high) {
    score += 12;
    reasons.push(`High reply rate (${Math.round(replyRate * 100)}%)`);
  }

  // Burst posting detection
  const timestamps = tweets
    .map((t) => new Date(t.createdAt).getTime())
    .sort((a, b) => a - b);

  if (timestamps.length >= 2) {
    let maxBurst = 0;
    for (let i = 0; i < timestamps.length - 1; i++) {
      const windowEnd = timestamps[i] + 3600000; // 1 hour
      const inWindow = timestamps.filter(
        (t) => t >= timestamps[i] && t <= windowEnd
      ).length;
      maxBurst = Math.max(maxBurst, inWindow);
    }
    if (maxBurst >= BURST_POSTING_THRESHOLD) {
      score += 20;
      reasons.push(`Burst posting detected (${maxBurst} tweets/hour)`);
    }
  }

  return {
    label: "Behavioral Patterns",
    score: Math.min(Math.round(score), 100),
    weight: 0.2,
    description: reasons.length > 0 ? reasons.join("; ") : "Normal posting behavior",
  };
}

function scoreAccount(account: RawAccountData): SubScore {
  let score = 0;
  const reasons: string[] = [];

  // Account age
  const createdDate = new Date(account.createdAt);
  const ageMs = Date.now() - createdDate.getTime();
  const ageMonths = ageMs / (1000 * 60 * 60 * 24 * 30);

  if (ageMonths < ACCOUNT_AGE_THRESHOLDS.very_new) {
    score += 30;
    reasons.push("Account created very recently (<1 month)");
  } else if (ageMonths < ACCOUNT_AGE_THRESHOLDS.new) {
    score += 15;
    reasons.push(`New account (${Math.round(ageMonths)} months old)`);
  } else if (ageMonths < ACCOUNT_AGE_THRESHOLDS.recent) {
    score += 5;
    reasons.push(`Relatively recent account (${Math.round(ageMonths)} months)`);
  }

  // Follower ratio
  const ratio =
    account.followersCount > 0
      ? account.followersCount / Math.max(account.followingCount, 1)
      : 0;

  if (ratio < RATIO_THRESHOLDS.bot_like && account.followingCount > 100) {
    score += 25;
    reasons.push(
      `Suspicious follow ratio (${account.followersCount} followers, ${account.followingCount} following)`
    );
  } else if (ratio < RATIO_THRESHOLDS.suspicious) {
    score += 10;
    reasons.push(`Low follower ratio`);
  }

  // Very few followers but posting aggressively
  if (account.followersCount < 50 && account.tweetCount > 1000) {
    score += 15;
    reasons.push(
      `High activity, low reach (${account.tweetCount} tweets, ${account.followersCount} followers)`
    );
  }

  // Verified accounts get a slight reduction
  if (account.isVerified || account.isBlueVerified) {
    score = Math.max(0, score - 10);
  }

  return {
    label: "Account Profile",
    score: Math.min(Math.round(score), 100),
    weight: 0.25,
    description: reasons.length > 0 ? reasons.join("; ") : "Account appears legitimate",
  };
}

function scoreKeywords(
  tweets: RawTweetData[],
  customKeywords: string[]
): SubScore {
  if (tweets.length === 0) {
    return { label: "Keywords", score: 0, weight: 0.2, description: "No tweets" };
  }

  let totalHits = 0;
  let score = 0;

  for (const tweet of tweets) {
    const lower = tweet.text.toLowerCase();
    for (const [category, keywords] of Object.entries(FUD_KEYWORDS)) {
      for (const kw of keywords) {
        if (lower.includes(kw)) {
          totalHits++;
          score += FUD_WEIGHTS[category as keyof typeof FUD_WEIGHTS] || 1;
        }
      }
    }
    // Custom keywords (user-defined)
    for (const kw of customKeywords) {
      if (lower.includes(kw.toLowerCase())) {
        totalHits++;
        score += 2;
      }
    }
  }

  const normalizedScore = Math.min((score / tweets.length) * 20, 100);

  return {
    label: "Keyword Analysis",
    score: Math.round(normalizedScore),
    weight: 0.2,
    description:
      totalHits > 0
        ? `${totalHits} FUD keyword matches across ${tweets.length} tweets`
        : "No FUD keywords detected",
  };
}

// ─── Main scoring function ───────────────────────────────────────────────────

export function computeTrollScore(
  account: RawAccountData,
  targetCoins: string[],
  customKeywords: string[]
): AnalysisResult {
  const subScores: SubScore[] = [
    scoreSentiment(account.tweets, targetCoins),
    scoreBehavior(account.tweets),
    scoreAccount(account),
    scoreKeywords(account.tweets, customKeywords),
  ];

  // Weighted composite score
  const totalWeight = subScores.reduce((sum, s) => sum + s.weight, 0);
  const weightedSum = subScores.reduce((sum, s) => sum + s.score * s.weight, 0);
  const trollScore = Math.round(weightedSum / totalWeight);

  // Confidence: based on tweet count and data quality
  const tweetCount = account.tweets.length;
  const confidence = Math.min(
    Math.round(
      20 + // base confidence
      (tweetCount >= 50 ? 40 : (tweetCount / 50) * 40) + // tweet data
      (tweetCount >= 10 ? 20 : 0) + // enough data
      (account.followersCount > 0 ? 10 : 0) + // has account info
      (account.createdAt ? 10 : 0) // has age info
    ),
    99
  );

  // Rating classification
  let rating: TrollRating;
  if (trollScore < 25) rating = "safe";
  else if (trollScore < 50) rating = "neutral";
  else if (trollScore < 70) rating = "suspicious";
  else rating = "troll";

  // Top reasons (from highest-scoring sub-scores)
  const topReasons: string[] = [];
  const sortedSubs = [...subScores].sort((a, b) => b.score - a.score);
  for (const sub of sortedSubs) {
    if (sub.score >= 30 && sub.description !== "No tweets to analyze") {
      topReasons.push(sub.description);
    }
    if (topReasons.length >= 3) break;
  }
  if (topReasons.length === 0) {
    topReasons.push("No significant troll patterns detected");
  }

  // Tweet samples (flagged ones first, then a mix)
  const tweetSamples: TweetSample[] = account.tweets
    .slice(0, 20)
    .map((t) => {
      const sentiment = detectTweetSentiment(t.text, targetCoins);
      const reason = findFlagReason(t.text);
      return {
        text: t.text.slice(0, 200),
        sentiment,
        flagged: sentiment === "negative" || !!reason,
        reason,
      };
    })
    .sort((a, b) => (b.flagged ? 1 : 0) - (a.flagged ? 1 : 0))
    .slice(0, 8);

  // Account metadata
  const createdDate = new Date(account.createdAt);
  const ageMs = Date.now() - createdDate.getTime();
  const ageMonths = Math.round(ageMs / (1000 * 60 * 60 * 24 * 30));
  const followerRatio =
    account.followersCount > 0
      ? account.followersCount / Math.max(account.followingCount, 1)
      : 0;

  return {
    username: account.username,
    userId: account.userId,
    trollScore,
    confidence,
    rating,
    subScores,
    topReasons,
    tweetSamples,
    accountMeta: {
      age:
        ageMonths < 12
          ? `${ageMonths} months`
          : `${Math.round(ageMonths / 12)} years`,
      followerRatio: Math.round(followerRatio * 100) / 100,
      isVerified: account.isVerified || account.isBlueVerified,
      accountAgeMonths: ageMonths,
    },
    analyzedAt: Date.now(),
  };
}
