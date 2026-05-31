import { LightAdapter } from "@/adapters/light-adapter";
import {
  hexToRgb,
  kelvinToWarmth,
  normalizeHex,
  packedIntToRgb,
  Rgb,
  rgbToHex,
  rgbToPackedInt,
  rgbToXy,
  warmthToKelvin,
  Xy,
  xyToRgb,
} from "@/lib/color";
import { AdapterError } from "@/lib/errors";
import { getGoveeApiKey } from "@/lib/storage";
import { AppSettings, GoveeDevice, LightState } from "@/types/lights";

const GOVEE_V1_BASE_URL = "https://developer-api.govee.com/v1";
const GOVEE_PLATFORM_BASE_URL = "https://openapi.api.govee.com/router/api/v1";
const H61D5_SEGMENTS = Array.from({ length: 15 }, (_, index) => index);

type GoveeResponse<T> = {
  code?: number;
  message?: string;
  data?: T;
};

type GoveePlatformResponse<T> = {
  code?: number;
  msg?: string;
  message?: string;
  payload?: T;
};

type RawGoveeDevice = {
  device?: string;
  model?: string;
  deviceName?: string;
  controllable?: boolean;
  retrievable?: boolean;
  supportCmds?: string[];
};

type GoveeStateResponse = {
  properties?: Array<Record<string, unknown>>;
};

type GoveePlatformCapability = {
  type?: string;
  instance?: string;
  state?: {
    value?: unknown;
  };
};

type GoveePlatformStateResponse = {
  capabilities?: GoveePlatformCapability[];
};

type GoveePlatformCapabilityCommand = {
  type: string;
  instance: string;
  value: unknown;
};

const getApiKeyOrThrow = async () => {
  const apiKey = await getGoveeApiKey();
  if (!apiKey) {
    throw new AdapterError("Missing Govee API key", "GOVEE_MISSING_KEY");
  }
  return apiKey;
};

const requestGovee = async <T,>(
  apiKey: string,
  path: string,
  options?: RequestInit,
): Promise<GoveeResponse<T>> => {
  const response = await fetch(`${GOVEE_V1_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "Govee-API-Key": apiKey,
      ...(options?.headers ?? {}),
    },
  });

  const body = (await response.json().catch(() => ({}))) as GoveeResponse<T>;

  if (!response.ok || (typeof body.code === "number" && body.code !== 200)) {
    throw new AdapterError(
      body.message || `Govee request failed with HTTP ${response.status}`,
      `GOVEE_${response.status}`,
    );
  }

  return body;
};

const makeRequestId = () => `leds-${Date.now()}-${Math.random().toString(16).slice(2)}`;

const usesPlatformModel = (model: string) => model.trim().toUpperCase() === "H61D5";

const usesPlatformApi = (settings: AppSettings) => usesPlatformModel(settings.wall.model);

const BED_PRIMARY_SNAP_XY_DISTANCE = 0.025;
const BED_PRIMARY_RGBS: Rgb[] = [
  { r: 255, g: 0, b: 0 },
  { r: 0, g: 255, b: 0 },
  { r: 0, g: 0, b: 255 },
];
const BED_PRIMARY_XYS = BED_PRIMARY_RGBS.map((rgb) => ({ rgb, xy: rgbToXy(rgb) }));

const xyDistance = (a: Xy, b: Xy) => {
  return Math.hypot(a.x - b.x, a.y - b.y);
};

const toBedEquivalentRgb = (rgb: Rgb): Rgb => {
  const xy = rgbToXy(rgb);
  const nearestPrimary = BED_PRIMARY_XYS.reduce<{
    rgb: Rgb;
    xy: Xy;
    distance: number;
  }>(
    (nearest, primary) => {
      const distance = xyDistance(xy, primary.xy);
      return distance < nearest.distance ? { ...primary, distance } : nearest;
    },
    { ...BED_PRIMARY_XYS[0], distance: Number.POSITIVE_INFINITY },
  );

  if (nearestPrimary.distance <= BED_PRIMARY_SNAP_XY_DISTANCE) {
    return nearestPrimary.rgb;
  }

  return xyToRgb(xy);
};

const requestGoveePlatform = async <T,>(
  apiKey: string,
  path: string,
  options?: RequestInit,
): Promise<GoveePlatformResponse<T>> => {
  const response = await fetch(`${GOVEE_PLATFORM_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "Govee-API-Key": apiKey,
      ...(options?.headers ?? {}),
    },
  });

  const body = (await response.json().catch(() => ({}))) as GoveePlatformResponse<T>;

  if (!response.ok || (typeof body.code === "number" && body.code !== 200)) {
    throw new AdapterError(
      body.message || body.msg || `Govee Platform request failed with HTTP ${response.status}`,
      `GOVEE_PLATFORM_${response.status}`,
    );
  }

  return body;
};

export const discoverGoveeDevices = async (apiKey: string): Promise<GoveeDevice[]> => {
  const response = await requestGovee<{ devices?: RawGoveeDevice[] }>(apiKey, "/devices");
  const devices = response.data?.devices ?? [];

  return devices
    .filter((device) => device.device && device.model)
    .map((device) => ({
      device: device.device ?? "",
      model: device.model ?? "",
      deviceName: device.deviceName ?? "Govee light",
      controllable: Boolean(device.controllable),
      retrievable: Boolean(device.retrievable),
      supportCmds: device.supportCmds ?? [],
    }));
};

export const testGoveeDevice = async (apiKey: string, device: string, model: string) => {
  if (usesPlatformModel(model)) {
    const response = await requestGoveePlatform<GoveePlatformStateResponse>(apiKey, "/device/state", {
      method: "POST",
      body: JSON.stringify({
        requestId: makeRequestId(),
        payload: {
          sku: model,
          device,
        },
      }),
    });
    return parsePlatformState(response.payload);
  }

  const query = new URLSearchParams({ device, model }).toString();
  const response = await requestGovee<GoveeStateResponse>(apiKey, `/devices/state?${query}`);
  return parseGoveeState(response.data);
};

const parseGoveeState = (payload: GoveeStateResponse | undefined): Partial<LightState> => {
  const state: Partial<LightState> = {
    reachable: true,
    source: "device",
    updatedAt: new Date().toISOString(),
    error: null,
  };

  for (const property of payload?.properties ?? []) {
    if ("online" in property) {
      state.online = Boolean(property.online);
      state.reachable = Boolean(property.online);
    }
    if ("powerState" in property) {
      state.power = property.powerState === "on";
    }
    if ("brightness" in property && typeof property.brightness === "number") {
      state.brightness = property.brightness;
    }
    if ("color" in property && typeof property.color === "object" && property.color) {
      const color = property.color as { r?: number; g?: number; b?: number };
      if (
        typeof color.r === "number" &&
        typeof color.g === "number" &&
        typeof color.b === "number"
      ) {
        state.hex = rgbToHex({ r: color.r, g: color.g, b: color.b });
        state.mode = "color";
      }
    }
    if ("colorTem" in property && typeof property.colorTem === "number") {
      state.warmth = kelvinToWarmth(property.colorTem);
      state.mode = "white";
    }
  }

  return state;
};

const parsePlatformState = (payload: GoveePlatformStateResponse | undefined): Partial<LightState> => {
  const state: Partial<LightState> = {
    reachable: true,
    source: "device",
    updatedAt: new Date().toISOString(),
    error: null,
  };

  for (const capability of payload?.capabilities ?? []) {
    const value = capability.state?.value;

    if (capability.instance === "online" && typeof value === "boolean") {
      state.online = value;
      state.reachable = value;
    }
    if (capability.instance === "powerSwitch") {
      if (typeof value === "number") {
        state.power = value === 1;
      } else if (typeof value === "boolean") {
        state.power = value;
      }
    }
    if (capability.instance === "brightness" && typeof value === "number") {
      state.brightness = value;
    }
    if (capability.instance === "colorRgb" && typeof value === "number") {
      state.hex = rgbToHex(packedIntToRgb(value));
      state.mode = "color";
    }
    if (capability.instance === "colorTemperatureK" && typeof value === "number") {
      state.warmth = kelvinToWarmth(value);
      state.mode = "white";
    }
  }

  return state;
};

const controlGovee = async (
  settings: AppSettings,
  cmd: { name: string; value: unknown },
) => {
  const apiKey = await getApiKeyOrThrow();
  const { device, model } = settings.wall;
  if (!device || !model) {
    throw new AdapterError("Wall is not configured", "GOVEE_NOT_CONFIGURED");
  }

  await requestGovee(apiKey, "/devices/control", {
    method: "PUT",
    body: JSON.stringify({
      device,
      model,
      cmd,
    }),
  });
};

const getPlatformState = async (settings: AppSettings) => {
  const apiKey = await getApiKeyOrThrow();
  const { device, model } = settings.wall;
  if (!device || !model) {
    throw new AdapterError("Wall is not configured", "GOVEE_NOT_CONFIGURED");
  }

  const response = await requestGoveePlatform<GoveePlatformStateResponse>(apiKey, "/device/state", {
    method: "POST",
    body: JSON.stringify({
      requestId: makeRequestId(),
      payload: {
        sku: model,
        device,
      },
    }),
  });
  return parsePlatformState(response.payload);
};

const controlGoveePlatform = async (
  settings: AppSettings,
  capability: GoveePlatformCapabilityCommand,
) => {
  const apiKey = await getApiKeyOrThrow();
  const { device, model } = settings.wall;
  if (!device || !model) {
    throw new AdapterError("Wall is not configured", "GOVEE_NOT_CONFIGURED");
  }

  await requestGoveePlatform(apiKey, "/device/control", {
    method: "POST",
    body: JSON.stringify({
      requestId: makeRequestId(),
      payload: {
        sku: model,
        device,
        capability,
      },
    }),
  });
};

const tryControlGoveePlatform = async (
  settings: AppSettings,
  capability: GoveePlatformCapabilityCommand,
) => {
  try {
    await controlGoveePlatform(settings, capability);
  } catch {
    // Some firmware revisions omit optional RGBIC controls; keep the main command path usable.
  }
};

export const goveeAdapter: LightAdapter = {
  id: "wall",
  async getState(settings) {
    if (usesPlatformApi(settings)) {
      return getPlatformState(settings);
    }

    const apiKey = await getApiKeyOrThrow();
    const { device, model } = settings.wall;
    if (!device || !model) {
      throw new AdapterError("Wall is not configured", "GOVEE_NOT_CONFIGURED");
    }

    const query = new URLSearchParams({ device, model }).toString();
    const response = await requestGovee<GoveeStateResponse>(apiKey, `/devices/state?${query}`);
    return parseGoveeState(response.data);
  },
  async setPower(settings, power) {
    if (usesPlatformApi(settings)) {
      await controlGoveePlatform(settings, {
        type: "devices.capabilities.on_off",
        instance: "powerSwitch",
        value: power ? 1 : 0,
      });
      return { power, source: "device" };
    }

    await controlGovee(settings, { name: "turn", value: power ? "on" : "off" });
    return { power, source: "device" };
  },
  async setBrightness(settings, brightness) {
    if (usesPlatformApi(settings)) {
      await controlGoveePlatform(settings, {
        type: "devices.capabilities.range",
        instance: "brightness",
        value: brightness,
      });
      await tryControlGoveePlatform(settings, {
        type: "devices.capabilities.segment_color_setting",
        instance: "segmentedBrightness",
        value: {
          segment: H61D5_SEGMENTS,
          brightness,
        },
      });
      return { brightness, source: "device" };
    }

    await controlGovee(settings, { name: "brightness", value: brightness });
    return { brightness, source: "device" };
  },
  async setColor(settings, hex) {
    const normalized = normalizeHex(hex);
    if (!normalized) {
      throw new AdapterError("Invalid hex color", "INVALID_HEX");
    }

    if (usesPlatformApi(settings)) {
      const rgb = toBedEquivalentRgb(hexToRgb(normalized));
      const packedRgb = rgbToPackedInt(rgb);

      await tryControlGoveePlatform(settings, {
        type: "devices.capabilities.toggle",
        instance: "gradientToggle",
        value: 0,
      });
      await controlGoveePlatform(settings, {
        type: "devices.capabilities.color_setting",
        instance: "colorRgb",
        value: packedRgb,
      });
      await tryControlGoveePlatform(settings, {
        type: "devices.capabilities.segment_color_setting",
        instance: "segmentedColorRgb",
        value: {
          segment: H61D5_SEGMENTS,
          rgb: packedRgb,
        },
      });
      return { hex: normalized, mode: "color", source: "device" };
    }

    await controlGovee(settings, {
      name: "color",
      value: toBedEquivalentRgb(hexToRgb(normalized)),
    });
    return { hex: normalized, mode: "color", source: "device" };
  },
  async setWhite(settings, warmth) {
    if (usesPlatformApi(settings)) {
      await controlGoveePlatform(settings, {
        type: "devices.capabilities.color_setting",
        instance: "colorTemperatureK",
        value: warmthToKelvin(warmth),
      });
      return { warmth, mode: "white", source: "device" };
    }

    await controlGovee(settings, { name: "colorTem", value: warmthToKelvin(warmth) });
    return { warmth, mode: "white", source: "device" };
  },
};
