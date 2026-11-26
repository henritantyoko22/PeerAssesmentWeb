const API_BASE = '/api';
const ADMIN_TOKEN_KEY = 'peerscore_admin_token';

export function getAdminToken() {
  return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
}

export function setAdminToken(token) {
  localStorage.setItem(ADMIN_TOKEN_KEY, token);
}

export function clearAdminToken() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
}

async function request(path, options = {}) {
  const token = getAdminToken();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'x-admin-token': token } : {}),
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
  getActiveSession: () => request('/active-session'),

  // Auth & User Management Dosen (Admin)
  adminLogin: (username, password) =>
    request('/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    }),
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

  // Penilaian
  getGroupAssessments: (id) => request(`/groups/${id}/assessments`),
  submitAssessment: (payload) =>
    request('/assessments', { method: 'POST', body: JSON.stringify(payload) }),
  deleteAssessment: (id) => request(`/assessments/${id}`, { method: 'DELETE' }),
};
