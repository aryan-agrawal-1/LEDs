import { router } from "expo-router";
import React from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";

import { discoverGoveeDevices, testGoveeDevice } from "@/adapters/govee-api";
import { hueBleAdapter, scanHueDevices } from "@/adapters/hue-ble";
import { AppButton, AppText, Field, MutedText, Section } from "@/components/ui";
import { getGoveeApiKey } from "@/lib/storage";
import { useAppState } from "@/state/app-state";
import { colors, spacing } from "@/ui/theme";
import { GoveeDevice, HueScanDevice } from "@/types/lights";

const now = () => new Date().toISOString();

export default function SetupScreen() {
  const {
    ready,
    settings,
    states,
    updateWallSetup,
    updateBedSetup,
    setMockMode,
    refresh,
  } = useAppState();
  const [apiKey, setApiKey] = React.useState("");
  const [wallDevice, setWallDevice] = React.useState(settings.wall.device);
  const [wallModel, setWallModel] = React.useState(settings.wall.model);
  const [wallDeviceName, setWallDeviceName] = React.useState(settings.wall.deviceName);
  const [goveeDevices, setGoveeDevices] = React.useState<GoveeDevice[]>([]);
  const [bedId, setBedId] = React.useState(settings.bed.bleId);
  const [bedName, setBedName] = React.useState(settings.bed.bleName);
  const [hueDevices, setHueDevices] = React.useState<HueScanDevice[]>([]);
  const [showAllBle, setShowAllBle] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [message, setMessage] = React.useState<string | null>(null);

  React.useEffect(() => {
    void getGoveeApiKey().then((stored) => {
      if (stored) setApiKey(stored);
    });
  }, []);

  React.useEffect(() => {
    setWallDevice(settings.wall.device);
    setWallModel(settings.wall.model);
    setWallDeviceName(settings.wall.deviceName);
    setBedId(settings.bed.bleId);
    setBedName(settings.bed.bleName);
  }, [settings.bed.bleId, settings.bed.bleName, settings.wall.device, settings.wall.deviceName, settings.wall.model]);

  const discoverWall = async () => {
    setBusy("govee-discover");
    setMessage(null);
    try {
      const devices = await discoverGoveeDevices(apiKey.trim());
      setGoveeDevices(devices);
      const preferred = devices.find((device) => device.deviceName.toLowerCase().includes("neon")) ?? devices[0];
      if (preferred) {
        setWallDevice(preferred.device);
        setWallModel(preferred.model);
        setWallDeviceName(preferred.deviceName);
      }
      setMessage(devices.length ? `Found ${devices.length} Govee device(s).` : "No Govee devices returned.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Govee discovery failed.");
    } finally {
      setBusy(null);
    }
  };

  const saveWall = async () => {
    setBusy("govee-save");
    setMessage(null);
    try {
      await testGoveeDevice(apiKey.trim(), wallDevice.trim(), wallModel.trim());
      await updateWallSetup(
        {
          configured: true,
          device: wallDevice.trim(),
          model: wallModel.trim(),
          deviceName: wallDeviceName.trim(),
          lastTestedAt: now(),
          lastError: null,
        },
        apiKey,
      );
      setMessage("Wall connected.");
      void refresh(["wall"]);
    } catch (error) {
      const lastError = error instanceof Error ? error.message : "Wall test failed.";
      await updateWallSetup({ lastError }, apiKey);
      setMessage(lastError);
    } finally {
      setBusy(null);
    }
  };

  const scanBed = async () => {
    setBusy("hue-scan");
    setMessage(null);
    try {
      const devices = await scanHueDevices(showAllBle);
      setHueDevices(devices);
      const preferred = devices.find((device) => device.isLikelyHue) ?? devices[0];
      if (preferred) {
        setBedId(preferred.id);
        setBedName(preferred.name);
      }
      setMessage(devices.length ? `Found ${devices.length} BLE device(s).` : "No matching BLE devices found.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Hue BLE scan failed.");
    } finally {
      setBusy(null);
    }
  };

  const saveBed = async () => {
    setBusy("hue-save");
    setMessage(null);
    try {
      await hueBleAdapter.getState({
        ...settings,
        bed: {
          ...settings.bed,
          configured: true,
          bleId: bedId.trim(),
          bleName: bedName.trim(),
        },
      });
      await updateBedSetup({
        configured: true,
        bleId: bedId.trim(),
        bleName: bedName.trim(),
        lastTestedAt: now(),
        lastError: null,
      });
      setMessage("Bed connected.");
      void refresh(["bed"]);
    } catch (error) {
      const lastError = error instanceof Error ? error.message : "Bed test failed.";
      await updateBedSetup({ lastError });
      setMessage(lastError);
    } finally {
      setBusy(null);
    }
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
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: spacing.page, paddingBottom: 40, gap: 16 }}
    >
      <Section title={settings.wall.name}>
        <Field label="Govee API key" value={apiKey} onChangeText={setApiKey} secureTextEntry placeholder="Paste API key" />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <AppButton
            label="Discover"
            onPress={discoverWall}
            disabled={!apiKey.trim()}
            loading={busy === "govee-discover"}
            style={{ flex: 1 }}
          />
          <AppButton
            label="Test & save"
            tone="secondary"
            onPress={saveWall}
            disabled={!apiKey.trim() || !wallDevice.trim() || !wallModel.trim()}
            loading={busy === "govee-save"}
            style={{ flex: 1 }}
          />
        </View>
        {goveeDevices.length ? (
          <View style={{ gap: 8 }}>
            {goveeDevices.map((device) => (
              <Pressable
                key={`${device.device}-${device.model}`}
                accessibilityRole="button"
                onPress={() => {
                  setWallDevice(device.device);
                  setWallModel(device.model);
                  setWallDeviceName(device.deviceName);
                }}
                style={({ pressed }) => ({
                  padding: 12,
                  borderRadius: spacing.radius,
                  backgroundColor: device.device === wallDevice ? colors.surface2 : "transparent",
                  borderWidth: 1,
                  borderColor: device.device === wallDevice ? colors.accent : colors.border,
                  opacity: pressed ? 0.7 : 1,
                  gap: 4,
                })}
              >
                <AppText style={{ fontWeight: "800" }}>{device.deviceName}</AppText>
                <MutedText selectable>
                  {device.model} · {device.device}
                </MutedText>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Field label="Device ID" value={wallDevice} onChangeText={setWallDevice} placeholder="MAC/device ID" />
        <Field label="Model" value={wallModel} onChangeText={setWallModel} placeholder="H61D5" autoCapitalize="characters" />
        <Field label="Device name" value={wallDeviceName} onChangeText={setWallDeviceName} placeholder="Govee Neon Rope Light 2" />
        <MutedText selectable>
          Status: {settings.wall.configured ? "Configured" : "Not configured"}
          {states.wall.error ? ` · ${states.wall.error}` : ""}
        </MutedText>
      </Section>

      <Section title={settings.bed.name}>
        <View style={{ flexDirection: "row", gap: 10 }}>
          <AppButton
            label={showAllBle ? "Scan all BLE" : "Scan Hue"}
            onPress={scanBed}
            loading={busy === "hue-scan"}
            style={{ flex: 1 }}
          />
          <AppButton
            label={showAllBle ? "Filter Hue" : "Show all"}
            tone="secondary"
            onPress={() => setShowAllBle((current) => !current)}
            style={{ flex: 1 }}
          />
        </View>
        {hueDevices.length ? (
          <View style={{ gap: 8 }}>
            {hueDevices.map((device) => (
              <Pressable
                key={device.id}
                accessibilityRole="button"
                onPress={() => {
                  setBedId(device.id);
                  setBedName(device.name);
                }}
                style={({ pressed }) => ({
                  padding: 12,
                  borderRadius: spacing.radius,
                  backgroundColor: device.id === bedId ? colors.surface2 : "transparent",
                  borderWidth: 1,
                  borderColor: device.id === bedId ? colors.accent : colors.border,
                  opacity: pressed ? 0.7 : 1,
                  gap: 4,
                })}
              >
                <AppText style={{ fontWeight: "800" }}>{device.name}</AppText>
                <MutedText selectable>
                  {device.isLikelyHue ? "Likely Hue" : "BLE"} · {device.id}
                  {device.rssi ? ` · ${device.rssi} RSSI` : ""}
                </MutedText>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Field label="BLE device ID" value={bedId} onChangeText={setBedId} placeholder="Device identifier" />
        <Field label="BLE name" value={bedName} onChangeText={setBedName} placeholder="Hue light" />
        <AppButton
          label="Test & save"
          tone="secondary"
          onPress={saveBed}
          disabled={!bedId.trim()}
          loading={busy === "hue-save"}
        />
        <MutedText selectable>
          Status: {settings.bed.configured ? "Configured" : "Not configured"}
          {states.bed.error ? ` · ${states.bed.error}` : ""}
        </MutedText>
      </Section>

      <Section title="Testing">
        <View style={{ flexDirection: "row", gap: 10 }}>
          <AppButton
            label={settings.mockMode ? "Disable mock" : "Enable mock"}
            tone="secondary"
            onPress={() => {
              setMockMode(!settings.mockMode);
              router.replace("/");
            }}
            style={{ flex: 1 }}
          />
          <AppButton label="Open controls" onPress={() => router.replace("/")} style={{ flex: 1 }} />
        </View>
      </Section>

      {message ? (
        <Section>
          <Text selectable style={{ color: message.toLowerCase().includes("failed") ? colors.danger : colors.text }}>
            {message}
          </Text>
        </Section>
      ) : null}
    </ScrollView>
  );
}
