import React from "react";
import { PanResponder, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { formatWarmth, warmthToPreviewHex } from "@/lib/color";
import { colors, shadow } from "@/ui/theme";

const TEMPERATURE_STOPS = Array.from({ length: 48 }, (_, index) => index / 47);
const THUMB_SIZE = 52;
const THUMB_EDGE_INSET = 4;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const topForWarmth = (warmth: number, size: number) => {
  return THUMB_EDGE_INSET + clamp01(warmth) * (size - THUMB_SIZE - THUMB_EDGE_INSET * 2);
};

const warmthForTop = (top: number, size: number) => {
  return clamp01((top - THUMB_EDGE_INSET) / Math.max(1, size - THUMB_SIZE - THUMB_EDGE_INSET * 2));
};

function TemperatureBands({ size }: { size: number }) {
  return (
    <>
      {TEMPERATURE_STOPS.map((stop, index) => (
        <View
          key={stop}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: (size / TEMPERATURE_STOPS.length) * index,
            height: size / TEMPERATURE_STOPS.length + 1,
            backgroundColor: warmthToPreviewHex(stop),
          }}
        />
      ))}
    </>
  );
}

const MemoizedTemperatureBands = React.memo(TemperatureBands);

export function TemperatureWheel({
  value,
  size,
  disabled,
  onValueChange,
  onInteractionStart,
  onInteractionEnd,
}: {
  value: number;
  size: number;
  disabled?: boolean;
  onValueChange: (value: number) => void;
  onInteractionStart?: () => void;
  onInteractionEnd?: () => void;
}) {
  const normalized = clamp01(value);
  const initialMarkerPoint = React.useMemo(
    () => ({
      x: size / 2 - THUMB_SIZE / 2,
      y: topForWarmth(normalized, size),
    }),
    [normalized, size],
  );
  const markerX = useSharedValue(initialMarkerPoint.x);
  const markerY = useSharedValue(initialMarkerPoint.y);
  const markerPointRef = React.useRef(initialMarkerPoint);
  const gestureStartMarkerPointRef = React.useRef(initialMarkerPoint);
  const draftValueRef = React.useRef(normalized);
  const pendingDisplayValueRef = React.useRef(normalized);
  const skipNextMarkerSyncRef = React.useRef(false);
  const frameRef = React.useRef<number | null>(null);
  const [displayValue, setDisplayValue] = React.useState(normalized);

  const setMarkerForValue = React.useCallback(
    (nextValue: number) => {
      const nextPoint = {
        x: size / 2 - THUMB_SIZE / 2,
        y: topForWarmth(nextValue, size),
      };

      markerPointRef.current = nextPoint;
      markerX.value = nextPoint.x;
      markerY.value = nextPoint.y;
    },
    [markerX, markerY, size],
  );

  React.useEffect(() => {
    draftValueRef.current = normalized;
    pendingDisplayValueRef.current = normalized;
    setDisplayValue(normalized);
    if (skipNextMarkerSyncRef.current) {
      skipNextMarkerSyncRef.current = false;
      return;
    }
    setMarkerForValue(normalized);
  }, [normalized, setMarkerForValue]);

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

  const updateFromGestureDelta = React.useCallback(
    (dx: number, dy: number) => {
      const center = size / 2;
      const maxDistance = center - THUMB_SIZE / 2 - THUMB_EDGE_INSET;
      const startPoint = gestureStartMarkerPointRef.current;
      const desiredCenterX = startPoint.x + THUMB_SIZE / 2 + dx;
      const desiredCenterY = startPoint.y + THUMB_SIZE / 2 + dy;
      const offsetX = desiredCenterX - center;
      const offsetY = desiredCenterY - center;
      const distance = Math.hypot(offsetX, offsetY);
      const scale = distance > maxDistance && distance > 0 ? maxDistance / distance : 1;
      const nextPoint = {
        x: center + offsetX * scale - THUMB_SIZE / 2,
        y: center + offsetY * scale - THUMB_SIZE / 2,
      };
      const next = warmthForTop(nextPoint.y, size);

      markerPointRef.current = nextPoint;
      draftValueRef.current = next;
      scheduleDisplayValue(next);
      markerX.value = nextPoint.x;
      markerY.value = nextPoint.y;
    },
    [markerX, markerY, scheduleDisplayValue, size],
  );

  const responder = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: () => {
          gestureStartMarkerPointRef.current = markerPointRef.current;
          onInteractionStart?.();
        },
        onPanResponderMove: (_event, gestureState) => {
          updateFromGestureDelta(gestureState.dx, gestureState.dy);
        },
        onPanResponderRelease: () => {
          skipNextMarkerSyncRef.current = true;
          if (frameRef.current !== null) {
            cancelAnimationFrame(frameRef.current);
            frameRef.current = null;
          }
          setDisplayValue(draftValueRef.current);
          onValueChange(draftValueRef.current);
          onInteractionEnd?.();
        },
        onPanResponderTerminate: () => {
          skipNextMarkerSyncRef.current = true;
          if (frameRef.current !== null) {
            cancelAnimationFrame(frameRef.current);
            frameRef.current = null;
          }
          setDisplayValue(draftValueRef.current);
          onValueChange(draftValueRef.current);
          onInteractionEnd?.();
        },
      }),
    [disabled, onInteractionEnd, onInteractionStart, onValueChange, updateFromGestureDelta],
  );

  const markerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: markerX.value }, { translateY: markerY.value }],
  }));

  return (
    <View style={{ alignItems: "center", gap: 14 }}>
      <View
        {...responder.panHandlers}
        accessibilityRole="adjustable"
        accessibilityLabel="Temperature wheel"
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: "hidden",
          opacity: disabled ? 0.42 : 1,
          backgroundColor: warmthToPreviewHex(displayValue),
          ...shadow,
        }}
      >
        <MemoizedTemperatureBands size={size} />
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              width: 52,
              height: 52,
              borderRadius: 26,
              backgroundColor: "rgba(255,255,255,0.25)",
              borderWidth: 3,
              borderColor: colors.white,
              boxShadow: "0 8px 18px rgba(0,0,0,0.34)",
            },
            markerStyle,
          ]}
        />
      </View>
      <Text style={{ color: colors.text, fontSize: 15, fontWeight: "500", fontFamily: "System", fontVariant: ["tabular-nums"] }}>
        {formatWarmth(displayValue)}
      </Text>
    </View>
  );
}
