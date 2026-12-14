const API_BASE = '/api';
const DEVICE_KEY_STORAGE = 'ps_device_key';

function getClientDeviceKey() {
  try {
    let key = localStorage.getItem(DEVICE_KEY_STORAGE);
    if (!key) {
      key =
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
      localStorage.setItem(DEVICE_KEY_STORAGE, key);
    }
    return key;
  } catch {
    return '';
  }
}

async function request(path, options = {}) {
  const deviceKey = getClientDeviceKey();
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(deviceKey ? { 'x-device-key': deviceKey } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Terjadi kesalahan (${res.status})`);
  }
  return data;
}

export const api = {
  getHealth: () => request('/health'),
  getPublicMode: () => request('/public/mode'),
  updateAdminSettings: (payload) =>
    request('/admin/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
  getActiveSession: () => request('/active-session'),

  // Auth & User Management Dosen (Admin — HttpOnly Cookie Session)
  adminLogin: (username, password) =>
    request('/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
  adminLogout: () => request('/admin/logout', { method: 'POST' }),
  verifyAdmin: () => request('/admin/verify'),
  getAdminUsers: () => request('/admin/users'),
  createAdminUser: (payload) =>
    request('/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
  updateAdminUser: (id, payload) =>
    request(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteAdminUser: (id) => request(`/admin/users/${id}`, { method: 'DELETE' }),

  // Dashboard & Filter per Kelas
  getDashboard: (classId = '') =>
    request(classId ? `/dashboard?class_id=${encodeURIComponent(classId)}` : '/dashboard'),

  // Kelas
  getClasses: () => request('/classes'),
  createClass: (payload) =>
    request('/classes', { method: 'POST', body: JSON.stringify(payload) }),
  deleteClass: (id) => request(`/classes/${id}`, { method: 'DELETE' }),

  // Import JSON Kelas + Kelompok + Mahasiswa
  importJson: (payload) =>
    request('/import/json', { method: 'POST', body: JSON.stringify(payload) }),

  // Mahasiswa
  getStudents: (classId = '') =>
    request(classId ? `/students?class_id=${encodeURIComponent(classId)}` : '/students'),
  assignStudentGroup: (studentId, groupId) =>
    request(`/students/${studentId}`, {
      method: 'PATCH',
      body: JSON.stringify({ group_id: groupId }),
    }),
  deleteStudent: (studentId) => request(`/students/${studentId}`, { method: 'DELETE' }),

  // Kelompok
  getGroups: (classId = '') =>
    request(classId ? `/groups?class_id=${encodeURIComponent(classId)}` : '/groups'),
  createGroup: (payload) =>
    request('/groups', { method: 'POST', body: JSON.stringify(payload) }),
  updateGroup: (id, payload) =>
    request(`/groups/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteGroup: (id) => request(`/groups/${id}`, { method: 'DELETE' }),

  // Penilaian Presentasi Kelompok
  getGroupAssessments: (id) => request(`/groups/${id}/assessments`),
  submitAssessment: (payload) =>
    request('/assessments', { method: 'POST', body: JSON.stringify(payload) }),
  deleteAssessment: (id) => request(`/assessments/${id}`, { method: 'DELETE' }),

  // Penilaian Kontribusi Teman Setim (Intra-Team)
  getGroupContributions: (id) => request(`/groups/${id}/contributions`),
  submitPeerContributions: (payload) =>
    request('/peer-contributions', { method: 'POST', body: JSON.stringify(payload) }),
  updatePeerContribution: (id, payload) =>
    request(`/peer-contributions/${id}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  adminUpsertPeerContribution: (payload) =>
    request('/admin/peer-contributions', { method: 'POST', body: JSON.stringify(payload) }),
  deletePeerContribution: (id) => request(`/peer-contributions/${id}`, { method: 'DELETE' }),

  // Mata Kuliah Pengembangan Platform Khusus (PPK — Tanpa Live Presentation)
  getPpkSession: (classId = '') =>
    request(classId ? `/ppk/session?class_id=${encodeURIComponent(classId)}` : '/ppk/session'),
  getPpkDashboard: (classId = '') =>
    request(classId ? `/ppk/dashboard?class_id=${encodeURIComponent(classId)}` : '/ppk/dashboard'),
};
