import { createRouter, createWebHistory } from 'vue-router';
import AssessView from '../views/AssessView.vue';
import DashboardView from '../views/DashboardView.vue';
import ManageGroupsView from '../views/ManageGroupsView.vue';

const routes = [
  // Tampilan Mahasiswa (Khusus Menilai, Tanpa Login)
  {
    path: '/',
    name: 'student-assess',
    component: AssessView,
    meta: { title: 'Form Penilaian Mahasiswa', layout: 'student' },
  },
  {
    path: '/nilai',
    redirect: (to) => ({ path: '/', query: to.query }),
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
    meta: { title: 'Dashboard Nilai — Portal Dosen', layout: 'admin' },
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
