/**
 * RegisterEmployeeScreen — supervisor only
 *
 * Flow:
 *   1. Supervisor enters the target employee's phone number.
 *   2. App looks up the employee (GET /auth/supervisor/employee-by-phone).
 *   3. Supervisor sees name + current face status, then taps "Capture Face".
 *   4. FaceCapture blink-detects the employee's face.
 *   5. Base64 frame posted to POST /auth/supervisor/register-face.
 */

import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
  Animated,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCameraPermissions } from 'expo-camera';
import FaceCapture, { CIRCLE, type LivenessState } from '../../components/FaceCapture';
import api, { uploadFaceImage } from '../../services/api';

interface EmployeeInfo {
  id: string;
  firstName: string;
  lastName: string;
  designation: string | null;
  hasRegisteredFace: boolean;
}

type Step = 'lookup' | 'confirm' | 'camera';

export default function RegisterEmployeeScreen() {
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [step, setStep]                   = useState<Step>('lookup');
  const [phone, setPhone]                 = useState('');
  const [looking, setLooking]             = useState(false);
  const [employee, setEmployee]           = useState<EmployeeInfo | null>(null);
  const [cameraFacing, setCameraFacing]   = useState<'front' | 'back'>('front');
  const [isCapturing, setIsCapturing]     = useState(false);
  const [livenessState, setLivenessState] = useState<LivenessState>('waiting');

  const ringPulse = useRef(new Animated.Value(1)).current;
  const cameraRef = useRef<any>(null);

  // ── Look up employee ──────────────────────────────────────────────────────
  const handleLookup = async () => {
    const trimmed = phone.trim();
    if (!trimmed) { Alert.alert('Phone required', 'Enter the employee phone number.'); return; }

    setLooking(true);
    try {
      const res = await api.get('/auth/supervisor/employee-by-phone', {
        params: { phone: trimmed },
      });
      setEmployee(res.data?.data ?? null);
      setStep('confirm');
    } catch (err: any) {
      const status = err?.response?.status;
      const msg    = err?.response?.data?.message ?? err?.message;
      Alert.alert(
        status === 404 ? 'Not Found' : 'Error',
        status === 404 ? 'No employee found with that phone number.' : msg,
      );
    } finally {
      setLooking(false);
    }
  };

  // ── Open camera step ──────────────────────────────────────────────────────
  const handleOpenCamera = async () => {
    if (!cameraPermission?.granted) {
      const r = await requestCameraPermission();
      if (!r.granted) { Alert.alert('Camera Required', 'Enable camera in Settings.'); return; }
    }

    Animated.loop(Animated.sequence([
      Animated.timing(ringPulse, { toValue: 1.04, duration: 1600, useNativeDriver: true }),
      Animated.timing(ringPulse, { toValue: 1,    duration: 1600, useNativeDriver: true }),
    ])).start();

    setIsCapturing(false);
    setLivenessState('waiting');
    setStep('camera');
  };

  // ── Called by FaceCapture on blink-detected frame ─────────────────────────
  const handleCapture = async (base64: string) => {
    setIsCapturing(true);
    try {
      const res = await uploadFaceImage(
        '/auth/supervisor/register-face',
        base64,
        { employeePhone: phone.trim() },
      );
      Alert.alert(
        '✅ Face Registered',
        res.data?.message ?? `Face saved for ${employee?.firstName}.`,
        [{ text: 'Done', onPress: () => { setStep('lookup'); setEmployee(null); setPhone(''); }}],
      );
    } catch (err: any) {
      const status = err?.response?.status;
      const data   = err?.response?.data;
      const title  = status === 400 ? '⚠️ Capture Unclear'
                   : status === 401 ? '❌ Face Not Recognized'
                   : 'Failed';
      Alert.alert(title, data?.message ?? 'Please retry.', [
        { text: 'Retry', onPress: () => setIsCapturing(false) },
      ]);
    }
  };

  // ── Status label ──────────────────────────────────────────────────────────
  const statusConfig: Record<LivenessState, { text: string; color: string; dot: string }> = {
    waiting:        { text: 'Position employee face in the circle', color: '#8892A4', dot: '#F59E0B' },
    face_found:     { text: 'Face detected — blink to capture',      color: '#F0F2FF', dot: '#22C55E' },
    blink_detected: { text: 'Blink detected! Hold still…',           color: '#22C55E', dot: '#22C55E' },
    capturing:      { text: 'Capturing…',                             color: '#22C55E', dot: '#22C55E' },
  };
  const sc = statusConfig[livenessState];

  // ── Camera screen ─────────────────────────────────────────────────────────
  if (step === 'camera') {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.camHeader}>
          <TouchableOpacity style={styles.backBtn}
            onPress={() => { setStep('confirm'); setIsCapturing(false); }}>
            <Text style={styles.backArrow}>←</Text>
          </TouchableOpacity>
          <Text style={styles.camTitle}>Capture Employee Face</Text>
          <TouchableOpacity style={styles.flipBtn}
            onPress={() => setCameraFacing(f => f === 'front' ? 'back' : 'front')}>
            <Text style={styles.flipIcon}>⇄</Text>
          </TouchableOpacity>
        </View>

        {employee && (
          <View style={styles.empBadge}>
            <Text style={styles.empBadgeText}>
              {employee.firstName} {employee.lastName}
            </Text>
          </View>
        )}

        <View style={styles.instructionChip}>
          <Text style={styles.instructionText}>👁  Ask the employee to look at camera and blink</Text>
        </View>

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
              onCameraReady={() => {}}
              onLivenessStateChange={setLivenessState}
            />
          </View>
        </View>

        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: sc.dot }]} />
          <Text style={[styles.statusLabel, { color: sc.color }]}>{sc.text}</Text>
        </View>

        <View style={styles.tipsRow}>
          {['Good lighting', 'Clear face view', 'Natural blink'].map(tip => (
            <View key={tip} style={styles.tipChip}>
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>
      </SafeAreaView>
    );
  }

  // ── Confirm step ──────────────────────────────────────────────────────────
  if (step === 'confirm' && employee) {
    return (
      <SafeAreaView style={styles.safe}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <TouchableOpacity style={styles.backRow}
            onPress={() => { setStep('lookup'); setEmployee(null); }}>
            <Text style={styles.backRowText}>← Back</Text>
          </TouchableOpacity>

          <Text style={styles.sectionTitle}>Employee Details</Text>

          <View style={styles.empCard}>
            <View style={styles.empAvatar}>
              <Text style={styles.empAvatarText}>
                {employee.firstName[0].toUpperCase()}
              </Text>
            </View>
            <Text style={styles.empName}>{employee.firstName} {employee.lastName}</Text>
            {employee.designation && (
              <Text style={styles.empDesig}>{employee.designation}</Text>
            )}
            <View style={[
              styles.facePill,
              employee.hasRegisteredFace ? styles.facePillOk : styles.facePillNo,
            ]}>
              <Text style={[
                styles.facePillText,
                employee.hasRegisteredFace ? styles.facePillTextOk : styles.facePillTextNo,
              ]}>
                {employee.hasRegisteredFace ? '✓ Face already registered — will be updated' : '✗ No face registered yet'}
              </Text>
            </View>
          </View>

          <TouchableOpacity style={styles.btnPrimary} activeOpacity={0.85} onPress={handleOpenCamera}>
            <Text style={styles.btnPrimaryText}>Capture Face Now</Text>
          </TouchableOpacity>

          <Text style={styles.hint}>
            Point the camera at {employee.firstName} and ask them to blink once.
            Their face will be saved for future attendance verification.
          </Text>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // ── Lookup step (default) ─────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <Text style={styles.pageTitle}>Register Employee Face</Text>
          <Text style={styles.pageSubtitle}>
            Enter the employee's phone number to look them up, then capture their face.
          </Text>

          <Text style={styles.label}>Employee Phone Number</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="e.g. 09123456789"
            placeholderTextColor="#4A5568"
            keyboardType="phone-pad"
            returnKeyType="search"
            onSubmitEditing={handleLookup}
            editable={!looking}
          />

          <TouchableOpacity
            style={[styles.btnPrimary, looking && styles.btnDisabled]}
            activeOpacity={0.85}
            onPress={handleLookup}
            disabled={looking}
          >
            {looking
              ? <ActivityIndicator color="#fff" />
              : <Text style={styles.btnPrimaryText}>Find Employee</Text>
            }
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:           { flex: 1, backgroundColor: '#0A0F1E' },
  scroll:         { flexGrow: 1, paddingHorizontal: 20, paddingVertical: 24 },

  pageTitle:      { color: '#F0F2FF', fontSize: 22, fontWeight: '800', marginBottom: 8 },
  pageSubtitle:   { color: '#8892A4', fontSize: 14, lineHeight: 21, marginBottom: 28 },

  label:          { color: '#A0A6F8', fontSize: 13, fontWeight: '600', marginBottom: 8, letterSpacing: 0.5 },
  input:          {
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    color: '#F0F2FF',
    fontSize: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 16,
  },

  btnPrimary:     {
    backgroundColor: '#5B5FEF',
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#5B5FEF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 6,
  },
  btnDisabled:    { opacity: 0.55 },
  btnPrimaryText: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },

  backRow:        { marginBottom: 20 },
  backRowText:    { color: '#5B5FEF', fontSize: 15, fontWeight: '600' },

  sectionTitle:   { color: '#8892A4', fontSize: 11, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', marginBottom: 14 },

  empCard:        {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    padding: 24,
    alignItems: 'center',
    marginBottom: 20,
  },
  empAvatar:      {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: 'rgba(91,95,239,0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(91,95,239,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  empAvatarText:  { color: '#5B5FEF', fontSize: 28, fontWeight: '800' },
  empName:        { color: '#F0F2FF', fontSize: 18, fontWeight: '700', marginBottom: 4 },
  empDesig:       { color: '#8892A4', fontSize: 13, marginBottom: 16 },

  facePill:       { paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1 },
  facePillOk:     { backgroundColor: 'rgba(34,197,94,0.08)',  borderColor: 'rgba(34,197,94,0.25)' },
  facePillNo:     { backgroundColor: 'rgba(239,68,68,0.08)',  borderColor: 'rgba(239,68,68,0.25)' },
  facePillText:   { fontSize: 12, fontWeight: '600' },
  facePillTextOk: { color: '#22C55E' },
  facePillTextNo: { color: '#EF4444' },

  hint:           { color: '#8892A4', fontSize: 13, lineHeight: 20, marginTop: 16, textAlign: 'center' },

  // Camera styles
  camHeader:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12 },
  backBtn:        { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', alignItems: 'center', justifyContent: 'center' },
  backArrow:      { color: '#C5CADF', fontSize: 18 },
  camTitle:       { color: '#F0F2FF', fontSize: 17, fontWeight: '700' },
  flipBtn:        { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(91,95,239,0.15)', borderWidth: 1, borderColor: 'rgba(91,95,239,0.3)', alignItems: 'center', justifyContent: 'center' },
  flipIcon:       { color: '#5B5FEF', fontSize: 20, fontWeight: '700' },

  empBadge:       { alignSelf: 'center', backgroundColor: 'rgba(91,95,239,0.12)', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(91,95,239,0.25)', paddingVertical: 5, paddingHorizontal: 16, marginBottom: 12 },
  empBadgeText:   { color: '#A0A6F8', fontSize: 13, fontWeight: '600' },

  instructionChip: { alignSelf: 'center', backgroundColor: 'rgba(91,95,239,0.12)', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(91,95,239,0.25)', paddingVertical: 7, paddingHorizontal: 16, marginBottom: 16 },
  instructionText: { color: '#A0A6F8', fontSize: 13, fontWeight: '500' },

  circleArea:     { alignSelf: 'center', width: CIRCLE + 28, height: CIRCLE + 28, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  glowRing:       { position: 'absolute', width: CIRCLE + 28, height: CIRCLE + 28, borderRadius: (CIRCLE + 28) / 2, borderWidth: 1, borderColor: 'rgba(91,95,239,0.3)', backgroundColor: 'rgba(91,95,239,0.04)' },
  circleClip:     { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, overflow: 'hidden', borderWidth: 2, borderColor: 'rgba(91,95,239,0.65)', backgroundColor: '#111' },
  circleClipGreen:{ borderColor: '#22C55E' },

  statusRow:      { flexDirection: 'row', alignItems: 'center', gap: 7, justifyContent: 'center', marginBottom: 16 },
  statusDot:      { width: 7, height: 7, borderRadius: 4 },
  statusLabel:    { fontSize: 13, fontWeight: '500' },

  tipsRow:        { flexDirection: 'row', gap: 8, justifyContent: 'center' },
  tipChip:        { backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 20, borderWidth: 1, borderColor: 'rgba(255,255,255,0.09)', paddingVertical: 5, paddingHorizontal: 11 },
  tipText:        { color: '#8892A4', fontSize: 11, fontWeight: '500' },
});
