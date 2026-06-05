#!/usr/bin/env python3
"""
backend/server.py
Optional lightweight HTTP server that exposes the TrollGuard analyzer as a local REST API.
The browser extension can optionally use this for deeper analysis (Python NLP, etc.)

Usage:
    python server.py                    # Start on default port 7473
    python server.py --port 8080        # Custom port
    python server.py --host 0.0.0.0    # Bind to all interfaces (LAN access)

The extension will auto-detect this server and prefer it over in-browser analysis
when available (more accurate NLP, direct twscrape access).
"""

import asyncio
import json
import logging
import time
from dataclasses import asdict
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from typing import Any
from urllib.parse import parse_qs, urlparse

import click

from analyzer import (
    AccountData,
    AnalysisResult,
    compute_score,
    get_cached,
    init_db,
    scrape_account,
    set_cached,
)

# ─── Config ───────────────────────────────────────────────────────────────────

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 7473  # "TGRD" on a phone keypad

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
log = logging.getLogger("trollguard-server")

DEFAULT_COINS = ["ADA", "Cardano", "SOL", "ETH", "BTC"]

# ─── Request handler ──────────────────────────────────────────────────────────

class TrollGuardHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:
        log.info(f"{self.address_string()} - {format % args}")

    def send_json(self, data: dict, status: int = 200) -> None:
        body = json.dumps(data).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, message: str, status: int = 400) -> None:
        self.send_json({"success": False, "error": message}, status)

    def do_OPTIONS(self) -> None:
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path
        params = parse_qs(parsed.query)

        if path == "/health":
            self.send_json({"status": "ok", "version": "1.0.0"})
            return

        if path == "/analyze":
            username = params.get("username", [None])[0]
            if not username:
                self.send_error_json("Missing 'username' parameter")
                return
            force = params.get("force", ["false"])[0].lower() == "true"
            coins_param = params.get("coins", [",".join(DEFAULT_COINS)])[0]
            coins = [c.strip() for c in coins_param.split(",") if c.strip()]
            keywords_param = params.get("keywords", [""])[0]
            keywords = [k.strip() for k in keywords_param.split(",") if k.strip()]

            self._handle_analyze(username.lstrip("@"), coins, keywords, force)
            return

        if path == "/cache/stats":
            self._handle_cache_stats()
            return

        self.send_error_json("Not found", 404)

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        path = parsed.path

        content_length = int(self.headers.get("Content-Length", 0))
        body = {}
        if content_length > 0:
            try:
                body = json.loads(self.rfile.read(content_length))
            except json.JSONDecodeError:
                self.send_error_json("Invalid JSON body")
                return

        if path == "/analyze":
            username = body.get("username", "").lstrip("@").strip()
            if not username:
                self.send_error_json("Missing 'username' field")
                return
            coins = body.get("coins", DEFAULT_COINS)
            keywords = body.get("keywords", [])
            force = body.get("force", False)
            self._handle_analyze(username, coins, keywords, force)
            return

        if path == "/analyze/batch":
            usernames = body.get("usernames", [])
            if not usernames:
                self.send_error_json("Missing 'usernames' array")
                return
            coins = body.get("coins", DEFAULT_COINS)
            keywords = body.get("keywords", [])
            self._handle_batch(usernames, coins, keywords)
            return

        self.send_error_json("Not found", 404)

    def _handle_analyze(
        self,
        username: str,
        coins: list,
        keywords: list,
        force: bool,
    ) -> None:
        t_start = time.time()

        # Cache check
        if not force:
            cached = get_cached(username)
            if cached:
                elapsed = round((time.time() - t_start) * 1000)
                self.send_json({
                    "success": True,
                    "result": cached,
                    "from_cache": True,
                    "elapsed_ms": elapsed,
                })
                return

        # Scrape
        try:
            account = asyncio.run(scrape_account(username))
        except Exception as e:
            self.send_error_json(f"Scraping failed: {str(e)}", 502)
            return

        if account is None:
            self.send_error_json(
                "Could not fetch account data. Rate limited or account not found.",
                404,
            )
            return

        # Score
        try:
            result = compute_score(account, coins, keywords)
        except Exception as e:
            self.send_error_json(f"Scoring failed: {str(e)}", 500)
            return

        # Cache
        result_dict = {
            **asdict(result),
            "sub_scores": [asdict(s) for s in result.sub_scores],
        }
        set_cached(username, result_dict)

        elapsed = round((time.time() - t_start) * 1000)
        self.send_json({
            "success": True,
            "result": result_dict,
            "from_cache": False,
            "elapsed_ms": elapsed,
        })

    def _handle_batch(
        self,
        usernames: list[str],
        coins: list[str],
        keywords: list[str],
    ) -> None:
        results = []
        for username in usernames[:20]:  # Cap at 20
            username = username.lstrip("@").strip()
            cached = get_cached(username)
            if cached:
                results.append({"username": username, "result": cached, "from_cache": True})
                continue

            try:
                account = asyncio.run(scrape_account(username))
                if account:
                    result = compute_score(account, coins, keywords)
                    result_dict = {
                        **asdict(result),
                        "sub_scores": [asdict(s) for s in result.sub_scores],
                    }
                    set_cached(username, result_dict)
                    results.append({
                        "username": username,
                        "result": result_dict,
                        "from_cache": False,
                    })
                else:
                    results.append({
                        "username": username,
                        "error": "Could not fetch account",
                    })
            except Exception as e:
                results.append({"username": username, "error": str(e)})

        self.send_json({"success": True, "results": results})

    def _handle_cache_stats(self) -> None:
        try:
            conn = init_db()
            count = conn.execute("SELECT COUNT(*) FROM analysis_cache").fetchone()[0]
            oldest = conn.execute("SELECT MIN(analyzed_at) FROM analysis_cache").fetchone()[0]
            newest = conn.execute("SELECT MAX(analyzed_at) FROM analysis_cache").fetchone()[0]
            conn.close()
            self.send_json({
                "total_entries": count,
                "oldest_entry": oldest,
                "newest_entry": newest,
            })
        except Exception as e:
            self.send_error_json(str(e), 500)


# ─── Server management ────────────────────────────────────────────────────────

def run_server(host: str, port: int) -> None:
    server = HTTPServer((host, port), TrollGuardHandler)
    log.info(f"TrollGuard API server running at http://{host}:{port}")
    log.info(f"Health check: http://{host}:{port}/health")
    log.info(f"Analyze: http://{host}:{port}/analyze?username=elonmusk")
    log.info("Press Ctrl+C to stop")

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        log.info("Server stopped")
        server.server_close()


# ─── CLI ─────────────────────────────────────────────────────────────────────

@click.command()
@click.option("--host", default=DEFAULT_HOST, help="Bind host (default: 127.0.0.1)")
@click.option("--port", default=DEFAULT_PORT, type=int, help="Port number (default: 7473)")
@click.option("--reload", is_flag=True, help="Auto-reload on file changes (dev mode)")
def main(host: str, port: int, reload: bool) -> None:
    """Start the TrollGuard local API server."""
    if reload:
        try:
            import watchdog  # type: ignore
            log.info("Starting in reload mode...")
        except ImportError:
            log.warning("watchdog not installed, ignoring --reload flag")

    run_server(host, port)


if __name__ == "__main__":
    main()
