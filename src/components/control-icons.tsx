import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import React from "react";
import { View } from "react-native";

import { colors } from "@/ui/theme";

type IconName = React.ComponentProps<typeof MaterialCommunityIcons>["name"];

function Icon({ name, color = colors.white, size = 30 }: { name: IconName; color?: string; size?: number }) {
  return <MaterialCommunityIcons name={name} color={color} size={size} />;
}

export function StripIcon({ color = colors.white, size = 34 }: { color?: string; size?: number }) {
  return <Icon name="led-strip-variant" color={color} size={size} />;
}

export function WallIcon({ color = colors.white, size = 34 }: { color?: string; size?: number }) {
  return <Icon name="wall" color={color} size={size} />;
}

export function BedIcon({ color = colors.white, size = 34 }: { color?: string; size?: number }) {
  return <Icon name="bed-king-outline" color={color} size={size} />;
}

export function BothIcon({ color = colors.white, size = 34 }: { color?: string; size?: number }) {
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <MaterialCommunityIcons
        name="wall"
        color={color}
        size={Math.round(size * 0.84)}
        style={{ position: "absolute", top: size * 0.02, opacity: 0.72 }}
      />
      <MaterialCommunityIcons
        name="bed-king-outline"
        color={color}
        size={Math.round(size * 0.76)}
        style={{ position: "absolute", bottom: -size * 0.02 }}
      />
    </View>
  );
}

export function PowerIcon({ color = colors.white, size = 24 }: { color?: string; size?: number }) {
  return <Icon name="power" color={color} size={size} />;
}

export function SunIcon({ color = colors.white, size = 30 }: { color?: string; size?: number }) {
  return <Icon name="brightness-6" color={color} size={size} />;
}

export function ColorWheelIcon({ size = 28 }: { size?: number }) {
  return <Icon name="palette-outline" color={colors.white} size={size} />;
}

export function TemperatureIcon({ size = 28 }: { size?: number }) {
  return <Icon name="thermometer" color={colors.white} size={size} />;
}
