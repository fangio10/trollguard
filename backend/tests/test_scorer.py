"""
tests/test_scorer.py
Unit tests for TrollGuard's scoring engine.
Run with: python -m pytest backend/tests/test_scorer.py -v
"""

import sys
import time
from pathlib import Path

# Add backend to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from analyzer import (
    Tweet,
    AccountData,
    compute_score,
    detect_sentiment,
    score_sentiment,
    score_behavior,
    score_account,
    score_keywords,
    FUD_KEYWORDS,
)

# ─── Fixtures ─────────────────────────────────────────────────────────────────

DEFAULT_COINS = ["ADA", "Cardano", "SOL", "ETH", "BTC"]

def make_tweet(text: str, is_reply: bool = False, created_at: str | None = None) -> Tweet:
    return Tweet(
        text=text,
        created_at=created_at or "2024-01-01T00:00:00+00:00",
        is_reply=is_reply,
        like_count=0,
        retweet_count=0,
    )

def make_account(
    username: str = "testuser",
    tweets: list[Tweet] | None = None,
    followers: int = 500,
    following: int = 200,
    created_at: str = "2020-01-01T00:00:00+00:00",
    verified: bool = False,
    tweet_count: int = 100,
) -> AccountData:
    return AccountData(
        username=username,
        user_id="12345",
        display_name=username,
        bio="Test bio",
        followers_count=followers,
        following_count=following,
        tweet_count=tweet_count,
        created_at=created_at,
        is_verified=verified,
        tweets=tweets or [],
    )


# ─── Sentiment detection ──────────────────────────────────────────────────────

class TestDetectSentiment:
    def test_fud_keyword_negative(self):
        assert detect_sentiment("cardano is a rugpull", DEFAULT_COINS) == "negative"

    def test_cardano_fud_negative(self):
        assert detect_sentiment("cardano dead, dump ada now", DEFAULT_COINS) == "negative"

    def test_positive_keyword(self):
        assert detect_sentiment("excited about cardano ecosystem building", DEFAULT_COINS) == "positive"

    def test_neutral_no_coin(self):
        assert detect_sentiment("hello world, good morning", DEFAULT_COINS) == "neutral"

    def test_neutral_coin_no_sentiment(self):
        result = detect_sentiment("I bought some ADA today", DEFAULT_COINS)
        assert result in ("neutral", "positive")

    def test_negative_dump_language(self):
        assert detect_sentiment("crash incoming, ADA is dead", DEFAULT_COINS) == "negative"

    def test_competitor_shill(self):
        assert detect_sentiment("sol is better than ADA", DEFAULT_COINS) == "negative"

    def test_case_insensitive(self):
        assert detect_sentiment("CARDANO DEAD DUMP ADA", DEFAULT_COINS) == "negative"


# ─── Sentiment sub-score ──────────────────────────────────────────────────────

class TestScoreSentiment:
    def test_empty_tweets(self):
        sub = score_sentiment([], DEFAULT_COINS)
        assert sub.score >= 0
        assert sub.score <= 100

    def test_all_negative_tweets(self):
        tweets = [make_tweet("cardano dead, dump ada") for _ in range(20)]
        sub = score_sentiment(tweets, DEFAULT_COINS)
        assert sub.score >= 60, f"Expected high score, got {sub.score}"

    def test_all_positive_tweets(self):
        tweets = [
            make_tweet("loving the cardano ecosystem building amazing milestones")
            for _ in range(20)
        ]
        sub = score_sentiment(tweets, DEFAULT_COINS)
        assert sub.score <= 40, f"Expected low score, got {sub.score}"

    def test_no_coin_mentions(self):
        tweets = [make_tweet("having a great day in the park") for _ in range(20)]
        sub = score_sentiment(tweets, DEFAULT_COINS)
        assert sub.score <= 20

    def test_mixed_tweets(self):
        tweets = (
            [make_tweet("cardano is building great things")] * 15 +
            [make_tweet("dump ada, cardano dead")] * 5
        )
        sub = score_sentiment(tweets, DEFAULT_COINS)
        # 25% negative — should be moderate score
        assert sub.score < 60


# ─── Behavior sub-score ───────────────────────────────────────────────────────

class TestScoreBehavior:
    def test_normal_posting(self):
        tweets = [make_tweet(f"tweet {i}") for i in range(20)]
        sub = score_behavior(tweets)
        assert sub.score < 30

    def test_high_reply_rate(self):
        tweets = [make_tweet(f"@user tweet {i}", is_reply=True) for i in range(20)]
        sub = score_behavior(tweets)
        assert sub.score >= 20, f"Expected high reply score, got {sub.score}"

    def test_very_high_reply_rate(self):
        tweets = (
            [make_tweet(f"@user reply {i}", is_reply=True) for i in range(18)] +
            [make_tweet("regular tweet")] * 2
        )
        sub = score_behavior(tweets)
        assert sub.score >= 20

    def test_empty_tweets(self):
        sub = score_behavior([])
        assert sub.score >= 0


# ─── Account sub-score ────────────────────────────────────────────────────────

class TestScoreAccount:
    def test_established_account(self):
        account = make_account(
            followers=5000, following=500,
            created_at="2019-01-01T00:00:00+00:00"
        )
        sub = score_account(account)
        assert sub.score < 30

    def test_new_account(self):
        from datetime import datetime, timezone, timedelta
        recent = (datetime.now(timezone.utc) - timedelta(days=15)).isoformat()
        account = make_account(created_at=recent)
        sub = score_account(account)
        assert sub.score >= 25, f"Expected high score for new account, got {sub.score}"

    def test_suspicious_ratio(self):
        account = make_account(followers=10, following=5000)
        sub = score_account(account)
        assert sub.score >= 20

    def test_verified_reduces_score(self):
        from datetime import datetime, timezone, timedelta
        recent = (datetime.now(timezone.utc) - timedelta(days=20)).isoformat()
        account_unverified = make_account(created_at=recent, verified=False)
        account_verified = make_account(created_at=recent, verified=True)
        sub_unverified = score_account(account_unverified)
        sub_verified = score_account(account_verified)
        assert sub_verified.score <= sub_unverified.score

    def test_high_activity_low_reach(self):
        account = make_account(followers=30, following=200, tweet_count=2000)
        sub = score_account(account)
        assert sub.score >= 10


# ─── Keyword sub-score ────────────────────────────────────────────────────────

class TestScoreKeywords:
    def test_no_keywords(self):
        tweets = [make_tweet("hello world") for _ in range(10)]
        sub = score_keywords(tweets, [])
        assert sub.score == 0

    def test_fud_keywords_detected(self):
        tweets = [make_tweet("cardano is vaporware, total rugpull exit scam")] * 10
        sub = score_keywords(tweets, [])
        assert sub.score > 0

    def test_custom_keywords(self):
        tweets = [make_tweet("this is myspecialkeyword123")] * 10
        sub = score_keywords(tweets, ["myspecialkeyword123"])
        assert sub.score > 0

    def test_empty_tweets(self):
        sub = score_keywords([], [])
        assert sub.score == 0


# ─── Full composite scoring ───────────────────────────────────────────────────

class TestComputeScore:
    def test_obvious_troll(self):
        from datetime import datetime, timezone, timedelta
        recent = (datetime.now(timezone.utc) - timedelta(days=20)).isoformat()
        tweets = (
            [make_tweet("@AdaCardano cardano is dead, dump ada rugpull", is_reply=True)] * 40 +
            [make_tweet("sol is better than ada, ada scam") ] * 20
        )
        account = make_account(
            tweets=tweets,
            followers=15,
            following=2000,
            created_at=recent,
            tweet_count=500,
        )
        result = compute_score(account, DEFAULT_COINS, [])
        assert result.troll_score >= 60, f"Expected high troll score, got {result.troll_score}"
        assert result.rating in ("suspicious", "troll")

    def test_legitimate_user(self):
        tweets = [
            make_tweet("loving the cardano development progress, staking rewards are great")
            for _ in range(50)
        ]
        account = make_account(
            tweets=tweets,
            followers=10000,
            following=500,
            created_at="2018-06-01T00:00:00+00:00",
        )
        result = compute_score(account, DEFAULT_COINS, [])
        assert result.troll_score < 50, f"Expected low troll score, got {result.troll_score}"
        assert result.rating in ("safe", "neutral")

    def test_score_range(self):
        account = make_account()
        result = compute_score(account, DEFAULT_COINS, [])
        assert 0 <= result.troll_score <= 100
        assert 0 <= result.confidence <= 100

    def test_rating_consistency(self):
        account = make_account()
        result = compute_score(account, DEFAULT_COINS, [])
        if result.troll_score < 25:
            assert result.rating == "safe"
        elif result.troll_score < 50:
            assert result.rating == "neutral"
        elif result.troll_score < 70:
            assert result.rating == "suspicious"
        else:
            assert result.rating == "troll"

    def test_top_reasons_populated(self):
        tweets = [make_tweet("cardano dead dump ada rugpull vaporware")] * 30
        account = make_account(tweets=tweets)
        result = compute_score(account, DEFAULT_COINS, [])
        assert len(result.top_reasons) > 0

    def test_confidence_increases_with_data(self):
        few_tweets = make_account(tweets=[make_tweet("test")] * 3)
        many_tweets = make_account(tweets=[make_tweet("test")] * 60)
        result_few = compute_score(few_tweets, DEFAULT_COINS, [])
        result_many = compute_score(many_tweets, DEFAULT_COINS, [])
        assert result_many.confidence >= result_few.confidence


# ─── Edge cases ───────────────────────────────────────────────────────────────

class TestEdgeCases:
    def test_no_tweets(self):
        account = make_account(tweets=[])
        result = compute_score(account, DEFAULT_COINS, [])
        assert 0 <= result.troll_score <= 100

    def test_empty_custom_keywords(self):
        account = make_account(tweets=[make_tweet("cardano dead")] * 10)
        result = compute_score(account, DEFAULT_COINS, [])
        assert result.troll_score > 0

    def test_very_long_tweet(self):
        long_text = "cardano dead " * 100
        tweets = [make_tweet(long_text)] * 5
        account = make_account(tweets=tweets)
        result = compute_score(account, DEFAULT_COINS, [])
        assert 0 <= result.troll_score <= 100

    def test_unicode_tweets(self):
        tweets = [make_tweet("Cardano 🚀🌙 amazing project 💎🙌")] * 10
        account = make_account(tweets=tweets)
        result = compute_score(account, DEFAULT_COINS, [])
        assert 0 <= result.troll_score <= 100

    def test_zero_following(self):
        account = make_account(followers=1000, following=0)
        result = compute_score(account, DEFAULT_COINS, [])
        assert 0 <= result.troll_score <= 100


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])
