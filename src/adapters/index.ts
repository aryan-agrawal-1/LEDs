import { goveeAdapter } from "@/adapters/govee-api";
import { hueBleAdapter } from "@/adapters/hue-ble";
import { LightAdapter } from "@/adapters/light-adapter";
import { createMockAdapter } from "@/adapters/mock-adapter";
import { AppSettings, LightId } from "@/types/lights";

export const getAdapter = (id: LightId, settings: AppSettings): LightAdapter => {
  if (settings.mockMode) {
    return createMockAdapter(id);
  }
  return id === "wall" ? goveeAdapter : hueBleAdapter;
};
