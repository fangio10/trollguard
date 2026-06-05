// src/lib/types.ts

export type TrollRating = "safe" | "neutral" | "suspicious" | "troll";

export interface SubScore {
  label: string;
  score: number; // 0-100
  weight: number;
  description: string;
}

export interface TweetSample {
  text: string;
  sentiment: "positive" | "neutral" | "negative";
  flagged: boolean;
  reason?: string;
}

export interface AnalysisResult {
  username: string;
  userId: string;
  trollScore: number; // 0-100
  confidence: number; // 0-100
  rating: TrollRating;
  subScores: SubScore[];
  topReasons: string[];
  tweetSamples: TweetSample[];
  accountMeta: {
    age: string;
    followerRatio: number;
    isVerified: boolean;
    accountAgeMonths: number;
  };
  analyzedAt: number; // unix timestamp
  cacheHit?: boolean;
}

export interface CachedEntry {
  result: AnalysisResult;
  expiresAt: number;
}

export interface Settings {
  enabled: boolean;
  sensitivityThreshold: number; // 0-100, above this = flag as troll
  targetCoins: string[];
  customKeywords: string[];
  showBadgesOn: "all" | "replies" | "mentions";
  sharedCacheEnabled: boolean;
  supabaseUrl?: string;
  supabaseKey?: string;
  autoBlockThreshold: number; // 0-100, auto-block above this. 0 = disabled
  analyzeOnHover: boolean;
  showConfidence: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  sensitivityThreshold: 65,
  targetCoins: ["ADA", "Cardano", "SOL", "Solana", "XRP", "ETH", "BTC"],
  customKeywords: [],
  showBadgesOn: "all",
  sharedCacheEnabled: false,
  autoBlockThreshold: 0,
  analyzeOnHover: true,
  showConfidence: true,
};

export interface AnalysisRequest {
  username: string;
  userId: string;
  forceRefresh?: boolean;
}

export interface AnalysisResponse {
  success: boolean;
  result?: AnalysisResult;
  error?: string;
  fromCache?: boolean;
}
