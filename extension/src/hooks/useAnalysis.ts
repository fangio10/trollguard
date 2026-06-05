// src/hooks/useAnalysis.ts
// React hook for triggering and managing analysis state

import { useState, useCallback, useRef } from "react";
import type { AnalysisResult, Settings } from "~lib/types";
import { DEFAULT_SETTINGS } from "~lib/types";
import { analyzeUser } from "~lib/analyzer";
import { loadSettings } from "~lib/settings";

export type AnalysisStatus = "idle" | "loading" | "success" | "error";

export interface UseAnalysisState {
  result: AnalysisResult | null;
  status: AnalysisStatus;
  error: string | null;
  fromCache: boolean;
  analyze: (username: string, userId?: string, forceRefresh?: boolean) => Promise<void>;
  reset: () => void;
}

export function useAnalysis(): UseAnalysisState {
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [status, setStatus] = useState<AnalysisStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const abortRef = useRef(false);

  const analyze = useCallback(
    async (username: string, userId = "", forceRefresh = false) => {
      abortRef.current = false;
      setStatus("loading");
      setError(null);
      setResult(null);

      try {
        const settings: Settings = await loadSettings().catch(() => DEFAULT_SETTINGS);

        const response = await analyzeUser(
          { username, userId, forceRefresh },
          settings
        );

        if (abortRef.current) return;

        if (response.success && response.result) {
          setResult(response.result);
          setFromCache(!!response.fromCache);
          setStatus("success");
        } else {
          setError(response.error || "Analysis failed");
          setStatus("error");
        }
      } catch (err) {
        if (abortRef.current) return;
        setError(err instanceof Error ? err.message : "Unknown error");
        setStatus("error");
      }
    },
    []
  );

  const reset = useCallback(() => {
    abortRef.current = true;
    setResult(null);
    setStatus("idle");
    setError(null);
    setFromCache(false);
  }, []);

  return { result, status, error, fromCache, analyze, reset };
}

// Simpler hook for just getting a cached result quickly
export function useCachedResult(username: string | null): {
  result: AnalysisResult | null;
  loading: boolean;
} {
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);

  // Intentionally not using useEffect here — called imperatively
  const fetch = useCallback(async (name: string) => {
    if (!name) return;
    setLoading(true);
    try {
      const { getCachedByUsername } = await import("~lib/cache");
      const cached = await getCachedByUsername(name);
      setResult(cached);
    } catch {
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, []);

  if (username && !result && !loading) {
    fetch(username);
  }

  return { result, loading };
}
