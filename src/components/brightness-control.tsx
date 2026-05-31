import * as Haptics from "expo-haptics";
import React from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { FadeInDown, FadeOutDown } from "react-native-reanimated";
import Slider from "@react-native-community/slider";

import { SunIcon } from "@/components/control-icons";
import { clampPercent } from "@/lib/color";
import { colors, shadow, spacing } from "@/ui/theme";

export function BrightnessControl({
  value,
  disabled,
  onValueChange,
  onInteractionStart,
  onInteractionEnd,
}: {
  value: number;
  disabled?: boolean;
  onValueChange: (value: number) => void;
  onInteractionStart?: () => void;
  onInteractionEnd?: () => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [displayValue, setDisplayValue] = React.useState(value);
  const draftValueRef = React.useRef(value);
  const pendingDisplayValueRef = React.useRef(value);
  const frameRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  React.useEffect(() => {
    const clamped = clampPercent(value);
    setDisplayValue(clamped);
    draftValueRef.current = clamped;
    pendingDisplayValueRef.current = clamped;
  }, [value]);

  React.useEffect(() => {
    if (!open) return undefined;
    onInteractionStart?.();
    return () => {
      onInteractionEnd?.();
    };
  }, [onInteractionEnd, onInteractionStart, open]);

  React.useEffect(() => {
    return () => {
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
      }
    };
  }, []);

  const scheduleDisplayValue = React.useCallback((next: number) => {
    pendingDisplayValueRef.current = next;
    if (frameRef.current !== null) return;

    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      setDisplayValue(pendingDisplayValueRef.current);
    });
  }, []);

  const commitDraftValue = React.useCallback(() => {
    onValueChange(draftValueRef.current);
  }, [onValueChange]);

  const normalized = Math.max(0, Math.min(1, (displayValue - 1) / 99));

  return (
    <View style={{ position: "relative", alignItems: "flex-end", zIndex: 10 }}>
      {open ? (
        <Animated.View
          entering={FadeInDown.duration(160)}
          exiting={FadeOutDown.duration(120)}
          style={{
            position: "absolute",
            right: 0,
            bottom: 78,
            width: 92,
            height: 226,
            borderRadius: spacing.radius,
            backgroundColor: "rgba(27,31,42,0.96)",
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.12)",
            padding: 12,
            alignItems: "center",
            gap: 10,
            ...shadow,
          }}
        >
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: "500", fontFamily: "System", fontVariant: ["tabular-nums"] }}>{displayValue}%</Text>
          <View
            style={{
              width: 50,
              height: 164,
              borderRadius: 999,
              backgroundColor: "rgba(255,255,255,0.1)",
              overflow: "hidden",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                bottom: 0,
                height: `${Math.round(normalized * 100)}%`,
                backgroundColor: "rgba(255,209,102,0.72)",
              }}
            />
            <Slider
              style={{
                width: 164,
                height: 50,
                transform: [{ rotate: "-90deg" }],
              }}
              minimumValue={1}
              maximumValue={100}
              step={1}
              value={displayValue}
              disabled={disabled}
              minimumTrackTintColor="transparent"
              maximumTrackTintColor="transparent"
              thumbTintColor={colors.white}
              onSlidingStart={() => {
                onInteractionStart?.();
              }}
              onValueChange={(next) => {
                const clamped = clampPercent(next);
                draftValueRef.current = clamped;
                scheduleDisplayValue(clamped);
              }}
              onSlidingComplete={(next) => {
                const clamped = clampPercent(next);
                if (frameRef.current !== null) {
                  cancelAnimationFrame(frameRef.current);
                  frameRef.current = null;
                }
                draftValueRef.current = clamped;
                setDisplayValue(clamped);
                commitDraftValue();
              }}
            />
          </View>
        </Animated.View>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Brightness"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={() => {
          void Haptics.selectionAsync().catch(() => undefined);
          setOpen((current) => !current);
        }}
        style={({ pressed }) => ({
          minWidth: 94,
          minHeight: 64,
          borderRadius: 999,
          backgroundColor: "rgba(255,255,255,0.18)",
          borderWidth: 1,
          borderColor: open ? colors.warning : "rgba(255,255,255,0.12)",
          alignItems: "center",
          justifyContent: "center",
          gap: 2,
          opacity: disabled ? 0.42 : pressed ? 0.76 : 1,
          overflow: "hidden",
          ...shadow,
        })}
      >
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: `${displayValue}%`,
            backgroundColor: "rgba(255,209,102,0.82)",
          }}
        />
        <Text style={{ color: colors.text, fontSize: 12, fontWeight: "500", fontFamily: "System", fontVariant: ["tabular-nums"] }}>{displayValue}%</Text>
        <SunIcon size={26} color={colors.white} />
      </Pressable>
    </View>
  );
}
