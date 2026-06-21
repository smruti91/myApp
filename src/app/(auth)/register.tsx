import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import api from '../../services/api';

export default function RegisterScreen() {
  const [form, setForm] = useState({ firstName: '', lastName: '', phone: '', password: '' });
  const router = useRouter();

  const handleRegister = async () => {
    try {
        //console.log('Registering with form data:', form);
     const res= await api.post('/auth/sign-up', form);
     console.log('Registration response:', res);
      Alert.alert('Success', 'Account created! Please login.');
      router.replace('/auth/login');
    } catch (error: any) {
        console.error('Registration error:', error);
      Alert.alert('Registration Failed', error.response?.data?.message || 'Something went wrong');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Create Account</Text>
      <TextInput 
        style={styles.input} 
        placeholder="First Name" 
        onChangeText={(t) => setForm({...form, firstName: t})} 
      />
      <TextInput 
        style={styles.input} 
        placeholder="Last Name" 
        onChangeText={(t) => setForm({...form, lastName: t})} 
      />
      <TextInput 
        style={styles.input} 
        placeholder="Phone Number" 
        onChangeText={(t) => setForm({...form, phone: t})} 
        keyboardType="phone-pad"
      />
      <TextInput 
        style={styles.input} 
        placeholder="Password" 
        onChangeText={(t) => setForm({...form, password: t})} 
        secureTextEntry 
      />
      <TouchableOpacity style={styles.button} onPress={handleRegister}>
        <Text style={styles.buttonText}>Register</Text>
      </TouchableOpacity>
      <TouchableOpacity onPress={() => router.replace('/auth/login')}>
        <Text style={styles.link}>Already have an account? Login</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, justifyContent: 'center', padding: 20, backgroundColor: '#f5f5f5' },
  title: { fontSize: 28, fontWeight: 'bold', marginBottom: 30, textAlign: 'center', color: '#333' },
  input: { backgroundColor: '#fff', padding: 15, borderRadius: 10, marginBottom: 15, borderWidth: 1, borderColor: '#ddd' },
  button: { backgroundColor: '#007AFF', padding: 15, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  buttonText: { color: '#fff', fontSize: 18, fontWeight: '600' },
  link: { textAlign: 'center', marginTop: 20, color: '#007AFF' },
});