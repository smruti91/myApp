import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

export default function TabsLayout() {
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: '#007AFF', headerShown: false }}>
      <Tabs.Screen 
        name="home" 
        options={{ 
          title: 'Home', 
          tabBarIcon: ({ color }) => <Ionicons name="home" size={24} color={color} /> 
        }} 
      />
      <Tabs.Screen 
        name="checkin" 
        options={{ 
          title: 'Check In', 
          tabBarIcon: ({ color }) => <Ionicons name="log-in" size={24} color={color} /> 
        }} 
      />
      <Tabs.Screen 
        name="checkout" 
        options={{ 
          title: 'Check Out', 
          tabBarIcon: ({ color }) => <Ionicons name="log-out" size={24} color={color} /> 
        }} 
      />
      <Tabs.Screen 
        name="history" 
        options={{ 
          title: 'History', 
          tabBarIcon: ({ color }) => <Ionicons name="time" size={24} color={color} /> 
        }} 
      />
    </Tabs>
  );
}