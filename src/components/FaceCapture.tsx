import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
// import { useAuthStore } from '../../store/authStore';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as FileSystem from 'expo-file-system';
import api from '../services/api';

export default function FaceCapture({ onCaptureSuccess }: { onCaptureSuccess: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const [isCapturing, setIsCapturing] = useState(false);

  if (!permission) return <View />;
  if (!permission.granted) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>We need your permission to show the camera</Text>
        <TouchableOpacity style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>Grant Permission</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const takePicture = async (cameraRef: any) => {
    if (!cameraRef) return;
    setIsCapturing(true);
    try {
      const photo = await cameraRef.takePictureAsync({ quality: 0.5, base64: true });
      
      // Send base64 image to backend for embedding extraction
      await api.post('/auth/register-face', {
        image: photo.base64,
      });

      Alert.alert('Success', 'Face registered successfully!');
      onCaptureSuccess();
    } catch (error: any) {
      Alert.alert('Error', 'Failed to register face. Please try again.');
    } finally {
      setIsCapturing(false);
    }
  };

  return (
    <View style={styles.container}>
      <CameraView style={styles.camera} ref={(ref) => (window as any).cameraRef = ref}>
        <View style={styles.overlay}>
          <View style={styles.faceGuide} />
        </View>
      </CameraView>
      <TouchableOpacity 
        style={[styles.captureButton, isCapturing && { backgroundColor: '#ccc' }]} 
        onPress={() => takePicture((window as any).cameraRef)}
        disabled={isCapturing}
      >
        <Text style={styles.buttonText}>{isCapturing ? 'Processing...' : 'Capture Face'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000', justifyContent: 'center', alignItems: 'center' },
  text: { color: '#fff', textAlign: 'center', marginBottom: 20 },
  camera: { width: '100%', height: '80%', borderRadius: 20, overflow: 'hidden' },
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  faceGuide: { width: 250, height: 350, borderWidth: 2, borderColor: '#fff', borderRadius: 150, borderStyle: 'dashed' },
  captureButton: { backgroundColor: '#007AFF', padding: 20, borderRadius: 50, marginTop: 20, width: 200, alignItems: 'center' },
  button: { backgroundColor: '#007AFF', padding: 15, borderRadius: 10 },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
});