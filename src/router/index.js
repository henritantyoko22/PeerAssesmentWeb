import { createRouter, createWebHistory } from 'vue-router';
import StudentPortalView from '../views/StudentPortalView.vue';
import DashboardView from '../views/DashboardView.vue';
import PpkDashboardView from '../views/PpkDashboardView.vue';
import ManageGroupsView from '../views/ManageGroupsView.vue';

const routes = [
  // Tampilan Mahasiswa Tunggal (Otomatis mengikuti mode aktif dari Admin: IoT / PPK / Tutup)
  {
    path: '/',
    name: 'student-portal',
    component: StudentPortalView,
    meta: { title: 'Peer Assessment Mahasiswa', layout: 'student' },
  },
  {
    path: '/ppk',
    redirect: '/',
  },
  {
    path: '/nilai',
    redirect: '/',
  },

  // Tampilan Dosen (Admin Portal)
  {
    path: '/admin',
    redirect: '/admin/dashboard',
  },
  {
    path: '/admin/dashboard',
    name: 'admin-dashboard',
    component: DashboardView,
    meta: { title: 'Dashboard IoT — Portal Dosen', layout: 'admin' },
  },
  {
    path: '/admin/ppk',
    name: 'admin-ppk',
    component: PpkDashboardView,
    meta: { title: 'Kontribusi PPK — Portal Dosen', layout: 'admin' },
  },
  {
    path: '/admin/kelola',
    name: 'admin-manage',
    component: ManageGroupsView,
    meta: { title: 'Kelola Kelas & JSON — Portal Dosen', layout: 'admin' },
  },
  {
    path: '/kelola',
    redirect: '/admin/kelola',
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

export default router;
