import type { Characteristic, Device, Service } from "react-native-ble-plx";

import { LightAdapter } from "@/adapters/light-adapter";
import { base64ToBytes, bytesToBase64 } from "@/lib/base64";
import {
  brightnessToByte,
  byteToBrightness,
  hexToRgb,
  miredToWarmth,
  normalizeHex,
  rgbToHex,
  rgbToXy,
  warmthToMired,
  xyToRgb,
} from "@/lib/color";
import { AdapterError } from "@/lib/errors";
import { AppSettings, HueCharacteristicInfo, HueScanDevice, LightState } from "@/types/lights";

const UUID_HUE_IDENTIFIER = "0000fe0f-0000-1000-8000-00805f9b34fb";
const UUID_POWER = "932c32bd-0002-47a2-835a-a8d455b859dd";
const UUID_BRIGHTNESS = "932c32bd-0003-47a2-835a-a8d455b859dd";
const UUID_TEMPERATURE = "932c32bd-0004-47a2-835a-a8d455b859dd";
const UUID_XY_COLOUR = "932c32bd-0005-47a2-835a-a8d455b859dd";
const UUID_EFFECTS = "932c32bd-0007-47a2-835a-a8d455b859dd";

const EFFECT_ONOFF = [0x01, 0x01];
const EFFECT_BRIGHTNESS = [0x02, 0x01];
const EFFECT_TEMPERATURE = [0x03, 0x02];
const EFFECT_COLOUR_XY = [0x04, 0x04];
const ATT_INSUFFICIENT_ENCRYPTION = "15";
const HUE_PAIRING_HINT =
  "Hue is rejecting protected controls because the BLE link is not encrypted. Put the light in pairing mode from the Hue app with Settings > Voice Assistants > Amazon Alexa or Google Home > Make Discoverable, then retry in LEDs and accept any iOS Bluetooth pairing prompt.";

type BleManagerType = import("react-native-ble-plx").BleManager;
type BleLikeError = Error & {
  errorCode?: number | string | null;
  attErrorCode?: number | string | null;
  iosErrorCode?: number | string | null;
  androidErrorCode?: number | string | null;
  reason?: string | null;
};

let manager: BleManagerType | null = null;
const characteristicServiceCache = new Map<string, string>();
let cachedBedState: Partial<LightState> = {};
const subscriptionCache = new Map<string, Array<{ remove: () => void }>>();
let lastPrimeErrors: string[] = [];

const describeBleError = (error: unknown) => {
  if (!(error instanceof Error)) {
    return String(error);
  }

  const bleError = error as BleLikeError;
  const details = [
    bleError.errorCode !== undefined && bleError.errorCode !== null ? `errorCode=${bleError.errorCode}` : null,
    bleError.attErrorCode !== undefined && bleError.attErrorCode !== null ? `attErrorCode=${bleError.attErrorCode}` : null,
    bleError.iosErrorCode !== undefined && bleError.iosErrorCode !== null ? `iosErrorCode=${bleError.iosErrorCode}` : null,
    bleError.androidErrorCode !== undefined && bleError.androidErrorCode !== null ? `androidErrorCode=${bleError.androidErrorCode}` : null,
    bleError.reason ? `reason=${bleError.reason}` : null,
  ].filter(Boolean);

  if (!details.length) {
    return error.message;
  }

  return `${error.message} (${details.join(", ")})`;
};

const isInsufficientEncryptionError = (error: unknown) => {
  if (!(error instanceof Error)) {
    return false;
  }

  const bleError = error as BleLikeError;
  const values = [
    bleError.attErrorCode,
    bleError.iosErrorCode,
    bleError.androidErrorCode,
    bleError.reason,
    error.message,
  ]
    .filter((value) => value !== undefined && value !== null)
    .map((value) => String(value).toLowerCase());

  return (
    String(bleError.attErrorCode) === ATT_INSUFFICIENT_ENCRYPTION ||
    values.some((value) => value.includes("insufficient encryption") || value.includes("encryption is insufficient"))
  );
};

const withHuePairingHint = (message: string, errors: unknown[]) => {
  if (!errors.some(isInsufficientEncryptionError)) {
    return message;
  }
  return `${message}. ${HUE_PAIRING_HINT}`;
};

const getBleManager = async () => {
  if (manager) {
    return manager;
  }
  const mod = await import("react-native-ble-plx");
  manager = new mod.BleManager();
  return manager;
};

const isLikelyHueDevice = (device: Device) => {
  const name = `${device.name ?? ""} ${device.localName ?? ""}`.toLowerCase();
  const serviceUuids = device.serviceUUIDs?.map((uuid) => uuid.toLowerCase()) ?? [];
  return name.includes("hue") || serviceUuids.includes(UUID_HUE_IDENTIFIER);
};

export const scanHueDevices = async (showAll = false, scanMs = 8000): Promise<HueScanDevice[]> => {
  const ble = await getBleManager();
  const devices = new Map<string, HueScanDevice>();

  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      ble.stopDeviceScan();
      resolve(Array.from(devices.values()).sort((a, b) => Number(b.isLikelyHue) - Number(a.isLikelyHue)));
    }, scanMs);

    ble.startDeviceScan(null, { allowDuplicates: false }, (error, device) => {
      if (error) {
        clearTimeout(timeout);
        ble.stopDeviceScan();
        reject(new AdapterError(error.message, "HUE_SCAN_FAILED"));
        return;
      }
      if (!device) return;

      const isLikelyHue = isLikelyHueDevice(device);
      if (!showAll && !isLikelyHue) return;

      devices.set(device.id, {
        id: device.id,
        name: device.name ?? device.localName ?? "Unnamed BLE device",
        rssi: device.rssi ?? null,
        isLikelyHue,
      });
    });
  });
};

const configuredBedId = (settings: AppSettings) => {
  const id = settings.bed.bleId;
  if (!id) {
    throw new AdapterError("Bed is not configured", "HUE_NOT_CONFIGURED");
  }
  return id;
};

const connect = async (settings: AppSettings) => {
  const id = configuredBedId(settings);
  const ble = await getBleManager();
  const existing = await ble.isDeviceConnected(id).catch(() => false);
  if (!existing) {
    for (const subscription of subscriptionCache.get(id) ?? []) {
      subscription.remove();
    }
    subscriptionCache.delete(id);
  }
  const device = existing ? await ble.devices([id]).then((items) => items[0]) : await ble.connectToDevice(id, { timeout: 12000 });
  if (!device) {
    throw new AdapterError("Could not connect to Bed", "HUE_CONNECT_FAILED");
  }
  const discovered = await device.discoverAllServicesAndCharacteristics();
  await primeHueSubscriptions(discovered);
  return discovered;
};

const readCharacteristic = async (device: Device, charUuid: string) => {
  const characteristic = await resolveCharacteristic(device, charUuid);
  const value = await device.readCharacteristicForService(characteristic.serviceUUID, charUuid);
  return base64ToBytes(value.value ?? "");
};

const writeCharacteristic = async (device: Device, charUuid: string, bytes: number[]) => {
  const characteristic = await resolveCharacteristic(device, charUuid);
  await device.writeCharacteristicWithResponseForService(
    characteristic.serviceUUID,
    charUuid,
    bytesToBase64(bytes),
  );
};

const writeCharacteristicWithoutResponse = async (device: Device, charUuid: string, bytes: number[]) => {
  const characteristic = await resolveCharacteristic(device, charUuid);
  await device.writeCharacteristicWithoutResponseForService(
    characteristic.serviceUUID,
    charUuid,
    bytesToBase64(bytes),
  );
};

const writeCharacteristicBestEffort = async (device: Device, charUuid: string, bytes: number[]) => {
  const characteristic = await resolveCharacteristic(device, charUuid);

  // HueBLE writes with response. For Hue's protected control characteristics, write-without-response can be queued by iOS while the light still ignores it
  // if the BLE link is not encrypted, so it is not a reliable success signal :(
  if (characteristic.isWritableWithResponse) {
    await writeCharacteristic(device, charUuid, bytes);
    return;
  }
  if (characteristic.isWritableWithoutResponse) {
    throw new AdapterError(
      `Hue characteristic only supports unconfirmed writes, which cannot prove the light accepted the command: ${charUuid}`,
      "HUE_UNCONFIRMED_WRITE_ONLY",
    );
  }
  throw new AdapterError(`Hue characteristic is not writable: ${charUuid}`, "HUE_NOT_WRITABLE");
};

const withDirectFallback = async (
  device: Device,
  directUuid: string,
  directBytes: number[],
  effectBytes: number[],
) => {
  try {
    await writeCharacteristicBestEffort(device, UUID_EFFECTS, effectBytes);
    return;
  } catch (effectError) {
    try {
      await writeCharacteristicBestEffort(device, directUuid, directBytes);
      return;
    } catch (directError) {
      const effectMessage = describeBleError(effectError);
      const directMessage = describeBleError(directError);
      throw new AdapterError(
        withHuePairingHint(
          `Hue write failed via effects endpoint and direct endpoint. Effects: ${effectMessage}. Direct: ${directMessage}`,
          [effectError, directError],
        ),
        "HUE_WRITE_FAILED",
      );
    }
  }
};

const withEffectFallback = async (
  device: Device,
  directUuid: string,
  directBytes: number[],
  effectBytes: number[],
) => {
  try {
    await writeCharacteristicBestEffort(device, directUuid, directBytes);
    return;
  } catch (directError) {
    try {
      await writeCharacteristicBestEffort(device, UUID_EFFECTS, effectBytes);
      return;
    } catch (effectError) {
      const directMessage = describeBleError(directError);
      const effectMessage = describeBleError(effectError);
      throw new AdapterError(
        withHuePairingHint(
          `Hue write failed via direct endpoint and effects endpoint. Direct: ${directMessage}. Effects: ${effectMessage}`,
          [directError, effectError],
        ),
        "HUE_WRITE_FAILED",
      );
    }
  }
};

const u16le = (value: number) => [value & 0xff, (value >> 8) & 0xff];

const effectCommand = (command: number[], value: number[]) => [...command, ...value];

const applyNotificationValue = (uuid: string, valueBase64: string | null | undefined) => {
  const bytes = base64ToBytes(valueBase64 ?? "");
  if (!bytes.length) return;

  if (uuid === UUID_POWER) {
    cachedBedState = { ...cachedBedState, power: Boolean(bytes[0]) };
  } else if (uuid === UUID_BRIGHTNESS) {
    cachedBedState = { ...cachedBedState, brightness: byteToBrightness(bytes[0] ?? 1) };
  } else if (uuid === UUID_TEMPERATURE && bytes.length >= 2) {
    const mired = ((bytes[1] ?? 0) << 8) | (bytes[0] ?? 0);
    if (mired !== 0xffff) {
      cachedBedState = { ...cachedBedState, warmth: miredToWarmth(mired), mode: "white" };
    }
  } else if (uuid === UUID_XY_COLOUR && bytes.length >= 4) {
    const rawX = ((bytes[1] ?? 0) << 8) | (bytes[0] ?? 0);
    const rawY = ((bytes[3] ?? 0) << 8) | (bytes[2] ?? 0);
    if (rawX !== 0xffff && rawY !== 0xffff) {
      cachedBedState = {
        ...cachedBedState,
        hex: rgbToHex(xyToRgb({ x: rawX / 0xffff, y: rawY / 0xffff })),
        mode: "color",
      };
    }
  } else if (uuid === UUID_EFFECTS) {
    cachedBedState = {
      ...cachedBedState,
      ...parseEffectsState(bytes),
    };
  }
};

const primeHueSubscriptions = async (device: Device) => {
  if (subscriptionCache.has(device.id)) {
    return;
  }

  const subscriptions: Array<{ remove: () => void }> = [];
  const errors: string[] = [];

  for (const uuid of [UUID_POWER, UUID_BRIGHTNESS, UUID_TEMPERATURE, UUID_XY_COLOUR, UUID_EFFECTS]) {
    const characteristic = await resolveCharacteristic(device, uuid).catch(() => null);
    if (!characteristic || (!characteristic.isNotifiable && !characteristic.isIndicatable)) {
      continue;
    }

    try {
      const subscription = device.monitorCharacteristicForService(
        characteristic.serviceUUID,
        uuid,
        (error, nextCharacteristic) => {
          if (error) {
            errors.push(`${uuid}: ${describeBleError(error)}`);
            lastPrimeErrors = errors;
            return;
          }
          applyNotificationValue(uuid, nextCharacteristic?.value);
        },
        `hue-prime-${uuid}`,
      );
      subscriptions.push(subscription);
    } catch (error) {
      errors.push(`${uuid}: ${describeBleError(error)}`);
    }
  }

  subscriptionCache.set(device.id, subscriptions);
  lastPrimeErrors = errors;
  await new Promise((resolve) => setTimeout(resolve, 800));
};

const readStateForCompositeWrite = async (device: Device) => {
  const state = await readBestAvailableState(device).catch(() => cachedBedState);
  cachedBedState = {
    ...cachedBedState,
    ...state,
  };
  return cachedBedState;
};

const effectPowerByte = (state: Partial<LightState>) => {
  if (state.power === false) {
    return 0x00;
  }
  return 0x01;
};

const effectBrightnessByte = (state: Partial<LightState>) => {
  if (typeof state.brightness === "number") {
    return brightnessToByte(state.brightness);
  }
  return brightnessToByte(70);
};

const colourEffectPayload = (xyBytes: number[], state: Partial<LightState>) => [
  ...EFFECT_ONOFF,
  effectPowerByte(state),
  ...EFFECT_BRIGHTNESS,
  effectBrightnessByte(state),
  ...EFFECT_COLOUR_XY,
  ...xyBytes,
];

const temperatureEffectPayload = (temperatureBytes: number[], state: Partial<LightState>) => [
  ...EFFECT_ONOFF,
  effectPowerByte(state),
  ...EFFECT_BRIGHTNESS,
  effectBrightnessByte(state),
  ...EFFECT_TEMPERATURE,
  ...temperatureBytes,
];

const brightnessEffectPayload = (brightness: number, state: Partial<LightState>) => [
  ...EFFECT_ONOFF,
  effectPowerByte(state),
  ...EFFECT_BRIGHTNESS,
  brightnessToByte(brightness),
];

const parseEffectsState = (bytes: number[]): Partial<LightState> => {
  const state: Partial<LightState> = {};

  if (bytes.length === 18 || bytes.length === 12) {
    state.power = Boolean(bytes[2]);
    state.brightness = byteToBrightness(bytes[5] ?? 1);
    const rawX = ((bytes[9] ?? 0) << 8) | (bytes[8] ?? 0);
    const rawY = ((bytes[11] ?? 0) << 8) | (bytes[10] ?? 0);
    if (rawX !== 0xffff && rawY !== 0xffff) {
      state.hex = rgbToHex(xyToRgb({ x: rawX / 0xffff, y: rawY / 0xffff }));
      state.mode = "color";
    }
  } else if (bytes.length === 16 || bytes.length === 10) {
    state.power = Boolean(bytes[2]);
    state.brightness = byteToBrightness(bytes[5] ?? 1);
    const mired = ((bytes[9] ?? 0) << 8) | (bytes[8] ?? 0);
    if (mired !== 0xffff) {
      state.warmth = miredToWarmth(mired);
      state.mode = "white";
    }
  }

  return state;
};

const resolveCharacteristic = async (device: Device, charUuid: string): Promise<Characteristic> => {
  const cachedServiceUuid = characteristicServiceCache.get(charUuid);
  if (cachedServiceUuid) {
    const chars = await device.characteristicsForService(cachedServiceUuid).catch(() => []);
    const found = chars.find((char) => char.uuid.toLowerCase() === charUuid);
    if (found) {
      return found;
    }
    characteristicServiceCache.delete(charUuid);
  }

  const services: Service[] = await device.services();
  for (const service of services) {
    const chars = await device.characteristicsForService(service.uuid).catch(() => []);
    const found = chars.find((char) => char.uuid.toLowerCase() === charUuid);
    if (found) {
      characteristicServiceCache.set(charUuid, service.uuid);
      return found;
    }
  }

  throw new AdapterError(`Hue characteristic not found: ${charUuid}`, "HUE_CHARACTERISTIC_MISSING");
};

const readBestAvailableState = async (device: Device): Promise<Partial<LightState>> => {
  const state: Partial<LightState> = {
    reachable: true,
    source: "device",
    updatedAt: new Date().toISOString(),
    error: null,
  };
  const readErrors: unknown[] = [];

  const tryReadCharacteristic = async (uuid: string) => {
    try {
      return await readCharacteristic(device, uuid);
    } catch (error) {
      readErrors.push(error);
      return null;
    }
  };

  const power = await tryReadCharacteristic(UUID_POWER);
  if (power) {
    state.power = Boolean(power[0]);
  }

  const brightness = await tryReadCharacteristic(UUID_BRIGHTNESS);
  if (brightness) {
    state.brightness = byteToBrightness(brightness[0] ?? 1);
  }

  const temperature = await tryReadCharacteristic(UUID_TEMPERATURE);
  if (temperature && temperature.length >= 2) {
    const mired = (temperature[1] << 8) | temperature[0];
    if (mired !== 0xffff) {
      state.warmth = miredToWarmth(mired);
      state.mode = "white";
    }
  }

  const xy = await tryReadCharacteristic(UUID_XY_COLOUR);
  if (xy && xy.length >= 4) {
    const rawX = (xy[1] << 8) | xy[0];
    const rawY = (xy[3] << 8) | xy[2];
    if (rawX !== 0xffff && rawY !== 0xffff) {
      state.hex = rgbToHex(xyToRgb({ x: rawX / 0xffff, y: rawY / 0xffff }));
      state.mode = "color";
    }
  }

  const effects = await tryReadCharacteristic(UUID_EFFECTS);
  if (effects) {
    Object.assign(state, parseEffectsState(effects));
  }

  const hasProtectedState =
    state.power !== undefined ||
    state.brightness !== undefined ||
    state.mode !== undefined ||
    state.hex !== undefined ||
    state.warmth !== undefined;
  if (!hasProtectedState && readErrors.some(isInsufficientEncryptionError)) {
    throw new AdapterError(
      withHuePairingHint("Hue state read failed because every protected Bed characteristic requires encryption", readErrors),
      "HUE_PAIRING_REQUIRED",
    );
  }

  return state;
};

export const inspectHueCharacteristics = async (settings: AppSettings): Promise<HueCharacteristicInfo[]> => {
  const device = await connect(settings);
  const services = await device.services();
  const rows: HueCharacteristicInfo[] = [];

  for (const service of services) {
    const characteristics = await device.characteristicsForService(service.uuid).catch(() => []);
    for (const characteristic of characteristics) {
      rows.push({
        serviceUuid: service.uuid,
        uuid: characteristic.uuid,
        isReadable: characteristic.isReadable,
        isWritableWithResponse: characteristic.isWritableWithResponse,
        isWritableWithoutResponse: characteristic.isWritableWithoutResponse,
        isNotifiable: characteristic.isNotifiable,
        isIndicatable: characteristic.isIndicatable,
      });
    }
  }

  return rows;
};

export const inspectHuePrimeErrors = () => lastPrimeErrors;

export const probeHueWrites = async (settings: AppSettings) => {
  const device = await connect(settings);
  const probes = [
    {
      label: "power direct with response",
      uuid: UUID_POWER,
      value: [1],
      response: true,
    },
    {
      label: "power direct without response",
      uuid: UUID_POWER,
      value: [1],
      response: false,
    },
    {
      label: "power effects with response",
      uuid: UUID_EFFECTS,
      value: effectCommand(EFFECT_ONOFF, [1]),
      response: true,
    },
    {
      label: "power effects without response",
      uuid: UUID_EFFECTS,
      value: effectCommand(EFFECT_ONOFF, [1]),
      response: false,
    },
  ];

  const results = [];
  await primeHueSubscriptions(device);

  for (const probe of probes) {
    try {
      const characteristic = await resolveCharacteristic(device, probe.uuid);
      if (probe.response) {
        await writeCharacteristic(device, probe.uuid, probe.value);
      } else {
        await writeCharacteristicWithoutResponse(device, probe.uuid, probe.value);
      }
      const readback = await readCharacteristic(device, UUID_POWER).catch((error) => ({
        error: describeBleError(error),
      }));
      results.push({
        ...probe,
        serviceUuid: characteristic.serviceUUID,
        characteristic: {
          isReadable: characteristic.isReadable,
          isWritableWithResponse: characteristic.isWritableWithResponse,
          isWritableWithoutResponse: characteristic.isWritableWithoutResponse,
          isNotifiable: characteristic.isNotifiable,
          isIndicatable: characteristic.isIndicatable,
        },
        valueHex: probe.value.map((byte) => byte.toString(16).padStart(2, "0")).join(" "),
        readback,
        ok: true,
      });
    } catch (error) {
      results.push({
        ...probe,
        valueHex: probe.value.map((byte) => byte.toString(16).padStart(2, "0")).join(" "),
        ok: false,
        error: describeBleError(error),
      });
    }
  }

  return results;
};

export const hueBleAdapter: LightAdapter = {
  id: "bed",
  async getState(settings) {
    const device = await connect(settings);
    const state = await readBestAvailableState(device);
    cachedBedState = {
      ...cachedBedState,
      ...state,
    };
    return state;
  },
  async setPower(settings, power) {
    const device = await connect(settings);
    const value = [power ? 1 : 0];
    await withEffectFallback(device, UUID_POWER, value, effectCommand(EFFECT_ONOFF, value));
    cachedBedState = {
      ...cachedBedState,
      power,
    };
    return { power, source: "device" };
  },
  async setBrightness(settings, brightness) {
    const device = await connect(settings);
    const value = [brightnessToByte(brightness)];
    const state = await readStateForCompositeWrite(device);
    await withEffectFallback(device, UUID_BRIGHTNESS, value, brightnessEffectPayload(brightness, state));
    cachedBedState = {
      ...cachedBedState,
      brightness,
    };
    return { brightness, source: "device" };
  },
  async setColor(settings, hex) {
    const normalized = normalizeHex(hex);
    if (!normalized) {
      throw new AdapterError("Invalid hex color", "INVALID_HEX");
    }
    const device = await connect(settings);
    const xy = rgbToXy(hexToRgb(normalized));
    const rawX = Math.round(xy.x * 0xffff);
    const rawY = Math.round(xy.y * 0xffff);
    const value = [...u16le(rawX), ...u16le(rawY)];
    const state = await readStateForCompositeWrite(device);
    await withDirectFallback(device, UUID_XY_COLOUR, value, colourEffectPayload(value, state));
    cachedBedState = {
      ...cachedBedState,
      hex: normalized,
      mode: "color",
    };
    return { hex: normalized, mode: "color", source: "device" };
  },
  async setWhite(settings, warmth) {
    const device = await connect(settings);
    const mired = warmthToMired(warmth);
    const value = u16le(mired);
    const state = await readStateForCompositeWrite(device);
    await withDirectFallback(device, UUID_TEMPERATURE, value, temperatureEffectPayload(value, state));
    cachedBedState = {
      ...cachedBedState,
      warmth,
      mode: "white",
    };
    return { warmth, mode: "white", source: "device" };
  },
};
