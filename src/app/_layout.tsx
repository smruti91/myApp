import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { useAuthStore } from '../store/authStore';

export default function RootLayout() {
  const token = useAuthStore((state) => state.token);
  const segments = useSegments();
  const router = useRouter();
  console.log('lToken',token);
  useEffect(() => {
    // Determine which routing group the user is currently looking at
    const inAppGroup = segments[0] === '(app)';
    const inAuthGroup = segments[0] === '(auth)';

    if (!token) {
      // 1. If NO token exists, and they try to sneak into protected areas, throw them back to Welcome
      if (inAppGroup) {
        router.replace('/');
      }
    } else {
      // 2. If a token DOES exist, block them from landing on index, login, or register screens
      if (!inAppGroup) {
        router.replace('/(app)/(tabs)/home');
      }
    }
  }, [token, segments]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      {/* Absolute Landing Root */}
      <Stack.Screen name="index" options={{ headerShown: false }} />
      {/* Public Group */}
      <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      {/* Protected Layout containing your Drawer + Tabs */}
      <Stack.Screen name="(app)" options={{ headerShown: false }} />
    </Stack>
  );
}