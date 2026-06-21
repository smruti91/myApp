import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import api from '../../../services/api';
import { useAuthStore } from '../../../store/authStore';

export default function HistoryScreen() {
  const { token } = useAuthStore();
  const [history, setHistory] = useState([]);

  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const response = await api.get('/auth/attendance-history', {
          headers: { Authorization: `Bearer ${token}` }
        });
        setHistory(response.data.logs);
      } catch (e) {
        console.error('Failed to fetch history');
      }
    };
    fetchHistory();
  }, []);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Attendance History</Text>
      {/* <FlatList 
        data={history}
        keyExtractor={(item) => item.id }
        renderItem={({ item }) => (
          <View style={styles.item}>
            <Text style={styles.date}>{item.date}</Text>
            <Text style={styles.status}>{item.status}</Text>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No records found</Text>}
      /> */}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#f5f5f5' },
  title: { fontSize: 24, fontWeight: 'bold', marginBottom: 20, textAlign: 'center' },
  item: { backgroundColor: '#fff', padding: 15, borderRadius: 10, marginBottom: 10, flexDirection: 'row', justifyContent: 'space-between' },
  date: { fontWeight: '500' },
  status: { color: '#007AFF' },
  empty: { textAlign: 'center', marginTop: 20, color: '#999' },
});