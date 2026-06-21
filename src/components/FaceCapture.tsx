/**
 * FaceCapture — PURE camera component, no wrapper UI.
 *
 * Renders ONLY:
 *   • CameraView (fills parent via absoluteFill)
 *   • Animated scan line
 *   • Corner bracket reticle
 *   • Countdown overlay
 *   • Processing overlay
 *
 * The parent (HomeScreen) owns:
 *   • The circular clip container
 *   • The header / back / flip buttons
 *   • The shutter capture button
 *   • Permission & geolocation gates
 *
 * Props:
 *   facing          – 'front' | 'back'  (controlled by parent)
 *   isCapturing     – boolean            (controlled by parent)
 *   countdown       – number | null      (controlled by parent)
 *   onCameraReady   – fires when CameraView is mounted and ref is ready
 *   cameraRef       – ref forwarded from parent so parent can call takePictureAsync
 */

import React, { useRef, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Animated,
  Dimensions,
  ActivityIndicator,
  Text,
} from 'react-native';
import { CameraView, CameraType } from 'expo-camera';

const { width } = Dimensions.get('window');
export const CIRCLE = width * 0.72; // exported so HomeScreen can size its clip

interface FaceCaptureProps {
  facing: CameraType;
  isCapturing: boolean;
  countdown: number | null;
  cameraRef: React.RefObject<any>;
  onCameraReady?: () => void;
}

export default function FaceCapture({
  facing,
  isCapturing,
  countdown,
  cameraRef,
  onCameraReady,
}: FaceCaptureProps) {
  const scanLine = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(scanLine, { toValue: 1, duration: 2200, useNativeDriver: true }),
        Animated.timing(scanLine, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    ).start();
  }, []);

  const scanTranslate = scanLine.interpolate({
    inputRange: [0, 1],
    outputRange: [-CIRCLE / 2, CIRCLE / 2],
  });

  return (
    <>
      {/* Live camera feed — fills the circular clip in the parent */}
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing={facing}
        onCameraReady={onCameraReady}
      />

      {/* Animated scan line */}
      {!isCapturing && countdown === null && (
        <Animated.View
          style={[styles.scanLine, { transform: [{ translateY: scanTranslate }] }]}
        />
      )}

      {/* Corner brackets */}
      <View style={[styles.corner, styles.cTL]} />
      <View style={[styles.corner, styles.cTR]} />
      <View style={[styles.corner, styles.cBL]} />
      <View style={[styles.corner, styles.cBR]} />

      {/* Countdown overlay */}
      {countdown !== null && (
        <View style={styles.countdownOverlay}>
          <Text style={styles.countdownText}>{countdown}</Text>
        </View>
      )}

      {/* Processing overlay */}
      {isCapturing && (
        <View style={styles.processingOverlay}>
          <ActivityIndicator color="#5B5FEF" size="large" />
          <Text style={styles.processingText}>Scanning…</Text>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  scanLine: {
    position: 'absolute',
    width: '100%',
    height: 2,
    backgroundColor: 'rgba(91,95,239,0.6)',
    shadowColor: '#5B5FEF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  corner: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderColor: '#5B5FEF',
  },
  cTL: { top: 16, left: 16, borderTopWidth: 2.5, borderLeftWidth: 2.5, borderTopLeftRadius: 4 },
  cTR: { top: 16, right: 16, borderTopWidth: 2.5, borderRightWidth: 2.5, borderTopRightRadius: 4 },
  cBL: { bottom: 16, left: 16, borderBottomWidth: 2.5, borderLeftWidth: 2.5, borderBottomLeftRadius: 4 },
  cBR: { bottom: 16, right: 16, borderBottomWidth: 2.5, borderRightWidth: 2.5, borderBottomRightRadius: 4 },
  countdownOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(10,15,30,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countdownText: { color: '#fff', fontSize: 80, fontWeight: '900' },
  processingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(10,15,30,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  processingText: { color: '#C5CADF', fontSize: 14, fontWeight: '600' },
});