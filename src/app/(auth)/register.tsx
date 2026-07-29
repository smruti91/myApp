// RegisterScreen — claim a pre-seeded employee record by phone number.
//
// This is NOT open self-signup. HR seeds the `employees` table; registering
// looks that record up by phone, creates the login user, and links the two.
// The server assigns a default password which the employee changes later.
//
// The old version posted { firstName, lastName, phone, password } to
// /auth/sign-up, which is commented out server-side (routes.ts:19) — hence the
// 404. Re-enabling it would not have helped: handleSignup inserts a user with
// no employeeId, and handleSignin resolves the employee via that column, so
// every later login would fail with "Employee not found".

import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Animated,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import api from '../../services/api';

// Mirrors registerByPhoneModel on the server (models.ts) so we reject bad
// input before spending a round trip on it.
const PHONE_RE = /^[6-9]\d{9}$/;

export default function RegisterScreen() {
  const [phone, setPhone] = useState('');
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [loading, setLoading] = useState(false);

  const router = useRouter();

  const fadeIn = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(30)).current;
  const logoScale = useRef(new Animated.Value(0.8)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(slideUp, { toValue: 0, duration: 650, useNativeDriver: true }),
      Animated.spring(logoScale, { toValue: 1, friction: 6, tension: 80, useNativeDriver: true }),
    ]).start();
  }, []);

  const isValid = PHONE_RE.test(phone);

  const handleRegister = async () => {
    if (!isValid) {
      Alert.alert(
        'Invalid Number',
        'Enter the 10-digit mobile number your employer has on file.'
      );
      return;
    }

    setLoading(true);
    try {
      const res = await api.post('/auth/register-phone', { phone });
      const defaultPassword = res.data?.data?.defaultPassword;

      Alert.alert(
        '✅ Account Created',
        defaultPassword
          ? `Sign in with your phone number and the temporary password:\n\n${defaultPassword}`
          : 'Your account is ready. Please sign in.',
        [{ text: 'Go to Login', onPress: () => router.replace('/(auth)/login') }]
      );
    } catch (error: any) {
      const status = error?.response?.status;
      const message = error?.response?.data?.message;
      console.log('register-phone failed:', status, error?.response?.data ?? error?.message);

      if (status === 409) {
        // Already claimed — the useful next step is logging in, not retrying.
        Alert.alert(
          'Already Registered',
          'This number already has an account. Please sign in instead.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Go to Login', onPress: () => router.replace('/(auth)/login') },
          ]
        );
        return;
      }

      Alert.alert(
        'Registration Failed',
        status === 404
          ? 'This number is not on the employee register. Check with your HR team.'
          : message || 'Something went wrong. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>

          <Animated.View
            style={[styles.logoWrap, { transform: [{ scale: logoScale }], opacity: fadeIn }]}
          >
            <View style={styles.logoRing}>
              <View style={styles.logoInner}>
                <View style={[styles.lc, styles.lcTL]} />
                <View style={[styles.lc, styles.lcTR]} />
                <View style={[styles.lc, styles.lcBL]} />
                <View style={[styles.lc, styles.lcBR]} />
                <View style={styles.logoDotRow}>
                  {[0, 1, 2].map((i) => (
                    <View key={i} style={styles.logoDot} />
                  ))}
                </View>
              </View>
            </View>
          </Animated.View>

          <Animated.View style={{ opacity: fadeIn, transform: [{ translateY: slideUp }] }}>
            <Text style={styles.company}>LKS Services</Text>
            <View style={styles.titleRow}>
              <Text style={styles.titleWhite}>Create </Text>
              <Text style={styles.titleAccent}>Account</Text>
            </View>
            <Text style={styles.subtitle}>Register with your work phone number</Text>

            <View style={styles.card}>
              <View style={styles.fieldWrap}>
                <Text style={styles.label}>Phone Number</Text>
                <View style={[styles.inputRow, phoneFocused && styles.inputRowFocused]}>
                  <Text style={styles.inputIcon}>📱</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="00000 00000"
                    placeholderTextColor="#3A4060"
                    value={phone}
                    // Strip anything non-numeric so spaces or a pasted +91
                    // can't fail the server's strict 10-digit check.
                    onChangeText={(t) => setPhone(t.replace(/\D/g, '').slice(0, 10))}
                    keyboardType="phone-pad"
                    maxLength={10}
                    onFocus={() => setPhoneFocused(true)}
                    onBlur={() => setPhoneFocused(false)}
                    selectionColor="#5B5FEF"
                  />
                </View>
                {phone.length > 0 && !isValid && (
                  <Text style={styles.fieldError}>
                    Enter a 10-digit number starting with 6–9.
                  </Text>
                )}
              </View>

              <TouchableOpacity
                style={[styles.btnPrimary, (loading || !isValid) && styles.btnDisabled]}
                onPress={handleRegister}
                activeOpacity={0.85}
                disabled={loading || !isValid}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.btnPrimaryText}>Create Account</Text>
                )}
              </TouchableOpacity>

              <View style={styles.noteBox}>
                <Text style={styles.noteIcon}>ℹ️</Text>
                <Text style={styles.noteText}>
                  Your number must already be on the employee register. You&apos;ll get a
                  temporary password to sign in with.
                </Text>
              </View>
            </View>

            <View style={styles.loginRow}>
              <Text style={styles.loginPrompt}>Already have an account? </Text>
              <TouchableOpacity onPress={() => router.replace('/(auth)/login')}>
                <Text style={styles.loginLink}>Sign In</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0A0F1E' },
  scroll: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 40 },

  backBtn: {
    marginTop: 12, marginBottom: 8, width: 40, height: 40, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)', alignItems: 'center',
    justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
  },
  backArrow: { color: '#C5CADF', fontSize: 18, lineHeight: 22 },

  logoWrap: { alignItems: 'center', marginTop: 12, marginBottom: 24 },
  logoRing: {
    width: 72, height: 72, borderRadius: 36, borderWidth: 1.5,
    borderColor: 'rgba(91,95,239,0.5)', alignItems: 'center',
    justifyContent: 'center', backgroundColor: 'rgba(91,95,239,0.08)',
  },
  logoInner: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  lc: { position: 'absolute', width: 14, height: 14, borderColor: '#5B5FEF' },
  lcTL: { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2, borderTopLeftRadius: 3 },
  lcTR: { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2, borderTopRightRadius: 3 },
  lcBL: { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2, borderBottomLeftRadius: 3 },
  lcBR: { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2, borderBottomRightRadius: 3 },
  logoDotRow: { flexDirection: 'row', gap: 4 },
  logoDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: 'rgba(91,95,239,0.7)' },

  company: {
    color: '#5B5FEF', fontSize: 12, fontWeight: '600', letterSpacing: 1.8,
    textTransform: 'uppercase', textAlign: 'center', marginBottom: 6,
  },
  titleRow: { flexDirection: 'row', justifyContent: 'center', marginBottom: 6 },
  titleWhite: { fontSize: 32, fontWeight: '800', color: '#F0F2FF', letterSpacing: -1 },
  titleAccent: { fontSize: 32, fontWeight: '800', color: '#5B5FEF', letterSpacing: -1 },
  subtitle: { color: '#8892A4', fontSize: 14, textAlign: 'center', marginBottom: 28 },

  card: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 20, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)', padding: 20, marginBottom: 24,
  },

  fieldWrap: { marginBottom: 20 },
  label: {
    color: '#8892A4', fontSize: 12, fontWeight: '600', letterSpacing: 0.5,
    marginBottom: 8, textTransform: 'uppercase',
  },
  inputRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)', paddingHorizontal: 14, height: 52,
  },
  inputRowFocused: { borderColor: '#5B5FEF', backgroundColor: 'rgba(91,95,239,0.07)' },
  inputIcon: { fontSize: 16, marginRight: 10 },
  // `color` is not optional here: without it RN falls back to the platform
  // default, which is white in dark mode — the reason the typed text was
  // invisible against the old white input background.
  input: { flex: 1, color: '#F0F2FF', fontSize: 15, fontWeight: '500', letterSpacing: 0.5 },
  fieldError: { color: '#EF4444', fontSize: 12, marginTop: 8, marginLeft: 2 },

  btnPrimary: {
    backgroundColor: '#5B5FEF', height: 52, borderRadius: 14, alignItems: 'center',
    justifyContent: 'center', shadowColor: '#5B5FEF', shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4, shadowRadius: 16, elevation: 8,
  },
  btnDisabled: { opacity: 0.45 },
  btnPrimaryText: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },

  noteBox: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 20,
    backgroundColor: 'rgba(91,95,239,0.08)', borderRadius: 10, paddingVertical: 12,
    paddingHorizontal: 14, borderWidth: 1, borderColor: 'rgba(91,95,239,0.18)',
  },
  noteIcon: { fontSize: 15, lineHeight: 18 },
  noteText: { color: '#8892A4', fontSize: 12, fontWeight: '500', flex: 1, lineHeight: 18 },

  loginRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center' },
  loginPrompt: { color: '#8892A4', fontSize: 14 },
  loginLink: { color: '#5B5FEF', fontSize: 14, fontWeight: '700' },
});
