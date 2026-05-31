import React from "react";
import { Pressable, StyleProp, Text, View, ViewStyle } from "react-native";
import Animated, { FadeInUp, LinearTransition, useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";

import { BedIcon, BothIcon, PowerIcon, WallIcon } from "@/components/control-icons";
import { hexToRgb, normalizeHex } from "@/lib/color";
import { colors, shadow, spacing } from "@/ui/theme";
import { TargetId } from "@/types/lights";

export type TargetPowerState = "on" | "off" | "mixed" | "unknown";

const isBrightHex = (hex: string) => {
  const rgb = hexToRgb(hex);
  return (rgb.r * 299 + rgb.g * 587 + rgb.b * 114) / 1000 > 168;
};

function PowerButton({
  state,
  disabled,
  compact,
  onPress,
}: {
  state: TargetPowerState;
  disabled?: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  const checked = state === "on";
  const size = compact ? 34 : 42;
  const label = checked ? "on" : state === "mixed" ? "partly on" : "off";

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Power ${label}`}
      accessibilityState={{ disabled, selected: checked }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: 999,
        backgroundColor: checked ? colors.white : "rgba(255,255,255,0.16)",
        borderWidth: 1,
        borderColor: checked ? "rgba(255,255,255,0.72)" : "rgba(255,255,255,0.18)",
        opacity: disabled ? 0.45 : pressed ? 0.72 : 1,
        alignItems: "center",
        justifyContent: "center",
        boxShadow: checked ? "0 4px 14px rgba(0,0,0,0.28)" : "none",
      })}
    >
      <PowerIcon color={checked ? colors.black : colors.white} size={compact ? 20 : 24} />
    </Pressable>
  );
}

export function LightTargetCard({
  id,
  name,
  subtitle,
  previewColor,
  powerState,
  configured,
  selected,
  compact,
  index = 0,
  onPress,
  onToggle,
  style,
}: {
  id: TargetId;
  name: string;
  subtitle: string;
  previewColor: string;
  powerState: TargetPowerState;
  configured: boolean;
  selected?: boolean;
  compact?: boolean;
  index?: number;
  onPress: () => void;
  onToggle: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const scale = useSharedValue(1);
  const active = configured && powerState === "on";
  const normalizedPreview = normalizeHex(previewColor) ?? colors.blue;
  const cardColor = active ? normalizedPreview : colors.surface2;
  const bright = active && isBrightHex(cardColor);
  const titleColor = bright ? "#10131A" : colors.text;
  const subtitleColor = bright ? "rgba(16,19,26,0.74)" : colors.muted;
  const iconColor = bright ? "#10131A" : colors.white;
  const TargetIcon = id === "bed" ? BedIcon : id === "wall" ? WallIcon : BothIcon;

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(scale.value, { damping: 18, stiffness: 260 }) }],
  }));

  return (
    <Animated.View
      entering={FadeInUp.delay(index * 45).duration(220)}
      layout={LinearTransition.springify().damping(18).stiffness(180)}
      style={[
        {
          width: compact ? 110 : undefined,
          minHeight: compact ? 118 : 172,
          flex: compact ? undefined : 1,
          borderRadius: spacing.radius,
          backgroundColor: cardColor,
          borderWidth: selected ? 2 : 1,
          borderColor: selected ? colors.accent : active ? "rgba(255,255,255,0.18)" : colors.border,
          overflow: "hidden",
          opacity: configured ? 1 : 0.48,
          ...shadow,
        },
        animatedStyle,
        style,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name} controls`}
        disabled={!configured}
        onPress={onPress}
        onPressIn={() => {
          scale.value = 0.975;
        }}
        onPressOut={() => {
          scale.value = 1;
        }}
        style={{ flex: 1, padding: compact ? 8 : 16, gap: compact ? 6 : 14 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
          <View
            style={{
              width: compact ? 32 : 52,
              height: compact ? 32 : 52,
              borderRadius: spacing.radius,
              backgroundColor: bright ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.12)",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <TargetIcon color={iconColor} size={compact ? 20 : 32} />
          </View>
          {id === "both" ? (
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: bright ? "rgba(16,19,26,0.1)" : "rgba(255,255,255,0.12)",
              }}
            >
              <Text style={{ color: titleColor, fontSize: 11, fontWeight: "500", fontFamily: "System" }}>ALL</Text>
            </View>
          ) : null}
        </View>

        <View style={{ gap: 3 }}>
          <Text numberOfLines={1} style={{ color: titleColor, fontSize: compact ? 15 : 21, fontWeight: "600", letterSpacing: 0, fontFamily: "System" }}>
            {name}
          </Text>
          <Text numberOfLines={1} style={{ color: subtitleColor, fontSize: compact ? 11 : 14, fontWeight: "500", letterSpacing: 0, fontFamily: "System" }}>
            {subtitle}
          </Text>
        </View>
      </Pressable>

      <View
        style={{
          minHeight: compact ? 38 : 58,
          paddingHorizontal: compact ? 8 : 14,
          paddingVertical: compact ? 4 : 12,
          backgroundColor: active ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.03)",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: compact ? "flex-end" : "space-between",
          gap: 10,
        }}
      >
        {!compact ? (
          <Text style={{ color: active ? colors.white : colors.muted, fontSize: 12, fontWeight: "500", fontFamily: "System" }}>
            {configured ? (powerState === "unknown" ? "Ready" : powerState === "mixed" ? "Mixed" : powerState === "on" ? "Active" : "Off") : "Setup"}
          </Text>
        ) : null}
        <PowerButton state={powerState} disabled={!configured} compact={compact} onPress={onToggle} />
      </View>
    </Animated.View>
  );
}
