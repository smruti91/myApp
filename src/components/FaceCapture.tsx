import React, { useRef, useEffect, useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Animated,
  Dimensions,
  DimensionValue ,
  ActivityIndicator,
} from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraFormat,
  useFrameProcessor,
  type Frame,
} from 'react-native-vision-camera';
import { useRunOnJS } from 'react-native-worklets-core';
import { useFaceDetector, type Face } from 'react-native-vision-camera-face-detector';
import { File } from 'expo-file-system';

const { width } = Dimensions.get('window');
export const CIRCLE = width * 0.72;

// Photo resolution used for the capture that goes to the face service.
// InsightFace (buffalo_l) runs detection at 640×640, so anything above ~720p
// is wasted bytes on the wire and wasted CPU in the container. A 1280×960
// JPEG base64-encodes to roughly 200–400 KB, which uploads fast over LAN.
const PHOTO_TARGET = { width: 1280, height: 960 };

// Module-level on purpose. useFaceDetector() memoizes on this object's identity
// (useMemo(..., [options])), so an inline literal makes it re-run
// initFrameProcessorPlugin — a fresh native detector instance — on every single
// render, and invalidates the frame processor along with it.
const FACE_DETECTOR_OPTIONS = {
  performanceMode: 'fast',
  landmarkMode: 'none',
  contourMode: 'none',
  classificationMode: 'all', // this is what gives us eye-open probability
} as const;

// ── Blink detection = full OPEN → CLOSED → OPEN transition ───────────────────
// Eye-open probability: open ≈ 0.9–1.0, closed ≈ 0.0–0.1.
// Two thresholds give hysteresis so noise near a single cutoff can't flip state.
const OPEN_THRESHOLD   = 0.75; // avg above this ⇒ eyes considered open
const CLOSED_THRESHOLD = 0.40; // avg below this ⇒ eyes considered closed
const CLOSED_FRAMES    = 1;    // consecutive closed frames required to count the close
const POST_BLINK_MS    = 300;  // delay after re-open before snapping (eyes fully open)

// Launch grace period: blink detection stays disabled for this long after the
// camera opens, so the detector (and the person lifting the phone into place)
// can settle before any frame is trusted. Without it, the detector's first,
// unstable frames can fake the CLOSED half of a blink and fire a capture the
// user never blinked for — the "photo taken immediately on launch" bug.
const READY_DELAY_MS   = 3000;

// ── Types ────────────────────────────────────────────────────────────────────
export type LivenessState = 'waiting' | 'face_found' | 'blink_detected' | 'capturing';

interface FaceCaptureProps {
  facing: 'front' | 'back';
  isCapturing: boolean;
  cameraRef: React.RefObject<Camera>;
  onCapture: (base64: string) => void;
  onCameraReady?: () => void;
  onLivenessStateChange?: (state: LivenessState) => void;
}

export default function FaceCapture({
  facing,
  isCapturing,
  cameraRef,
  onCapture,
  onCameraReady,
  onLivenessStateChange,
}: FaceCaptureProps) {
  const device = useCameraDevice(facing);

  // Pick the format closest to PHOTO_TARGET so takePhoto() doesn't hand us a
  // 12 MP file we then have to base64-encode and upload.
  const format = useCameraFormat(device, [
    { photoResolution: PHOTO_TARGET },
    { fps: 30 },
  ]);

  const faceDetector = useFaceDetector(FACE_DETECTOR_OPTIONS);

  const [livenessState, setLivenessState] = useState<LivenessState>('waiting');
  const [eyeValue, setEyeValue] = useState(1.0);
  const [hasLeftEye, setHasLeftEye] = useState(false);
  const [hasRightEye, setHasRightEye] = useState(false);
  const [faceCount, setFaceCount] = useState(0);
  const [machinePhase, setMachinePhase] = useState('IDLE');
  const [readyCountdown, setReadyCountdown] = useState<number | null>(null);

  const scanAnim = useRef(new Animated.Value(0)).current;
  const blinkFlash = useRef(new Animated.Value(0)).current;

  // ── Blink state machine — JS thread only ───────────────────────────────────
  // These MUST NOT be mutated from the frame-processor worklet. A worklet runs
  // in its own runtime and captures everything it closes over by value, so
  // `eyesOpenArmed.current = true` inside the worklet writes to a copy that is
  // thrown away. On top of that, the worklet is rebuilt whenever its deps
  // change — and they changed on literally every frame here, because the debug
  // state updates re-render the component, which produced a new `onCapture`
  // closure from HomeScreen, a new handleBlink, and a new worklet.
  //
  // The net effect matched the reported symptom exactly: each individual frame
  // was classified correctly (the debug panel showed CLOSED), but the flags
  // never carried over from one frame to the next, so OPEN → CLOSED → OPEN
  // could never complete and no capture ever fired.
  const eyesOpenArmed = useRef(false); // seen eyes clearly OPEN at least once
  const closedFrames  = useRef(0);     // consecutive CLOSED frames while armed
  const sawClosed     = useRef(false); // completed OPEN → CLOSED, awaiting re-open
  const blinkCaptured = useRef(false);
  const captureTimer  = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Launch ready-state: detection is gated by the ref (read every frame,
  // never triggers a render); the countdown number drives the on-screen
  // "Get ready" banner.
  const readyRef        = useRef(false);
  const readyTimerRef   = useRef<ReturnType<typeof setInterval> | null>(null);

  // Mirrors of values the (deliberately stable) frame handler needs to read.
  // Reading them through refs keeps handleFrameData's dep list empty, so the
  // worklet below is built once instead of once per frame.
  const livenessRef    = useRef<LivenessState>('waiting');
  const handleBlinkRef = useRef<() => void>(() => {});
  const onLivenessRef  = useRef(onLivenessStateChange);
  useEffect(() => { onLivenessRef.current = onLivenessStateChange; }, [onLivenessStateChange]);

  const resetBlinkState = useCallback(() => {
    eyesOpenArmed.current = false;
    closedFrames.current  = 0;
    sawClosed.current     = false;
  }, []);

  const updateLiveness = useCallback((s: LivenessState) => {
    if (livenessRef.current === s) return; // dedupe: avoids a render per frame
    livenessRef.current = s;
    setLivenessState(s);
    onLivenessRef.current?.(s);
  }, []);

  // Starts the launch grace period: disable detection, show the countdown,
  // and flip readyRef only after READY_DELAY_MS has fully elapsed.
  const beginReadyCountdown = useCallback(() => {
    if (readyTimerRef.current) clearInterval(readyTimerRef.current);
    readyRef.current = false;
    resetBlinkState();
    const total = Math.ceil(READY_DELAY_MS / 1000);
    setReadyCountdown(total);
    let remaining = total;
    readyTimerRef.current = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        if (readyTimerRef.current) clearInterval(readyTimerRef.current);
        readyTimerRef.current = null;
        readyRef.current = true;
        setReadyCountdown(null);
      } else {
        setReadyCountdown(remaining);
      }
    }, 1000);
  }, [resetBlinkState]);

  // The camera stream is live → start the 3s ready countdown, then pass the
  // event up so screens can flip their own "camera ready" flags as before.
  const handleCameraReady = useCallback(() => {
    beginReadyCountdown();
    onCameraReady?.();
  }, [beginReadyCountdown, onCameraReady]);

  useEffect(() => {
    
    Animated.loop(
      Animated.sequence([
        Animated.timing(scanAnim, { toValue: 1, duration: 2200, useNativeDriver: true }),
        Animated.timing(scanAnim, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    ).start();
    return () => {
      if (captureTimer.current) clearTimeout(captureTimer.current);
      if (readyTimerRef.current) clearInterval(readyTimerRef.current);
    };
  }, []);

  // Re-arm the detector whenever a capture cycle ends (e.g. after a Retry),
  // so the user can blink again without remounting the camera.
  useEffect(() => {
    if (!isCapturing) {
      blinkCaptured.current = false;
      resetBlinkState();
    }
  }, [isCapturing, resetBlinkState]);

  // ── Snap a JPEG and return it as a raw base64 string (no data: prefix) ──────
  // VisionCamera writes the photo to a temp file and gives us back a path, so
  // the base64 conversion is a filesystem read. expo-file-system's File.base64()
  // does it natively — the old fetch()+Blob+FileReader dance held the whole
  // image in JS memory twice and is unreliable for multi-MB files on Android.
  // The temp file is deleted afterwards so repeated captures don't pile up in
  // the cache directory.
  const captureBase64 = useCallback(async (): Promise<string> => {
    const camera = cameraRef.current;
    if (!camera) throw new Error('Camera is not ready');

    const photo = await camera.takePhoto({
      flash: 'off',
      enableShutterSound: false,
    });

    const uri = photo.path.startsWith('file://') ? photo.path : `file://${photo.path}`;
    const file = new File(uri);
    try {
      return await file.base64();
    } finally {
      try {
        file.delete();
      } catch {
        // Temp file cleanup is best-effort — the OS clears the cache dir anyway.
      }
    }
  }, [cameraRef]);

  const handleBlink = useCallback(() => {
    if (blinkCaptured.current) return;
    blinkCaptured.current = true;

    console.log('[FaceCapture] blink detected → capturing in', POST_BLINK_MS, 'ms');
    updateLiveness('blink_detected');

    Animated.sequence([
      Animated.timing(blinkFlash, { toValue: 1, duration: 100, useNativeDriver: true }),
      Animated.timing(blinkFlash, { toValue: 0, duration: 500, useNativeDriver: true }),
    ]).start();

    // Wait for the eyes to be fully open again before snapping — a frame taken
    // mid-blink gives InsightFace a half-closed face and a worse embedding.
    captureTimer.current = setTimeout(async () => {
      updateLiveness('capturing');
      try {
        const base64 = await captureBase64();
        console.log('[FaceCapture] captured, base64 bytes =', base64.length);
        onCapture(base64);
      } catch (e) {
        console.error('[FaceCapture] capture failed:', e);
        blinkCaptured.current = false;
        resetBlinkState();
        updateLiveness('face_found');
      }
    }, POST_BLINK_MS);
  }, [captureBase64, onCapture, updateLiveness, resetBlinkState]);

  useEffect(() => { handleBlinkRef.current = handleBlink; }, [handleBlink]);

  // Debug panel refresh, throttled to ~10 Hz. Rendering on every frame would
  // otherwise re-render this component 30×/second for a readout nobody can
  // read that fast.
  const lastDebugAt = useRef(0);
  const pushDebug = useCallback((
    faces: number, avg: number, left: boolean, right: boolean,
  ) => {
    const now = Date.now();
    if (now - lastDebugAt.current < 100) return;
    lastDebugAt.current = now;
    setFaceCount(faces);
    setEyeValue(avg);
    setHasLeftEye(left);
    setHasRightEye(right);
    // Surfacing the machine's phase makes it obvious whether the OPEN → CLOSED
    // → OPEN sequence is actually advancing, instead of just showing per-frame
    // classification that looks correct while the machine goes nowhere.
    setMachinePhase(
      blinkCaptured.current ? 'CAPTURED'
      : sawClosed.current   ? 'WAIT-REOPEN'
      : eyesOpenArmed.current ? 'ARMED'
      : 'IDLE'
    );
  }, []);

  // ── Blink detection, on the JS thread ──────────────────────────────────────
  // Called once per frame with that frame's eye-open probabilities. All the
  // cross-frame state lives here in refs, which persist normally because this
  // runs on the JS thread — unlike in the worklet, where it silently didn't.
  // Deps are empty on purpose: this must stay referentially stable so the
  // worklet below isn't rebuilt.
  const handleFrameData = useCallback((
    leftProb: number | null,
    rightProb: number | null,
    numFaces: number
  ) => {
    if (numFaces === 0) {
      // Lost the face — restart the blink sequence from scratch.
      resetBlinkState();
      pushDebug(0, -1, false, false);
      updateLiveness('waiting');
      return;
    }

    const hasProbs = leftProb !== null && rightProb !== null;
    const avg = hasProbs ? (leftProb! + rightProb!) / 2 : -2;
    pushDebug(numFaces, avg, leftProb !== null, rightProb !== null);

    // Launch grace period: hold in 'waiting' and ignore every frame until the
    // countdown has elapsed — no arming, no fake blinks, no captures.
    if (!readyRef.current) return;

    if (livenessRef.current === 'waiting') updateLiveness('face_found');

    // No probability data this frame — hold state, wait for a usable frame.
    if (!hasProbs) return;
    if (blinkCaptured.current) return;

    // ── Require a full OPEN → CLOSED → OPEN transition ───────────────────────
    if (avg > OPEN_THRESHOLD) {
      // Eyes are open.
      if (eyesOpenArmed.current && sawClosed.current) {
        // We saw open, then closed, and now open again → a real blink.
        handleBlinkRef.current();
        return;
      }
      eyesOpenArmed.current = true; // arm: eyes were clearly open
      closedFrames.current  = 0;
    } else if (avg < CLOSED_THRESHOLD) {
      // Eyes are closed — only counts once we've first seen them open.
      if (eyesOpenArmed.current) {
        closedFrames.current += 1;
        if (closedFrames.current >= CLOSED_FRAMES) {
          sawClosed.current = true;
        }
      }
    }
    // else: avg is in the hysteresis dead-zone — hold current state.
  }, [updateLiveness, resetBlinkState, pushDebug]);

  const onFrameData = useRunOnJS(handleFrameData, [handleFrameData]);

  // ── Frame processor ────────────────────────────────────────────────────────
  // Detection only. Every decision is deferred to the JS thread above; the
  // worklet keeps no state of its own.
  const frameProcessor = useFrameProcessor((frame: Frame) => {
    'worklet';

    const faces = (faceDetector as any).detectFaces(frame);

    if (!faces || faces.length === 0) {
      onFrameData(null, null, 0);
      return;
    }

    const face = faces[0] as Face;
    onFrameData(
      face.leftEyeOpenProbability ?? null,
      face.rightEyeOpenProbability ?? null,
      faces.length,
    );
  }, [onFrameData, faceDetector]);

  const scanTranslate = scanAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-CIRCLE / 2, CIRCLE / 2],
  });

  const isLive = livenessState === 'blink_detected' || livenessState === 'capturing';
  
  const cornerStyles = {
    TL: styles.cTL,
    TR: styles.cTR,
    BL: styles.cBL,
    BR: styles.cBR,
  };

  if (!device) {
    return (
      <View style={styles.noDevice}>
        <ActivityIndicator color="#5B5FEF" />
        <Text style={styles.noDeviceText}>Starting camera…</Text>
      </View>
    );
  }

  // Determine debug display
  const getDebugInfo = () => {
    if (eyeValue === -1) return 'No face';
    if (eyeValue === -2) return 'No eye prob data';
    const state = eyeValue > OPEN_THRESHOLD ? 'OPEN' : eyeValue < CLOSED_THRESHOLD ? 'CLOSED' : '—';
    return `L:${hasLeftEye ? '✓' : '✗'} R:${hasRightEye ? '✓' : '✗'} Avg:${eyeValue.toFixed(2)} [${state}] · ${machinePhase}`;
  };

  const getBarColor = () => {
    if (eyeValue < 0) return '#666';
    if (eyeValue < CLOSED_THRESHOLD) return '#22C55E';
    return '#5B5FEF';
  };

  const getBarWidth = ():DimensionValue => {
    if (eyeValue < 0) return '0%';
    return `${Math.min(eyeValue * 100, 100)}%`;
  };

  return (
    <>
      <Camera
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        device={device}
        format={format}
        isActive={true}
        frameProcessor={frameProcessor}
        photo={true}
        photoQualityBalance="speed"
        onInitialized={handleCameraReady}
      />

      {readyCountdown !== null && (
        <View style={styles.readyBanner} pointerEvents="none">
          <Text style={styles.readyBannerText}>
            👁  Get ready — blink to capture in {readyCountdown}s
          </Text>
        </View>
      )}

      {livenessState === 'face_found' && (
        <Animated.View
          style={[styles.scanLine, { transform: [{ translateY: scanTranslate }] }]}
        />
      )}

      <Animated.View
        style={[
          StyleSheet.absoluteFillObject,
          { backgroundColor: '#22C55E', opacity: blinkFlash }
        ]}
        pointerEvents="none"
      />

      {(['TL', 'TR', 'BL', 'BR'] as const).map((pos) => (
        <View
          key={pos}
          style={[
            styles.corner,
            cornerStyles[pos],
            isLive && styles.cornerGreen,
          ]}
        />
      ))}

      {/* Enhanced debug panel */}
      {__DEV__ && (
        <View style={styles.debugPanel}>
          <View style={styles.debugRow}>
            <Text style={styles.debugLabel}>Faces:</Text>
            <Text style={styles.debugValue}>{faceCount}</Text>
          </View>
          <View style={styles.debugRow}>
            <Text style={styles.debugLabel}>Eye Prob:</Text>
            <Text style={[
              styles.debugValue,
              { color: hasLeftEye && hasRightEye ? '#22C55E' : '#EF4444' }
            ]}>
              {hasLeftEye && hasRightEye ? 'Available' : 'Missing!'}
            </Text>
          </View>
          <View style={styles.earBar}>
            <View style={[
              styles.earFill,
              { width: getBarWidth(), backgroundColor: getBarColor() }
            ]} />
            {/* Threshold marker */}
            <View style={[
              styles.thresholdMarker,
              { left: `${CLOSED_THRESHOLD * 100}%` }
            ]} />
          </View>
          <Text style={styles.debugText}>{getDebugInfo()}</Text>
        </View>
      )}

      {(isCapturing || livenessState === 'capturing') && (
        <View style={styles.processingOverlay}>
          <ActivityIndicator color="#5B5FEF" size="large" />
          <Text style={styles.processingText}>Processing…</Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  noDevice: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  noDeviceText: { color: '#8892A4', fontSize: 13 },
  readyBanner: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(10,15,30,0.72)',
    borderWidth: 1,
    borderColor: 'rgba(91,95,239,0.4)',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  readyBannerText: {
    color: '#F0F2FF',
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  scanLine: { 
    position: 'absolute', 
    width: '100%', 
    height: 2, 
    backgroundColor: 'rgba(91,95,239,0.6)' 
  },
  corner: { position: 'absolute', width: 22, height: 22, borderColor: '#5B5FEF' },
  cornerGreen: { borderColor: '#22C55E' },
  cTL: { top: 16, left: 16, borderTopWidth: 2.5, borderLeftWidth: 2.5, borderTopLeftRadius: 4 },
  cTR: { top: 16, right: 16, borderTopWidth: 2.5, borderRightWidth: 2.5, borderTopRightRadius: 4 },
  cBL: { bottom: 16, left: 16, borderBottomWidth: 2.5, borderLeftWidth: 2.5, borderBottomLeftRadius: 4 },
  cBR: { bottom: 16, right: 16, borderBottomWidth: 2.5, borderRightWidth: 2.5, borderBottomRightRadius: 4 },
  
  // Debug panel styles
  debugPanel: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    right: 12,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: 8,
    padding: 10,
    gap: 6,
  },
  debugRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  debugLabel: {
    color: '#AAA',
    fontSize: 11,
  },
  debugValue: {
    color: '#FFF',
    fontSize: 11,
    fontWeight: '600',
  },
  earBar: {
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 4,
    overflow: 'visible',
    position: 'relative',
  },
  earFill: {
    height: '100%',
    borderRadius: 4,
  },
  thresholdMarker: {
    position: 'absolute',
    top: -2,
    bottom: -2,
    width: 2,
    backgroundColor: '#EF4444',
    transform: [{ translateX: -1 }],
  },
  debugText: {
    color: '#CCC',
    fontSize: 10,
    textAlign: 'center',
  },
  
  processingOverlay: { 
    ...StyleSheet.absoluteFillObject, 
    backgroundColor: 'rgba(10,15,30,0.72)', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: 12 
  },
  processingText: { color: '#C5CADF', fontSize: 14, fontWeight: '600' },
});