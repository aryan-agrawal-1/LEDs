import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import React from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, LinearTransition } from "react-native-reanimated";

import { BrightnessControl } from "@/components/brightness-control";
import { ColorWheel } from "@/components/color-wheel";
import { ColorWheelIcon, TemperatureIcon } from "@/components/control-icons";
import { LightTargetCard, TargetPowerState } from "@/components/light-target-card";
import { RecentColors } from "@/components/recent-colors";
import { TemperatureWheel } from "@/components/temperature-wheel";
import { AppButton, AppText, HeaderLink, MutedText, Section } from "@/components/ui";
import { clampPercent, formatWarmth, normalizeHex, warmthToPreviewHex } from "@/lib/color";
import { useAppState } from "@/state/app-state";
import { colors, spacing } from "@/ui/theme";
import { ControlMode, LightId, RecentItem, TargetId } from "@/types/lights";

const sameValue = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const TARGET_ORDER: TargetId[] = ["both", "wall", "bed"];
const CONTROL_AUTO_APPLY_DELAY_MS = 350;

export default function ControlScreen() {
  const {
    ready,
    settings,
    states,
    intents,
    recents,
    lastFailedCommand,
    isConfigured,
    executeCommand,
    retryFailedCommand,
    refresh,
    addRecent,
  } = useAppState();
  const { width } = useWindowDimensions();
  const [target, setTarget] = React.useState<TargetId>("both");
  const [mode, setMode] = React.useState<ControlMode>("color");
  const [hexDraft, setHexDraft] = React.useState("#FF7A2F");
  const [pickerHex, setPickerHex] = React.useState("#FF7A2F");
  const [warmthDraft, setWarmthDraft] = React.useState(0.35);
  const [brightnessDraft, setBrightnessDraft] = React.useState(70);
  const [scrollEnabled, setScrollEnabled] = React.useState(true);
  const [editorOpen, setEditorOpen] = React.useState(false);
  const colorDirtyRef = React.useRef(false);
  const warmthDirtyRef = React.useRef(false);
  const brightnessDirtyRef = React.useRef(false);
  const didInitialRefreshRef = React.useRef(false);
  const colorInteractionTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const anyConfigured = settings.mockMode || settings.wall.configured || settings.bed.configured;
  const wheelSize = Math.min(318, Math.max(230, width - spacing.page * 4));

  React.useEffect(() => {
    if (ready && !anyConfigured) {
      router.replace("/setup");
    }
  }, [anyConfigured, ready]);

  React.useEffect(() => {
    if (!ready || !anyConfigured || didInitialRefreshRef.current) return;
    didInitialRefreshRef.current = true;
    void refresh();
  }, [anyConfigured, ready, refresh]);

  const getTargetConfigured = React.useCallback(
    (targetId: TargetId) => {
      return targetId === "both" ? isConfigured("wall") && isConfigured("bed") : isConfigured(targetId);
    },
    [isConfigured],
  );

  const targetConfigured = getTargetConfigured(target);

  const loadTargetState = React.useCallback(() => {
    colorDirtyRef.current = false;
    warmthDirtyRef.current = false;
    brightnessDirtyRef.current = false;
    const targetIntent = intents[target];

    if (target === "both") {
      const wall = states.wall;
      const bed = states.bed;
      const sharedMode = wall.mode && wall.mode === bed.mode ? wall.mode : targetIntent.mode;
      setMode(sharedMode);

      if (sharedMode === "color" && wall.hex && bed.hex && sameValue(wall.hex, bed.hex)) {
        setHexDraft(wall.hex);
        setPickerHex(normalizeHex(wall.hex) ?? targetIntent.hex);
      } else if (sharedMode === "white" && wall.warmth !== null && bed.warmth !== null && Math.abs(wall.warmth - bed.warmth) < 0.015) {
        setPickerHex(targetIntent.hex);
        setWarmthDraft(wall.warmth);
      } else {
        setHexDraft("");
        setPickerHex(targetIntent.hex);
        setWarmthDraft(targetIntent.warmth);
      }

      if (wall.brightness !== null && bed.brightness !== null && wall.brightness === bed.brightness) {
        setBrightnessDraft(wall.brightness);
      } else {
        setBrightnessDraft(targetIntent.brightness);
      }
      return;
    }

    const state = states[target];
    setMode(state.mode ?? targetIntent.mode);
    setHexDraft(state.hex ?? targetIntent.hex);
    setPickerHex(normalizeHex(state.hex ?? targetIntent.hex) ?? targetIntent.hex);
    setWarmthDraft(state.warmth ?? targetIntent.warmth);
    setBrightnessDraft(state.brightness ?? targetIntent.brightness);
  }, [intents, states, target]);

  React.useEffect(() => {
    loadTargetState();
  }, [loadTargetState]);

  React.useEffect(() => {
    if (!brightnessDirtyRef.current || !targetConfigured) return;
    const timeout = setTimeout(() => {
      void executeCommand(target, { kind: "brightness", brightness: clampPercent(brightnessDraft) });
      brightnessDirtyRef.current = false;
    }, 500);
    return () => clearTimeout(timeout);
  }, [brightnessDraft, executeCommand, target, targetConfigured]);

  React.useEffect(() => {
    return () => {
      if (colorInteractionTimeoutRef.current) {
        clearTimeout(colorInteractionTimeoutRef.current);
      }
    };
  }, []);

  React.useEffect(() => {
    if (!colorDirtyRef.current || !targetConfigured || mode !== "color") return;

    const normalized = normalizeHex(hexDraft);
    if (!normalized) return;

    const timeout = setTimeout(() => {
      colorDirtyRef.current = false;
      void executeCommand(target, { kind: "color", hex: normalized }).then((results) => {
        if (results.some((result) => result.ok)) {
          addRecent({ type: "color", hex: normalized });
        }
      });
    }, CONTROL_AUTO_APPLY_DELAY_MS);

    return () => clearTimeout(timeout);
  }, [addRecent, executeCommand, hexDraft, mode, target, targetConfigured]);

  React.useEffect(() => {
    if (!warmthDirtyRef.current || !targetConfigured || mode !== "white") return;

    const nextWarmth = warmthDraft;
    const timeout = setTimeout(() => {
      warmthDirtyRef.current = false;
      void executeCommand(target, { kind: "white", warmth: nextWarmth }).then((results) => {
        if (results.some((result) => result.ok)) {
          addRecent({ type: "white", warmth: nextWarmth });
        }
      });
    }, CONTROL_AUTO_APPLY_DELAY_MS);

    return () => clearTimeout(timeout);
  }, [addRecent, executeCommand, mode, target, targetConfigured, warmthDraft]);

  const targetOptions = React.useMemo(
    () =>
      TARGET_ORDER.map((id) => ({
        id,
        name: id === "both" ? "Both" : settings[id].name,
        configured: getTargetConfigured(id),
      })),
    [getTargetConfigured, settings],
  );

  const getTargetPower = React.useCallback(
    (targetId: TargetId): TargetPowerState => {
      if (!getTargetConfigured(targetId)) return "unknown";
      const resolvePower = (lightId: LightId) => states[lightId].power ?? intents[lightId].power;

      if (targetId === "both") {
        const wallPower = resolvePower("wall");
        const bedPower = resolvePower("bed");
        if (wallPower === null || bedPower === null) return "unknown";
        if (wallPower !== bedPower) return "mixed";
        return wallPower ? "on" : "off";
      }

      const power = resolvePower(targetId);
      if (power === null) return "unknown";
      return power ? "on" : "off";
    },
    [getTargetConfigured, intents, states],
  );

  const getTargetBrightness = React.useCallback(
    (targetId: TargetId) => {
      if (targetId === "both") {
        const wallBrightness = states.wall.brightness;
        const bedBrightness = states.bed.brightness;
        if (wallBrightness !== null && bedBrightness !== null && wallBrightness === bedBrightness) {
          return wallBrightness;
        }
        return intents.both.brightness;
      }

      return states[targetId].brightness ?? intents[targetId].brightness;
    },
    [intents, states],
  );

  const getTargetPreviewColor = React.useCallback(
    (targetId: TargetId) => {
      const targetIntent = intents[targetId];

      if (targetId === "both") {
        const wall = states.wall;
        const bed = states.bed;
        if (wall.mode === "color" && bed.mode === "color" && wall.hex && bed.hex && sameValue(wall.hex, bed.hex)) {
          return normalizeHex(wall.hex) ?? targetIntent.hex;
        }
        if (wall.mode === "white" && bed.mode === "white" && wall.warmth !== null && bed.warmth !== null && Math.abs(wall.warmth - bed.warmth) < 0.015) {
          return warmthToPreviewHex(wall.warmth);
        }
        return targetIntent.mode === "white" ? warmthToPreviewHex(targetIntent.warmth) : targetIntent.hex;
      }

      const state = states[targetId];
      if (state.mode === "white") {
        return warmthToPreviewHex(state.warmth ?? targetIntent.warmth);
      }
      return normalizeHex(state.hex ?? targetIntent.hex) ?? targetIntent.hex;
    },
    [intents, states],
  );

  const getTargetSubtitle = React.useCallback(
    (targetId: TargetId) => {
      if (!getTargetConfigured(targetId)) return "Setup needed";
      const power = getTargetPower(targetId);
      const brightness = getTargetBrightness(targetId);
      const powerText = power === "mixed" ? "Mixed" : power === "unknown" ? "Ready" : power === "on" ? "On" : "Off";
      return `${powerText} · ${brightness}%`;
    },
    [getTargetBrightness, getTargetConfigured, getTargetPower],
  );

  const getTargetName = React.useCallback(
    (targetId: TargetId) => (targetId === "both" ? "Both" : settings[targetId].name),
    [settings],
  );

  const handleColorPickerChange = React.useCallback((value: string) => {
    const normalized = normalizeHex(value);
    if (!normalized) return;
    colorDirtyRef.current = true;
    setHexDraft(normalized);
    setPickerHex(normalized);
  }, []);

  const handleHexDraftChange = React.useCallback((value: string) => {
    const next = value.toUpperCase();
    setHexDraft(next);

    const normalized = normalizeHex(next);
    if (normalized) {
      colorDirtyRef.current = true;
      setPickerHex(normalized);
    }
  }, []);

  const handleWarmthChange = React.useCallback((value: number) => {
    warmthDirtyRef.current = true;
    setWarmthDraft(value);
  }, []);

  const handleColorInteractionStart = React.useCallback(() => {
    if (colorInteractionTimeoutRef.current) {
      clearTimeout(colorInteractionTimeoutRef.current);
      colorInteractionTimeoutRef.current = null;
    }
    setScrollEnabled(false);
  }, []);

  const handleColorInteractionEnd = React.useCallback(() => {
    if (colorInteractionTimeoutRef.current) {
      clearTimeout(colorInteractionTimeoutRef.current);
    }
    colorInteractionTimeoutRef.current = setTimeout(() => {
      setScrollEnabled(true);
      colorInteractionTimeoutRef.current = null;
    }, 120);
  }, []);

  const handleTargetCardPress = (next: TargetId) => {
    if (!getTargetConfigured(next)) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Soft).catch(() => undefined);
    setTarget(next);
    setEditorOpen(true);
  };

  const handleRailTargetPress = (next: TargetId) => {
    if (!getTargetConfigured(next)) return;
    void Haptics.selectionAsync().catch(() => undefined);
    setTarget(next);
  };

  const handleModeChange = (next: ControlMode) => {
    void Haptics.selectionAsync().catch(() => undefined);
    setMode(next);
  };

  const handleBrightnessChange = React.useCallback((value: number) => {
    brightnessDirtyRef.current = true;
    setBrightnessDraft(clampPercent(value));
  }, []);

  const handleTargetPowerToggle = async (targetId: TargetId) => {
    if (!getTargetConfigured(targetId)) return;
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const nextPower = getTargetPower(targetId) !== "on";
    await executeCommand(targetId, { kind: "power", power: nextPower });
  };

  const handleRecentPress = async (item: RecentItem) => {
    if (item.type === "color") {
      setMode("color");
      setHexDraft(item.hex);
      setPickerHex(item.hex);
      await executeCommand(target, { kind: "color", hex: item.hex });
      addRecent({ type: "color", hex: item.hex });
      return;
    }
    setMode("white");
    setWarmthDraft(item.warmth);
    await executeCommand(target, { kind: "white", warmth: item.warmth });
    addRecent({ type: "white", warmth: item.warmth });
  };

  if (!ready) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      scrollEnabled={scrollEnabled}
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: spacing.page, paddingBottom: 42, gap: 18 }}
    >
      {!editorOpen ? (
        <Animated.View key="dashboard" entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)} layout={LinearTransition} style={{ gap: 18 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <View style={{ flex: 1 }}>
              <AppText style={{ fontSize: 34, lineHeight: 38, fontWeight: "600" }}>LEDs</AppText>
              <MutedText>{settings.mockMode ? "Mock mode" : "Room control"}</MutedText>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <AppButton label="Refresh" tone="secondary" onPress={() => void refresh()} style={{ minHeight: 40, paddingHorizontal: 12 }} />
              <HeaderLink href="/settings" label="Settings" />
            </View>
          </View>

          <View style={{ gap: 12 }}>
            <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "500", letterSpacing: 0, fontFamily: "System" }}>LIGHTS</Text>
            <LightTargetCard
              id="both"
              name="Both"
              subtitle={getTargetSubtitle("both")}
              previewColor={getTargetPreviewColor("both")}
              powerState={getTargetPower("both")}
              configured={getTargetConfigured("both")}
              selected={target === "both"}
              index={0}
              onPress={() => handleTargetCardPress("both")}
              onToggle={() => void handleTargetPowerToggle("both")}
            />
            <View style={{ flexDirection: "row", gap: 12 }}>
              {targetOptions
                .filter((option) => option.id !== "both")
                .map((option, index) => (
                  <LightTargetCard
                    key={option.id}
                    id={option.id}
                    name={option.name}
                    subtitle={getTargetSubtitle(option.id)}
                    previewColor={getTargetPreviewColor(option.id)}
                    powerState={getTargetPower(option.id)}
                    configured={option.configured}
                    selected={target === option.id}
                    index={index + 1}
                    onPress={() => handleTargetCardPress(option.id)}
                    onToggle={() => void handleTargetPowerToggle(option.id)}
                  />
                ))}
            </View>
          </View>

          {lastFailedCommand ? (
            <Section>
              <MutedText selectable>
                Last command failed for {lastFailedCommand.failedLightIds.map((id: LightId) => settings[id].name).join(", ")}.
              </MutedText>
              <AppButton label="Retry failed light" tone="secondary" onPress={() => void retryFailedCommand()} />
            </Section>
          ) : null}
        </Animated.View>
      ) : (
        <Animated.View key="editor" entering={FadeInDown.duration(220)} exiting={FadeOut.duration(120)} layout={LinearTransition} style={{ gap: 16 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Done"
              onPress={() => {
                void Haptics.selectionAsync().catch(() => undefined);
                setEditorOpen(false);
              }}
              style={({ pressed }) => ({
                minHeight: 42,
                paddingHorizontal: 16,
                borderRadius: 999,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.surface2,
                opacity: pressed ? 0.72 : 1,
              })}
            >
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: "500", fontFamily: "System" }}>Done</Text>
            </Pressable>
            <HeaderLink href="/settings" label="Settings" />
          </View>

          <View style={{ gap: 4 }}>
            <AppText style={{ fontSize: 30, lineHeight: 34, fontWeight: "600" }}>{getTargetName(target)}</AppText>
            <MutedText>{getTargetSubtitle(target)}</MutedText>
          </View>

          {!targetConfigured ? (
            <Section>
              <MutedText selectable>Finish setup before controlling this target.</MutedText>
              <AppButton label="Open setup" onPress={() => router.push("/setup")} />
            </Section>
          ) : (
            <>
              <Animated.View
                key={mode}
                entering={FadeIn.duration(180)}
                exiting={FadeOut.duration(120)}
                layout={LinearTransition}
                style={{ minHeight: wheelSize + 30, justifyContent: "center" }}
              >
                {mode === "color" ? (
                  <ColorWheel
                    value={pickerHex}
                    size={wheelSize}
                    disabled={!targetConfigured}
                    onValueChange={handleColorPickerChange}
                    onInteractionStart={handleColorInteractionStart}
                    onInteractionEnd={handleColorInteractionEnd}
                  />
                ) : (
                  <TemperatureWheel
                    value={warmthDraft}
                    size={wheelSize}
                    disabled={!targetConfigured}
                    onValueChange={handleWarmthChange}
                    onInteractionStart={handleColorInteractionStart}
                    onInteractionEnd={handleColorInteractionEnd}
                  />
                )}
              </Animated.View>

              <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12, zIndex: 5 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    padding: 6,
                    borderRadius: 999,
                    backgroundColor: colors.surface2,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  {[
                    { value: "color" as ControlMode, label: "Color", icon: <ColorWheelIcon /> },
                    { value: "white" as ControlMode, label: "Temp", icon: <TemperatureIcon /> },
                  ].map((option) => {
                    const selected = option.value === mode;
                    return (
                      <Pressable
                        key={option.value}
                        accessibilityRole="button"
                        accessibilityLabel={option.label}
                        accessibilityState={{ selected }}
                        onPress={() => handleModeChange(option.value)}
                        style={({ pressed }) => ({
                          minHeight: 52,
                          minWidth: 56,
                          borderRadius: 999,
                          alignItems: "center",
                          justifyContent: "center",
                          paddingHorizontal: 12,
                          backgroundColor: selected ? "rgba(255,255,255,0.18)" : "transparent",
                          opacity: pressed ? 0.72 : 1,
                        })}
                      >
                        {option.icon}
                      </Pressable>
                    );
                  })}
                </View>

                <BrightnessControl
                  key={`${target}-${mode}`}
                  value={brightnessDraft}
                  disabled={!targetConfigured}
                  onValueChange={handleBrightnessChange}
                  onInteractionStart={handleColorInteractionStart}
                  onInteractionEnd={handleColorInteractionEnd}
                />
              </View>

              <View style={{ gap: 10 }}>
                <Text style={{ color: colors.muted, fontSize: 12, fontWeight: "500", letterSpacing: 0, fontFamily: "System" }}>LIGHTS</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: spacing.page }}>
                  {targetOptions.map((option, index) => (
                    <LightTargetCard
                      key={option.id}
                      id={option.id}
                      compact
                      name={option.name}
                      subtitle={getTargetSubtitle(option.id)}
                      previewColor={getTargetPreviewColor(option.id)}
                      powerState={getTargetPower(option.id)}
                      configured={option.configured}
                      selected={target === option.id}
                      index={index}
                      onPress={() => handleRailTargetPress(option.id)}
                      onToggle={() => void handleTargetPowerToggle(option.id)}
                    />
                  ))}
                </ScrollView>
              </View>

              {mode === "color" ? (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    padding: 10,
                    borderRadius: spacing.radius,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: spacing.radius,
                      backgroundColor: normalizeHex(hexDraft) ?? "transparent",
                      borderColor: colors.border,
                      borderWidth: 1,
                    }}
                  />
                  <TextInput
                    value={hexDraft}
                    onChangeText={handleHexDraftChange}
                    placeholder="#RRGGBB"
                    placeholderTextColor={colors.dim}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    style={{
                      flex: 1,
                      minHeight: 42,
                      color: colors.text,
                      fontSize: 18,
                      fontWeight: "500",
                      fontFamily: "System",
                      fontVariant: ["tabular-nums"],
                    }}
                  />
                </View>
              ) : (
                <View
                  style={{
                    padding: 14,
                    borderRadius: spacing.radius,
                    backgroundColor: colors.surface,
                    borderWidth: 1,
                    borderColor: colors.border,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                  }}
                >
                  <MutedText>Temperature</MutedText>
                  <AppText style={{ fontWeight: "500", color: warmthToPreviewHex(warmthDraft) }}>{formatWarmth(warmthDraft)}</AppText>
                </View>
              )}

              {target === "both" && !hexDraft && mode === "color" ? (
                <MutedText selectable>Wall and Bed differ. Pick a new color for both.</MutedText>
              ) : null}

              <RecentColors recents={recents} onPress={handleRecentPress} />

              {lastFailedCommand ? (
                <Section>
                  <MutedText selectable>
                    Last command failed for {lastFailedCommand.failedLightIds.map((id: LightId) => settings[id].name).join(", ")}.
                  </MutedText>
                  <AppButton label="Retry failed light" tone="secondary" onPress={() => void retryFailedCommand()} />
                </Section>
              ) : null}
            </>
          )}
        </Animated.View>
      )}
    </ScrollView>
  );
}
