// src/lib/scraper.ts
// Scrapes X.com user data by proxying requests through the active x.com tab's
// content script, which has access to the page's cookies and session.
// The popup/background cannot make credentialed x.com requests directly.

import type { RawAccountData, RawTweetData } from "./scorer";

// ─── Message-based scraping (popup → content script → x.com) ─────────────

export async function scrapeAccount(
  username: string
): Promise<RawAccountData | null> {
  const cleanUsername = username.replace(/^@/, "").trim();

  // Find an active x.com tab to proxy the request through
  const tabs = await chrome.tabs.query({
    url: ["https://x.com/*", "https://twitter.com/*"],
  });

  if (tabs.length === 0) {
    throw new Error(
      "No X.com tab found. Please open X.com in a tab and try again."
    );
  }

  // Prefer active tab, otherwise use first available
  const tab = tabs.find((t) => t.active) || tabs[0];
  if (!tab.id) throw new Error("Tab has no ID");

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(
        new Error(
          "Request timed out after 20s. X may be rate limiting — try again shortly."
        )
      );
    }, 20000);

    chrome.tabs.sendMessage(
      tab.id!,
      { type: "TROLLGUARD_SCRAPE", payload: { username: cleanUsername } },
      (response) => {
        clearTimeout(timeout);
        if (chrome.runtime.lastError) {
          reject(
            new Error(
              `Content script error: ${chrome.runtime.lastError.message}. Make sure X.com is open.`
            )
          );
          return;
        }
        if (!response) {
          reject(new Error("No response from content script"));
          return;
        }
        if (response.error) {
          reject(new Error(response.error));
          return;
        }
        resolve(response.data || null);
      }
    );
  });
}

// ─── Content-script-side scraper (runs on x.com, called via message) ──────
// This is imported and registered in content/index.tsx

const GRAPHQL_BASE = "https://x.com/i/api/graphql";

// Fetch current working endpoint IDs from X's own page scripts
async function getEndpointIds(): Promise<{
  userByScreenName: string;
  userTweets: string;
}> {
  // These IDs change periodically. We try to extract them from X's loaded JS,
  // otherwise fall back to known-recent values.
  try {
    const scripts = Array.from(document.querySelectorAll("script[src]")) as HTMLScriptElement[];
    for (const script of scripts.slice(-20)) {
      if (!script.src.includes("main.") && !script.src.includes("bundle")) continue;
      try {
        const res = await fetch(script.src);
        const text = await res.text();
        const ubsMatch = text.match(/queryId:"([^"]+)"[^}]*operationName:"UserByScreenName"/);
        const utMatch  = text.match(/queryId:"([^"]+)"[^}]*operationName:"UserTweets"/);
        if (ubsMatch && utMatch) {
          return {
            userByScreenName: `${ubsMatch[1]}/UserByScreenName`,
            userTweets:       `${utMatch[1]}/UserTweets`,
          };
        }
      } catch { continue; }
    }
  } catch { /* fall through */ }

  // Fallback to recently observed IDs (updated 2024)
  return {
    userByScreenName: "qW5u-DAuXpMEG0zaGVs5mA/UserByScreenName",
    userTweets:       "E3opETAmlFIXtn6Me4eHFw/UserTweets",
  };
}

function getCSRF(): string {
  const match = document.cookie.match(/ct0=([^;]+)/);
  return match ? match[1] : "";
}

const BEARER =
  "AAAAAAAAAAAAAAAAAAAAANRILgAAAAAAnNwIzUejRCOuH5E6I8xnZz4puTs%3D1Zv7ttfk8LF81IUq16cHjhLTvJu4FA33AGWWjCpTnA";

async function xFetch(endpoint: string, variables: object, features: object): Promise<any> {
  const csrf = getCSRF();
  const params = new URLSearchParams({
    variables: JSON.stringify(variables),
    features:  JSON.stringify(features),
  });

  const headers: Record<string, string> = {
    "authorization":             `Bearer ${BEARER}`,
    "x-twitter-active-user":     "yes",
    "x-twitter-client-language": "en",
    "content-type":              "application/json",
  };
  if (csrf) {
    headers["x-csrf-token"]         = csrf;
    headers["x-twitter-auth-type"]  = "OAuth2Session";
  }

  const res = await fetch(`${GRAPHQL_BASE}/${endpoint}?${params}`, {
    credentials: "include",
    headers,
  });

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from X API`);
  }
  return res.json();
}

const USER_FEATURES = {
  hidden_profile_likes_enabled:                                    true,
  hidden_profile_subscriptions_enabled:                            true,
  responsive_web_graphql_exclude_directive_enabled:                true,
  verified_phone_label_enabled:                                    false,
  subscriptions_verification_info_is_identity_verified_enabled:    true,
  subscriptions_verification_info_verified_since_enabled:          true,
  highlights_tweets_tab_ui_enabled:                                true,
  responsive_web_twitter_article_notes_tab_enabled:                false,
  creator_subscriptions_tweet_preview_api_enabled:                 true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled:              true,
};

const TWEET_FEATURES = {
  rweb_tipjar_consumption_enabled:                                 true,
  responsive_web_graphql_exclude_directive_enabled:                true,
  verified_phone_label_enabled:                                    false,
  creator_subscriptions_tweet_preview_api_enabled:                 true,
  responsive_web_graphql_timeline_navigation_enabled:              true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  communities_web_enable_tweet_community_results_fetch:            true,
  c9s_tweet_anatomy_moderator_badge_enabled:                       true,
  articles_preview_enabled:                                        true,
  responsive_web_edit_tweet_api_enabled:                           true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled:      true,
  view_counts_everywhere_api_enabled:                              true,
  longform_notetweets_consumption_enabled:                         true,
  responsive_web_twitter_article_tweet_consumption_enabled:        true,
  tweet_awards_web_tipping_enabled:                                false,
  creator_subscriptions_quote_tweet_preview_enabled:               false,
  freedom_of_speech_not_reach_fetch_enabled:                       true,
  standardized_nudges_misinfo:                                     true,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  rweb_video_timestamps_enabled:                                   true,
  longform_notetweets_rich_text_read_enabled:                      true,
  longform_notetweets_inline_media_enabled:                        true,
  responsive_web_enhance_cards_enabled:                            false,
};

export async function scrapeAccountInContentScript(
  username: string
): Promise<RawAccountData | null> {
  const endpoints = await getEndpointIds();

  // 1. Fetch user profile
  let userData: any;
  try {
    const json = await xFetch(
      endpoints.userByScreenName,
      { screen_name: username, withSafetyModeUserFields: true },
      USER_FEATURES
    );
    userData = json?.data?.user?.result;
  } catch (err) {
    console.warn("[TrollGuard] Profile fetch failed:", err);
    // Try DOM fallback before giving up
    return scrapeFromDOM(username);
  }

  if (!userData) return scrapeFromDOM(username);

  const legacy = userData.legacy || {};
  const userId: string = userData.rest_id || "";

  if (!userId) return scrapeFromDOM(username);

  // 2. Fetch recent tweets
  let tweets: RawTweetData[] = [];
  try {
    const json = await xFetch(
      endpoints.userTweets,
      {
        userId,
        count: 80,
        includePromotedContent: false,
        withQuickPromoteEligibilityTweetFields: false,
        withVoice: false,
        withV2Timeline: true,
      },
      TWEET_FEATURES
    );

    const instructions: any[] =
      json?.data?.user?.result?.timeline_v2?.timeline?.instructions ?? [];

    const entries =
      instructions.find((i: any) => i.type === "TimelineAddEntries")?.entries ?? [];

    for (const entry of entries) {
      const tweetResult =
        entry?.content?.itemContent?.tweet_results?.result;
      if (!tweetResult) continue;

      const tl = tweetResult.legacy ?? tweetResult.tweet?.legacy;
      if (!tl) continue;

      const text: string = tl.full_text ?? tl.text ?? "";
      if (!text) continue;

      tweets.push({
        text,
        createdAt:    tl.created_at ?? new Date().toISOString(),
        isReply:      !!tl.in_reply_to_user_id_str || text.startsWith("@"),
        likeCount:    tl.favorite_count   ?? 0,
        retweetCount: tl.retweet_count    ?? 0,
      });
    }
  } catch (err) {
    console.warn("[TrollGuard] Tweet fetch failed:", err);
    // Carry on with 0 tweets rather than failing entirely
  }

  const createdAt: string = legacy.created_at ?? new Date().toISOString();

  return {
    username,
    userId,
    displayName:    legacy.name             ?? username,
    bio:            legacy.description      ?? "",
    followersCount: legacy.followers_count  ?? 0,
    followingCount: legacy.friends_count    ?? 0,
    tweetCount:     legacy.statuses_count   ?? 0,
    createdAt,
    isVerified:     legacy.verified         ?? false,
    isBlueVerified: userData.is_blue_verified ?? false,
    tweets,
  };
}

// ─── DOM fallback (when API fails — at least get visible tweets) ───────────

function scrapeFromDOM(username: string): RawAccountData {
  const tweets: RawTweetData[] = [];

  document.querySelectorAll("article[data-testid='tweet']").forEach((el) => {
    const textEl = el.querySelector("[data-testid='tweetText']");
    if (!textEl) return;
    const text = textEl.textContent ?? "";
    tweets.push({
      text,
      createdAt:    new Date().toISOString(),
      isReply:      text.startsWith("@"),
      likeCount:    0,
      retweetCount: 0,
    });
  });

  // Follower counts from profile page links
  let followersCount = 0, followingCount = 0;
  document.querySelectorAll("a[href*='/followers'], a[href*='/following']")
    .forEach((el) => {
      const href = (el as HTMLAnchorElement).href;
      const num  = parseStatNum(el.textContent ?? "");
      if (href.includes("/followers"))  followersCount = num || followersCount;
      if (href.includes("/following"))  followingCount = num || followingCount;
    });

  return {
    username,
    userId:         "",
    displayName:    username,
    bio:            "",
    followersCount,
    followingCount,
    tweetCount:     tweets.length,
    createdAt:      new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString(),
    isVerified:     !!document.querySelector("[data-testid='verifiedBadge']"),
    isBlueVerified: false,
    tweets: tweets.slice(0, 50),
  };
}

function parseStatNum(text: string): number {
  const t = text.replace(/,/g, "").trim();
  if (t.endsWith("K")) return parseFloat(t) * 1_000;
  if (t.endsWith("M")) return parseFloat(t) * 1_000_000;
  return parseInt(t) || 0;
}

// ─── Username extraction helper (used by content/index.tsx) ───────────────

export function extractUsernameFromElement(el: Element): string | null {
  const attr = el.getAttribute("data-screen-name")
    ?? el.closest("[data-screen-name]")?.getAttribute("data-screen-name");
  if (attr) return attr;

  const link = (el.tagName === "A" ? el : el.querySelector("a[href^='/']")) as HTMLAnchorElement | null;
  if (link?.href) {
    const m = link.href.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})(?:\/|$|\?|#)/);
    const blocked = new Set(["home","explore","notifications","messages","i","settings","search","compose","bookmarks","lists"]);
    if (m && !blocked.has(m[1].toLowerCase())) return m[1];
  }

  const text = el.textContent ?? "";
  const m2 = text.match(/@([A-Za-z0-9_]{1,15})/);
  if (m2) return m2[1];

  return null;
}
