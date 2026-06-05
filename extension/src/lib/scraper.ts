// src/lib/scraper.ts
// Scrapes user data from X.com DOM/API responses — no official API needed.
// Uses X's internal GraphQL endpoints as observed via network inspection.

import type { RawAccountData, RawTweetData } from "./scorer";

const BASE_URL = "https://x.com";

// ─── GraphQL endpoint constants (X internal, subject to change) ───────────

const GRAPHQL_BASE = "https://x.com/i/api/graphql";

// These are the endpoint IDs X uses internally — may need updating
// if X changes their routing.
const ENDPOINTS = {
  userByScreenName: "G3KGOASz96M-Ob0itgA3zA/UserByScreenName",
  userTweets: "V7H0Dia-epta7cn3RO3gJA/UserTweets",
};

const DEFAULT_FEATURES = JSON.stringify({
  rweb_lists_timeline_redesign_enabled: true,
  responsive_web_graphql_exclude_directive_enabled: true,
  verified_phone_label_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  tweetypie_unmention_optimization_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  view_counts_everywhere_api_enabled: true,
  longform_notetweets_consumption_enabled: true,
  tweet_awards_web_tipping_enabled: false,
  freedom_of_speech_not_reach_fetch_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: false,
  longform_notetweets_rich_text_read_enabled: true,
  longform_notetweets_inline_media_enabled: false,
  responsive_web_enhance_cards_enabled: false,
});

// ─── Auth token extraction ────────────────────────────────────────────────

function getGuestToken(): string | null {
  const cookies = document.cookie.split(";");
  for (const cookie of cookies) {
    const [key, value] = cookie.trim().split("=");
    if (key === "gt") return value;
  }
  return null;
}

function getCSRFToken(): string | null {
  const cookies = document.cookie.split(";");
  for (const cookie of cookies) {
    const [key, value] = cookie.trim().split("=");
    if (key.trim() === "ct0") return value;
  }
  return null;
}

function getAuthToken(): string | null {
  // X stores the bearer token in localStorage under multiple keys
  const keys = [
    "auth_token",
    "twid",
  ];
  for (const key of keys) {
    const val = localStorage.getItem(key);
    if (val) return val;
  }
  return null;
}

// The public bearer token X uses for guest requests (stable, well-known)
const PUBLIC_BEARER =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

// ─── Fetch helpers ────────────────────────────────────────────────────────

async function xFetch(url: string, params: URLSearchParams): Promise<Response> {
  const csrfToken = getCSRFToken();
  const headers: HeadersInit = {
    authorization: `Bearer ${PUBLIC_BEARER}`,
    "content-type": "application/json",
    "x-twitter-active-user": "yes",
    "x-twitter-client-language": "en",
  };

  if (csrfToken) {
    headers["x-csrf-token"] = csrfToken;
    headers["x-twitter-auth-type"] = "OAuth2Session";
  }

  const guestToken = getGuestToken();
  if (guestToken) {
    headers["x-guest-token"] = guestToken;
  }

  const fullUrl = `${GRAPHQL_BASE}/${url}?${params.toString()}`;
  return fetch(fullUrl, {
    method: "GET",
    headers,
    credentials: "include",
  });
}

// ─── User profile fetcher ─────────────────────────────────────────────────

export async function fetchUserProfile(username: string): Promise<{
  userId: string;
  displayName: string;
  bio: string;
  followersCount: number;
  followingCount: number;
  tweetCount: number;
  createdAt: string;
  isVerified: boolean;
  isBlueVerified: boolean;
} | null> {
  try {
    const variables = JSON.stringify({
      screen_name: username,
      withSafetyModeUserFields: true,
    });

    const params = new URLSearchParams({
      variables,
      features: DEFAULT_FEATURES,
    });

    const response = await xFetch(ENDPOINTS.userByScreenName, params);
    if (!response.ok) {
      console.warn(`[TrollGuard] Profile fetch failed: ${response.status}`);
      return null;
    }

    const data = await response.json();
    const user = data?.data?.user?.result?.legacy;
    const userResult = data?.data?.user?.result;

    if (!user) return null;

    return {
      userId: userResult?.rest_id || "",
      displayName: user.name || username,
      bio: user.description || "",
      followersCount: user.followers_count || 0,
      followingCount: user.friends_count || 0,
      tweetCount: user.statuses_count || 0,
      createdAt: user.created_at || new Date().toISOString(),
      isVerified: user.verified || false,
      isBlueVerified: userResult?.is_blue_verified || false,
    };
  } catch (err) {
    console.warn("[TrollGuard] Profile fetch error:", err);
    return null;
  }
}

// ─── Tweet fetcher ────────────────────────────────────────────────────────

export async function fetchUserTweets(
  userId: string,
  count: number = 50
): Promise<RawTweetData[]> {
  try {
    const variables = JSON.stringify({
      userId,
      count,
      includePromotedContent: false,
      withQuickPromoteEligibilityTweetFields: false,
      withVoice: false,
      withV2Timeline: true,
    });

    const params = new URLSearchParams({
      variables,
      features: DEFAULT_FEATURES,
    });

    const response = await xFetch(ENDPOINTS.userTweets, params);
    if (!response.ok) {
      console.warn(`[TrollGuard] Tweets fetch failed: ${response.status}`);
      return [];
    }

    const data = await response.json();
    const entries =
      data?.data?.user?.result?.timeline_v2?.timeline?.instructions?.find(
        (i: any) => i.type === "TimelineAddEntries"
      )?.entries || [];

    const tweets: RawTweetData[] = [];

    for (const entry of entries) {
      const content = entry?.content?.itemContent?.tweet_results?.result;
      if (!content) continue;

      const legacy = content?.legacy || content?.tweet?.legacy;
      if (!legacy) continue;

      tweets.push({
        text: legacy.full_text || legacy.text || "",
        createdAt: legacy.created_at || new Date().toISOString(),
        isReply:
          !!legacy.in_reply_to_user_id_str || legacy.full_text?.startsWith("@"),
        likeCount: legacy.favorite_count || 0,
        retweetCount: legacy.retweet_count || 0,
      });
    }

    return tweets;
  } catch (err) {
    console.warn("[TrollGuard] Tweets fetch error:", err);
    return [];
  }
}

// ─── Main scrape function ─────────────────────────────────────────────────

export async function scrapeAccount(
  username: string
): Promise<RawAccountData | null> {
  const cleanUsername = username.replace(/^@/, "").trim();

  // First: try to get user ID from DOM if we're on their profile
  let userId = extractUserIdFromDOM();

  const profileData = await fetchUserProfile(cleanUsername);
  if (!profileData) {
    // Fallback: try DOM scraping
    return scrapeAccountFromDOM(cleanUsername);
  }

  if (!userId) {
    userId = profileData.userId;
  }

  if (!userId) {
    console.warn("[TrollGuard] Could not determine user ID");
    return null;
  }

  const tweets = await fetchUserTweets(userId, 75);

  return {
    username: cleanUsername,
    userId,
    displayName: profileData.displayName,
    bio: profileData.bio,
    followersCount: profileData.followersCount,
    followingCount: profileData.followingCount,
    tweetCount: profileData.tweetCount,
    createdAt: profileData.createdAt,
    isVerified: profileData.isVerified,
    isBlueVerified: profileData.isBlueVerified,
    tweets,
  };
}

// ─── DOM fallback scraper ─────────────────────────────────────────────────

function extractUserIdFromDOM(): string | null {
  // X sometimes embeds the user ID in data attributes
  const userEl = document.querySelector('[data-user-id]');
  if (userEl) return userEl.getAttribute('data-user-id');

  // Try meta tags
  const metaUserId = document.querySelector('meta[property="al:ios:url"]');
  if (metaUserId) {
    const content = metaUserId.getAttribute('content') || '';
    const match = content.match(/user_id=(\d+)/);
    if (match) return match[1];
  }

  return null;
}

function scrapeAccountFromDOM(username: string): RawAccountData {
  // Fallback: construct a basic account from visible DOM data
  // Used when API requests fail (rate limited, etc.)
  const tweets: RawTweetData[] = [];

  // Scrape visible tweets from the timeline
  const tweetEls = document.querySelectorAll(
    '[data-testid="tweet"], article[role="article"]'
  );

  for (const tweetEl of tweetEls) {
    const textEl = tweetEl.querySelector('[data-testid="tweetText"]');
    if (!textEl) continue;

    const text = textEl.textContent || "";
    const isReply =
      !!tweetEl.querySelector('[data-testid="reply"]') ||
      text.startsWith("@");

    tweets.push({
      text,
      createdAt: new Date().toISOString(),
      isReply,
      likeCount: 0,
      retweetCount: 0,
    });
  }

  // Extract follower count from DOM
  const statsEls = document.querySelectorAll('[href*="followers"], [href*="following"]');
  let followersCount = 0;
  let followingCount = 0;

  for (const el of statsEls) {
    const href = (el as HTMLAnchorElement).href || '';
    const text = el.textContent || '';
    const num = parseStatNumber(text);

    if (href.includes('followers') && num > 0) followersCount = num;
    if (href.includes('following') && num > 0) followingCount = num;
  }

  return {
    username,
    userId: "",
    displayName: username,
    bio: "",
    followersCount,
    followingCount,
    tweetCount: tweets.length,
    createdAt: new Date(
      Date.now() - 365 * 24 * 60 * 60 * 1000
    ).toISOString(), // default 1 year
    isVerified: !!document.querySelector('[data-testid="verifiedBadge"]'),
    isBlueVerified: false,
    tweets: tweets.slice(0, 50),
  };
}

function parseStatNumber(text: string): number {
  const clean = text.replace(/,/g, "").trim();
  if (clean.endsWith("K")) return parseFloat(clean) * 1000;
  if (clean.endsWith("M")) return parseFloat(clean) * 1000000;
  return parseInt(clean) || 0;
}

// ─── Username extraction from DOM elements ─────────────────────────────────

export function extractUsernameFromElement(el: Element): string | null {
  // Try direct username attribute first
  const userAttr = el.getAttribute("data-screen-name") ||
    el.closest("[data-screen-name]")?.getAttribute("data-screen-name");
  if (userAttr) return userAttr;

  // Try href patterns like /username
  const link = el.tagName === "A" ? el as HTMLAnchorElement :
    el.querySelector("a[href^='/']") as HTMLAnchorElement | null;

  if (link?.href) {
    const match = link.href.match(/x\.com\/([^/?#]+)(?:\/|$)/);
    if (match && !["home", "explore", "notifications", "messages", "i"].includes(match[1])) {
      return match[1];
    }
  }

  // Try text patterns like @username
  const text = el.textContent || "";
  const atMatch = text.match(/@([a-zA-Z0-9_]{1,15})/);
  if (atMatch) return atMatch[1];

  return null;
}
