import React from "react";
import { Modal, Pressable, Text, View } from "react-native";

import { AppButton, AppText, MutedText } from "@/components/ui";
import { warmthToPreviewHex } from "@/lib/color";
import { colors, spacing } from "@/ui/theme";
import { RecentItem } from "@/types/lights";

function RecentChip({ item, onPress }: { item: RecentItem; onPress: (item: RecentItem) => void }) {
  const backgroundColor = item.type === "color" ? item.hex : warmthToPreviewHex(item.warmth);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.type === "color" ? `Recent color ${item.hex}` : "Recent white warmth"}
      onPress={() => onPress(item)}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: 999,
        backgroundColor,
        borderWidth: 2,
        borderColor: item.type === "white" ? colors.white : "rgba(255,255,255,0.28)",
        opacity: pressed ? 0.7 : 1,
      })}
    />
  );
}

export function RecentColors({
  recents,
  onPress,
}: {
  recents: RecentItem[];
  onPress: (item: RecentItem) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const inline = recents.slice(0, 5);

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <AppText style={{ fontWeight: "600" }}>Recents</AppText>
        {recents.length > 5 ? (
          <Pressable accessibilityRole="button" onPress={() => setOpen(true)}>
            <Text style={{ color: colors.accent, fontWeight: "700", fontFamily: "System" }}>Show more</Text>
          </Pressable>
        ) : null}
      </View>
      {inline.length ? (
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          {inline.map((item) => (
            <RecentChip key={item.id} item={item} onPress={onPress} />
          ))}
        </View>
      ) : (
        <MutedText>Applied colors and whites will appear here.</MutedText>
      )}
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: colors.bg, padding: spacing.page, gap: 18 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <AppText style={{ fontSize: 22, fontWeight: "700" }}>Recent colors</AppText>
            <AppButton label="Done" tone="secondary" onPress={() => setOpen(false)} />
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 14 }}>
            {recents.slice(0, 15).map((item) => (
              <RecentChip
                key={item.id}
                item={item}
                onPress={(recent) => {
                  setOpen(false);
                  onPress(recent);
                }}
              />
            ))}
          </View>
        </View>
      </Modal>
    </View>
  );
}
