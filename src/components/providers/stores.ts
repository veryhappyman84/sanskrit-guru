"use client";

import { useCallback, useSyncExternalStore } from "react";
import { isScriptId, type ScriptId } from "@/modules/sanskrit";
import {
  createProgressStore,
  emptyProgress,
  type Progress,
  type ProgressAction,
  type ProgressStore,
  type StorageLike,
} from "@/modules/devanagari/progress";

/** localStorage may be missing or throw (privacy modes); never let that break the page. */
function browserStorage(): StorageLike | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    const probe = "__sg_probe__";
    window.localStorage.setItem(probe, "1");
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------
let progressStore: ProgressStore | null = null;
const SERVER_PROGRESS = emptyProgress();

export function getProgressStore(): ProgressStore {
  if (!progressStore) progressStore = createProgressStore(browserStorage());
  return progressStore;
}

const noopSubscribe = () => () => {};

export function useProgress(): [Progress, (action: ProgressAction) => void] {
  const isBrowser = typeof window !== "undefined";
  const store = isBrowser ? getProgressStore() : null;
  const progress = useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    () => (store ? store.getSnapshot() : SERVER_PROGRESS),
    () => SERVER_PROGRESS,
  );
  const dispatch = useCallback((action: ProgressAction) => getProgressStore().dispatch(action), []);
  return [progress, dispatch];
}

const SERVER_META = { loadStatus: "empty", persistent: true };
let lastMeta = SERVER_META;
function metaCache(loadStatus: string, persistent: boolean) {
  if (lastMeta.loadStatus !== loadStatus || lastMeta.persistent !== persistent) lastMeta = { loadStatus, persistent };
  return lastMeta;
}

/** How the stored progress was loaded, and whether it can be saved in this browser. */
export function useProgressMeta(): { loadStatus: string; persistent: boolean } {
  return useSyncExternalStore(
    noopSubscribe,
    () => {
      const s = getProgressStore();
      return metaCache(s.getLoadStatus(), s.isPersistent());
    },
    () => SERVER_META,
  );
}

// ---------------------------------------------------------------------------
// Script preference (Devanagari / IAST)
// ---------------------------------------------------------------------------
export const SCRIPT_STORAGE_KEY = "sanskrit-guru.script";
const scriptListeners = new Set<() => void>();
let scriptCache: ScriptId | null = null;

function readScript(): ScriptId {
  if (scriptCache) return scriptCache;
  const storage = browserStorage();
  let value: string | null = null;
  try {
    value = storage?.getItem(SCRIPT_STORAGE_KEY) ?? null;
  } catch {
    value = null;
  }
  scriptCache = isScriptId(value) ? value : "devanagari";
  return scriptCache;
}

export function setScript(script: ScriptId) {
  scriptCache = script;
  try {
    browserStorage()?.setItem(SCRIPT_STORAGE_KEY, script);
  } catch {
    /* preference stays in memory */
  }
  scriptListeners.forEach((l) => l());
}

export function useScript(): [ScriptId, (s: ScriptId) => void] {
  const script = useSyncExternalStore(
    (l) => {
      scriptListeners.add(l);
      return () => scriptListeners.delete(l);
    },
    readScript,
    () => "devanagari" as ScriptId,
  );
  return [script, setScript];
}

/** Test helper: forget cached singletons so each test starts clean. */
export function __resetStoresForTests() {
  progressStore = null;
  scriptCache = null;
  lastMeta = SERVER_META;
}
