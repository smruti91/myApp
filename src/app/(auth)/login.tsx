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
import { useAuthStore } from '../../store/authStore';

export default function LoginScreen() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [phoneFocused, setPhoneFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const router = useRouter();
  const setAuth = useAuthStore((state) => state.setAuth);

  // Entry animations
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

  const handleLogin = async () => {
    if (!phone || !password) {
      Alert.alert('Missing Fields', 'Please enter your phone number and password.');
      return;
    }
    setLoading(true);
    try {
      const response = await api.post('/auth/sign-in', { phone, password });
      console.log(response.data);
      const { token, users, employee, locations } = response.data.data;
      console.log('uToken', token);
      //console.log('users', users);
        setAuth({
          token,
          user:users,
          employee,
          locations
        }
      
      );
     
      console.log('Store Token:', useAuthStore.getState().token);
      router.replace('/(app)/(tabs)/home'); 
    } catch (error: any) {
      console.log(error);
      Alert.alert('Login Failed', error.response?.data?.message || 'Something went wrong');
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
          {/* Back button */}
          <TouchableOpacity style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>

          {/* Logo mark */}
          <Animated.View
            style={[
              styles.logoWrap,
              { transform: [{ scale: logoScale }], opacity: fadeIn },
            ]}
          >
            <View style={styles.logoRing}>
              <View style={styles.logoInner}>
                {/* Corner brackets */}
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

          {/* Heading */}
          <Animated.View
            style={{ opacity: fadeIn, transform: [{ translateY: slideUp }] }}
          >
            <Text style={styles.company}>LKS Services</Text>
            <View style={styles.titleRow}>
              <Text style={styles.titleWhite}>Smart</Text>
              <Text style={styles.titleAccent}>ID</Text>
            </View>
            <Text style={styles.subtitle}>Sign in to your account</Text>

            {/* Form card */}
            <View style={styles.card}>

              {/* Phone field */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}>Phone Number</Text>
                <View style={[styles.inputRow, phoneFocused && styles.inputRowFocused]}>
                  <Text style={styles.inputIcon}>📱</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="+91 00000 00000"
                    placeholderTextColor="#3A4060"
                    value={phone}
                    onChangeText={setPhone}
                    keyboardType="phone-pad"
                    onFocus={() => setPhoneFocused(true)}
                    onBlur={() => setPhoneFocused(false)}
                    selectionColor="#5B5FEF"
                  />
                </View>
              </View>

              {/* Password field */}
              <View style={styles.fieldWrap}>
                <Text style={styles.label}>Password</Text>
                <View style={[styles.inputRow, passwordFocused && styles.inputRowFocused]}>
                  <Text style={styles.inputIcon}>🔒</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Enter your password"
                    placeholderTextColor="#3A4060"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPassword}
                    onFocus={() => setPasswordFocused(true)}
                    onBlur={() => setPasswordFocused(false)}
                    selectionColor="#5B5FEF"
                  />
                  <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={styles.eyeBtn}>
                    <Text style={styles.eyeIcon}>{showPassword ? '🙈' : '👁️'}</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Forgot password */}
              <TouchableOpacity style={styles.forgotWrap}>
                <Text style={styles.forgotText}>Forgot password?</Text>
              </TouchableOpacity>

              {/* Login button */}
              <TouchableOpacity
                style={[styles.btnPrimary, loading && styles.btnLoading]}
                onPress={handleLogin}
                activeOpacity={0.85}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.btnPrimaryText}>Sign In</Text>
                )}
              </TouchableOpacity>

              {/* Divider */}
              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or</Text>
                <View style={styles.dividerLine} />
              </View>

              {/* Face ID hint */}
              <View style={styles.faceHint}>
                <Text style={styles.faceIcon}>🪪</Text>
                <Text style={styles.faceText}>
                  Face recognition available after first login
                </Text>
              </View>
            </View>

            {/* Register link */}
            <View style={styles.registerRow}>
              <Text style={styles.registerPrompt}>New to LKS SmartID? </Text>
              <TouchableOpacity onPress={() => router.push('/(auth)/register')}>
                <Text style={styles.registerLink}>Create Account</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0A0F1E',
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingBottom: 40,
  },

  // Back button
  backBtn: {
    marginTop: 12,
    marginBottom: 8,
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  backArrow: {
    color: '#C5CADF',
    fontSize: 18,
    lineHeight: 22,
  },

  // Logo mark
  logoWrap: {
    alignItems: 'center',
    marginTop: 12,
    marginBottom: 24,
  },
  logoRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1.5,
    borderColor: 'rgba(91,95,239,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(91,95,239,0.08)',
  },
  logoInner: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  lc: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderColor: '#5B5FEF',
  },
  lcTL: { top: 0, left: 0, borderTopWidth: 2, borderLeftWidth: 2, borderTopLeftRadius: 3 },
  lcTR: { top: 0, right: 0, borderTopWidth: 2, borderRightWidth: 2, borderTopRightRadius: 3 },
  lcBL: { bottom: 0, left: 0, borderBottomWidth: 2, borderLeftWidth: 2, borderBottomLeftRadius: 3 },
  lcBR: { bottom: 0, right: 0, borderBottomWidth: 2, borderRightWidth: 2, borderBottomRightRadius: 3 },
  logoDotRow: { flexDirection: 'row', gap: 4 },
  logoDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(91,95,239,0.7)',
  },

  // Heading
  company: {
    color: '#5B5FEF',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginBottom: 6,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 6,
  },
  titleWhite: {
    fontSize: 32,
    fontWeight: '800',
    color: '#F0F2FF',
    letterSpacing: -1,
  },
  titleAccent: {
    fontSize: 32,
    fontWeight: '800',
    color: '#5B5FEF',
    letterSpacing: -1,
  },
  subtitle: {
    color: '#8892A4',
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 28,
  },

  // Card
  card: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    padding: 20,
    marginBottom: 24,
  },

  // Fields
  fieldWrap: {
    marginBottom: 16,
  },
  label: {
    color: '#8892A4',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.5,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    paddingHorizontal: 14,
    height: 52,
  },
  inputRowFocused: {
    borderColor: '#5B5FEF',
    backgroundColor: 'rgba(91,95,239,0.07)',
  },
  inputIcon: {
    fontSize: 16,
    marginRight: 10,
  },
  input: {
    flex: 1,
    color: '#F0F2FF',
    fontSize: 15,
    fontWeight: '500',
  },
  eyeBtn: {
    padding: 4,
  },
  eyeIcon: {
    fontSize: 16,
  },

  // Forgot
  forgotWrap: {
    alignItems: 'flex-end',
    marginBottom: 20,
    marginTop: -4,
  },
  forgotText: {
    color: '#5B5FEF',
    fontSize: 13,
    fontWeight: '500',
  },

  // Button
  btnPrimary: {
    backgroundColor: '#5B5FEF',
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#5B5FEF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  btnLoading: {
    opacity: 0.75,
  },
  btnPrimaryText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  // Divider
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 20,
    gap: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  dividerText: {
    color: '#3A4060',
    fontSize: 12,
    fontWeight: '500',
  },

  // Face hint
  faceHint: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(91,95,239,0.08)',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(91,95,239,0.18)',
  },
  faceIcon: {
    fontSize: 18,
  },
  faceText: {
    color: '#8892A4',
    fontSize: 12,
    fontWeight: '500',
    flex: 1,
  },

  // Register
  registerRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  registerPrompt: {
    color: '#8892A4',
    fontSize: 14,
  },
  registerLink: {
    color: '#5B5FEF',
    fontSize: 14,
    fontWeight: '700',
  },
});