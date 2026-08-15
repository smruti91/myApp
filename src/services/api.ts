import axios, { type AxiosRequestConfig } from 'axios';
import { useAuthStore } from '../store/authStore';

const API_BASE_URL = 'http://192.168.29.127:8000';
//const API_BASE_URL = 'http://192.168.137.188:8000';
//const API_BASE_URL = 'http://172.18.37.143:8000';
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

// Auto-attach bearer token from zustand store on every request
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// ── Face image upload ────────────────────────────────────────────────────────
// Sends the captured JPEG as a base64 JSON body: { image, ...extraFields }.
//
// Why JSON and not multipart: React Native's FormData file part is backed by the
// native networking layer, which needs a URI it can actually open (file:// or
// content://). A `data:image/jpeg;base64,...` URI is silently dropped, so the
// server saw no file at all. Passing base64 through JSON is the reliable route
// and matches the server's `extractBase64FromRequest` JSON branch
// (express.json is configured with a 50 MB limit).
//
// The capture side already downscales to ~1280×960, so the body lands around
// 200–400 KB. The face service runs InsightFace on CPU, which can take a few
// seconds per request, hence the longer timeout.
const FACE_REQUEST_TIMEOUT_MS = 60_000;

export async function uploadFaceImage(
  endpoint: string,
  base64: string,
  extraFields: Record<string, string | number | boolean | null> = {},
  config: AxiosRequestConfig = {}
): Promise<any> {
  // Strip a data: prefix if one ever sneaks in — the server expects raw base64.
  const image = base64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

  return api.post(
    endpoint,
    { image, ...extraFields },
    {
      timeout: FACE_REQUEST_TIMEOUT_MS,
      ...config,
      headers: {
        'Content-Type': 'application/json',
        ...(config.headers ?? {}),
      },
    }
  );
}

/**
 * Submit a report with face auth in a single multipart request.
 *
 * The face image is sent as a plain text field (`image` = base64 string) so
 * multer puts it in req.body.image — the same fallback that uploadFaceImage
 * uses for other face endpoints. The report file is sent as a proper file part.
 *
 * @param faceBase64   Raw JPEG base64 captured by FaceCapture
 * @param fileUri      URI returned by expo-document-picker (file:// or content://)
 * @param fileName     Original filename shown in the submission record
 * @param mimeType     MIME type of the report file (e.g. 'application/pdf')
 * @param lat          GPS latitude at time of submission (optional)
 * @param lng          GPS longitude at time of submission (optional)
 */
export async function uploadReport(
  faceBase64: string,
  fileUri:    string,
  fileName:   string,
  mimeType:   string,
  lat?:       number,
  lng?:       number,
): Promise<any> {
  const image = faceBase64.replace(/^data:image\/[a-zA-Z0-9.+-]+;base64,/, '');

  const formData = new FormData();
  // Face image as text field — server's extractBase64FromField reads req.body.image.
  formData.append('image', image);
  // Report file as a file part — multer puts it in req.files.file[0].
  formData.append('file', { uri: fileUri, type: mimeType, name: fileName } as any);
  if (lat  !== undefined) formData.append('lat',  String(lat));
  if (lng  !== undefined) formData.append('lng',  String(lng));

  return api.post('/auth/reports/submit', formData, {
    timeout: FACE_REQUEST_TIMEOUT_MS,
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export default api;