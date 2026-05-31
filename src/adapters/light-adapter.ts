import { AppSettings, CommandResult, LightCommand, LightId, LightState } from "@/types/lights";

export type LightAdapter = {
  id: LightId;
  getState(settings: AppSettings): Promise<Partial<LightState>>;
  setPower(settings: AppSettings, power: boolean): Promise<Partial<LightState>>;
  setBrightness(settings: AppSettings, brightness: number): Promise<Partial<LightState>>;
  setColor(settings: AppSettings, hex: string): Promise<Partial<LightState>>;
  setWhite(settings: AppSettings, warmth: number): Promise<Partial<LightState>>;
};

export const runAdapterCommand = async (
  adapter: LightAdapter,
  settings: AppSettings,
  command: LightCommand,
): Promise<CommandResult> => {
  try {
    const state = await (async () => {
      if (command.kind === "power") {
        return adapter.setPower(settings, command.power);
      }
      if (command.kind === "brightness") {
        return adapter.setBrightness(settings, command.brightness);
      }
      if (command.kind === "color") {
        return adapter.setColor(settings, command.hex);
      }
      return adapter.setWhite(settings, command.warmth);
    })();

    return {
      lightId: adapter.id,
      ok: true,
      state: {
        ...state,
        reachable: true,
        error: null,
        updatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown adapter error";
    return {
      lightId: adapter.id,
      ok: false,
      error: message,
      state: {
        reachable: false,
        error: message,
        updatedAt: new Date().toISOString(),
      },
    };
  }
};
