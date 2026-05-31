import { Link } from "expo-router";
import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";

import { colors, shadow, spacing } from "@/ui/theme";

export function AppText({
  children,
  style,
  selectable,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  selectable?: boolean;
}) {
  return (
    <Text selectable={selectable} style={[{ color: colors.text, fontSize: 15, lineHeight: 20, fontFamily: "System" }, style]}>
      {children}
    </Text>
  );
}

export function MutedText({
  children,
  style,
  selectable,
}: {
  children: React.ReactNode;
  style?: StyleProp<TextStyle>;
  selectable?: boolean;
}) {
  return (
    <Text selectable={selectable} style={[{ color: colors.muted, fontSize: 13, lineHeight: 18, fontFamily: "System" }, style]}>
      {children}
    </Text>
  );
}

export function Section({
  children,
  title,
  action,
  style,
}: {
  children: React.ReactNode;
  title?: string;
  action?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: spacing.radius,
          padding: 14,
          gap: 12,
          ...shadow,
        },
        style,
      ]}
    >
      {title ? (
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <AppText style={{ fontSize: 16, fontWeight: "700" }}>{title}</AppText>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function AppButton({
  label,
  onPress,
  tone = "primary",
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress?: () => void;
  tone?: "primary" | "secondary" | "danger" | "ghost";
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const backgroundColor =
    tone === "primary"
      ? colors.accent
      : tone === "danger"
        ? colors.danger
        : tone === "ghost"
          ? "transparent"
          : colors.surface2;
  const textColor = tone === "primary" || tone === "danger" ? colors.black : colors.text;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: 44,
          borderRadius: spacing.radius,
          alignItems: "center",
          justifyContent: "center",
          paddingHorizontal: 14,
          backgroundColor,
          opacity: disabled ? 0.45 : pressed ? 0.78 : 1,
          borderColor: tone === "ghost" ? colors.border : "transparent",
          borderWidth: tone === "ghost" ? 1 : 0,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={{ color: textColor, fontWeight: "600", fontSize: 14, fontFamily: "System" }}>{label}</Text>
      )}
    </Pressable>
  );
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: Array<{ label: string; value: T; disabled?: boolean }>;
  onChange: (value: T) => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        backgroundColor: colors.surface2,
        borderRadius: spacing.radius,
        borderColor: colors.border,
        borderWidth: 1,
        padding: 4,
        gap: 4,
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: option.disabled }}
            disabled={option.disabled}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 38,
              borderRadius: 6,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: selected ? colors.accent : "transparent",
              opacity: option.disabled ? 0.35 : pressed ? 0.72 : 1,
            })}
          >
            <Text style={{ color: selected ? colors.black : colors.text, fontWeight: "600", fontSize: 13, fontFamily: "System" }}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  autoCapitalize = "none",
  style,
  ...props
}: TextInputProps & {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
}) {
  return (
    <View style={[{ gap: 7 }, style]}>
      <MutedText>{label}</MutedText>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.dim}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        style={{
          minHeight: 46,
          borderRadius: spacing.radius,
          borderWidth: 1,
          borderColor: colors.border,
          backgroundColor: colors.surface2,
          color: colors.text,
          paddingHorizontal: 12,
          fontSize: 15,
        }}
        {...props}
      />
    </View>
  );
}

export function HeaderLink({ href, label }: { href: "/setup" | "/settings" | "/diagnostics"; label: string }) {
  return (
    <Link href={href} asChild>
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => ({
          opacity: pressed ? 0.7 : 1,
          paddingHorizontal: 8,
          minHeight: 40,
          justifyContent: "center",
        })}
      >
        <Text style={{ color: colors.accent, fontWeight: "600", fontFamily: "System" }}>{label}</Text>
      </Pressable>
    </Link>
  );
}
