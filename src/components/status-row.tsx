import React from "react";
import { View } from "react-native";

import { AppText, MutedText } from "@/components/ui";
import { colors } from "@/ui/theme";
import { LightState } from "@/types/lights";

export function StatusRow({
  name,
  state,
  configured,
}: {
  name: string;
  state: LightState;
  configured: boolean;
}) {
  const dotColor = !configured ? colors.dim : state.reachable ? colors.success : colors.danger;
  const label = !configured
    ? "Not configured"
    : state.reachable
      ? `${state.power === null ? "Unknown" : state.power ? "On" : "Off"}${
          state.brightness ? ` · ${state.brightness}%` : ""
        }`
      : state.error || "Unreachable";

  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 9, flex: 1 }}>
        <View style={{ width: 9, height: 9, borderRadius: 999, backgroundColor: dotColor }} />
        <AppText style={{ fontWeight: "600" }}>{name}</AppText>
      </View>
      <MutedText selectable style={{ flexShrink: 1, textAlign: "right" }}>
        {label}
      </MutedText>
    </View>
  );
}
