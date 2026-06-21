import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import AsyncStorage from '@react-native-async-storage/async-storage';

interface User {
  id: string;
  phone: string;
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

interface ClientLocation {
  id: string;
  locationName: string;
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