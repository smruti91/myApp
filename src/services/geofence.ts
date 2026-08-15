import * as Location from 'expo-location';
import { useAuthStore } from '../store/authStore';
import { resolveFence } from './geofenceMath';

export type { Fence, GeoSite } from './geofenceMath';
export { resolveFence, haversineDistance, FALLBACK_RADIUS_M } from './geofenceMath';

/**
 * One-shot geofence check against the signed-in employee's own sites.
 *
 * There is no hardcoded office here: the coordinates and radius come from the
 * `sites` table, delivered at sign-in and refreshed via /auth/my-sites. The
 * store is read inside the function rather than taken as an argument so callers
 * need no wiring of their own.
 *
 * `distance` is to the fence that decided the outcome — the one the employee is
 * inside, or the nearest one they are not.
 */
export async function checkGeofence() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') {
    throw new Error('Location permission not granted');
  }

  const sites = useAuthStore.getState().locations;
  if (sites.length === 0) {
    throw new Error('No work site assigned to this account');
  }

  const location = await Location.getCurrentPositionAsync({
    accuracy: Location.Accuracy.High,
  });

  const { inside, closest } = resolveFence(
    sites,
    location.coords.latitude,
    location.coords.longitude
  );

  return {
    isInRange: Boolean(inside),
    distance: (inside ?? closest)?.distance ?? Infinity,
    site: inside ?? closest,
    location: location.coords,
  };
}
