import Constants from "expo-constants";
import React from "react";
import { ScrollView, Share, Text, View } from "react-native";

import { inspectHueCharacteristics, inspectHuePrimeErrors, probeHueWrites } from "@/adapters/hue-ble";
import { AppButton, AppText, MutedText, Section } from "@/components/ui";
import { useAppState } from "@/state/app-state";
import { colors, spacing } from "@/ui/theme";

const stringify = (value: unknown) => JSON.stringify(value, null, 2);
const redactIdentifier = (value?: string | null) => (value ? `${value.slice(0, 5)}...redacted` : "");

export default function DiagnosticsScreen() {
  const { settings, states, intents, logs, recents, clearLogs } = useAppState();
  const [bedBleReport, setBedBleReport] = React.useState<string | null>(null);
  const [inspectingBed, setInspectingBed] = React.useState(false);
  const [probingBed, setProbingBed] = React.useState(false);

  const report = React.useMemo(() => {
    return stringify({
      app: {
        name: "LEDs",
        version: Constants.expoConfig?.version ?? "unknown",
        platform: process.env.EXPO_OS ?? "unknown",
      },
      settings: {
        mockMode: settings.mockMode,
        wall: {
          ...settings.wall,
          apiKey: settings.wall.configured ? "stored in SecureStore" : "not stored",
          device: redactIdentifier(settings.wall.device),
        },
        bed: {
          ...settings.bed,
          bleId: redactIdentifier(settings.bed.bleId),
        },
      },
      states,
      intents,
      bedBleCharacteristics: bedBleReport ? JSON.parse(bedBleReport) : null,
      recentsCount: recents.length,
      logs,
    });
  }, [bedBleReport, intents, logs, recents.length, settings, states]);

  const shareReport = async () => {
    await Share.share({ message: report });
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: spacing.page, paddingBottom: 40, gap: 16 }}
    >
      <Section title="Report">
        <View style={{ flexDirection: "row", gap: 10 }}>
          <AppButton label="Share report" onPress={shareReport} style={{ flex: 1 }} />
          <AppButton label="Clear logs" tone="secondary" onPress={clearLogs} style={{ flex: 1 }} />
        </View>
        <MutedText selectable>API keys are redacted.</MutedText>
      </Section>

      <Section title="Connection">
        <MutedText selectable>
          Wall: {states.wall.reachable ? "Reachable" : "Unreachable"} · {states.wall.error ?? "No error"}
        </MutedText>
        <MutedText selectable>
          Bed: {states.bed.reachable ? "Reachable" : "Unreachable"} · {states.bed.error ?? "No error"}
        </MutedText>
        <AppButton
          label="Inspect Bed BLE"
          tone="secondary"
          loading={inspectingBed}
          disabled={!settings.bed.configured || settings.mockMode}
          onPress={async () => {
            setInspectingBed(true);
            try {
              const characteristics = await inspectHueCharacteristics(settings);
              setBedBleReport(
                stringify({
                  characteristics,
                  primeErrors: inspectHuePrimeErrors(),
                }),
              );
            } catch (error) {
              setBedBleReport(stringify({ error: error instanceof Error ? error.message : String(error) }));
            } finally {
              setInspectingBed(false);
            }
          }}
        />
        <AppButton
          label="Probe Bed Writes"
          tone="secondary"
          loading={probingBed}
          disabled={!settings.bed.configured || settings.mockMode}
          onPress={async () => {
            setProbingBed(true);
            try {
              const results = await probeHueWrites(settings);
              setBedBleReport(
                stringify({
                  results,
                  primeErrors: inspectHuePrimeErrors(),
                }),
              );
            } catch (error) {
              setBedBleReport(stringify({ error: error instanceof Error ? error.message : String(error) }));
            } finally {
              setProbingBed(false);
            }
          }}
        />
        {bedBleReport ? (
          <Text selectable style={{ color: colors.muted, fontSize: 12, lineHeight: 17, fontFamily: "Menlo" }}>
            {bedBleReport}
          </Text>
        ) : null}
      </Section>

      <Section title={`Command log (${logs.length})`}>
        {logs.length ? (
          <View style={{ gap: 10 }}>
            {logs.slice(0, 12).map((entry) => (
              <View key={entry.id} style={{ gap: 4 }}>
                <AppText style={{ fontWeight: "800" }}>
                  {entry.command.kind} · {entry.target}
                </AppText>
                <MutedText selectable>{entry.createdAt}</MutedText>
                <MutedText selectable>
                  {entry.results.map((result) => `${result.lightId}:${result.ok ? "ok" : result.error}`).join(" · ")}
                </MutedText>
              </View>
            ))}
          </View>
        ) : (
          <MutedText>No command log entries.</MutedText>
        )}
      </Section>

      <Section title="Raw">
        <Text selectable style={{ color: colors.muted, fontSize: 12, lineHeight: 17, fontFamily: "Menlo" }}>
          {report}
        </Text>
      </Section>
    </ScrollView>
  );
}
