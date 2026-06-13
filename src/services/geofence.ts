import * as Location from 'expo-location';

const OFFICE_COORDINATES = {
  latitude: 12.9716, // Example: Bangalore
  longitude: 77.5946,
};
const ALLOWED_RADIUS_METERS = 200;

export async function checkGeofence() {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      throw new Error('Location permission not granted');
    }

    const location = await Location.getCurrentPositionAsync({});
    const distance = calculateDistance(
      location.coords.latitude,
      location.coords.longitude,
      OFFICE_COORDINATES.latitude,
      OFFICE_COORDINATES.longitude
    );

    return {
      isInRange: distance <= ALLOWED_RADIUS_METERS,
      distance,
      location: location.coords,
    };
  } catch (error) {
    console.error('Geofence error:', error);
    throw error;
  }
}

function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371e3; // Earth radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}