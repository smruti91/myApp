import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useAuthStore } from '../../store/authStore';
import FaceCapture from '../../components/FaceCapture';

export default function HomeScreen() {
  const { user, updateFaceRegistration } = useAuthStore();
  const [showCamera, setShowCamera] = useState(false);

  if (showCamera) {
    return <FaceCapture onCaptureSuccess={() => {
      updateFaceRegistration(true);
      setShowCamera(false);
    }} />;
  }

  return (
    <View style={styles.container}>
      <Text style={styles.welcome}>Welcome, {user?.firstName || 'Employee'}!</Text>
      
      {!user?.hasRegisteredFace ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Face Not Registered</Text>
          <Text style={styles.cardText}>Please register your face to use the attendance system.</Text>
          <TouchableOpacity style={styles.button} onPress={() => setShowCamera(true)}>
            <Text style={styles.buttonText}>Register Face Now</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Ready for Work</Text>
          <Text style={styles.cardText}>Your face is registered. You can now check in/out.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#f5f5f5', justifyContent: 'center' },
  welcome: { fontSize: 24, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  card: { backgroundColor: '#fff', padding: 20, borderRadius: 15, shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10, elevation: 5, alignItems: 'center' },
  cardTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 10 },
  cardText: { textAlign: 'center', color: '#666', marginBottom: 20 },
  button: { backgroundColor: '#007AFF', padding: 15, borderRadius: 10, width: '100%', alignItems: 'center' },
  buttonText: { color: '#fff', fontWeight: '600' },
});