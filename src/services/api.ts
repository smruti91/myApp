import axios from 'axios';

//const API_BASE_URL = 'http://localhost:8000'; // Change to your machine IP for physical device testing
const API_BASE_URL = 'http://192.168.137.104:8000'; // Based on your Metro logs, your IP seems to be 192.168.29.127
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  // We will inject the token from zustand store here
  return config;
});

export default api;