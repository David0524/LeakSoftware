import { BlurTargetView, BlurView } from "expo-blur";
import { createRef, useEffect, useState, type ReactNode } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { useReduceMotion } from "./components";
import { appearance } from "./theme";

// Every menu dims and blurs the screen behind it, so the menu stands out (owner, 2026-12-13:
// "work on the blurred backgrounds"), as on the website (row-actions.tsx ContextMenu): a 6 pt
// blur and black at 10% (30% in Dark), 20% and 40% for a touch-and-hold menu, fading in over
// 0.2 s, at once with Reduce Motion.
//
// Android draws a menu in its own window, which can't see the app behind it; the blur copies
// what `MenuBlurRoot` (wrapped around the whole app) draws. Android 12 and later only: older
// phones blur slowly, so they get the dim alone.

const target = createRef<View>();

/** Wraps the app once (root layout): what a menu's backdrop blurs. A plain view off Android. */
export function MenuBlurRoot({ children }: { children: ReactNode }) {
  return (
    <BlurTargetView ref={target} style={styles.fill}>
      {children}
    </BlurTargetView>
  );
}

/** An opacity that fades from 0 to 1 over `ms` once mounted; 1 at once with Reduce Motion. */
export function useFadeIn(ms: number): Animated.Value {
  const still = useReduceMotion();
  const [opacity] = useState(() => new Animated.Value(still ? 1 : 0));
  useEffect(() => {
    if (still) {
      opacity.setValue(1);
      return;
    }
    const fade = Animated.timing(opacity, { toValue: 1, duration: ms, useNativeDriver: true });
    fade.start();
    return () => fade.stop();
  }, [opacity, still, ms]);
  return opacity;
}

/** The dim and blur behind a menu; a tap on it closes the menu. */
export function MenuBackdrop({ hold = false, onClose }: { hold?: boolean; onClose: () => void }) {
  const dark = appearance.scheme === "dark";
  const opacity = useFadeIn(200);
  const dim = hold ? (dark ? 0.4 : 0.2) : dark ? 0.3 : 0.1;
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
      <BlurView
        blurTarget={target}
        blurMethod="dimezisBlurViewSdk31Plus"
        // Radius = intensity / reduction factor: 6. The intensity also sets the library's own
        // tint over the blur, which stays faint (about 4% near-black) at this value.
        intensity={6}
        blurReductionFactor={1}
        tint="dark"
        style={StyleSheet.absoluteFill}
      />
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0, 0, 0, ${dim})` }]}
        onPress={onClose}
        accessibilityLabel="Close"
        accessibilityRole="button"
      />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
