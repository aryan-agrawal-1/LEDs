const GOVEE_V1_BASE_URL = "https://developer-api.govee.com/v1";
const GOVEE_PLATFORM_BASE_URL = "https://openapi.api.govee.com/router/api/v1";

const apiKey = process.env.GOVEE_API_KEY;
const preferredSku = process.env.GOVEE_SKU ?? "H61D5";
const preferredDevice = process.env.GOVEE_DEVICE ?? "";

if (!apiKey) {
  throw new Error("Set GOVEE_API_KEY before running this probe.");
}

const colors = [
  "#FF0000",
  "#FF000C",
  "#FF0020",
  "#800000",
  "#00FF00",
  "#0CFF00",
  "#20FF00",
  "#008000",
  "#0000FF",
  "#FF00FF",
  "#FFFF00",
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const request = async (url, options = {}) => {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "Govee-API-Key": apiKey,
      ...(options.headers ?? {}),
    },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || (typeof body.code === "number" && body.code !== 200)) {
    throw new Error(`${url} failed: ${JSON.stringify(body)}`);
  }
  return body;
};

const hexToRgb = (hex) => {
  const value = hex.replace("#", "");
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
};

const rgbToHex = ({ r, g, b }) => {
  const toPart = (value) => Math.round(value).toString(16).padStart(2, "0");
  return `#${toPart(r)}${toPart(g)}${toPart(b)}`.toUpperCase();
};

const rgbToPacked = ({ r, g, b }) => (r << 16) + (g << 8) + b;

const packedToRgb = (value) => ({
  r: (value >> 16) & 0xff,
  g: (value >> 8) & 0xff,
  b: value & 0xff,
});

const rgbToFullValue = (rgb) => {
  const max = Math.max(rgb.r, rgb.g, rgb.b);
  if (max <= 0 || max >= 255) return rgb;
  const scale = 255 / max;
  return {
    r: Math.round(rgb.r * scale),
    g: Math.round(rgb.g * scale),
    b: Math.round(rgb.b * scale),
  };
};

const controlPlatform = async (device, capability) => {
  return request(`${GOVEE_PLATFORM_BASE_URL}/device/control`, {
    method: "POST",
    body: JSON.stringify({
      requestId: `leds-probe-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      payload: {
        sku: device.sku,
        device: device.device,
        capability,
      },
    }),
  });
};

const getPlatformState = async (device) => {
  const response = await request(`${GOVEE_PLATFORM_BASE_URL}/device/state`, {
    method: "POST",
    body: JSON.stringify({
      requestId: `leds-state-${Date.now()}-${Math.random().toString(16).slice(2)}`,
      payload: {
        sku: device.sku,
        device: device.device,
      },
    }),
  });
  return response.payload?.capabilities ?? [];
};

const findStateValue = (state, instance) => {
  return state.find((capability) => capability.instance === instance)?.state?.value;
};

const getV1State = async (device) => {
  const query = new URLSearchParams({ device: device.device, model: device.sku }).toString();
  const response = await request(`${GOVEE_V1_BASE_URL}/devices/state?${query}`);
  return response.data?.properties ?? [];
};

const findV1Value = (state, key) => {
  const property = state.find((item) => Object.prototype.hasOwnProperty.call(item, key));
  return property?.[key];
};

const getDevice = async () => {
  const response = await request(`${GOVEE_PLATFORM_BASE_URL}/user/devices`);
  const devices = response.data ?? [];
  const device = devices.find(
    (item) =>
      item.sku === preferredSku &&
      (!preferredDevice || item.device.toUpperCase() === preferredDevice.toUpperCase()),
  );
  if (!device) {
    throw new Error(`Could not find ${preferredSku}${preferredDevice ? ` / ${preferredDevice}` : ""}.`);
  }
  return device;
};

const segmentRangeFor = (device, instance) => {
  const capability = device.capabilities?.find((item) => item.instance === instance);
  const field = capability?.parameters?.fields?.find((item) => item.fieldName === "segment");
  const min = field?.elementRange?.min ?? 0;
  const max = field?.elementRange?.max ?? 0;
  return Array.from({ length: max - min + 1 }, (_, index) => min + index);
};

const summarizeState = async (device) => {
  const platformState = await getPlatformState(device);
  const v1State = await getV1State(device).catch(() => []);
  const colorRgb = findStateValue(platformState, "colorRgb");
  const v1Color = findV1Value(v1State, "color");
  return {
    platformHex: typeof colorRgb === "number" ? rgbToHex(packedToRgb(colorRgb)) : String(colorRgb),
    platformBrightness: findStateValue(platformState, "brightness"),
    gradientToggle: findStateValue(platformState, "gradientToggle"),
    segmentedColorRgb: JSON.stringify(findStateValue(platformState, "segmentedColorRgb")),
    v1Hex: v1Color && typeof v1Color === "object" ? rgbToHex(v1Color) : String(v1Color),
    v1Brightness: findV1Value(v1State, "brightness"),
  };
};

const main = async () => {
  const device = await getDevice();
  const segments = segmentRangeFor(device, "segmentedColorRgb");

  console.log(`Device: ${device.deviceName} (${device.sku})`);
  console.log(`Segments: ${segments.join(",")}`);
  console.log("");

  await controlPlatform(device, {
    type: "devices.capabilities.on_off",
    instance: "powerSwitch",
    value: 1,
  });
  await controlPlatform(device, {
    type: "devices.capabilities.range",
    instance: "brightness",
    value: 100,
  });

  console.log("Input    Sent     Packed    Platform  Bright  SegState  V1");
  console.log("-------  -------  --------  --------  ------  --------  -------");

  for (const inputHex of colors) {
    const sentRgb = rgbToFullValue(hexToRgb(inputHex));
    const sentHex = rgbToHex(sentRgb);
    const packed = rgbToPacked(sentRgb);

    await controlPlatform(device, {
      type: "devices.capabilities.toggle",
      instance: "gradientToggle",
      value: 0,
    }).catch(() => undefined);
    await controlPlatform(device, {
      type: "devices.capabilities.color_setting",
      instance: "colorRgb",
      value: packed,
    });
    await controlPlatform(device, {
      type: "devices.capabilities.segment_color_setting",
      instance: "segmentedColorRgb",
      value: {
        segment: segments,
        rgb: packed,
      },
    }).catch((error) => {
      console.log(`segment write failed for ${inputHex}: ${error.message}`);
    });

    await sleep(5200);
    const state = await summarizeState(device);

    console.log(
      `${inputHex.padEnd(7)}  ${sentHex.padEnd(7)}  ${String(packed).padEnd(8)}  ${state.platformHex.padEnd(8)}  ${String(
        state.platformBrightness,
      ).padEnd(6)}  ${state.segmentedColorRgb.padEnd(8)}  ${state.v1Hex}`,
    );
  }
};

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
