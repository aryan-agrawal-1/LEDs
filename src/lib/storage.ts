import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import {
  AppSettings,
  CommandLogEntry,
  DEFAULT_INTENT,
  DEFAULT_LIGHT_STATE,
  DEFAULT_SETTINGS,
  LightId,
  LightIntent,
  LightState,
  RecentItem,
} from "@/types/lights";

const SETTINGS_KEY = "leds.settings.v1";
const STATES_KEY = "leds.states.v1";
const INTENTS_KEY = "leds.intents.v1";
const RECENTS_KEY = "leds.recents.v1";
const LOGS_KEY = "leds.logs.v1";
const GOVEE_API_KEY = "leds.govee.apiKey.v1";
const GOVEE_API_KEY_FALLBACK = "leds.govee.apiKey.fallback.v1";

const readJson = async <T,>(key: string, fallback: T) => {
  const raw = await AsyncStorage.getItem(key);
  if (!raw) {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

const writeJson = async (key: string, value: unknown) => {
  await AsyncStorage.setItem(key, JSON.stringify(value));
};

export const loadSettings = () => readJson<AppSettings>(SETTINGS_KEY, DEFAULT_SETTINGS);
export const saveSettings = (settings: AppSettings) => writeJson(SETTINGS_KEY, settings);

export const loadStates = () => {
  return readJson<Record<LightId, LightState>>(STATES_KEY, {
    wall: DEFAULT_LIGHT_STATE,
    bed: DEFAULT_LIGHT_STATE,
  });
};

export const saveStates = (states: Record<LightId, LightState>) => writeJson(STATES_KEY, states);

export const loadIntents = () => {
  return readJson<Record<LightId | "both", LightIntent>>(INTENTS_KEY, {
    wall: DEFAULT_INTENT,
    bed: DEFAULT_INTENT,
    both: DEFAULT_INTENT,
  });
};

export const saveIntents = (intents: Record<LightId | "both", LightIntent>) => {
  return writeJson(INTENTS_KEY, intents);
};

export const loadRecents = () => readJson<RecentItem[]>(RECENTS_KEY, []);
export const saveRecents = (recents: RecentItem[]) => writeJson(RECENTS_KEY, recents.slice(0, 15));

export const loadLogs = () => readJson<CommandLogEntry[]>(LOGS_KEY, []);
export const saveLogs = (logs: CommandLogEntry[]) => writeJson(LOGS_KEY, logs.slice(0, 50));

const canUseSecureStore = async () => {
  if (Platform.OS === "web") {
    return false;
  }
  return SecureStore.isAvailableAsync().catch(() => false);
};

export const getGoveeApiKey = async () => {
  if (await canUseSecureStore()) {
    return SecureStore.getItemAsync(GOVEE_API_KEY);
  }
  return AsyncStorage.getItem(GOVEE_API_KEY_FALLBACK);
};

export const setGoveeApiKey = async (apiKey: string) => {
  if (await canUseSecureStore()) {
    await SecureStore.setItemAsync(GOVEE_API_KEY, apiKey);
    return;
  }
  await AsyncStorage.setItem(GOVEE_API_KEY_FALLBACK, apiKey);
};

export const deleteGoveeApiKey = async () => {
  if (await canUseSecureStore()) {
    await SecureStore.deleteItemAsync(GOVEE_API_KEY);
  }
  await AsyncStorage.removeItem(GOVEE_API_KEY_FALLBACK);
};

export const clearLocalData = async () => {
  await Promise.all([SETTINGS_KEY, STATES_KEY, INTENTS_KEY, RECENTS_KEY, LOGS_KEY].map((key) => AsyncStorage.removeItem(key)));
  await deleteGoveeApiKey();
};
