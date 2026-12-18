import { useState, type ReactNode } from "react";
import {
  ActionSheetIOS,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ValueRow } from "./components";
import { Glass } from "./Glass";
import { TechDot } from "./TechDot";
import { haptics } from "./haptics";
import { color, face, ios, MAX_TEXT_SCALE, minTap, shape, space, type } from "./theme";
import { WebIcon, type WebIconName } from "./WebIcon";

// Selects and pull-down menus (spec 3.14 "Select", 3.15 action sheets). iPhone opens the
// system action sheet; Android and the browser preview draw the same panels (decision 2),
// since Android's own dialog holds only three buttons.

export interface MenuItem {
  label: string;
  onPress: () => void;
  /** Red, for Remove Item… and the like. */
  destructive?: boolean;
  /** The current choice: a check beside it. */
  checked?: boolean;
  /** A tech's color key: their dot before the name (team and week spec section 3). */
  dot?: string | null;
}

export interface MenuConfig {
  title?: string;
  message?: string;
  items: MenuItem[];
}

/**
 * A menu the screen opens from a control: `open(config)` shows it; render `element` once in
 * the screen (it is the drawn panel on Android; nothing on iPhone).
 */
export function useMenu(): { open: (config: MenuConfig) => void; element: ReactNode } {
  const [config, setConfig] = useState<MenuConfig | null>(null);
  function open(next: MenuConfig) {
    if (ios) {
      const destructive = next.items.findIndex((i) => i.destructive);
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: next.title,
          message: next.message,
          options: [...next.items.map((i) => (i.checked ? `${i.label} ✓` : i.label)), "Cancel"],
          cancelButtonIndex: next.items.length,
          destructiveButtonIndex: destructive >= 0 ? destructive : undefined,
        },
        (index) => next.items[index]?.onPress(),
      );
      return;
    }
    setConfig(next);
  }
  const element = ios ? null : <MenuSheet config={config} onClose={() => setConfig(null)} />;
  return { open, element };
}

/** The drawn action sheet: a glass panel of choices, then Cancel on its own panel. */
function MenuSheet({ config, onClose }: { config: MenuConfig | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={config !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable
        style={[styles.scrim, { backgroundColor: color.scrim }]}
        onPress={onClose}
        accessibilityLabel="Close"
        accessibilityRole="button"
      />
      <View
        style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, space["2"]) }]}
        pointerEvents="box-none"
      >
        <Glass style={styles.panel}>
          {config?.title || config?.message ? (
            <View style={styles.head}>
              {config.title ? (
                <Text style={[styles.headTitle, { color: color.textMuted }]}>{config.title}</Text>
              ) : null}
              {config.message ? (
                <Text style={[styles.headMessage, { color: color.textMuted }]}>
                  {config.message}
                </Text>
              ) : null}
            </View>
          ) : null}
          <ScrollView style={{ maxHeight: 420 }} bounces={false}>
            {config?.items.map((item, i) => (
              <Pressable
                key={`${item.label}-${i}`}
                accessibilityRole="button"
                accessibilityState={{ selected: item.checked }}
                android_ripple={{ color: color.ripple }}
                onPress={() => {
                  onClose();
                  item.onPress();
                }}
                style={({ pressed }) => [
                  styles.action,
                  (i > 0 || config.title || config.message) && {
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: color.separator,
                  },
                  pressed && { backgroundColor: color.rowPressed },
                ]}
              >
                {item.dot !== undefined ? <TechDot tech={item.dot} /> : null}
                <Text
                  style={[styles.actionText, { color: item.destructive ? color.fail : color.link }]}
                  maxFontSizeMultiplier={1.6}
                  numberOfLines={2}
                >
                  {item.label}
                </Text>
                {item.checked ? (
                  <Text style={[styles.actionText, { color: color.link }]}>✓</Text>
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        </Glass>
        <Glass style={styles.panel}>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.action,
              pressed && { backgroundColor: color.rowPressed },
            ]}
          >
            <Text style={[styles.actionText, face.semiBold, { color: color.link }]}>Cancel</Text>
          </Pressable>
        </Glass>
      </View>
    </Modal>
  );
}

/**
 * A select (spec 3.14, iOS grouped rows since 2026-12-18): a row with the label on the left
 * and the chosen value ("Choose…" until there is one) at its end in gray with an up/down
 * chevron; tapping opens the choices. Alone it is a one-row card; in a Group or FieldGroup,
 * one of its rows.
 */
export function Select<V extends string>({
  label,
  options,
  value,
  onChange,
  placeholder = "Choose…",
  hint,
  error,
  disabled = false,
  style,
  testID,
}: {
  label?: string;
  options: { value: V; label: string }[];
  value: V | null;
  onChange: (v: V) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const menu = useMenu();
  const current = options.find((o) => o.value === value)?.label;
  return (
    <ValueRow
      kind="menu"
      label={label}
      value={current ?? placeholder}
      empty={current === undefined}
      hint={hint}
      error={error}
      disabled={disabled}
      style={style}
      testID={testID}
      accessibilityLabel={label ? `${label}, ${current ?? placeholder}` : (current ?? placeholder)}
      onPress={() =>
        menu.open({
          title: label,
          items: options.map((o) => ({
            label: o.label,
            checked: o.value === value,
            onPress: () => {
              if (o.value === value) return;
              haptics.selection();
              onChange(o.value);
            },
          })),
        })
      }
    >
      {menu.element}
    </ValueRow>
  );
}

/** Choose one of several values: a Select row that says "Choose" until something is chosen. */
export function PickerRow<V extends string>({
  label,
  options,
  value,
  onChange,
  error,
  placeholder = "Choose",
}: {
  label: string;
  options: { value: V; label: string }[];
  value: V | null;
  onChange: (v: V) => void;
  error?: string;
  /** Shown when nothing is chosen yet. */
  placeholder?: string;
}) {
  return (
    <Select
      label={label}
      options={options}
      value={value}
      onChange={onChange}
      error={error}
      placeholder={placeholder}
    />
  );
}

/**
 * A pull-down's button: the current choice in link blue with its symbol, opening a menu
 * (`useMenu`). Sort and Type on Jobs, Type on Activity (owner, 2026-10-22). Read as "Type,
 * Repair".
 */
export function MenuButton({
  title,
  value,
  icon,
  onPress,
  testID,
}: {
  /** What it chooses: "Sort", "Type". */
  title: string;
  /** The current choice. */
  value: string;
  icon: WebIconName;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${value}`}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.menuButton, pressed && { opacity: 0.5 }]}
    >
      <Text
        style={[type.secondary, face.semiBold, { color: color.link }]}
        maxFontSizeMultiplier={MAX_TEXT_SCALE}
      >
        {value}
      </Text>
      <WebIcon name={icon} size={16} color={color.link} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  menuButton: { minHeight: minTap, flexDirection: "row", alignItems: "center", gap: 4 },
  scrim: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0 },
  sheet: {
    position: "absolute",
    left: space["2"],
    right: space["2"],
    bottom: 0,
    gap: space["2"],
  },
  panel: { borderRadius: shape.actionSheet, overflow: "hidden" },
  head: {
    paddingHorizontal: space["4"],
    paddingVertical: space["3"],
    alignItems: "center",
    gap: 2,
  },
  headTitle: { ...face.semiBold, fontSize: 13, lineHeight: 18, textAlign: "center" },
  headMessage: { ...face.regular, fontSize: 13, lineHeight: 18, textAlign: "center" },
  action: {
    minHeight: 56,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    paddingHorizontal: space["4"],
    gap: space["2"],
  },
  actionText: { ...face.regular, fontSize: 20, lineHeight: 25, textAlign: "center" },
});
