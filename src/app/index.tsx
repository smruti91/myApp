import React, { useEffect, useRef } from "react";
import {
  StatusBar,
  StyleSheet,
  Text,
  View,
  TouchableOpacity,
  Animated,
  Dimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuthStore } from "../store/authStore";

const { width } = Dimensions.get("window");

export default function HomeScreen() {
  const router = useRouter();
  const token = useAuthStore((state) => state.token);

  // Animations
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const ring1Anim = useRef(new Animated.Value(0.85)).current;
  const ring2Anim = useRef(new Animated.Value(0.7)).current;
  const fadeIn = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(40)).current;

  useEffect(() => {
    if (token) {
      router.replace("/(app)/(tabs)/home");
    }
  }, [token]);

  useEffect(() => {
    // Entry animation
    Animated.parallel([
      Animated.timing(fadeIn, {
        toValue: 1,
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(slideUp, {
        toValue: 0,
        duration: 700,
        useNativeDriver: true,
      }),
    ]).start();

    // Continuous pulse on core ring
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.06,
          duration: 1800,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1800,
          useNativeDriver: true,
        }),
      ])
    ).start();

    // Outer ring slow breathe
    Animated.loop(
      Animated.sequence([
        Animated.timing(ring1Anim, {
          toValue: 1,
          duration: 2400,
          useNativeDriver: true,
        }),
        Animated.timing(ring1Anim, {
          toValue: 0.85,
          duration: 2400,
          useNativeDriver: true,
        }),
      ])
    ).start();

    // Outermost ring slower breathe (offset)
    setTimeout(() => {
      Animated.loop(
        Animated.sequence([
          Animated.timing(ring2Anim, {
            toValue: 0.95,
            duration: 3000,
            useNativeDriver: true,
          }),
          Animated.timing(ring2Anim, {
            toValue: 0.7,
            duration: 3000,
            useNativeDriver: true,
          }),
        ])
      ).start();
    }, 600);
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0A0F1E" />

      <Animated.View
        style={[styles.container, { opacity: fadeIn, transform: [{ translateY: slideUp }] }]}
      >
        {/* Header badge */}
        <View style={styles.badge}>
          <View style={styles.badgeDot} />
          <Text style={styles.badgeText}>LKS Services</Text>
        </View>

        {/* Biometric scan ring — signature element */}
        <View style={styles.scanWrapper}>
          {/* Outermost glow ring */}
          <Animated.View
            style={[styles.ring, styles.ringOuter, { opacity: ring2Anim }]}
          />
          {/* Middle ring */}
          <Animated.View
            style={[styles.ring, styles.ringMid, { opacity: ring1Anim }]}
          />
          {/* Core pulsing ring */}
          <Animated.View
            style={[styles.ring, styles.ringCore, { transform: [{ scale: pulseAnim }] }]}
          />
          {/* Face outline segments */}
          <View style={styles.scanCore}>
            <View style={[styles.corner, styles.cornerTL]} />
            <View style={[styles.corner, styles.cornerTR]} />
            <View style={[styles.corner, styles.cornerBL]} />
            <View style={[styles.corner, styles.cornerBR]} />
            {/* Scan line */}
            <View style={styles.scanDots}>
              {[...Array(5)].map((_, i) => (
                <View key={i} style={styles.scanDot} />
              ))}
            </View>
          </View>
        </View>

        {/* App name + tagline */}
        <View style={styles.appNameRow}>
          <Text style={styles.appNameLKS}>LKS </Text>
          <Text style={styles.appNameSmart}>SmartID</Text>
        </View>
        <Text style={styles.tagline}>Smart Attendance · Verified Identity</Text>

        {/* Feature chips */}
        <View style={styles.chips}>
          {["Instant Check-in", "Secure", "No Touch"].map((label) => (
            <View key={label} style={styles.chip}>
              <Text style={styles.chipText}>{label}</Text>
            </View>
          ))}
        </View>

        {/* CTA buttons */}
        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.btnPrimary}
            activeOpacity={0.85}
            onPress={() => router.push("/(auth)/login")}
          >
            <Text style={styles.btnPrimaryText}>Sign In</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.btnSecondary}
            activeOpacity={0.85}
            onPress={() => router.push("/(auth)/register")}
          >
            <Text style={styles.btnSecondaryText}>Create Account</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.footer}>
          © LKS Services · Powered by Face Recognition
        </Text>
      </Animated.View>
    </SafeAreaView>
  );
}

const RING_BASE = width * 0.52;

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#0A0F1E",
  },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    paddingBottom: 20,
  },

  // Badge
  badge: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(91,95,239,0.15)",
    borderWidth: 1,
    borderColor: "rgba(91,95,239,0.35)",
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 14,
    marginBottom: 40,
    gap: 7,
  },
  badgeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#5B5FEF",
  },
  badgeText: {
    color: "#A0A6F8",
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },

  // Scan rings
  scanWrapper: {
    width: RING_BASE + 80,
    height: RING_BASE + 80,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 36,
  },
  ring: {
    position: "absolute",
    borderRadius: 1000,
    borderWidth: 1,
  },
  ringOuter: {
    width: RING_BASE + 80,
    height: RING_BASE + 80,
    borderColor: "rgba(91,95,239,0.12)",
    backgroundColor: "rgba(91,95,239,0.03)",
  },
  ringMid: {
    width: RING_BASE + 40,
    height: RING_BASE + 40,
    borderColor: "rgba(91,95,239,0.22)",
    backgroundColor: "rgba(91,95,239,0.05)",
  },
  ringCore: {
    width: RING_BASE,
    height: RING_BASE,
    borderColor: "rgba(91,95,239,0.55)",
    borderWidth: 1.5,
    backgroundColor: "rgba(11,14,32,0.6)",
  },
  scanCore: {
    width: RING_BASE * 0.62,
    height: RING_BASE * 0.62,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },

  // Corner bracket corners
  corner: {
    position: "absolute",
    width: 22,
    height: 22,
    borderColor: "#5B5FEF",
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderTopWidth: 2.5,
    borderLeftWidth: 2.5,
    borderTopLeftRadius: 4,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderTopRightRadius: 4,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 2.5,
    borderLeftWidth: 2.5,
    borderBottomLeftRadius: 4,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 2.5,
    borderRightWidth: 2.5,
    borderBottomRightRadius: 4,
  },
  scanDots: {
    flexDirection: "row",
    gap: 6,
    alignItems: "center",
  },
  scanDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(91,95,239,0.5)",
  },

  // Text
  appNameRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginBottom: 8,
  },
  appNameLKS: {
    fontSize: 44,
    fontWeight: "800",
    color: "#F0F2FF",
    letterSpacing: -1.5,
  },
  appNameSmart: {
    fontSize: 44,
    fontWeight: "800",
    color: "#5B5FEF",
    letterSpacing: -1.5,
  },
  tagline: {
    fontSize: 15,
    color: "#8892A4",
    letterSpacing: 0.3,
    marginBottom: 28,
  },

  // Feature chips
  chips: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 44,
  },
  chip: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    borderRadius: 20,
    paddingVertical: 5,
    paddingHorizontal: 12,
  },
  chipText: {
    color: "#8892A4",
    fontSize: 12,
    fontWeight: "500",
  },

  // Buttons
  actions: {
    width: "100%",
    gap: 12,
    marginBottom: 28,
  },
  btnPrimary: {
    backgroundColor: "#5B5FEF",
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: "center",
    shadowColor: "#5B5FEF",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 16,
    elevation: 8,
  },
  btnPrimaryText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  btnSecondary: {
    backgroundColor: "rgba(255,255,255,0.06)",
    paddingVertical: 15,
    borderRadius: 14,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  btnSecondaryText: {
    color: "#C5CADF",
    fontSize: 16,
    fontWeight: "600",
    letterSpacing: 0.3,
  },

  // Footer
  footer: {
    color: "rgba(136,146,164,0.5)",
    fontSize: 11,
    textAlign: "center",
    letterSpacing: 0.2,
  },
});