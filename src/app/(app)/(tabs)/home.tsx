import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Animated,
  Dimensions,
  StatusBar,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { useAuthStore } from '../../../store/authStore';
import FaceCapture, { CIRCLE } from '../../../components/FaceCapture';
import api from '../../../services/api';

const { width } = Dimensions.get('window');

// ── Geo-fence config ────────────────────────────────────────────────────────
const OFFICE_LAT = 19.076;
const OFFICE_LNG = 72.8777;
const FENCE_RADIUS_M = 150;

function haversineDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

type ActionType = 'register' | 'check-in' | 'check-out';

export default function HomeScreen() {
  
  const user = useAuthStore((state) => state.user);

  const employee = useAuthStore((state) => state.employee);

  const locations = useAuthStore((state) => state.locations);

  const updateFaceRegistration = useAuthStore(
    (state) => state.updateFaceRegistration
  );
  // Permissions
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [locationGranted, setLocationGranted] = useState(false);

  // Camera state — all owned here, passed into FaceCapture
  const [showCamera, setShowCamera] = useState(false);
  const [pendingAction, setPendingAction] = useState<ActionType | null>(null);
  const [cameraFacing, setCameraFacing] = useState<'front' | 'back'>('front');
  const [isCapturing, setIsCapturing] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const cameraRef = useRef<any>(null);

  // Dashboard state
  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const [geoStatus, setGeoStatus] = useState<'idle' | 'checking' | 'inside' | 'outside'>('idle');
  const [currentTime, setCurrentTime] = useState(new Date());

  // Animations
  const fadeIn = useRef(new Animated.Value(0)).current;
  const slideUp = useRef(new Animated.Value(24)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const ringPulse = useRef(new Animated.Value(1)).current;
  const btnScale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(slideUp, { toValue: 0, duration: 650, useNativeDriver: true }),
    ]).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.06, duration: 1800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1800, useNativeDriver: true }),
      ])
    ).start();

    Animated.loop(
      Animated.sequence([
        Animated.timing(ringPulse, { toValue: 1.04, duration: 1600, useNativeDriver: true }),
        Animated.timing(ringPulse, { toValue: 1, duration: 1600, useNativeDriver: true }),
      ])
    ).start();

    const tick = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(tick);
  }, []);

  // ── Permission gates ────────────────────────────────────────────────────────
  const ensurePermissions = async (): Promise<boolean> => {
    // Camera
    if (!cameraPermission?.granted) {
      const result = await requestCameraPermission();
      if (!result.granted) {
        Alert.alert(
          'Camera Required',
          'LKS SmartID needs camera access for face recognition. Please enable it in Settings.',
          [{ text: 'OK' }]
        );
        return false;
      }
    }
    // Location
    if (!locationGranted) {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert(
          'Location Required',
          'LKS SmartID needs your location to verify you are within the office geo-fence.',
          [{ text: 'OK' }]
        );
        return false;
      }
      setLocationGranted(true);
    }
    return true;
  };

  // ── Geo-fence check ─────────────────────────────────────────────────────────
  const checkGeoFence = async (action: ActionType) => {
    const ok = await ensurePermissions();
    if (!ok) return;

    //For face registration, skip geo-fence
    if (action === 'register') {
      setPendingAction('register');
      setCameraReady(false);
      setShowCamera(true);
      return;
    }

    setGeoStatus('checking');
    setPendingAction(action);

    try {
      const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      console.log(loc.coords.latitude,loc.coords.longitude)
      const dist = haversineDistance(
        loc.coords.latitude,
        loc.coords.longitude,
        Number(locations[0].latitude),
        Number(locations[0].longitude)
        
      );
      if (dist <= FENCE_RADIUS_M) {
        setGeoStatus('inside');
        setCameraReady(false);
        setShowCamera(true);
         Alert.alert(
          'Outside Office Zone',
          `You are ${Math.round(dist)}m away. within ${FENCE_RADIUS_M}m to ${action}.`,
           
        );
      } else {
        setGeoStatus('outside');
        Alert.alert(
          'Outside Office Zone',
          `You are ${Math.round(dist)}m away. Must be within ${FENCE_RADIUS_M}m to ${action}.`,
          [{ text: 'OK', onPress: () => { setGeoStatus('idle'); setPendingAction(null); } }]
        );
      }
    } catch {
      // Fallback — simulator / GPS unavailable
      setGeoStatus('inside');
      setCameraReady(false);
      setShowCamera(true);
    }
  };

  // ── Shutter: 3-2-1 then capture ────────────────────────────────────────────
  const pressBounce = () => {
    Animated.sequence([
      Animated.timing(btnScale, { toValue: 0.93, duration: 80, useNativeDriver: true }),
      Animated.spring(btnScale, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();
  };

  const startCountdown = () => {
    if (!cameraReady) return;
    pressBounce();
    let count = 3;
    setCountdown(count);
    const interval = setInterval(() => {
      count -= 1;
      if (count === 0) {
        clearInterval(interval);
        setCountdown(null);
        takePicture();
      } else {
        setCountdown(count);
      }
    }, 1000);
  };

  const takePicture = async () => {
    if (!cameraRef.current) return;
    setIsCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({ quality: 0.5, base64: true });
     
      if (pendingAction === 'register') {
         //console.log(employee);
         const faceEmabadings = await api.post('/employee/register-face', {empId: employee?.id,image: photo.base64 });
         //console.log(faceEmabadings);
        Alert.alert('✅ Face Registered', 'You can now use biometric check-in.', [
          {
            text: 'Continue', onPress: () => {
              updateFaceRegistration(true);
              closeCamera();
            }
          },
        ]);
      } else {
        await api.post('/employee/attendance/mark', {
          image: photo.base64,
          action: pendingAction,
          empId: employee?.id
        });
        if (pendingAction === 'check-in') setIsCheckedIn(true);
        if (pendingAction === 'check-out') setIsCheckedIn(false);
        Alert.alert(
          pendingAction === 'check-in' ? '✅ Checked In' : '✅ Checked Out',
          `Attendance marked at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          [{ text: 'Done', onPress: closeCamera }]
        );
      }
    } catch(err) {
      console.log(err)
      Alert.alert('Failed', 'Please try again in good lighting.', [
        { text: 'Retry', onPress: () => setIsCapturing(false) },
      ]);
    } finally {
      setIsCapturing(false);
    }
  };

  const closeCamera = () => {
    setShowCamera(false);
    setPendingAction(null);
    setGeoStatus('idle');
    setCountdown(null);
    setIsCapturing(false);
    setCameraReady(false);
  };

  // ── Camera screen ────────────────────────────────────────────────────────────
  if (showCamera) {
    const isRegister = pendingAction === 'register';
    const title = isRegister ? 'Register Face' : pendingAction === 'check-in' ? 'Check In' : 'Check Out';

    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="light-content" backgroundColor="#0A0F1E" />

        {/* Header */}
        <View style={styles.camHeader}>
          <TouchableOpacity style={styles.backBtn} onPress={closeCamera}>
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>
          <Text style={styles.camTitle}>{title}</Text>
          <TouchableOpacity
            style={styles.flipBtn}
            onPress={() => setCameraFacing(f => f === 'front' ? 'back' : 'front')}
          >
            <Text style={styles.flipIcon}>⇄</Text>
          </TouchableOpacity>
        </View>

        {/* Geo verified badge (attendance only) */}
        {!isRegister && (
          <View style={styles.geoBadge}>
            <View style={styles.geoBadgeDot} />
            <Text style={styles.geoBadgeText}>Location Verified · Office Zone</Text>
          </View>
        )}

        {/* Tips */}
        <View style={styles.tipsRow}>
          {['Good lighting', 'Face forward', 'Hold still'].map(tip => (
            <View key={tip} style={styles.tipChip}>
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>

        {/* ONE circular viewport — FaceCapture fills it */}
        <View style={styles.circleArea}>
          {/* Outer glow ring */}
          <Animated.View style={[styles.glowRing, { transform: [{ scale: ringPulse }] }]} />

          {/* THE circle — single source of truth */}
          <View style={styles.circleClip}>
            <FaceCapture
              facing={cameraFacing}
              isCapturing={isCapturing}
              countdown={countdown}
              cameraRef={cameraRef}
              onCameraReady={() => setCameraReady(true)}
            />
          </View>
        </View>

        {/* Status row */}
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: cameraReady ? '#22C55E' : '#F59E0B' }]} />
          <Text style={styles.statusLabel}>
            {isCapturing
              ? 'Processing face…'
              : countdown !== null
              ? `Hold still… ${countdown}`
              : cameraReady
              ? 'Ready · Tap shutter to capture'
              : 'Starting camera…'}
          </Text>
        </View>

        {/* Shutter button */}
        <Animated.View style={{ transform: [{ scale: btnScale }] }}>
          <TouchableOpacity
            style={[
              styles.captureBtn,
              (!cameraReady || isCapturing || countdown !== null) && styles.captureBtnDim,
            ]}
            onPress={startCountdown}
            disabled={!cameraReady || isCapturing || countdown !== null}
            activeOpacity={0.85}
          >
            {isCapturing
              ? <ActivityIndicator color="#fff" />
              : <View style={styles.captureInner} />}
          </TouchableOpacity>
        </Animated.View>
        <Text style={styles.captureHint}>
          {countdown ? 'Hold still…' : 'Tap to capture'}
        </Text>
      </SafeAreaView>
    );
  }

  // ── Dashboard ────────────────────────────────────────────────────────────────
  const timeStr = currentTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const dateStr = currentTime.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0A0F1E" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Animated.View style={{ opacity: fadeIn, transform: [{ translateY: slideUp }] }}>

          {/* Top bar */}
          <View style={styles.topBar}>
            <View>
              <Text style={styles.company}>LKS Services</Text>
              <Text style={styles.greeting}>Hello, {employee?.firstName || 'Employee'} 👋</Text>
            </View>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{(employee?.firstName[0] || 'E').toUpperCase()}</Text>
            </View>
          </View>

          {/* Clock card */}
          <View style={styles.clockCard}>
            <Text style={styles.clockTime}>{timeStr}</Text>
            <Text style={styles.clockDate}>{dateStr}</Text>
            <View style={[styles.statusPill, isCheckedIn ? styles.sIn : styles.sOut]}>
              <View style={[styles.sDot, { backgroundColor: isCheckedIn ? '#22C55E' : '#EF4444' }]} />
              <Text style={[styles.sText, { color: isCheckedIn ? '#22C55E' : '#EF4444' }]}>
                {isCheckedIn ? 'Checked In' : 'Not Checked In'}
              </Text>
            </View>
          </View>

          {/* Permission banner */}
          {(!cameraPermission?.granted || !locationGranted) && (
            <View style={styles.permBanner}>
              <Text style={styles.permBannerIcon}>🔐</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.permBannerTitle}>Permissions needed</Text>
                <Text style={styles.permBannerSub}>
                  {!cameraPermission?.granted ? '• Camera  ' : ''}
                  {!locationGranted ? '• Location' : ''}
                </Text>
              </View>
              <TouchableOpacity
                style={styles.permBannerBtn}
                onPress={() => ensurePermissions()}
              >
                <Text style={styles.permBannerBtnText}>Allow</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* ── Face NOT registered ── */}
          {!employee?.hasRegisteredFace ? (
            <View style={styles.registerCard}>
              <Animated.View style={[styles.faceIconWrap, { transform: [{ scale: pulseAnim }] }]}>
                <View style={styles.faceIconRing}>
                  <Text style={styles.faceEmoji}>🪪</Text>
                </View>
              </Animated.View>
              <Text style={styles.registerTitle}>Face Not Registered</Text>
              <Text style={styles.registerSubtitle}>
                Register your face once to enable instant biometric attendance.
              </Text>
              <View style={styles.stepsRow}>
                {['Allow Camera', 'Align Face', 'Confirm'].map((s, i) => (
                  <View key={s} style={styles.step}>
                    <View style={styles.stepNum}><Text style={styles.stepNumText}>{i + 1}</Text></View>
                    <Text style={styles.stepLabel}>{s}</Text>
                  </View>
                ))}
              </View>
              <TouchableOpacity
                style={styles.btnPrimary}
                activeOpacity={0.85}
                onPress={() => checkGeoFence('register')}
              >
                <Text style={styles.btnPrimaryText}>Register Face Now</Text>
              </TouchableOpacity>
            </View>

          ) : (
            <>
              {/* Geo banners */}
              {geoStatus === 'checking' && (
                <View style={styles.geoBanner}>
                  <ActivityIndicator color="#5B5FEF" size="small" />
                  <Text style={styles.geoBannerText}>  Verifying location…</Text>
                </View>
              )}
              {geoStatus === 'outside' && (
                <View style={[styles.geoBanner, styles.geoBannerError]}>
                  <Text style={styles.geoBannerText}>📍  Outside office geo-fence</Text>
                </View>
              )}

              {/* Check In / Out grid */}
              <View style={styles.actionGrid}>
                <TouchableOpacity
                  style={[styles.actionCard, isCheckedIn && styles.actionCardDim]}
                  activeOpacity={0.85}
                  disabled={isCheckedIn || geoStatus === 'checking'}
                  onPress={() => checkGeoFence('check-in')}
                >
                  <View style={[styles.actionIcon, { backgroundColor: 'rgba(34,197,94,0.12)' }]}>
                    <Text style={styles.actionEmoji}>🟢</Text>
                  </View>
                  <Text style={styles.actionLabel}>Check In</Text>
                  <Text style={styles.actionSub}>Tap to clock in</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionCard, !isCheckedIn && styles.actionCardDim]}
                  activeOpacity={0.85}
                  disabled={!isCheckedIn || geoStatus === 'checking'}
                  onPress={() => checkGeoFence('check-out')}
                >
                  <View style={[styles.actionIcon, { backgroundColor: 'rgba(239,68,68,0.12)' }]}>
                    <Text style={styles.actionEmoji}>🔴</Text>
                  </View>
                  <Text style={styles.actionLabel}>Check Out</Text>
                  <Text style={styles.actionSub}>Tap to clock out</Text>
                </TouchableOpacity>
              </View>

              {/* How it works */}
              <View style={styles.howCard}>
                <Text style={styles.howTitle}>How it works</Text>
                <View style={styles.howSteps}>
                  {[
                    { icon: '🔐', label: 'Permissions\nGranted' },
                    { icon: '📍', label: 'Location\nVerified' },
                    { icon: '📷', label: 'Face\nScanned' },
                    { icon: '✅', label: 'Attendance\nMarked' },
                  ].map((s, i) => (
                    <React.Fragment key={s.label}>
                      <View style={styles.howStep}>
                        <Text style={styles.howIcon}>{s.icon}</Text>
                        <Text style={styles.howLabel}>{s.label}</Text>
                      </View>
                      {i < 3 && <Text style={styles.howArrow}>›</Text>}
                    </React.Fragment>
                  ))}
                </View>
              </View>
            </>
          )}

          <Text style={styles.footer}>© LKS Services · SmartID Attendance</Text>
        </Animated.View>
      </ScrollView>
    </SafeAreaView>
  );
}

// ── Styles ────────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#0A0F1E' },
  scroll: { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 40 },

  // Top bar
  topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, marginBottom: 20 },
  company: { color: '#5B5FEF', fontSize: 11, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase' },
  greeting: { color: '#F0F2FF', fontSize: 20, fontWeight: '700', marginTop: 2 },
  avatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: 'rgba(91,95,239,0.18)',
    borderWidth: 1.5, borderColor: 'rgba(91,95,239,0.4)',
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#5B5FEF', fontWeight: '800', fontSize: 16 },

  // Clock
  clockCard: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 20,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    padding: 20, alignItems: 'center', marginBottom: 16,
  },
  clockTime: { color: '#F0F2FF', fontSize: 40, fontWeight: '800', letterSpacing: -1 },
  clockDate: { color: '#8892A4', fontSize: 13, marginTop: 2, marginBottom: 12 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20 },
  sIn: { backgroundColor: 'rgba(34,197,94,0.1)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.25)' },
  sOut: { backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.25)' },
  sDot: { width: 7, height: 7, borderRadius: 4 },
  sText: { fontSize: 12, fontWeight: '600' },

  // Permission banner
  permBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: 'rgba(245,158,11,0.08)',
    borderRadius: 14, borderWidth: 1, borderColor: 'rgba(245,158,11,0.25)',
    padding: 14, marginBottom: 16,
  },
  permBannerIcon: { fontSize: 20 },
  permBannerTitle: { color: '#FCD34D', fontSize: 13, fontWeight: '700' },
  permBannerSub: { color: '#8892A4', fontSize: 11, marginTop: 2 },
  permBannerBtn: {
    backgroundColor: 'rgba(245,158,11,0.15)', borderRadius: 8,
    paddingVertical: 6, paddingHorizontal: 12,
    borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)',
  },
  permBannerBtnText: { color: '#FCD34D', fontSize: 12, fontWeight: '700' },

  // Register card
  registerCard: {
    backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 20,
    borderWidth: 1, borderColor: 'rgba(91,95,239,0.2)',
    padding: 24, alignItems: 'center', marginBottom: 20,
  },
  faceIconWrap: { marginBottom: 20 },
  faceIconRing: {
    width: 90, height: 90, borderRadius: 45,
    borderWidth: 1.5, borderColor: 'rgba(91,95,239,0.5)',
    backgroundColor: 'rgba(91,95,239,0.08)',
    alignItems: 'center', justifyContent: 'center',
  },
  faceEmoji: { fontSize: 34 },
  registerTitle: { color: '#F0F2FF', fontSize: 18, fontWeight: '700', marginBottom: 8 },
  registerSubtitle: { color: '#8892A4', fontSize: 13, textAlign: 'center', marginBottom: 20, lineHeight: 20 },
  stepsRow: { flexDirection: 'row', gap: 16, marginBottom: 24 },
  step: { alignItems: 'center', gap: 6 },
  stepNum: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: 'rgba(91,95,239,0.15)',
    borderWidth: 1, borderColor: 'rgba(91,95,239,0.35)',
    alignItems: 'center', justifyContent: 'center',
  },
  stepNumText: { color: '#5B5FEF', fontSize: 12, fontWeight: '700' },
  stepLabel: { color: '#8892A4', fontSize: 11, fontWeight: '500', textAlign: 'center' },
  btnPrimary: {
    backgroundColor: '#5B5FEF', width: '100%', height: 52,
    borderRadius: 14, alignItems: 'center', justifyContent: 'center',
    shadowColor: '#5B5FEF', shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4, shadowRadius: 16, elevation: 8,
  },
  btnPrimaryText: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },

  // Geo banners
  geoBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: 'rgba(91,95,239,0.08)',
    borderRadius: 12, padding: 12,
    borderWidth: 1, borderColor: 'rgba(91,95,239,0.2)', marginBottom: 14,
  },
  geoBannerError: { backgroundColor: 'rgba(239,68,68,0.08)', borderColor: 'rgba(239,68,68,0.2)' },
  geoBannerText: { color: '#C5CADF', fontSize: 13, fontWeight: '500' },

  // Action grid
  actionGrid: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  actionCard: {
    flex: 1, backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)',
    padding: 18, alignItems: 'center', gap: 8,
  },
  actionCardDim: { opacity: 0.35 },
  actionIcon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  actionEmoji: { fontSize: 22 },
  actionLabel: { color: '#F0F2FF', fontSize: 15, fontWeight: '700' },
  actionSub: { color: '#8892A4', fontSize: 11 },

  // How it works
  howCard: {
    backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 16,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)',
    padding: 16, marginBottom: 24,
  },
  howTitle: { color: '#8892A4', fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 14 },
  howSteps: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  howStep: { alignItems: 'center', gap: 6 },
  howIcon: { fontSize: 20 },
  howLabel: { color: '#8892A4', fontSize: 9, textAlign: 'center', lineHeight: 13 },
  howArrow: { color: 'rgba(136,146,164,0.3)', fontSize: 22, fontWeight: '300', paddingBottom: 14 },

  // Camera screen
  camHeader: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12,
  },
  backBtn: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center', justifyContent: 'center',
  },
  backArrow: { color: '#C5CADF', fontSize: 18 },
  camTitle: { color: '#F0F2FF', fontSize: 17, fontWeight: '700' },
  flipBtn: {
    width: 40, height: 40, borderRadius: 12,
    backgroundColor: 'rgba(91,95,239,0.15)',
    borderWidth: 1, borderColor: 'rgba(91,95,239,0.3)',
    alignItems: 'center', justifyContent: 'center',
  },
  flipIcon: { color: '#5B5FEF', fontSize: 20, fontWeight: '700' },

  geoBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'center',
    backgroundColor: 'rgba(34,197,94,0.1)',
    borderWidth: 1, borderColor: 'rgba(34,197,94,0.25)',
    borderRadius: 20, paddingVertical: 5, paddingHorizontal: 14, marginBottom: 12,
  },
  geoBadgeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22C55E' },
  geoBadgeText: { color: '#22C55E', fontSize: 12, fontWeight: '600' },

  tipsRow: { flexDirection: 'row', gap: 8, justifyContent: 'center', marginBottom: 20 },
  tipChip: {
    backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)',
    paddingVertical: 5, paddingHorizontal: 11,
  },
  tipText: { color: '#8892A4', fontSize: 11, fontWeight: '500' },

  // Single circle — the only viewport
  circleArea: {
    alignSelf: 'center',
    width: CIRCLE + 28, height: CIRCLE + 28,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 20,
  },
  glowRing: {
    position: 'absolute',
    width: CIRCLE + 28, height: CIRCLE + 28,
    borderRadius: (CIRCLE + 28) / 2,
    borderWidth: 1, borderColor: 'rgba(91,95,239,0.3)',
    backgroundColor: 'rgba(91,95,239,0.04)',
  },
  circleClip: {
    width: CIRCLE, height: CIRCLE,
    borderRadius: CIRCLE / 2,
    overflow: 'hidden',
    borderWidth: 2, borderColor: 'rgba(91,95,239,0.65)',
    backgroundColor: '#111',
  },

  // Status + shutter
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 7, justifyContent: 'center', marginBottom: 24 },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusLabel: { color: '#8892A4', fontSize: 13, fontWeight: '500' },
  captureBtn: {
    width: 72, height: 72, borderRadius: 36,
    borderWidth: 3, borderColor: 'rgba(91,95,239,0.6)',
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(91,95,239,0.1)',
    alignSelf: 'center', marginBottom: 10,
  },
  captureBtnDim: { opacity: 0.45 },
  captureInner: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: '#5B5FEF',
    shadowColor: '#5B5FEF', shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.6, shadowRadius: 10, elevation: 8,
  },
  captureHint: { color: '#8892A4', fontSize: 12, fontWeight: '500', textAlign: 'center' },

  footer: { color: 'rgba(136,146,164,0.4)', fontSize: 11, textAlign: 'center', marginTop: 8 },
});