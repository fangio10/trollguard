// src/lib/settings.ts
// Manages extension settings with chrome.storage sync

import type { Settings } from "./types";
import { DEFAULT_SETTINGS } from "./types";

const SETTINGS_KEY = "trollguard_settings";

export async function loadSettings(): Promise<Settings> {
  return new Promise((resolve) => {
    chrome.storage.sync.get(SETTINGS_KEY, (result) => {
      if (chrome.runtime.lastError) {
        resolve(DEFAULT_SETTINGS);
        return;
      }
      const stored = result[SETTINGS_KEY];
      if (!stored) {
        resolve(DEFAULT_SETTINGS);
        return;
      }
      // Merge with defaults to handle new settings added in updates
      resolve({ ...DEFAULT_SETTINGS, ...stored });
    });
  });
}

export async function saveSettings(settings: Settings): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.sync.set({ [SETTINGS_KEY]: settings }, () => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      resolve();
    });
  });
}

export async function updateSettings(
  partial: Partial<Settings>
): Promise<Settings> {
  const current = await loadSettings();
  const updated = { ...current, ...partial };
  await saveSettings(updated);
  return updated;
}

export function onSettingsChange(
  callback: (settings: Settings) => void
): () => void {
  const listener = (changes: {
    [key: string]: chrome.storage.StorageChange;
  }) => {
    if (changes[SETTINGS_KEY]) {
      const newSettings = {
        ...DEFAULT_SETTINGS,
        ...changes[SETTINGS_KEY].newValue,
      };
      callback(newSettings);
    }
  };

  chrome.storage.sync.onChanged.addListener(listener);
  return () => chrome.storage.sync.onChanged.removeListener(listener);
}
