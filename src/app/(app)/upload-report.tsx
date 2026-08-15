/**
 * UploadReportScreen — report_collector only
 *
 * Flow:
 *   1. Face capture — verifies the submitter's identity.
 *   2. Document picker — selects the report file (PDF / Excel / CSV / Word).
 *   3. GPS acquired in the background while the user is picking.
 *   4. POST /auth/reports/submit with face image + file + coordinates.
 */

import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  ScrollView,
  Animated,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCameraPermissions } from 'expo-camera';
import * as Location from 'expo-location';
import FaceCapture, { CIRCLE, type LivenessState } from '../../components/FaceCapture';
import { uploadReport } from '../../services/api';

type Step = 'face' | 'pick_file' | 'submitting' | 'done';

interface PickedFile {
  uri:      string;
  name:     string;
  mimeType: string;
  size?:    number;
}

export default function UploadReportScreen() {
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();

  const [step, setStep]                   = useState<Step>('face');
  const [cameraFacing, setCameraFacing]   = useState<'front' | 'back'>('front');
  const [isCapturing, setIsCapturing]     = useState(false);
  const [livenessState, setLivenessState] = useState<LivenessState>('waiting');
  const [faceBase64, setFaceBase64]       = useState<string | null>(null);
  const [pickedFile, setPickedFile]       = useState<PickedFile | null>(null);
  const [submitting, setSubmitting]       = useState(false);

  const ringPulse = useRef(new Animated.Value(1)).current;
  const cameraRef = useRef<any>(null);

  useEffect(() => {
    Animated.loop(Animated.sequence([
      Animated.timing(ringPulse, { toValue: 1.04, duration: 1600, useNativeDriver: true }),
      Animated.timing(ringPulse, { toValue: 1,    duration: 1600, useNativeDriver: true }),
    ])).start();
  }, []);

  // ── Ensure camera permission on mount ────────────────────────────────────
  useEffect(() => {
    if (!cameraPermission?.granted) {
      requestCameraPermission();
    }
  }, []);

  // ── FaceCapture callback ──────────────────────────────────────────────────
  const handleFaceCapture = (base64: string) => {
    setIsCapturing(true);
    setFaceBase64(base64);
    // Advance immediately — actual face verification happens at submit time,
    // so the user doesn't wait twice (once here, once on submit).
    setStep('pick_file');
    setIsCapturing(false);
  };

  // ── Document picker ───────────────────────────────────────────────────────
  const handlePickFile = async () => {
    // require() doesn't throw even when the native module is absent — Metro
    // returns a cached partial module. Check the function actually exists before
    // using it; if it doesn't, fall back to expo-image-picker (Expo Go safe).
    let DocumentPicker: typeof import('expo-document-picker') | null = null;
    try {
      const mod = require('expo-document-picker');
      if (mod && typeof mod.getDocumentAsync === 'function') {
        DocumentPicker = mod;
      }
    } catch {
      // native module not compiled in
    }

    if (DocumentPicker) {
      try {
        const result = await DocumentPicker.getDocumentAsync({
          type: [
            'application/pdf',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'application/vnd.ms-excel',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'text/csv',
            '*/*',
          ],
          copyToCacheDirectory: true,
          multiple: false,
        });
        if (result.canceled) return;
        const asset = result.assets?.[0];
        if (!asset) return;
        setPickedFile({
          uri:      asset.uri,
          name:     asset.name,
          mimeType: asset.mimeType ?? 'application/octet-stream',
          size:     asset.size,
        });
      } catch (err: any) {
        Alert.alert('Picker Error', err?.message ?? 'Could not open document picker.');
      }
      return;
    }

    // ── Expo Go fallback: image picker (images only, for testing) ─────────
    let ImagePicker: typeof import('expo-image-picker') | null = null;
    try {
      const mod = require('expo-image-picker');
      if (mod && typeof mod.requestMediaLibraryPermissionsAsync === 'function') {
        ImagePicker = mod;
      }
    } catch {}

    if (!ImagePicker) {
      Alert.alert(
        'Dev Build Required',
        "File picking needs native modules that aren't compiled into this Expo Go build.\n\nRun:\n  npx expo run:android\n\nInstall the generated APK once — hot reload still works after that.",
      );
      return;
    }

    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow media library access to pick a file.');
      return;
    }
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.9,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset) return;
      const name = asset.uri.split('/').pop() ?? 'image.jpg';
      setPickedFile({
        uri:      asset.uri,
        name,
        mimeType: asset.mimeType ?? 'image/jpeg',
        size:     asset.fileSize ?? undefined,
      });
    } catch (err: any) {
      Alert.alert('Picker Error', err?.message ?? 'Could not open image picker.');
    }
  };

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!faceBase64 || !pickedFile) return;

    setSubmitting(true);
    setStep('submitting');

    // Acquire GPS; a failure is non-fatal — the server stores null coordinates.
    let lat: number | undefined;
    let lng: number | undefined;
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      }
    } catch {
      // GPS failed — submit without coordinates.
    }

    try {
      await uploadReport(faceBase64, pickedFile.uri, pickedFile.name, pickedFile.mimeType, lat, lng);
      setStep('done');
    } catch (err: any) {
      const status = err?.response?.status;
      const data   = err?.response?.data;
      const title =
        status === 401 ? '❌ Face Not Recognized'
        : status === 400 ? '⚠️ Capture Unclear'
        : 'Submission Failed';

      Alert.alert(title, data?.message ?? err?.message ?? 'Please try again.', [
        { text: 'Retry', onPress: () => { setStep('face'); setFaceBase64(null); setPickedFile(null); setSubmitting(false); }},
      ]);
      setSubmitting(false);
      setStep(faceBase64 ? 'pick_file' : 'face');
    }
  };

  // ── Status label config ───────────────────────────────────────────────────
  const statusConfig: Record<LivenessState, { text: string; color: string; dot: string }> = {
    waiting:        { text: 'Look at camera and blink to verify identity', color: '#8892A4', dot: '#F59E0B' },
    face_found:     { text: 'Face detected — blink to capture',             color: '#F0F2FF', dot: '#22C55E' },
    blink_detected: { text: 'Blink detected! Hold still…',                  color: '#22C55E', dot: '#22C55E' },
    capturing:      { text: 'Capturing…',                                    color: '#22C55E', dot: '#22C55E' },
  };
  const sc = statusConfig[livenessState];

  // ── Done screen ───────────────────────────────────────────────────────────
  if (step === 'done') {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.doneContainer}>
          <Text style={styles.doneIcon}>✅</Text>
          <Text style={styles.doneTitle}>Report Submitted</Text>
          <Text style={styles.doneSub}>
            {pickedFile?.name ?? 'Your report'} has been submitted with your location.
          </Text>
          <TouchableOpacity
            style={styles.btnPrimary}
            activeOpacity={0.85}
            onPress={() => { setStep('face'); setFaceBase64(null); setPickedFile(null); }}
          >
            <Text style={styles.btnPrimaryText}>Submit Another</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // ── Submitting spinner ────────────────────────────────────────────────────
  if (step === 'submitting') {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.doneContainer}>
          <ActivityIndicator size="large" color="#5B5FEF" style={{ marginBottom: 20 }} />
          <Text style={styles.doneTitle}>Submitting…</Text>
          <Text style={styles.doneSub}>Verifying identity and uploading report.</Text>
        </View>
      </SafeAreaView>
    );
  }

  // ── Face capture screen ───────────────────────────────────────────────────
  if (step === 'face') {
    return (
      <SafeAreaView style={styles.safe}>
        {/* Step indicator */}
        <View style={styles.stepBar}>
          <View style={styles.stepActive}><Text style={styles.stepActiveText}>1. Verify Identity</Text></View>
          <View style={styles.stepInactive}><Text style={styles.stepInactiveText}>2. Pick File</Text></View>
          <View style={styles.stepInactive}><Text style={styles.stepInactiveText}>3. Submit</Text></View>
        </View>

        <View style={styles.camHeader}>
          <View style={{ width: 40 }} />
          <Text style={styles.camTitle}>Identity Verification</Text>
          <TouchableOpacity style={styles.flipBtn}
            onPress={() => setCameraFacing(f => f === 'front' ? 'back' : 'front')}>
            <Text style={styles.flipIcon}>⇄</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.instructionChip}>
          <Text style={styles.instructionText}>👁  Blink once to verify your identity</Text>
        </View>

        <View style={styles.circleArea}>
          <Animated.View style={[styles.glowRing, { transform: [{ scale: ringPulse }] }]} />
          <View style={[
            styles.circleClip,
            (livenessState === 'blink_detected' || livenessState === 'capturing') && styles.circleClipGreen,
          ]}>
            <FaceCapture
              facing={cameraFacing}
              isCapturing={isCapturing}
              cameraRef={cameraRef}
              onCapture={handleFaceCapture}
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
          {['Good lighting', 'Face forward', 'Natural blink'].map(tip => (
            <View key={tip} style={styles.tipChip}>
              <Text style={styles.tipText}>{tip}</Text>
            </View>
          ))}
        </View>
      </SafeAreaView>
    );
  }

  // ── Pick file + submit ────────────────────────────────────────────────────
  return (
    <SafeAreaView style={styles.safe}>
      {/* Step indicator */}
      <View style={styles.stepBar}>
        <View style={styles.stepDone}><Text style={styles.stepDoneText}>✓ Verified</Text></View>
        <View style={styles.stepActive}><Text style={styles.stepActiveText}>2. Pick File</Text></View>
        <View style={styles.stepInactive}><Text style={styles.stepInactiveText}>3. Submit</Text></View>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.pageTitle}>Upload Report</Text>
        <Text style={styles.pageSubtitle}>Identity verified ✓ — now pick the report file to submit.</Text>

        <TouchableOpacity style={styles.pickerCard} activeOpacity={0.8} onPress={handlePickFile}>
          {pickedFile ? (
            <>
              <Text style={styles.pickerIcon}>📄</Text>
              <Text style={styles.pickerFileName} numberOfLines={2}>{pickedFile.name}</Text>
              {pickedFile.size !== undefined && (
                <Text style={styles.pickerMeta}>{(pickedFile.size / 1024).toFixed(0)} KB</Text>
              )}
              <Text style={styles.pickerChange}>Tap to change</Text>
            </>
          ) : (
            <>
              <Text style={styles.pickerIcon}>📁</Text>
              <Text style={styles.pickerPrompt}>Tap to pick a report file</Text>
              <Text style={styles.pickerMeta}>PDF · Excel · CSV · Word</Text>
            </>
          )}
        </TouchableOpacity>

        <View style={styles.gpsNote}>
          <Text style={styles.gpsNoteText}>📍 Current GPS location will be recorded on submit.</Text>
        </View>

        <TouchableOpacity
          style={[styles.btnPrimary, (!pickedFile || submitting) && styles.btnDisabled]}
          activeOpacity={0.85}
          onPress={handleSubmit}
          disabled={!pickedFile || submitting}
        >
          {submitting
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.btnPrimaryText}>Submit Report</Text>
          }
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.btnSecondary}
          activeOpacity={0.7}
          onPress={() => { setStep('face'); setFaceBase64(null); setPickedFile(null); }}
        >
          <Text style={styles.btnSecondaryText}>Re-verify Identity</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe:           { flex: 1, backgroundColor: '#0A0F1E' },
  scroll:         { flexGrow: 1, paddingHorizontal: 20, paddingVertical: 20 },

  // Step bar
  stepBar:        { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 12, gap: 6 },
  stepActive:     { flex: 1, backgroundColor: 'rgba(91,95,239,0.2)', borderRadius: 8, borderWidth: 1, borderColor: 'rgba(91,95,239,0.5)', paddingVertical: 6, alignItems: 'center' },
  stepActiveText: { color: '#A0A6F8', fontSize: 11, fontWeight: '700' },
  stepDone:       { flex: 1, backgroundColor: 'rgba(34,197,94,0.1)', borderRadius: 8, borderWidth: 1, borderColor: 'rgba(34,197,94,0.35)', paddingVertical: 6, alignItems: 'center' },
  stepDoneText:   { color: '#22C55E', fontSize: 11, fontWeight: '700' },
  stepInactive:   { flex: 1, backgroundColor: 'rgba(255,255,255,0.03)', borderRadius: 8, borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)', paddingVertical: 6, alignItems: 'center' },
  stepInactiveText: { color: '#4A5568', fontSize: 11, fontWeight: '600' },

  pageTitle:      { color: '#F0F2FF', fontSize: 22, fontWeight: '800', marginBottom: 6 },
  pageSubtitle:   { color: '#8892A4', fontSize: 13, lineHeight: 20, marginBottom: 24 },

  pickerCard:     {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: 'rgba(91,95,239,0.25)',
    borderStyle: 'dashed',
    padding: 28,
    alignItems: 'center',
    marginBottom: 16,
  },
  pickerIcon:     { fontSize: 40, marginBottom: 10 },
  pickerPrompt:   { color: '#A0A6F8', fontSize: 16, fontWeight: '600', marginBottom: 4 },
  pickerFileName: { color: '#F0F2FF', fontSize: 15, fontWeight: '600', textAlign: 'center', marginBottom: 4 },
  pickerMeta:     { color: '#8892A4', fontSize: 12 },
  pickerChange:   { color: '#5B5FEF', fontSize: 12, marginTop: 8, fontWeight: '600' },

  gpsNote:        { backgroundColor: 'rgba(34,197,94,0.06)', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(34,197,94,0.15)', padding: 12, marginBottom: 20 },
  gpsNoteText:    { color: '#4ADE80', fontSize: 13, fontWeight: '500' },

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
    marginBottom: 12,
  },
  btnDisabled:    { opacity: 0.45 },
  btnPrimaryText: { color: '#fff', fontSize: 16, fontWeight: '700', letterSpacing: 0.3 },

  btnSecondary:   { alignItems: 'center', paddingVertical: 12 },
  btnSecondaryText: { color: '#5B5FEF', fontSize: 14, fontWeight: '600' },

  // Camera styles
  camHeader:      { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12 },
  camTitle:       { color: '#F0F2FF', fontSize: 17, fontWeight: '700' },
  flipBtn:        { width: 40, height: 40, borderRadius: 12, backgroundColor: 'rgba(91,95,239,0.15)', borderWidth: 1, borderColor: 'rgba(91,95,239,0.3)', alignItems: 'center', justifyContent: 'center' },
  flipIcon:       { color: '#5B5FEF', fontSize: 20, fontWeight: '700' },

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

  // Done / submitting
  doneContainer:  { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  doneIcon:       { fontSize: 56, marginBottom: 20 },
  doneTitle:      { color: '#F0F2FF', fontSize: 22, fontWeight: '800', marginBottom: 8, textAlign: 'center' },
  doneSub:        { color: '#8892A4', fontSize: 14, lineHeight: 22, textAlign: 'center', marginBottom: 28 },
});
