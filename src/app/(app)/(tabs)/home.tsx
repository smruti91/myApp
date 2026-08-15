// HomeScreen — blink-capture version
// Changes from previous version:
//   • Removed manual shutter button + countdown
//   • Added status label driven by FaceCapture's liveness state
//   • takePicture called from FaceCapture via onCapture prop

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet,
  Alert, Animated, Dimensions, StatusBar,
  ScrollView, ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import { useAuthStore } from '../../../store/authStore';
import FaceCapture, { CIRCLE, type LivenessState } from '../../../components/FaceCapture';
import api, { uploadFaceImage } from '../../../services/api';
import { resolveFence, type Fence } from '../../../services/geofenceMath';

const { width } = Dimensions.get('window');

type ActionType = 'register' | 'check-in' | 'check-out';

// Mirrors MIN_CHECKOUT_GAP_MINUTES on the server. Only a fallback for the first
// render and for an offline launch — the real value arrives with the status
// response, and the server is what actually enforces it.
const MIN_CHECKOUT_GAP_MINUTES = 30;

// Whole minutes elapsed, floored, so "1 minute" means a full minute has passed.
const minutesSince = (from: Date, now: Date) =>
  Math.max(0, Math.floor((now.getTime() - from.getTime()) / 60_000));

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

export default function HomeScreen() {
  const { user, updateFaceRegistration } = useAuthStore();
  const employee = useAuthStore((state) => state.employee);
  // The employee's assigned sites, each carrying its own geofence from the
  // `sites` table. Populated at sign-in and refreshed below.
  const sites = useAuthStore((state) => state.locations);
  const setLocations = useAuthStore((state) => state.setLocations);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const [locationGranted, setLocationGranted] = useState(false);

  const [showCamera, setShowCamera]       = useState(false);
  const [pendingAction, setPendingAction] = useState<ActionType | null>(null);
  const [cameraFacing, setCameraFacing]   = useState<'front'|'back'>('front');
  const [isCapturing, setIsCapturing]     = useState(false);
  const [cameraReady, setCameraReady]     = useState(false);
  const [livenessState, setLivenessState] = useState<LivenessState>('waiting');
  const cameraRef = useRef<any>(null);

  // The last punch, as the server sees it. This used to be a local boolean, so
  // force-quitting the app offered a fresh Check In button to someone who was
  // already checked in — and the minimum-gap countdown restarted from nothing.
  const [attendance, setAttendance] = useState<{
    lastAction: string | null;
    lastActionAt: Date | null;
    minGapMinutes: number;
  }>({ lastAction: null, lastActionAt: null, minGapMinutes: MIN_CHECKOUT_GAP_MINUTES });
  const [geoStatus, setGeoStatus]       = useState<'idle'|'checking'|'inside'|'outside'>('idle');
  // Which site's fence let this punch through — shown on the camera screen so
  // the employee sees what they were matched against, not just "verified".
  const [matchedSite, setMatchedSite]   = useState<Fence | null>(null);
  const [currentTime, setCurrentTime]   = useState(new Date());

  const fadeIn   = useRef(new Animated.Value(0)).current;
  const slideUp  = useRef(new Animated.Value(24)).current;
  const pulseAnim= useRef(new Animated.Value(1)).current;
  const ringPulse= useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(fadeIn,  { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(slideUp, { toValue: 0, duration: 650, useNativeDriver: true }),
    ]).start();
    Animated.loop(Animated.sequence([
      Animated.timing(pulseAnim, { toValue: 1.06, duration: 1800, useNativeDriver: true }),
      Animated.timing(pulseAnim, { toValue: 1,    duration: 1800, useNativeDriver: true }),
    ])).start();
    Animated.loop(Animated.sequence([
      Animated.timing(ringPulse, { toValue: 1.04, duration: 1600, useNativeDriver: true }),
      Animated.timing(ringPulse, { toValue: 1,    duration: 1600, useNativeDriver: true }),
    ])).start();
    const tick = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(tick);
  }, []);

  // Re-read the geofences on mount. Sign-in already returns them and the store
  // persists them, but a session outlives admin edits — a site relocated, its
  // radius widened, a new posting added — and the app would otherwise keep
  // enforcing whatever was true at last sign-in. A failure here is not worth
  // surfacing: the persisted copy is still the best answer available offline.
  useEffect(() => {
    let cancelled = false;
    api.get('/auth/my-sites')
      .then((res) => {
        const next = res.data?.data?.locations;
        if (!cancelled && Array.isArray(next)) setLocations(next);
      })
      .catch((err) => console.log('my-sites refresh failed:', err?.message));
    return () => { cancelled = true; };
  }, [setLocations]);

  // Ask the server what the last punch was. Everything below — which button is
  // live, how long since check-in, when check-out unlocks — is derived from this
  // rather than from what the user did in this particular app session.
  const syncAttendance = useCallback(async () => {
    try {
      const res = await api.get('/auth/attendance/status');
      const d = res.data?.data;
      if (!d) return;
      setAttendance({
        lastAction: d.lastAction ?? null,
        lastActionAt: d.lastActionAt ? new Date(d.lastActionAt) : null,
        minGapMinutes: Number(d.minCheckoutGapMinutes) || MIN_CHECKOUT_GAP_MINUTES,
      });
    } catch (err: any) {
      // Offline or server down: leave whatever we last knew in place. The punch
      // itself is gated server-side, so a stale button here can't create a bad row.
      console.log('attendance status failed:', err?.message);
    }
  }, []);

  useEffect(() => { syncAttendance(); }, [syncAttendance]);

  // ── Derived attendance state ──────────────────────────────────────────────
  // currentTime already ticks once a second, so these recompute on their own and
  // the countdown moves without a second timer.
  const isCheckedIn   = attendance.lastAction === 'check-in';
  const elapsedMins   = attendance.lastActionAt ? minutesSince(attendance.lastActionAt, currentTime) : 0;
  const remainingMins = isCheckedIn ? Math.max(0, attendance.minGapMinutes - elapsedMins) : 0;
  const canCheckOut   = isCheckedIn && remainingMins === 0;

  const ensurePermissions = async (): Promise<boolean> => {
    if (!cameraPermission?.granted) {
      const r = await requestCameraPermission();
      if (!r.granted) { Alert.alert('Camera Required', 'Enable camera in Settings.'); return false; }
    }
    if (!locationGranted) {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { Alert.alert('Location Required', 'Enable location in Settings.'); return false; }
      setLocationGranted(true);
    }
    return true;
  };

  const checkGeoFence = async (action: ActionType) => {
    const ok = await ensurePermissions();
    if (!ok) return;
    if (action === 'register') {
      setPendingAction('register'); setCameraReady(false); setShowCamera(true); return;
    }
    // No posting means there is no fence to check against. Letting the punch
    // through would record attendance at a site the employee was never assigned
    // to; silently blocking would look like a broken button. Say which it is.
    if (sites.length === 0) {
      Alert.alert(
        'No Work Site Assigned',
        'Your account is not assigned to a site yet, so check-in cannot be verified. Please contact your administrator.'
      );
      setPendingAction(null);
      return;
    }

    setGeoStatus('checking'); setPendingAction(action);
    try {
      const loc  = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const { inside, closest } = resolveFence(sites, loc.coords.latitude, loc.coords.longitude);
      console.log(`latitude - ${loc.coords.latitude}`)
      console.log(`longitude - ${loc.coords.longitude}`)
      if (inside) {
        setMatchedSite(inside);
        setGeoStatus('inside'); setCameraReady(false); setShowCamera(true);
      }
      else {
        setGeoStatus('outside');
        Alert.alert(
          'Outside Work Zone',
          closest
            ? `You are ${Math.round(closest.distance)}m from ${closest.name}, which allows check-in within ${Math.round(closest.radius)}m.`
            : 'Your assigned site has no usable coordinates. Please contact your administrator.',
          [{ text: 'OK', onPress: () => { setGeoStatus('idle'); setPendingAction(null); }}]);
      }
    } catch {
      // Pre-existing behaviour: a GPS failure (indoors, no fix, permission
      // revoked mid-flight) does not block the punch — the face check still has
      // to pass server-side.
      setMatchedSite(null);
      setGeoStatus('inside'); setCameraReady(false); setShowCamera(true);
    }
  };

  // Re-arms FaceCapture: dropping isCapturing back to false lets the component
  // reset its blink state machine so the user can blink again.
  const retryCapture = () => setIsCapturing(false);

  // ── Called by FaceCapture when blink auto-capture fires ────────────────────
  // `base64` is a raw JPEG (no data: prefix). It goes to the Node server, which
  // forwards it to the Python face-service:
  //   register   → POST /embedding → 512-d embedding stored on the employee row
  //   check-in/out → POST /verify  → cosine distance vs the stored embedding
  const handleCapture = async (base64: string) => {
    setIsCapturing(true);
    console.log('face captured, base64 length =', base64.length);
    try {
      if (pendingAction === 'register') {
        // ── Register face → server stores embedding for future verification
        const res = await uploadFaceImage('/auth/register-face', base64);
        console.log('register-face:', res.data);
        Alert.alert('✅ Face Registered', 'Blink detected & face saved!', [
          { text: 'Continue', onPress: () => { updateFaceRegistration(true); closeCamera(); }},
        ]);
      } else {
        // ── Verify face → server compares against the stored embedding.
        // Note the /auth prefix: attendance routes are mounted on authRouter.
        const verifyRes = await uploadFaceImage('/auth/attendance/mark', base64, {
          action: pendingAction,
        });
        console.log('attendance/mark:', verifyRes.data);

        if (verifyRes.data?.verified !== true) {
          // Defensive: a 2xx that isn't verified shouldn't happen, but don't
          // mark attendance on it either.
          Alert.alert('❌ Face Not Recognized', verifyRes.data?.message ?? 'Please try again.', [
            { text: 'Retry', onPress: retryCapture },
          ]);
          return;
        }

        // Trust the server's timestamp, not the phone's clock — the row is what
        // the countdown has to be measured against.
        const at = verifyRes.data?.data?.at ? new Date(verifyRes.data.data.at) : new Date();
        setAttendance((prev) => ({ ...prev, lastAction: pendingAction, lastActionAt: at }));
        Alert.alert(
          pendingAction === 'check-in' ? '✅ Checked In' : '✅ Checked Out',
          `Marked at ${at.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}`,
          [{ text: 'Done', onPress: closeCamera }]
        );
      }
    } catch (err: any) {
      // A face mismatch comes back as 401 and "no face detected" as 400, so
      // axios throws for both — read the server's message off the response.
      const status = err?.response?.status;
      const data   = err?.response?.data;
      console.log('handleCapture error:', status, data ?? err?.message);

      // 409 means the punch was refused by the attendance rules, not by the
      // face check — already checked in, not checked in, or inside the minimum
      // gap. The buttons were out of step with the server, so adopt what it
      // just told us and give up on this capture rather than offering a retry
      // that would be refused identically.
      if (status === 409) {
        setAttendance((prev) => ({
          ...prev,
          lastAction: data?.data?.lastAction ?? prev.lastAction,
          lastActionAt: data?.data?.lastActionAt ? new Date(data.data.lastActionAt) : prev.lastActionAt,
        }));
        Alert.alert(
          '⏳ Not Allowed Yet',
          data?.message ?? 'This action is not available right now.',
          [{ text: 'OK', onPress: closeCamera }]
        );
        return;
      }

      const title =
        status === 401 ? '❌ Face Not Recognized'
        : status === 400 ? '⚠️ Capture Unclear'
        : 'Failed';

      Alert.alert(
        title,
        data?.message ?? 'Could not reach the server. Please try again.',
        [{ text: 'Retry', onPress: retryCapture }]
      );
    }
    // Note: isCapturing is intentionally left true here. It gates FaceCapture's
    // blink detector, so it only drops on Retry (retryCapture) or on
    // closeCamera — otherwise the detector would re-arm behind the alert and
    // fire another capture while the user is still reading it.
  };

  const closeCamera = () => {
    setShowCamera(false); setPendingAction(null); setGeoStatus('idle');
    setIsCapturing(false); setCameraReady(false); setLivenessState('waiting');
    setMatchedSite(null);
  };

  // ── Status label config ─────────────────────────────────────────────────────
  const statusConfig: Record<LivenessState, { text: string; color: string; dot: string }> = {
    waiting:        { text: 'Position your face in the circle', color: '#8892A4', dot: '#F59E0B' },
    face_found:     { text: 'Face detected — blink to capture',  color: '#F0F2FF', dot: '#22C55E' },
    blink_detected: { text: 'Blink detected! Hold still…',       color: '#22C55E', dot: '#22C55E' },
    capturing:      { text: 'Capturing…',                         color: '#22C55E', dot: '#22C55E' },
  };
  const sc = statusConfig[livenessState];

  // ── Camera screen ────────────────────────────────────────────────────────────
  if (showCamera) {
    const isRegister = pendingAction === 'register';
    const title = isRegister ? 'Register Face'
      : pendingAction === 'check-in' ? 'Check In' : 'Check Out';

    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="light-content" backgroundColor="#0A0F1E" />

        <View style={styles.camHeader}>
          <TouchableOpacity style={styles.backBtn} onPress={closeCamera}>
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>
          <Text style={styles.camTitle}>{title}</Text>
          <TouchableOpacity style={styles.flipBtn}
            onPress={() => setCameraFacing(f => f === 'front' ? 'back' : 'front')}>
            <Text style={styles.flipIcon}>⇄</Text>
          </TouchableOpacity>
        </View>

        {!isRegister && (
          <View style={styles.geoBadge}>
            <View style={styles.geoBadgeDot} />
            <Text style={styles.geoBadgeText}>
              {matchedSite
                ? `Location Verified · ${matchedSite.name}`
                : 'Location Verified'}
            </Text>
          </View>
        )}

        {/* Instruction chip */}
        <View style={styles.instructionChip}>
          <Text style={styles.instructionText}>👁  Look at the camera and blink once</Text>
        </View>

        {/* Circular viewport */}
        <View style={styles.circleArea}>
          <Animated.View style={[styles.glowRing, { transform: [{ scale: ringPulse }] }]} />
          <View style={[
            styles.circleClip,
            (livenessState === 'blink_detected' || livenessState === 'capturing')
              && styles.circleClipGreen,
          ]}>
            <FaceCapture
              facing={cameraFacing}
              isCapturing={isCapturing}
              cameraRef={cameraRef}
              onCapture={handleCapture}
              onCameraReady={() => setCameraReady(true)}
              onLivenessStateChange={setLivenessState}
            />
          </View>
        </View>

        {/* Status label */}
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: sc.dot }]} />
          <Text style={[styles.statusLabel, { color: sc.color }]}>{sc.text}</Text>
        </View>

        {/* Tips */}
        <View style={styles.tipsRow}>
          {['Natural blink', 'Good lighting', 'Face forward'].map(tip => (
            <View key={tip} style={styles.tipChip}>
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>
      </SafeAreaView>
    );
  }

  // ── Dashboard (unchanged from previous version) ───────────────────────────
  const timeStr = currentTime.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit', second:'2-digit' });
  const dateStr = currentTime.toLocaleDateString([], { weekday:'long', month:'long', day:'numeric' });

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0A0F1E" />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Animated.View style={{ opacity: fadeIn, transform: [{ translateY: slideUp }] }}>

          <View style={styles.topBar}>
            <View>
              <Text style={styles.company}>LKS Services</Text>
              <Text style={styles.greeting}>Hello, {employee?.firstName || 'Employee'} 👋</Text>
            </View>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{(employee?.firstName[0] || 'E').toUpperCase()}</Text>
            </View>
          </View>

          <View style={styles.clockCard}>
            <Text style={styles.clockTime}>{timeStr}</Text>
            <Text style={styles.clockDate}>{dateStr}</Text>
            <View style={[styles.statusPill, isCheckedIn ? styles.sIn : styles.sOut]}>
              <View style={[styles.sDot, { backgroundColor: isCheckedIn ? '#22C55E' : '#EF4444' }]} />
              <Text style={[styles.sText, { color: isCheckedIn ? '#22C55E' : '#EF4444' }]}>
                {isCheckedIn ? 'Checked In' : 'Not Checked In'}
              </Text>
            </View>
            {attendance.lastActionAt && (
              <Text style={styles.lastActionText}>
                {isCheckedIn ? 'Checked in' : 'Checked out'} {plural(elapsedMins, 'minute')} ago
                {' · '}
                {attendance.lastActionAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
            )}
          </View>

          {!employee?.hasRegisteredFace? (
            <View style={styles.registerCard}>
              <Animated.View style={[styles.faceIconWrap, { transform: [{ scale: pulseAnim }] }]}>
                <View style={styles.faceIconRing}><Text style={styles.faceEmoji}>🪪</Text></View>
              </Animated.View>
              <Text style={styles.registerTitle}>Face Not Registered</Text>
              <Text style={styles.registerSubtitle}>Register your face once — just blink when prompted.</Text>
              <View style={styles.stepsRow}>
                {['Open Camera','Look at lens','Blink once'].map((s,i) => (
                  <View key={s} style={styles.step}>
                    <View style={styles.stepNum}><Text style={styles.stepNumText}>{i+1}</Text></View>
                    <Text style={styles.stepLabel}>{s}</Text>
                  </View>
                ))}
              </View>
              <TouchableOpacity style={styles.btnPrimary} activeOpacity={0.85}
                onPress={() => checkGeoFence('register')}>
                <Text style={styles.btnPrimaryText}>Register Face Now</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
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
              {isCheckedIn && remainingMins > 0 && (
                <View style={styles.geoBanner}>
                  <Text style={styles.geoBannerText}>
                    ⏳  Check-out opens {plural(remainingMins, 'minute')} from now
                    {' · '}minimum shift is {attendance.minGapMinutes} minutes
                  </Text>
                </View>
              )}
              <View style={styles.actionGrid}>
                <TouchableOpacity style={[styles.actionCard, isCheckedIn && styles.actionCardDim]}
                  activeOpacity={0.85} disabled={isCheckedIn || geoStatus === 'checking'}
                  onPress={() => checkGeoFence('check-in')}>
                  <View style={[styles.actionIcon, { backgroundColor: 'rgba(34,197,94,0.12)' }]}>
                    <Text style={styles.actionEmoji}>🟢</Text>
                  </View>
                  <Text style={styles.actionLabel}>Check In</Text>
                  <Text style={styles.actionSub}>
                    {isCheckedIn ? 'Already checked in' : 'Blink to clock in'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.actionCard, !canCheckOut && styles.actionCardDim]}
                  activeOpacity={0.85} disabled={!canCheckOut || geoStatus === 'checking'}
                  onPress={() => checkGeoFence('check-out')}>
                  <View style={[styles.actionIcon, { backgroundColor: 'rgba(239,68,68,0.12)' }]}>
                    <Text style={styles.actionEmoji}>🔴</Text>
                  </View>
                  <Text style={styles.actionLabel}>Check Out</Text>
                  <Text style={styles.actionSub}>
                    {!isCheckedIn
                      ? 'Check in first'
                      : remainingMins > 0
                        ? `Available in ${plural(remainingMins, 'min')}`
                        : 'Blink to clock out'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.howCard}>
                <Text style={styles.howTitle}>How it works</Text>
                <View style={styles.howSteps}>
                  {[
                    { icon:'📍', label:'Location\nVerified' },
                    { icon:'👁',  label:'Blink\nDetected'  },
                    { icon:'📷', label:'Auto\nCaptured'   },
                    { icon:'✅', label:'Attendance\nMarked'},
                  ].map((s,i) => (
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

const styles = StyleSheet.create({
  safeArea:    { flex: 1, backgroundColor: '#0A0F1E' },
  scroll:      { flexGrow: 1, paddingHorizontal: 20, paddingBottom: 40 },
  topBar:      { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, marginBottom: 20 },
  company:     { color: '#5B5FEF', fontSize: 11, fontWeight: '700', letterSpacing: 1.6, textTransform: 'uppercase' },
  greeting:    { color: '#F0F2FF', fontSize: 20, fontWeight: '700', marginTop: 2 },
  avatar:      { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(91,95,239,0.18)', borderWidth: 1.5, borderColor: 'rgba(91,95,239,0.4)', alignItems: 'center', justifyContent: 'center' },
  avatarText:  { color: '#5B5FEF', fontWeight: '800', fontSize: 16 },
  clockCard:   { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', padding: 20, alignItems: 'center', marginBottom: 16 },
  clockTime:   { color: '#F0F2FF', fontSize: 40, fontWeight: '800', letterSpacing: -1 },
  clockDate:   { color: '#8892A4', fontSize: 13, marginTop: 2, marginBottom: 12 },
  statusPill:  { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20 },
  sIn:         { backgroundColor: 'rgba(34,197,94,0.1)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.25)' },
  sOut:        { backgroundColor: 'rgba(239,68,68,0.1)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.25)' },
  sDot:        { width: 7, height: 7, borderRadius: 4 },
  sText:       { fontSize: 12, fontWeight: '600' },
  lastActionText: { color: '#8892A4', fontSize: 11, marginTop: 8 },
  registerCard:     { backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(91,95,239,0.2)', padding: 24, alignItems: 'center', marginBottom: 20 },
  faceIconWrap:     { marginBottom: 20 },
  faceIconRing:     { width: 90, height: 90, borderRadius: 45, borderWidth: 1.5, borderColor: 'rgba(91,95,239,0.5)', backgroundColor: 'rgba(91,95,239,0.08)', alignItems: 'center', justifyContent: 'center' },
  faceEmoji:        { fontSize: 34 },
  registerTitle:    { color: '#F0F2FF', fontSize: 18, fontWeight: '700', marginBottom: 8 },
  registerSubtitle: { color: '#8892A4', fontSize: 13, textAlign: 'center', marginBottom: 20, lineHeight: 20 },
  stepsRow:    { flexDirection: 'row', gap: 16, marginBottom: 24 },
  step:        { alignItems: 'center', gap: 6 },
  stepNum:     { width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(91,95,239,0.15)', borderWidth: 1, borderColor: 'rgba(91,95,239,0.35)', alignItems: 'center', justifyContent: 'center' },
  stepNumText: { color: '#5B5FEF', fontSize: 12, fontWeight: '700' },
  stepLabel:   { color: '#8892A4', fontSize: 11, fontWeight: '500', textAlign: 'center' },
  btnPrimary:  { backgroundColor: '#5B5FEF', width: '100%', height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', shadowColor: '#5B5FEF', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 16, elevation: 8 },
  btnPrimaryText: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },
  geoBanner:      { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: 'rgba(91,95,239,0.08)', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: 'rgba(91,95,239,0.2)', marginBottom: 14 },
  geoBannerError: { backgroundColor: 'rgba(239,68,68,0.08)', borderColor: 'rgba(239,68,68,0.2)' },
  geoBannerText:  { color: '#C5CADF', fontSize: 13, fontWeight: '500' },
  actionGrid:     { flexDirection: 'row', gap: 12, marginBottom: 16 },
  actionCard:     { flex: 1, backgroundColor: 'rgba(255,255,255,0.04)', borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', padding: 18, alignItems: 'center', gap: 8 },
  actionCardDim:  { opacity: 0.35 },
  actionIcon:     { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  actionEmoji:    { fontSize: 22 },
  actionLabel:    { color: '#F0F2FF', fontSize: 15, fontWeight: '700' },
  actionSub:      { color: '#8892A4', fontSize: 11 },
  howCard:     { backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.07)', padding: 16, marginBottom: 24 },
  howTitle:    { color: '#8892A4', fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', marginBottom: 14 },
  howSteps:    { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  howStep:     { alignItems: 'center', gap: 6 },
  howIcon:     { fontSize: 20 },
  howLabel:    { color: '#8892A4', fontSize: 9, textAlign: 'center', lineHeight: 13 },
  howArrow:    { color: 'rgba(136,146,164,0.3)', fontSize: 22, fontWeight: '300', paddingBottom: 14 },
  camHeader:   { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  backBtn:     { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  backArrow:   { color: '#C5CADF', fontSize: 18 },
  camTitle:    { color: '#F0F2FF', fontSize: 17, fontWeight: '700' },
  flipBtn:     { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(91,95,239,0.15)', borderWidth: 1, borderColor: 'rgba(91,95,239,0.3)', alignItems: 'center', justifyContent: 'center' },
  flipIcon:    { color: '#5B5FEF', fontSize: 20, fontWeight: '700' },
  geoBadge:    { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'center', backgroundColor: 'rgba(34,197,94,0.1)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.25)', borderRadius: 20, paddingVertical: 5, paddingHorizontal: 14, marginBottom: 12 },
  geoBadgeDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#22C55E' },
  geoBadgeText:{ color: '#22C55E', fontSize: 12, fontWeight: '600' },
  instructionChip: { alignSelf: 'center', backgroundColor: 'rgba(91,95,239,0.12)', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(91,95,239,0.25)', paddingVertical: 7, paddingHorizontal: 16, marginBottom: 16 },
  instructionText: { color: '#A0A6F8', fontSize: 13, fontWeight: '500' },
  circleArea:     { alignSelf: 'center', width: CIRCLE + 28, height: CIRCLE + 28, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  glowRing:       { position: 'absolute', width: CIRCLE + 28, height: CIRCLE + 28, borderRadius: (CIRCLE + 28) / 2, borderWidth: 1, borderColor: 'rgba(91,95,239,0.3)', backgroundColor: 'rgba(91,95,239,0.04)' },
  circleClip:     { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(91,95,239,0.65)', backgroundColor: '#111' },
  circleClipGreen:{ borderColor: '#22C55E' },
  statusRow:   { flexDirection: 'row', alignItems: 'center', gap: 7, justifyContent: 'center', marginBottom: 16 },
  statusDot:   { width: 7, height: 7, borderRadius: 4 },
  statusLabel: { fontSize: 13, fontWeight: '500' },
  tipsRow:     { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  tipChip:     { backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', paddingVertical: 5, paddingHorizontal: 11 },
  tipText:     { color: '#8892A4', fontSize: 11, fontWeight: '500' },
  footer:      { color: 'rgba(136,146,164,0.4)', fontSize: 11, textAlign: 'center', marginTop: 8 },
});