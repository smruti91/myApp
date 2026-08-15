import React from 'react';
import { View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Drawer } from 'expo-router/drawer';
import { DrawerContentScrollView, DrawerItemList, DrawerItem } from '@react-navigation/drawer';
import { Ionicons } from '@expo/vector-icons';
import { useAuthStore } from '../../store/authStore';

function CustomDrawerContent(props: any) {
  const clearAuth = useAuthStore((state) => state.clearAuth);

  return (
    <DrawerContentScrollView {...props} contentContainerStyle={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <DrawerItemList {...props} />
      </View>

      <View style={{ borderTopWidth: 1, borderTopColor: '#e0e0e0', paddingBottom: 20 }}>
        <DrawerItem
          label="Log Out"
          labelStyle={{ color: '#FF3B30', fontWeight: '600' }}
          icon={({ color, size }) => <Ionicons name="log-out-outline" size={size} color="#FF3B30" />}
          onPress={() => clearAuth()} // Clearing auth automatically fires the redirect in step 2
        />
      </View>
    </DrawerContentScrollView>
  );
}

export default function AppDrawerLayout() {
  // Select primitive booleans, not an array — array selectors return a new
  // reference when roles is null, which makes useSyncExternalStore think the
  // snapshot changed every render and triggers an infinite update loop.
  const isSupervisor      = useAuthStore((state) => state.user?.roles?.includes('supervisor') ?? false);
  const isReportCollector = useAuthStore((state) => state.user?.roles?.includes('report_collector') ?? false);
  console.log('AppDrawerLayout: isSupervisor', isSupervisor, 'isReportCollector', isReportCollector);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Drawer
        drawerContent={(props) => <CustomDrawerContent {...props} />}
        screenOptions={{
          drawerActiveTintColor: '#007AFF',
          headerShown: false,
        }}
      >
        <Drawer.Screen
          name="(tabs)"
          options={{
            drawerLabel: 'Home',
            title: 'Dashboard',
            drawerIcon: ({ color, size }) => <Ionicons name="home-outline" size={size} color={color} />,
          }}
        />
        <Drawer.Screen
          name="profile"
          options={{
            drawerLabel: 'My Profile',
            title: 'Profile',
            drawerIcon: ({ color, size }) => <Ionicons name="person-outline" size={size} color={color} />,
          }}
        />

        {/* Supervisor only — register another employee's face */}
        <Drawer.Screen
          name="register-employee"
          options={{
            drawerLabel: 'Register Employee Face',
            title: 'Register Employee',
            drawerIcon: ({ color, size }) => <Ionicons name="camera-outline" size={size} color={color} />,
            drawerItemStyle: isSupervisor ? undefined : { display: 'none' },
          }}
        />

        {/* Report collector only — submit daily report with face auth + GPS */}
        <Drawer.Screen
          name="upload-report"
          options={{
            drawerLabel: 'Upload Report',
            title: 'Upload Report',
            drawerIcon: ({ color, size }) => <Ionicons name="document-attach-outline" size={size} color={color} />,
            drawerItemStyle: isReportCollector ? undefined : { display: 'none' },
          }}
        />
      </Drawer>
    </GestureHandlerRootView>
  );
}