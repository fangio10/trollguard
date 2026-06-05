#!/usr/bin/env python3
"""
TrollGuard CLI Analyzer
Standalone Python tool for analyzing X.com accounts for troll/FUD behavior.
Usage: python analyzer.py analyze @username
"""

import asyncio
import json
import sqlite3
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Optional

import click
from rich.console import Console
from rich.panel import Panel
from rich.progress import Progress, SpinnerColumn, TextColumn
from rich.table import Table
from rich.text import Text

# ─── Config ───────────────────────────────────────────────────────────────────

DB_PATH = Path.home() / ".trollguard" / "cache.db"
DB_PATH.parent.mkdir(exist_ok=True)

CACHE_TTL_HOURS = 24

console = Console()

# ─── FUD Lexicon ──────────────────────────────────────────────────────────────

FUD_KEYWORDS = {
    "cardano_fud": {
        "keywords": [
            "cardano dead", "ada dead", "cardano scam", "ada scam",
            "hoskinson scam", "cardano ponzi", "ada ponzi",
            "cardano vaporware", "ghost chain", "no developers",
            "no dapps", "academic bs", "cardano slow", "dump ada",
            "sell ada", "cardano rugpull",
        ],
        "weight": 2.5,
    },
    "generic_fud": {
        "keywords": [
            "rugpull", "exit scam", "honeypot", "ponzi scheme",
            "vaporware", "exit liquidity", "bag holder",
            "gonna zero", "going to zero", "shitcoin",
            "no utility", "no use case",
        ],
        "weight": 1.5,
    },
    "competitor_shill": {
        "keywords": [
            "sol is better", "solana is better", "eth is better",
            "ada killer", "cardano killer", "sol season",
        ],
        "weight": 1.0,
    },
    "toxicity": {
        "keywords": [
            "cope", "stay poor", "have fun staying poor",
            "rekt", "ngmi", "never gonna make it",
            "delusional", "cope harder", "cult followers",
            "bag holder cope",
        ],
        "weight": 1.2,
    },
}

POSITIVE_KEYWORDS = [
    "building", "development", "milestone", "partnership",
    "adoption", "ecosystem", "community", "governance",
    "hydra", "voltaire", "catalyst", "peer-reviewed",
]

# ─── Data models ──────────────────────────────────────────────────────────────

@dataclass
class Tweet:
    text: str
    created_at: str
    is_reply: bool
    like_count: int
    retweet_count: int


@dataclass
class AccountData:
    username: str
    user_id: str
    display_name: str
    bio: str
    followers_count: int
    following_count: int
    tweet_count: int
    created_at: str
    is_verified: bool
    tweets: list[Tweet]


@dataclass
class SubScore:
    label: str
    score: float
    weight: float
    description: str


@dataclass
class AnalysisResult:
    username: str
    troll_score: int
    confidence: int
    rating: str
    sub_scores: list[SubScore]
    top_reasons: list[str]
    account_age_months: int
    follower_ratio: float
    is_verified: bool
    flagged_tweet_count: int
    analyzed_at: float
    tweet_count_analyzed: int


# ─── Cache ────────────────────────────────────────────────────────────────────

def init_db():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("""
        CREATE TABLE IF NOT EXISTS analysis_cache (
            username TEXT PRIMARY KEY,
            result_json TEXT NOT NULL,
            analyzed_at REAL NOT NULL,
            expires_at REAL NOT NULL
        )
    """)
    conn.commit()
    return conn


def get_cached(username: str) -> Optional[dict]:
    try:
        conn = init_db()
        row = conn.execute(
            "SELECT result_json, expires_at FROM analysis_cache WHERE username = ?",
            (username.lower(),)
        ).fetchone()
        conn.close()

        if not row:
            return None
        result_json, expires_at = row
        if time.time() > expires_at:
            return None
        result = json.loads(result_json)
        result["cache_hit"] = True
        return result
    except Exception as e:
        console.print(f"[dim]Cache read error: {e}[/dim]")
        return None


def set_cached(username: str, result: dict):
    try:
        conn = init_db()
        conn.execute("""
            INSERT OR REPLACE INTO analysis_cache (username, result_json, analyzed_at, expires_at)
            VALUES (?, ?, ?, ?)
        """, (
            username.lower(),
            json.dumps(result),
            time.time(),
            time.time() + CACHE_TTL_HOURS * 3600,
        ))
        conn.commit()
        conn.close()
    except Exception as e:
        console.print(f"[dim]Cache write error: {e}[/dim]")


# ─── Scraping ─────────────────────────────────────────────────────────────────

async def scrape_account(username: str) -> Optional[AccountData]:
    """Scrape account data using twscrape."""
    try:
        import twscrape
        from twscrape import API, gather

        api = API()

        # Check if we have accounts configured
        accounts = await api.pool.get_all()
        if not accounts:
            console.print(
                "[yellow]⚠ No twscrape accounts configured. "
                "Run: python analyzer.py setup-scraper[/yellow]"
            )
            return None

        user = await api.user_by_login(username)
        if not user:
            console.print(f"[red]User @{username} not found[/red]")
            return None

        # Fetch recent tweets
        tweets_raw = await gather(api.user_tweets(user.id, limit=75))
        tweets = [
            Tweet(
                text=t.rawContent or "",
                created_at=str(t.date),
                is_reply=t.inReplyToUserId is not None,
                like_count=t.likeCount or 0,
                retweet_count=t.retweetCount or 0,
            )
            for t in tweets_raw
        ]

        return AccountData(
            username=username,
            user_id=str(user.id),
            display_name=user.displayname or username,
            bio=user.rawDescription or "",
            followers_count=user.followersCount or 0,
            following_count=user.friendsCount or 0,
            tweet_count=user.statusesCount or 0,
            created_at=str(user.created),
            is_verified=user.verified or False,
            tweets=tweets,
        )

    except ImportError:
        console.print(
            "[yellow]twscrape not installed. Install with: pip install twscrape[/yellow]"
        )
        return None
    except Exception as e:
        console.print(f"[red]Scraping error: {e}[/red]")
        return None


# ─── Scoring ──────────────────────────────────────────────────────────────────

def detect_sentiment(text: str, target_coins: list[str]) -> str:
    lower = text.lower()

    for category, data in FUD_KEYWORDS.items():
        for kw in data["keywords"]:
            if kw in lower:
                return "negative"

    for kw in POSITIVE_KEYWORDS:
        if kw in lower:
            return "positive"

    coin_mentioned = any(
        coin.lower() in lower or f"${coin.lower()}" in lower
        for coin in target_coins
    )
    if not coin_mentioned:
        return "neutral"

    neg_words = ["dump", "crash", "fail", "bad", "worst", "terrible", "dead", "scam"]
    pos_words = ["bull", "moon", "great", "amazing", "buy", "hodl", "gem"]

    neg_count = sum(1 for w in neg_words if w in lower)
    pos_count = sum(1 for w in pos_words if w in lower)

    if neg_count > pos_count:
        return "negative"
    if pos_count > neg_count:
        return "positive"
    return "neutral"


def score_sentiment(tweets: list[Tweet], target_coins: list[str]) -> SubScore:
    if not tweets:
        return SubScore("Sentiment Analysis", 20.0, 0.35, "No tweets analyzed")

    relevant = [
        t for t in tweets
        if any(
            coin.lower() in t.text.lower() or f"${coin.lower()}" in t.text.lower()
            for coin in target_coins
        )
    ]

    if not relevant:
        return SubScore("Sentiment Analysis", 10.0, 0.35, "No coin mentions found")

    sentiments = [detect_sentiment(t.text, target_coins) for t in relevant]
    neg_ratio = sentiments.count("negative") / len(sentiments)

    # FUD keyword scoring
    fud_score = 0.0
    for tweet in relevant:
        lower = tweet.text.lower()
        for category, data in FUD_KEYWORDS.items():
            for kw in data["keywords"]:
                if kw in lower:
                    fud_score += data["weight"]

    base_score = neg_ratio * 80
    fud_bonus = min(fud_score * 3, 30)
    final_score = min(base_score + fud_bonus, 100)

    desc = f"{round(neg_ratio * 100)}% negative on target coins ({len(relevant)} relevant tweets)"
    return SubScore("Sentiment Analysis", round(final_score, 1), 0.35, desc)


def score_behavior(tweets: list[Tweet]) -> SubScore:
    if not tweets:
        return SubScore("Behavioral Patterns", 20.0, 0.20, "No data")

    score = 0.0
    reasons = []

    reply_rate = sum(1 for t in tweets if t.is_reply) / len(tweets)
    if reply_rate >= 0.85:
        score += 25
        reasons.append(f"Very high reply rate ({round(reply_rate * 100)}%)")
    elif reply_rate >= 0.70:
        score += 12
        reasons.append(f"High reply rate ({round(reply_rate * 100)}%)")

    desc = "; ".join(reasons) if reasons else "Normal posting behavior"
    return SubScore("Behavioral Patterns", min(round(score), 100), 0.20, desc)


def score_account(account: AccountData) -> SubScore:
    score = 0.0
    reasons = []

    # Account age
    try:
        from datetime import datetime
        created = datetime.fromisoformat(account.created_at.replace("Z", "+00:00"))
        age_months = (datetime.now(created.tzinfo) - created).days / 30
    except Exception:
        age_months = 12

    if age_months < 1:
        score += 30
        reasons.append("Account created very recently (<1 month)")
    elif age_months < 3:
        score += 15
        reasons.append(f"New account ({round(age_months)} months old)")
    elif age_months < 6:
        score += 5
        reasons.append(f"Relatively recent account ({round(age_months)} months)")

    # Follower ratio
    if account.following_count > 0:
        ratio = account.followers_count / account.following_count
        if ratio < 0.05 and account.following_count > 100:
            score += 25
            reasons.append(
                f"Suspicious follow ratio ({account.followers_count} followers, "
                f"{account.following_count} following)"
            )
        elif ratio < 0.2:
            score += 10
            reasons.append("Low follower ratio")

    # High activity, low reach
    if account.followers_count < 50 and account.tweet_count > 1000:
        score += 15
        reasons.append(
            f"High activity, low reach ({account.tweet_count} tweets, "
            f"{account.followers_count} followers)"
        )

    if account.is_verified:
        score = max(0, score - 10)

    desc = "; ".join(reasons) if reasons else "Account appears legitimate"
    return SubScore("Account Profile", min(round(score), 100), 0.25, desc)


def score_keywords(tweets: list[Tweet], custom_keywords: list[str]) -> SubScore:
    if not tweets:
        return SubScore("Keyword Analysis", 0.0, 0.20, "No tweets")

    total_hits = 0
    score = 0.0

    for tweet in tweets:
        lower = tweet.text.lower()
        for category, data in FUD_KEYWORDS.items():
            for kw in data["keywords"]:
                if kw in lower:
                    total_hits += 1
                    score += data["weight"]
        for kw in custom_keywords:
            if kw.lower() in lower:
                total_hits += 1
                score += 2

    normalized = min((score / len(tweets)) * 20, 100)
    desc = (
        f"{total_hits} FUD keyword matches across {len(tweets)} tweets"
        if total_hits > 0 else "No FUD keywords detected"
    )
    return SubScore("Keyword Analysis", round(normalized, 1), 0.20, desc)


def compute_score(
    account: AccountData,
    target_coins: list[str],
    custom_keywords: list[str],
) -> AnalysisResult:
    sub_scores = [
        score_sentiment(account.tweets, target_coins),
        score_behavior(account.tweets),
        score_account(account),
        score_keywords(account.tweets, custom_keywords),
    ]

    total_weight = sum(s.weight for s in sub_scores)
    weighted_sum = sum(s.score * s.weight for s in sub_scores)
    troll_score = round(weighted_sum / total_weight)

    # Confidence
    tweet_count = len(account.tweets)
    confidence = min(
        20 +
        (40 if tweet_count >= 50 else (tweet_count / 50) * 40) +
        (20 if tweet_count >= 10 else 0) +
        (10 if account.followers_count > 0 else 0) +
        (10 if account.created_at else 0),
        99
    )

    # Rating
    if troll_score < 25:
        rating = "safe"
    elif troll_score < 50:
        rating = "neutral"
    elif troll_score < 70:
        rating = "suspicious"
    else:
        rating = "troll"

    # Top reasons
    top_reasons = [
        s.description for s in sorted(sub_scores, key=lambda s: s.score, reverse=True)
        if s.score >= 30 and s.description not in ("No tweets to analyze", "No data")
    ][:3]

    if not top_reasons:
        top_reasons = ["No significant troll patterns detected"]

    # Account age
    try:
        from datetime import datetime
        created = datetime.fromisoformat(account.created_at.replace("Z", "+00:00"))
        age_months = round((datetime.now(created.tzinfo) - created).days / 30)
    except Exception:
        age_months = 0

    follower_ratio = round(
        account.followers_count / max(account.following_count, 1), 2
    )

    flagged = sum(
        1 for t in account.tweets
        if detect_sentiment(t.text, target_coins) == "negative"
    )

    return AnalysisResult(
        username=account.username,
        troll_score=troll_score,
        confidence=round(confidence),
        rating=rating,
        sub_scores=sub_scores,
        top_reasons=top_reasons,
        account_age_months=age_months,
        follower_ratio=follower_ratio,
        is_verified=account.is_verified,
        flagged_tweet_count=flagged,
        analyzed_at=time.time(),
        tweet_count_analyzed=tweet_count,
    )


# ─── Display ──────────────────────────────────────────────────────────────────

RATING_COLORS = {
    "safe": "green",
    "neutral": "yellow",
    "suspicious": "dark_orange",
    "troll": "red",
}

RATING_LABELS = {
    "safe": "✅ SAFE",
    "neutral": "🟡 NEUTRAL",
    "suspicious": "⚠️  SUSPICIOUS",
    "troll": "🚫 TROLL",
}


def display_result(result: AnalysisResult, cached: bool = False):
    color = RATING_COLORS[result.rating]
    label = RATING_LABELS[result.rating]

    # Header panel
    header = Text()
    header.append(f"@{result.username}", style="bold white")
    if cached:
        header.append(" (cached)", style="dim")
    if result.is_verified:
        header.append(" ✓", style="cyan")

    console.print()
    console.print(Panel(
        f"[bold {color}]{label}[/bold {color}]\n"
        f"[bold white]Troll Score: {result.troll_score}/100[/bold white]  "
        f"[dim]Confidence: {result.confidence}%[/dim]\n"
        f"[dim]Based on {result.tweet_count_analyzed} tweets · "
        f"Account age: {result.account_age_months} months · "
        f"Follower ratio: {result.follower_ratio}[/dim]",
        title=str(header),
        border_style=color,
    ))

    # Sub-scores table
    table = Table(title="Sub-Scores", border_style="dim", show_header=True)
    table.add_column("Category", style="bold")
    table.add_column("Score", justify="right", style="bold")
    table.add_column("Details", style="dim")

    for sub in result.sub_scores:
        bar = "█" * int(sub.score / 10) + "░" * (10 - int(sub.score / 10))
        score_color = (
            "green" if sub.score < 25 else
            "yellow" if sub.score < 50 else
            "dark_orange" if sub.score < 70 else "red"
        )
        table.add_row(
            sub.label,
            f"[{score_color}]{bar} {sub.score}[/{score_color}]",
            sub.description,
        )

    console.print(table)

    # Top reasons
    if result.top_reasons:
        console.print("\n[bold]Top reasons:[/bold]")
        for reason in result.top_reasons:
            console.print(f"  ⚑ {reason}", style="yellow")

    console.print()


# ─── CLI ─────────────────────────────────────────────────────────────────────

@click.group()
def cli():
    """TrollGuard — Crypto FUD Blocker CLI"""
    pass


@cli.command()
@click.argument("username")
@click.option("--coins", "-c", default="ADA,Cardano,SOL,ETH,BTC", help="Target coins (comma-separated)")
@click.option("--keywords", "-k", default="", help="Custom keywords (comma-separated)")
@click.option("--force", "-f", is_flag=True, help="Force re-analysis (skip cache)")
@click.option("--json-output", "-j", is_flag=True, help="Output raw JSON")
def analyze(username: str, coins: str, keywords: str, force: bool, json_output: bool):
    """Analyze a Twitter/X account for troll behavior."""
    username = username.lstrip("@")
    target_coins = [c.strip() for c in coins.split(",") if c.strip()]
    custom_keywords = [k.strip() for k in keywords.split(",") if k.strip()]

    # Check cache
    if not force:
        cached = get_cached(username)
        if cached:
            if json_output:
                console.print(json.dumps(cached, indent=2))
                return
            result = AnalysisResult(**{k: v for k, v in cached.items() if k != "cache_hit"})
            # Reconstruct sub_scores
            result.sub_scores = [SubScore(**s) for s in result.sub_scores]
            display_result(result, cached=True)
            return

    # Scrape and analyze
    with Progress(
        SpinnerColumn(),
        TextColumn("[progress.description]{task.description}"),
        transient=True,
    ) as progress:
        task = progress.add_task(f"Fetching @{username}...", total=None)

        account = asyncio.run(scrape_account(username))

        if account is None:
            console.print(
                f"[red]Could not fetch data for @{username}. "
                "Check your scraper configuration.[/red]"
            )
            sys.exit(1)

        progress.update(task, description="Computing troll score...")
        result = compute_score(account, target_coins, custom_keywords)

    # Cache result
    result_dict = {
        **asdict(result),
        "sub_scores": [asdict(s) for s in result.sub_scores],
    }
    set_cached(username, result_dict)

    if json_output:
        console.print(json.dumps(result_dict, indent=2))
        return

    display_result(result)


@cli.command()
@click.argument("usernames", nargs=-1)
@click.option("--coins", "-c", default="ADA,Cardano,SOL,ETH,BTC")
def batch(usernames: tuple[str], coins: str):
    """Analyze multiple accounts and show a comparison table."""
    target_coins = [c.strip() for c in coins.split(",") if c.strip()]

    table = Table(title="Batch Analysis", border_style="dim")
    table.add_column("Username")
    table.add_column("Score", justify="right")
    table.add_column("Rating")
    table.add_column("Top Reason", style="dim")

    for username in usernames:
        username = username.lstrip("@")
        cached = get_cached(username)

        if cached:
            result = AnalysisResult(**{k: v for k, v in cached.items() if k != "cache_hit"})
            result.sub_scores = [SubScore(**s) for s in result.sub_scores]
        else:
            with console.status(f"Analyzing @{username}..."):
                account = asyncio.run(scrape_account(username))
                if not account:
                    table.add_row(f"@{username}", "-", "[red]Error[/red]", "Could not fetch")
                    continue
                result = compute_score(account, target_coins, [])
                result_dict = {
                    **asdict(result),
                    "sub_scores": [asdict(s) for s in result.sub_scores],
                }
                set_cached(username, result_dict)

        color = RATING_COLORS[result.rating]
        table.add_row(
            f"@{result.username}",
            f"[{color}]{result.troll_score}[/{color}]",
            f"[{color}]{result.rating.upper()}[/{color}]",
            result.top_reasons[0] if result.top_reasons else "-",
        )

    console.print(table)


@cli.command()
def setup_scraper():
    """Interactive setup for twscrape accounts."""
    console.print(Panel(
        "TrollGuard uses [bold]twscrape[/bold] to fetch tweets without the official API.\n\n"
        "You'll need one or more X.com accounts (use alt accounts, not your main).\n"
        "Run the following commands to add accounts:\n\n"
        "[bold cyan]twscrape add_accounts accounts.txt login:password[/bold cyan]\n"
        "[bold cyan]twscrape login_all[/bold cyan]\n\n"
        "See: https://github.com/vladkens/twscrape",
        title="Scraper Setup",
        border_style="cyan",
    ))


@cli.command()
def cache_stats():
    """Show cache statistics."""
    try:
        conn = init_db()
        count = conn.execute("SELECT COUNT(*) FROM analysis_cache").fetchone()[0]
        oldest = conn.execute("SELECT MIN(analyzed_at) FROM analysis_cache").fetchone()[0]
        newest = conn.execute("SELECT MAX(analyzed_at) FROM analysis_cache").fetchone()[0]
        conn.close()

        console.print(f"\n[bold]Cache Statistics[/bold]")
        console.print(f"Total entries: [cyan]{count}[/cyan]")
        if oldest:
            console.print(f"Oldest entry: {time.strftime('%Y-%m-%d %H:%M', time.localtime(oldest))}")
        if newest:
            console.print(f"Newest entry: {time.strftime('%Y-%m-%d %H:%M', time.localtime(newest))}")
        console.print(f"Cache file: {DB_PATH}\n")
    except Exception as e:
        console.print(f"[red]Error: {e}[/red]")


@cli.command()
def clear_cache():
    """Clear expired cache entries."""
    try:
        conn = init_db()
        deleted = conn.execute(
            "DELETE FROM analysis_cache WHERE expires_at < ?",
            (time.time(),)
        ).rowcount
        conn.commit()
        conn.close()
        console.print(f"[green]Cleared {deleted} expired entries[/green]")
    except Exception as e:
        console.print(f"[red]Error: {e}[/red]")


if __name__ == "__main__":
    cli()
