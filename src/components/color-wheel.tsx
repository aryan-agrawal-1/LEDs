import React from "react";
import { Image, PanResponder, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";

import { hexToRgb, normalizeHex, rgbToHex } from "@/lib/color";
import { colors, shadow } from "@/ui/theme";

const colorWheelSource = require("react-native-wheel-color-picker/assets/graphics/ui/color-wheel.png");

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

const hsvToHex = (hue: number, saturation: number, value: number) => {
  const c = value * saturation;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = value - c;
  const [r, g, b] =
    hue < 60
      ? [c, x, 0]
      : hue < 120
        ? [x, c, 0]
        : hue < 180
          ? [0, c, x]
          : hue < 240
            ? [0, x, c]
            : hue < 300
              ? [x, 0, c]
              : [c, 0, x];

  return rgbToHex({
    r: (r + m) * 255,
    g: (g + m) * 255,
    b: (b + m) * 255,
  });
};

const hexToWheelPoint = (hex: string, size: number) => {
  const rgb = hexToRgb(hex);
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const saturation = max === 0 ? 0 : delta / max;

  let hue = 0;
  if (delta !== 0) {
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
  }
  if (hue < 0) hue += 360;

  const radius = size / 2;
  const distance = saturation * radius;
  const angle = (hue * Math.PI) / 180;

  return {
    x: radius + Math.cos(angle) * distance,
    y: radius - Math.sin(angle) * distance,
  };
};

export function ColorWheel({
  value,
  size,
  disabled,
  onValueChange,
  onInteractionStart,
  onInteractionEnd,
}: {
  value: string;
  size: number;
  disabled?: boolean;
  onValueChange: (value: string) => void;
  onInteractionStart?: () => void;
  onInteractionEnd?: () => void;
}) {
  const normalizedValue = normalizeHex(value) ?? "#FFFFFF";
  const initial = React.useMemo(() => hexToWheelPoint(normalizedValue, size), [normalizedValue, size]);
  const markerX = useSharedValue(initial.x);
  const markerY = useSharedValue(initial.y);
  const draftHexRef = React.useRef(normalizedValue);
  const centerPageRef = React.useRef({ x: 0, y: 0 });

  React.useEffect(() => {
    const next = hexToWheelPoint(normalizedValue, size);
    markerX.value = next.x;
    markerY.value = next.y;
    draftHexRef.current = normalizedValue;
  }, [markerX, markerY, normalizedValue, size]);

  const updateFromPagePoint = React.useCallback(
    (pageX: number, pageY: number) => {
      const radius = size / 2;
      const dx = pageX - centerPageRef.current.x;
      const dy = pageY - centerPageRef.current.y;
      const angle = Math.atan2(-dy, dx);
      const distance = Math.min(radius, Math.hypot(dx, dy));
      const saturation = clamp01(distance / radius);
      const hue = ((angle * 180) / Math.PI + 360) % 360;

      markerX.value = radius + Math.cos(angle) * distance;
      markerY.value = radius - Math.sin(angle) * distance;
      draftHexRef.current = hsvToHex(hue, saturation, 1);
    },
    [markerX, markerY, size],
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
          onValueChange(draftHexRef.current);
          onInteractionEnd?.();
        },
        onPanResponderTerminate: () => {
          onValueChange(draftHexRef.current);
          onInteractionEnd?.();
        },
      }),
    [disabled, onInteractionEnd, onInteractionStart, onValueChange, size, updateFromPagePoint],
  );

  const markerStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: markerX.value - 22 }, { translateY: markerY.value - 22 }],
  }));

  return (
    <View
      {...responder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel="Color wheel"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignSelf: "center",
        opacity: disabled ? 0.42 : 1,
        ...shadow,
      }}
    >
      <Image source={colorWheelSource} resizeMode="cover" style={{ width: size, height: size, borderRadius: size / 2 }} />
      <Animated.View
        pointerEvents="none"
        style={[
          {
            position: "absolute",
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: "rgba(255,255,255,0.28)",
            borderWidth: 3,
            borderColor: colors.white,
            boxShadow: "0 7px 16px rgba(0,0,0,0.34)",
          },
          markerStyle,
        ]}
      />
    </View>
  );
}
