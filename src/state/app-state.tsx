import * as Haptics from "expo-haptics";
import React from "react";

import { getAdapter } from "@/adapters";
import { runAdapterCommand } from "@/adapters/light-adapter";
import { clampPercent, normalizeHex } from "@/lib/color";
import {
  clearLocalData,
  deleteGoveeApiKey,
  loadIntents,
  loadLogs,
  loadRecents,
  loadSettings,
  loadStates,
  saveIntents,
  saveLogs,
  saveRecents,
  saveSettings,
  saveStates,
  setGoveeApiKey,
} from "@/lib/storage";
import {
  AppSettings,
  BedSetup,
  CommandLogEntry,
  CommandResult,
  DEFAULT_INTENT,
  DEFAULT_LIGHT_STATE,
  DEFAULT_SETTINGS,
  LastFailedCommand,
  LightCommand,
  LightId,
  LightIntent,
  LightState,
  RecentInput,
  RecentItem,
  TargetId,
  WallSetup,
} from "@/types/lights";

type AppStateContextValue = {
  ready: boolean;
  settings: AppSettings;
  states: Record<LightId, LightState>;
  intents: Record<LightId | "both", LightIntent>;
  recents: RecentItem[];
  logs: CommandLogEntry[];
  lastFailedCommand: LastFailedCommand;
  isConfigured(lightId: LightId): boolean;
  updateWallSetup(setup: Partial<WallSetup>, apiKey?: string): Promise<void>;
  updateBedSetup(setup: Partial<BedSetup>): Promise<void>;
  renameLight(lightId: LightId, name: string): void;
  setMockMode(enabled: boolean): void;
  refresh(lightIds?: LightId[]): Promise<CommandResult[]>;
  executeCommand(target: TargetId, command: LightCommand, retryLightIds?: LightId[]): Promise<CommandResult[]>;
  retryFailedCommand(): Promise<CommandResult[]>;
  addRecent(item: RecentInput): void;
  clearRecents(): void;
  clearLogs(): void;
  resetWall(): Promise<void>;
  resetBed(): void;
  resetAll(): Promise<void>;
};

const AppStateContext = React.createContext<AppStateContextValue | null>(null);

const now = () => new Date().toISOString();

const makeId = (prefix: string) => `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const mergeIntent = (intent: LightIntent, command: LightCommand): LightIntent => {
  if (command.kind === "power") {
    return { ...intent, power: command.power, updatedAt: now() };
  }
  if (command.kind === "brightness") {
    return { ...intent, brightness: clampPercent(command.brightness), updatedAt: now() };
  }
  if (command.kind === "color") {
    return { ...intent, mode: "color", hex: normalizeHex(command.hex) ?? intent.hex, updatedAt: now() };
  }
  return { ...intent, mode: "white", warmth: command.warmth, updatedAt: now() };
};

const mergeCommandIntoState = (state: LightState, command: LightCommand): LightState => {
  if (command.kind === "power") {
    return { ...state, power: command.power };
  }
  if (command.kind === "brightness") {
    return { ...state, brightness: clampPercent(command.brightness) };
  }
  if (command.kind === "color") {
    return { ...state, mode: "color", hex: normalizeHex(command.hex) ?? state.hex };
  }
  return { ...state, mode: "white", warmth: command.warmth };
};

const mergeOptimisticCommandIntoState = (
  state: LightState,
  command: LightCommand,
  updatedAt: string,
): LightState => {
  return {
    ...mergeCommandIntoState(state, command),
    source: "intended",
    error: null,
    updatedAt,
  };
};

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = React.useState(false);
  const [settings, setSettings] = React.useState<AppSettings>(DEFAULT_SETTINGS);
  const [states, setStates] = React.useState<Record<LightId, LightState>>({
    wall: DEFAULT_LIGHT_STATE,
    bed: DEFAULT_LIGHT_STATE,
  });
  const [intents, setIntents] = React.useState<Record<LightId | "both", LightIntent>>({
    wall: DEFAULT_INTENT,
    bed: DEFAULT_INTENT,
    both: DEFAULT_INTENT,
  });
  const [recents, setRecents] = React.useState<RecentItem[]>([]);
  const [logs, setLogs] = React.useState<CommandLogEntry[]>([]);
  const [lastFailedCommand, setLastFailedCommand] = React.useState<LastFailedCommand>(null);

  React.useEffect(() => {
    let mounted = true;
    Promise.all([loadSettings(), loadStates(), loadIntents(), loadRecents(), loadLogs()])
      .then(([storedSettings, storedStates, storedIntents, storedRecents, storedLogs]) => {
        if (!mounted) return;
        setSettings({ ...DEFAULT_SETTINGS, ...storedSettings });
        setStates({
          wall: { ...DEFAULT_LIGHT_STATE, ...(storedStates.wall ?? {}) },
          bed: { ...DEFAULT_LIGHT_STATE, ...(storedStates.bed ?? {}) },
        });
        setIntents({
          wall: { ...DEFAULT_INTENT, ...(storedIntents.wall ?? {}) },
          bed: { ...DEFAULT_INTENT, ...(storedIntents.bed ?? {}) },
          both: { ...DEFAULT_INTENT, ...(storedIntents.both ?? {}) },
        });
        setRecents(storedRecents);
        setLogs(storedLogs);
        setReady(true);
      })
      .catch(() => setReady(true));
    return () => {
      mounted = false;
    };
  }, []);

  React.useEffect(() => {
    if (ready) void saveSettings(settings);
  }, [ready, settings]);

  React.useEffect(() => {
    if (ready) void saveStates(states);
  }, [ready, states]);

  React.useEffect(() => {
    if (ready) void saveIntents(intents);
  }, [ready, intents]);

  React.useEffect(() => {
    if (ready) void saveRecents(recents);
  }, [ready, recents]);

  React.useEffect(() => {
    if (ready) void saveLogs(logs);
  }, [ready, logs]);

  const isConfigured = React.useCallback(
    (lightId: LightId) => {
      if (settings.mockMode) return true;
      return lightId === "wall" ? settings.wall.configured : settings.bed.configured;
    },
    [settings],
  );

  const getTargetLightIds = React.useCallback(
    (target: TargetId, retryLightIds?: LightId[]) => {
      if (retryLightIds?.length) return retryLightIds;
      if (target === "both") return ["wall", "bed"] as LightId[];
      return [target];
    },
    [],
  );

  const recordLog = React.useCallback((entry: Omit<CommandLogEntry, "id" | "createdAt">) => {
    setLogs((current) => [{ ...entry, id: makeId("log"), createdAt: now() }, ...current].slice(0, 50));
  }, []);

  const refresh = React.useCallback(
    async (lightIds: LightId[] = ["wall", "bed"]) => {
      const results = await Promise.all(
        lightIds.map(async (lightId): Promise<CommandResult> => {
          if (!isConfigured(lightId)) {
            return { lightId, ok: false, error: `${lightId === "wall" ? "Wall" : "Bed"} is not configured` };
          }
          try {
            const state = await getAdapter(lightId, settings).getState(settings);
            return { lightId, ok: true, state };
          } catch (error) {
            const message = error instanceof Error ? error.message : "Refresh failed";
            return {
              lightId,
              ok: false,
              error: message,
              state: { reachable: false, error: message, updatedAt: now() },
            };
          }
        }),
      );

      setStates((current) => {
        const next = { ...current };
        for (const result of results) {
          next[result.lightId] = {
            ...next[result.lightId],
            ...(result.state ?? {}),
            error: result.ok ? null : result.error ?? next[result.lightId].error,
            reachable: result.ok ? true : false,
            updatedAt: now(),
          };
        }
        return next;
      });

      return results;
    },
    [isConfigured, settings],
  );

  const executeCommand = React.useCallback(
    async (target: TargetId, command: LightCommand, retryLightIds?: LightId[]) => {
      const lightIds = getTargetLightIds(target, retryLightIds);
      const intendedTargets: Array<LightId | "both"> =
        target === "both" && !retryLightIds?.length ? ["both", ...lightIds] : lightIds;
      const optimisticUpdatedAt = now();

      setStates((current) => {
        const next = { ...current };
        for (const lightId of lightIds) {
          if (isConfigured(lightId)) {
            next[lightId] = mergeOptimisticCommandIntoState(next[lightId], command, optimisticUpdatedAt);
          }
        }
        return next;
      });

      setIntents((current) => {
        const next = { ...current };
        for (const id of intendedTargets) {
          next[id] = mergeIntent(next[id], command);
        }
        return next;
      });

      const results = await Promise.all(
        lightIds.map(async (lightId): Promise<CommandResult> => {
          if (!isConfigured(lightId)) {
            return {
              lightId,
              ok: false,
              error: `${lightId === "wall" ? "Wall" : "Bed"} is not configured`,
            };
          }
          return runAdapterCommand(getAdapter(lightId, settings), settings, command);
        }),
      );

      setStates((current) => {
        const next = { ...current };
        for (const result of results) {
          const base = result.ok ? mergeCommandIntoState(next[result.lightId], command) : next[result.lightId];
          next[result.lightId] = {
            ...base,
            ...(result.state ?? {}),
            reachable: result.ok,
            error: result.ok ? null : result.error ?? "Command failed",
            updatedAt: now(),
          };
        }
        return next;
      });

      const failedLightIds = results.filter((result) => !result.ok).map((result) => result.lightId);
      setLastFailedCommand(
        failedLightIds.length
          ? {
              target,
              command,
              failedLightIds,
              createdAt: now(),
            }
          : null,
      );

      recordLog({ target, command, results });
      if (failedLightIds.length) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => undefined);
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }

      return results;
    },
    [getTargetLightIds, isConfigured, recordLog, settings],
  );

  const retryFailedCommand = React.useCallback(async () => {
    if (!lastFailedCommand) return [];
    return executeCommand(
      lastFailedCommand.target,
      lastFailedCommand.command,
      lastFailedCommand.failedLightIds,
    );
  }, [executeCommand, lastFailedCommand]);

  const addRecent = React.useCallback((item: RecentInput) => {
    setRecents((current) => {
      const deduped = current.filter((recent) => {
        if (recent.type !== item.type) return true;
        if (recent.type === "color" && item.type === "color") {
          return recent.hex !== item.hex;
        }
        if (recent.type === "white" && item.type === "white") {
          return Math.abs(recent.warmth - item.warmth) > 0.015;
        }
        return true;
      });
      return [{ ...item, id: makeId("recent"), createdAt: now() } as RecentItem, ...deduped].slice(0, 15);
    });
  }, []);

  const updateWallSetup = React.useCallback(async (setup: Partial<WallSetup>, apiKey?: string) => {
    if (typeof apiKey === "string" && apiKey.trim()) {
      await setGoveeApiKey(apiKey.trim());
    }
    setSettings((current) => ({
      ...current,
      wall: {
        ...current.wall,
        ...setup,
      },
    }));
  }, []);

  const updateBedSetup = React.useCallback(async (setup: Partial<BedSetup>) => {
    setSettings((current) => ({
      ...current,
      bed: {
        ...current.bed,
        ...setup,
      },
    }));
  }, []);

  const renameLight = React.useCallback((lightId: LightId, name: string) => {
    const trimmed = name.trim() || (lightId === "wall" ? "Wall" : "Bed");
    setSettings((current) => ({
      ...current,
      [lightId]: {
        ...current[lightId],
        name: trimmed,
      },
    }));
  }, []);

  const resetWall = React.useCallback(async () => {
    await deleteGoveeApiKey();
    setSettings((current) => ({ ...current, wall: DEFAULT_SETTINGS.wall }));
    setStates((current) => ({ ...current, wall: DEFAULT_LIGHT_STATE }));
  }, []);

  const resetBed = React.useCallback(() => {
    setSettings((current) => ({ ...current, bed: DEFAULT_SETTINGS.bed }));
    setStates((current) => ({ ...current, bed: DEFAULT_LIGHT_STATE }));
  }, []);

  const resetAll = React.useCallback(async () => {
    await clearLocalData();
    setSettings(DEFAULT_SETTINGS);
    setStates({ wall: DEFAULT_LIGHT_STATE, bed: DEFAULT_LIGHT_STATE });
    setIntents({ wall: DEFAULT_INTENT, bed: DEFAULT_INTENT, both: DEFAULT_INTENT });
    setRecents([]);
    setLogs([]);
    setLastFailedCommand(null);
  }, []);

  const value = React.useMemo<AppStateContextValue>(
    () => ({
      ready,
      settings,
      states,
      intents,
      recents,
      logs,
      lastFailedCommand,
      isConfigured,
      updateWallSetup,
      updateBedSetup,
      renameLight,
      setMockMode: (enabled) => setSettings((current) => ({ ...current, mockMode: enabled })),
      refresh,
      executeCommand,
      retryFailedCommand,
      addRecent,
      clearRecents: () => setRecents([]),
      clearLogs: () => setLogs([]),
      resetWall,
      resetBed,
      resetAll,
    }),
    [
      addRecent,
      executeCommand,
      intents,
      isConfigured,
      lastFailedCommand,
      logs,
      ready,
      recents,
      refresh,
      renameLight,
      resetAll,
      resetBed,
      resetWall,
      retryFailedCommand,
      settings,
      states,
      updateBedSetup,
      updateWallSetup,
    ],
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export const useAppState = () => {
  const value = React.use(AppStateContext);
  if (!value) {
    throw new Error("useAppState must be used within AppStateProvider");
  }
  return value;
};
