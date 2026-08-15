import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface User {
  id: string;
  phone: string;
  // Multi-role array returned by the server on sign-in. Possible values:
  //   'employee'         — standard check-in/out access (everyone has this)
  //   'supervisor'       — can register other employees' faces
  //   'report_collector' — can submit reports with face auth + GPS
  roles: string[];
}

interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  department?: string | null;
  designation?: string | null;

  hasRegisteredFace: boolean;
  faceRegisteredAt?: string | null;
}

// One assignable work site with its own geofence. `latitude`, `longitude` and
// `allowedRadiusMeters` arrive as strings: they are Postgres `numeric` columns,
// and node-postgres hands numerics back as strings so no precision is lost on
// the way through JavaScript's float. Parse at the point of use.
interface ClientLocation {
  id: string;
  locationName: string;
  // The site's own name and its parent client location — additive, so an older
  // build that only reads `locationName` still works.
  siteName?: string;
  parentLocationName?: string;
  latitude: string;
  longitude: string;
  allowedRadiusMeters: string;
}

interface AuthState {
  token: string | null;

  user: User | null;

  employee: Employee | null;

  locations: ClientLocation[];

  setAuth: (payload: {
    token: string;
    user: User;
    employee: Employee;
    locations: ClientLocation[];
  }) => void;

  clearAuth: () => void;

  // Replaces the persisted geofences with what the server currently has. The
  // sites an employee is posted to, and the radius around each, change from the
  // admin panel while a session is open.
  setLocations: (locations: ClientLocation[]) => void;

  updateFaceRegistration: (
    status: boolean
  ) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,

      user: null,

      employee: null,

      locations: [],

      setAuth: ({
        token,
        user,
        employee,
        locations,
      }) =>
        set({
          token,
          user,
          employee,
          locations,
        }),

      clearAuth: () =>
        set({
          token: null,
          user: null,
          employee: null,
          locations: [],
        }),

      setLocations: (locations) => set({ locations }),

      updateFaceRegistration: (status) =>
        set((state) => ({
          employee: state.employee
            ? {
                ...state.employee,
                hasRegisteredFace: status,
                faceRegisteredAt:
                  new Date().toISOString(),
              }
            : null,
        })),
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(
        () => AsyncStorage
      ),
    }
  )
);