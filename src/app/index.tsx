import { StatusBar, StyleSheet, Text, View, TouchableOpacity } from "react-native";
import {
  SafeAreaView
} from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuthStore } from "../store/authStore";

export default function HomeScreen() {
  const router = useRouter();
  const user = useAuthStore((state) => state.user);

  if (user) {
    router.replace("/tabs");
  }

  return (
    <SafeAreaView style={{ flex: 1 }}>
      <View style={styles.container}>
        <StatusBar barStyle={"dark-content"} />
        <View style={styles.card}>
          <Text style={styles.title}>Employee Attendance</Text>
          <Text style={styles.subtitle}>Manage your check-ins and check-outs with face recognition</Text>
          
          <TouchableOpacity 
            style={styles.button} 
            onPress={() => router.push("/auth/login")}
          >
            <Text style={styles.buttonText}>Login</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.button, styles.buttonOutline]} 
            onPress={() => router.push("/auth/register")}
          >
            <Text style={[styles.buttonText, styles.buttonOutlineText]}>Register</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: '#f5f5f5',
  },
  card: {
    margin: 29,
    paddingTop: 20,
    backgroundColor: "white",
    borderRadius: 16,
    padding: 24,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 5,
    alignItems: 'center',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 10,
    textAlign: 'center',
    color: '#333',
  },
  subtitle: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 30,
  },
  button: {
    backgroundColor: '#007AFF',
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
    marginBottom: 12,
  },
  buttonOutline: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: '#007AFF',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  buttonOutlineText: {
    color: '#007AFF',
  },
});
