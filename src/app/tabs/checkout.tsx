import React from 'react';
import { View, Text, StyleSheet } from 'react-native';

export default function CheckOutScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Check Out</Text>
      <Text style={styles.text}>Similar to Check-In, this will verify your location and face before marking your exit.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#f5f5f5', justifyContent: 'center', alignItems: 'center' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 20 },
  text: { textAlign: 'center', color: '#666' },
});