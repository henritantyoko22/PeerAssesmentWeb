import { createRouter, createWebHistory } from 'vue-router';
import AssessView from '../views/AssessView.vue';
import PpkPeerView from '../views/PpkPeerView.vue';
import DashboardView from '../views/DashboardView.vue';
import PpkDashboardView from '../views/PpkDashboardView.vue';
import ManageGroupsView from '../views/ManageGroupsView.vue';

const routes = [
  // Tampilan Mahasiswa (Khusus Menilai, Tanpa Login)
  {
    path: '/',
    name: 'student-assess',
    component: AssessView,
    meta: { title: 'Presentasi Live (IoT)', layout: 'student' },
  },
  {
    path: '/ppk',
    name: 'student-ppk',
    component: PpkPeerView,
    meta: { title: 'Kontribusi Tim (PPK)', layout: 'student' },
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
