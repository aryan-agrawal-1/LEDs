import React from "react";
import { PanResponder, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { formatWarmth, warmthToPreviewHex } from "@/lib/color";
import { colors, shadow } from "@/ui/theme";

const TEMPERATURE_STOPS = Array.from({ length: 48 }, (_, index) => index / 47);

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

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
  const markerX = useSharedValue(size / 2 - 26);
  const markerY = useSharedValue(size / 2 - 26);
  const centerPageRef = React.useRef({ x: 0, y: 0 });
  const draftValueRef = React.useRef(normalized);
  const pendingDisplayValueRef = React.useRef(normalized);
  const skipNextMarkerSyncRef = React.useRef(false);
  const frameRef = React.useRef<number | null>(null);
  const [displayValue, setDisplayValue] = React.useState(normalized);

  const setMarkerForValue = React.useCallback(
    (nextValue: number) => {
      const thumbSize = 52;
      const center = size / 2;
      const y = thumbSize / 2 + nextValue * (size - thumbSize);

      markerX.value = center - thumbSize / 2;
      markerY.value = Math.min(size - thumbSize - 4, Math.max(4, y - thumbSize / 2));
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

  const updateFromPagePoint = React.useCallback(
    (pageX: number, pageY: number) => {
      const center = size / 2;
      const thumbSize = 52;
      const left = centerPageRef.current.x - center;
      const top = centerPageRef.current.y - center;
      const localX = pageX - left;
      const localY = pageY - top;
      const dx = localX - center;
      const dy = localY - center;
      const maxDistance = center - thumbSize / 2 - 4;
      const distance = Math.hypot(dx, dy);
      const scale = distance > maxDistance && distance > 0 ? maxDistance / distance : 1;
      const markerCenterX = center + dx * scale;
      const markerCenterY = center + dy * scale;
      const next = clamp01(localY / size);

      draftValueRef.current = next;
      scheduleDisplayValue(next);
      markerX.value = Math.min(size - thumbSize - 4, Math.max(4, markerCenterX - thumbSize / 2));
      markerY.value = Math.min(size - thumbSize - 4, Math.max(4, markerCenterY - thumbSize / 2));
    },
    [markerX, markerY, scheduleDisplayValue, size],
  );

  const responder = React.useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !disabled,
        onMoveShouldSetPanResponder: () => !disabled,
        onPanResponderGrant: (event, gestureState) => {
          centerPageRef.current = {
            x: gestureState.x0 - event.nativeEvent.locationX + size / 2,
            y: gestureState.y0 - event.nativeEvent.locationY + size / 2,
          };
          onInteractionStart?.();
          updateFromPagePoint(gestureState.x0, gestureState.y0);
        },
        onPanResponderMove: (_event, gestureState) => {
          updateFromPagePoint(gestureState.moveX, gestureState.moveY);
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
    [disabled, onInteractionEnd, onInteractionStart, onValueChange, size, updateFromPagePoint],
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
