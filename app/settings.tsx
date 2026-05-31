import { router } from "expo-router";
import React from "react";
import { Alert, ScrollView, Switch, View } from "react-native";

import { AppButton, Field, MutedText, Section } from "@/components/ui";
import { useAppState } from "@/state/app-state";
import { colors, spacing } from "@/ui/theme";

export default function SettingsScreen() {
  const {
    settings,
    renameLight,
    setMockMode,
    clearRecents,
    clearLogs,
    resetWall,
    resetBed,
    resetAll,
  } = useAppState();
  const [wallName, setWallName] = React.useState(settings.wall.name);
  const [bedName, setBedName] = React.useState(settings.bed.name);

  React.useEffect(() => {
    setWallName(settings.wall.name);
    setBedName(settings.bed.name);
  }, [settings.bed.name, settings.wall.name]);

  const confirm = (title: string, message: string, action: () => void | Promise<void>) => {
    Alert.alert(title, message, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Reset",
        style: "destructive",
        onPress: () => void action(),
      },
    ]);
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: spacing.page, paddingBottom: 40, gap: 16 }}
    >
      <Section title="Names">
        <Field
          label="Wall label"
          value={wallName}
          onChangeText={(value) => {
            setWallName(value);
            renameLight("wall", value);
          }}
          placeholder="Wall"
          autoCapitalize="words"
        />
        <Field
          label="Bed label"
          value={bedName}
          onChangeText={(value) => {
            setBedName(value);
            renameLight("bed", value);
          }}
          placeholder="Bed"
          autoCapitalize="words"
        />
      </Section>

      <Section title="Setup">
        <View style={{ flexDirection: "row", gap: 10 }}>
          <AppButton label="Edit setup" onPress={() => router.push("/setup")} style={{ flex: 1 }} />
          <AppButton label="Diagnostics" tone="secondary" onPress={() => router.push("/diagnostics")} style={{ flex: 1 }} />
        </View>
        <MutedText selectable>
          Wall: {settings.wall.configured ? `${settings.wall.model} · ${settings.wall.device}` : "Not configured"}
        </MutedText>
        <MutedText selectable>
          Bed: {settings.bed.configured ? `${settings.bed.bleName || "Hue"} · ${settings.bed.bleId}` : "Not configured"}
        </MutedText>
      </Section>

      <Section title="Mock mode">
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <MutedText selectable>Use simulated Wall and Bed adapters.</MutedText>
          <Switch
            accessibilityLabel="Mock mode"
            value={settings.mockMode}
            onValueChange={setMockMode}
            trackColor={{ true: colors.accent, false: colors.border }}
            thumbColor={colors.white}
          />
        </View>
      </Section>

      <Section title="Reset">
        <View style={{ gap: 10 }}>
          <AppButton
            label="Reset Wall setup"
            tone="secondary"
            onPress={() => confirm("Reset Wall setup?", "This removes the Govee API key and Wall device details.", resetWall)}
          />
          <AppButton
            label="Reset Bed setup"
            tone="secondary"
            onPress={() => confirm("Reset Bed setup?", "This removes the saved Hue BLE device.", resetBed)}
          />
          <AppButton label="Clear recents" tone="secondary" onPress={clearRecents} />
          <AppButton label="Clear diagnostics" tone="secondary" onPress={clearLogs} />
          <AppButton
            label="Reset all"
            tone="danger"
            onPress={() => confirm("Reset all?", "This clears setup, recents, diagnostics, and local state.", resetAll)}
          />
        </View>
      </Section>
    </ScrollView>
  );
}
