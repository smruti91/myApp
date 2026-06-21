import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { checkGeofence } from '../../../services/geofence';
import api from '../../../services/api';
import { useAuthStore } from '../../../store/authStore';
import FaceCapture from '../../../components/FaceCapture';

export default function CheckInScreen() {
  const { user, token } = useAuthStore();
  const [isVerifying, setIsVerifying] = useState(false);
  const [showFaceVerify, setShowFaceVerify] = useState(false);

  const handleCheckIn = async () => {
    try {
      // 1. Geofence Check
      const geo = await checkGeofence();
      if (!geo.isInRange) {
        Alert.alert('Out of Range', `You are ${Math.round(geo.distance)}m away from the office. Please move closer.`);
        return;
      }

      // 2. Trigger Face Verification
      setShowFaceVerify(true);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Location error');
    }
  };

  const verifyAndSubmit = async (imageBase64: string) => {
    setIsVerifying(true);
    try {
      const response = await api.post('/auth/verify-face', {
        image: imageBase64,
        userId: user?.id
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (response.data.verified) {
        Alert.alert('Success', 'Attendance marked successfully!');
      } else {
        Alert.alert('Failed', 'Face not recognized. Please try again.');
      }
    } catch (error: any) {
      Alert.alert('Error', 'Verification failed');
    } finally {
      setIsVerifying(false);
      setShowFaceVerify(false);
    }
  };

  if (showFaceVerify) {
    return <FaceCapture 
      onCaptureSuccess={() => {
        // In a real implementation, FaceCapture would pass the image back
        // For this demo, we'll simulate the flow
        Alert.alert('Verifying...', 'Checking your face embedding...');
        setShowFaceVerify(false);
      }} 
    />;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Check In</Text>
      <View style={styles.card}>
        <Text style={styles.text}>Verify your location and face to mark attendance.</Text>
      </View>
      <TouchableOpacity style={styles.button} onPress={handleCheckIn} disabled={isVerifying}>
        <Text style={styles.buttonText}>{isVerifying ? 'Processing...' : 'Mark Check-In'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#f5f5f5', justifyContent: 'center' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  card: { backgroundColor: '#fff', padding: 20, borderRadius: 15, marginBottom: 30, alignItems: 'center' },
  text: { textAlign: 'center', color: '#666' },
  button: { backgroundColor: '#28a745', padding: 15, borderRadius: 10, alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 18 },
});