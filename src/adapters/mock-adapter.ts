import {
  AppSettings,
  DEFAULT_INTENT,
  LightId,
  LightState,
} from "@/types/lights";
import { LightAdapter } from "@/adapters/light-adapter";

const makeState = (id: LightId): LightState => ({
  power: true,
  brightness: id === "wall" ? 72 : 46,
  mode: "color",
  hex: id === "wall" ? "#FF7A2F" : "#4DA3FF",
  warmth: DEFAULT_INTENT.warmth,
  reachable: true,
  online: true,
  source: "mock",
  updatedAt: new Date().toISOString(),
  error: null,
});

const mockStates: Record<LightId, LightState> = {
  wall: makeState("wall"),
  bed: makeState("bed"),
};

export const createMockAdapter = (id: LightId): LightAdapter => {
  const update = (partial: Partial<LightState>) => {
    mockStates[id] = {
      ...mockStates[id],
      ...partial,
      reachable: true,
      online: true,
      source: "mock",
      error: null,
      updatedAt: new Date().toISOString(),
    };
    return mockStates[id];
  };

  return {
    id,
    async getState(_settings: AppSettings) {
      return mockStates[id];
    },
    async setPower(_settings: AppSettings, power: boolean) {
      return update({ power });
    },
    async setBrightness(_settings: AppSettings, brightness: number) {
      return update({ brightness });
    },
    async setColor(_settings: AppSettings, hex: string) {
      return update({ hex, mode: "color" });
    },
    async setWhite(_settings: AppSettings, warmth: number) {
      return update({ warmth, mode: "white" });
    },
  };
};
