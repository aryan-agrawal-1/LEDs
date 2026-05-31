const HEX_PATTERN = /^#?[0-9a-f]{6}$/i;

export type Rgb = {
  r: number;
  g: number;
  b: number;
};

export type Xy = {
  x: number;
  y: number;
};

const clamp = (value: number, min: number, max: number) => {
  return Math.min(max, Math.max(min, value));
};

export const clampPercent = (value: number) => Math.round(clamp(value, 1, 100));

export const normalizeHex = (value: string) => {
  const trimmed = value.trim();
  if (!HEX_PATTERN.test(trimmed)) {
    return null;
  }
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return withHash.toUpperCase();
};

export const hexToRgb = (hex: string): Rgb => {
  const normalized = normalizeHex(hex) ?? "#FFFFFF";
  const value = normalized.slice(1);
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16),
  };
};

export const rgbToHex = ({ r, g, b }: Rgb) => {
  const toPart = (part: number) => clamp(Math.round(part), 0, 255).toString(16).padStart(2, "0");
  return `#${toPart(r)}${toPart(g)}${toPart(b)}`.toUpperCase();
};

const clampByte = (value: number) => clamp(Math.round(value), 0, 255);

export const rgbToPackedInt = ({ r, g, b }: Rgb) => {
  return (clampByte(r) << 16) + (clampByte(g) << 8) + clampByte(b);
};

export const packedIntToRgb = (value: number): Rgb => {
  const normalized = clamp(Math.round(value), 0, 0xffffff);
  return {
    r: (normalized >> 16) & 0xff,
    g: (normalized >> 8) & 0xff,
    b: normalized & 0xff,
  };
};

export const rgbToFullValue = (rgb: Rgb): Rgb => {
  const max = Math.max(rgb.r, rgb.g, rgb.b);
  if (max <= 0 || max >= 255) {
    return rgb;
  }
  const scale = 255 / max;
  return {
    r: clamp(Math.round(rgb.r * scale), 0, 255),
    g: clamp(Math.round(rgb.g * scale), 0, 255),
    b: clamp(Math.round(rgb.b * scale), 0, 255),
  };
};

export const brightnessToByte = (brightness: number) => {
  return clamp(Math.round((clampPercent(brightness) / 100) * 254), 1, 254);
};

export const byteToBrightness = (byte: number) => {
  return clampPercent((clamp(byte, 1, 254) / 254) * 100);
};

export const rgbToXy = (rgb: Rgb): Xy => {
  const convert = (channel: number) => {
    const normalized = channel / 255;
    if (normalized > 0.04045) {
      return Math.pow((normalized + 0.055) / 1.055, 2.4);
    }
    return normalized / 12.92;
  };

  const r = convert(rgb.r);
  const g = convert(rgb.g);
  const b = convert(rgb.b);

  const xValue = r * 0.664511 + g * 0.154324 + b * 0.162028;
  const yValue = r * 0.283881 + g * 0.668433 + b * 0.047685;
  const zValue = r * 0.000088 + g * 0.07231 + b * 0.986039;
  const sum = xValue + yValue + zValue;

  if (sum === 0) {
    return { x: 0.3127, y: 0.329 };
  }

  return {
    x: clamp(xValue / sum, 0, 1),
    y: clamp(yValue / sum, 0, 1),
  };
};

export const xyToRgb = ({ x, y }: Xy): Rgb => {
  if (y <= 0) {
    return { r: 255, g: 255, b: 255 };
  }

  const z = 1 - x - y;
  const Y = 1;
  const X = (Y / y) * x;
  const Z = (Y / y) * z;

  let r = X * 1.656492 - Y * 0.354851 - Z * 0.255038;
  let g = -X * 0.707196 + Y * 1.655397 + Z * 0.036152;
  let b = X * 0.051713 - Y * 0.121364 + Z * 1.01153;

  const max = Math.max(r, g, b);
  if (max > 1) {
    r /= max;
    g /= max;
    b /= max;
  }

  const gamma = (channel: number) => {
    const clipped = clamp(channel, 0, 1);
    if (clipped <= 0.0031308) {
      return 12.92 * clipped;
    }
    return 1.055 * Math.pow(clipped, 1 / 2.4) - 0.055;
  };

  return {
    r: Math.round(gamma(r) * 255),
    g: Math.round(gamma(g) * 255),
    b: Math.round(gamma(b) * 255),
  };
};

export const warmthToMired = (warmth: number) => {
  const normalized = clamp(warmth, 0, 1);
  return Math.round(500 - normalized * (500 - 153));
};

export const miredToWarmth = (mired: number) => {
  return clamp((500 - clamp(mired, 153, 500)) / (500 - 153), 0, 1);
};

export const warmthToKelvin = (warmth: number) => {
  const mired = warmthToMired(warmth);
  return Math.round(1_000_000 / mired);
};

export const kelvinToWarmth = (kelvin: number) => {
  if (!Number.isFinite(kelvin) || kelvin <= 0) {
    return 0.35;
  }
  return miredToWarmth(1_000_000 / kelvin);
};

export const warmthToPreviewHex = (warmth: number) => {
  const t = clamp(warmth, 0, 1);
  const warm = { r: 255, g: 170, b: 86 };
  const cool = { r: 215, g: 235, b: 255 };
  return rgbToHex({
    r: warm.r + (cool.r - warm.r) * t,
    g: warm.g + (cool.g - warm.g) * t,
    b: warm.b + (cool.b - warm.b) * t,
  });
};

export const formatWarmth = (warmth: number) => {
  const kelvin = warmthToKelvin(warmth);
  if (warmth < 0.25) return `Warm · ${kelvin}K`;
  if (warmth > 0.72) return `Cool · ${kelvin}K`;
  return `Neutral · ${kelvin}K`;
};
