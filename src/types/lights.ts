export type LightId = "wall" | "bed";
export type TargetId = "both" | LightId;
export type ControlMode = "color" | "white";

export type LightState = {
  power: boolean | null;
  brightness: number | null;
  mode: ControlMode | null;
  hex: string | null;
  warmth: number | null;
  reachable: boolean;
  online: boolean | null;
  source: "device" | "intended" | "mock" | "unknown";
  updatedAt: string | null;
  error: string | null;
};

export type LightIntent = {
  power: boolean | null;
  brightness: number;
  mode: ControlMode;
  hex: string;
  warmth: number;
  updatedAt: string | null;
};

export type WallSetup = {
  name: string;
  configured: boolean;
  device: string;
  model: string;
  deviceName: string;
  lastTestedAt: string | null;
  lastError: string | null;
};

export type BedSetup = {
  name: string;
  configured: boolean;
  bleId: string;
  bleName: string;
  lastTestedAt: string | null;
  lastError: string | null;
};

export type AppSettings = {
  setupVersion: 1;
  mockMode: boolean;
  wall: WallSetup;
  bed: BedSetup;
};

export type RecentItem =
  | {
      id: string;
      type: "color";
      hex: string;
      createdAt: string;
    }
  | {
      id: string;
      type: "white";
      warmth: number;
      createdAt: string;
    };

export type RecentInput =
  | {
      type: "color";
      hex: string;
    }
  | {
      type: "white";
      warmth: number;
    };

export type CommandKind = "power" | "brightness" | "color" | "white";

export type LightCommand =
  | {
      kind: "power";
      power: boolean;
    }
  | {
      kind: "brightness";
      brightness: number;
    }
  | {
      kind: "color";
      hex: string;
    }
  | {
      kind: "white";
      warmth: number;
    };

export type CommandResult = {
  lightId: LightId;
  ok: boolean;
  state?: Partial<LightState>;
  error?: string;
};

export type CommandLogEntry = {
  id: string;
  createdAt: string;
  target: TargetId;
  command: LightCommand;
  results: CommandResult[];
};

export type LastFailedCommand = {
  target: TargetId;
  command: LightCommand;
  failedLightIds: LightId[];
  createdAt: string;
} | null;

export type GoveeDevice = {
  device: string;
  model: string;
  deviceName: string;
  controllable: boolean;
  retrievable: boolean;
  supportCmds: string[];
};

export type HueScanDevice = {
  id: string;
  name: string;
  rssi: number | null;
  isLikelyHue: boolean;
};

export type HueCharacteristicInfo = {
  serviceUuid: string;
  uuid: string;
  isReadable: boolean;
  isWritableWithResponse: boolean;
  isWritableWithoutResponse: boolean;
  isNotifiable: boolean;
  isIndicatable: boolean;
};

export const DEFAULT_LIGHT_STATE: LightState = {
  power: null,
  brightness: null,
  mode: null,
  hex: null,
  warmth: null,
  reachable: false,
  online: null,
  source: "unknown",
  updatedAt: null,
  error: null,
};

export const DEFAULT_INTENT: LightIntent = {
  power: null,
  brightness: 70,
  mode: "color",
  hex: "#FF7A2F",
  warmth: 0.35,
  updatedAt: null,
};

export const DEFAULT_SETTINGS: AppSettings = {
  setupVersion: 1,
  mockMode: false,
  wall: {
    name: "Wall",
    configured: false,
    device: "",
    model: "",
    deviceName: "",
    lastTestedAt: null,
    lastError: null,
  },
  bed: {
    name: "Bed",
    configured: false,
    bleId: "",
    bleName: "",
    lastTestedAt: null,
    lastError: null,
  },
};
