<script setup>
import { ref, computed, onMounted, provide } from 'vue';
import { useRoute } from 'vue-router';
import {
  LayoutDashboard,
  ShieldCheck,
  Database,
  Sparkles,
  LogOut,
  Lock,
  GraduationCap,
  Users,
  ExternalLink,
  ArrowLeft,
  User,
  Layers,
  Radio,
} from 'lucide-vue-next';
import { api } from './lib/api';

const route = useRoute();
const dbStatus = ref({ loaded: false, neon: false });
const isAdmin = ref(false);
const adminUser = ref(null);
const checkingAdmin = ref(true);
const activeMode = ref('iot'); // 'iot' | 'ppk' | 'closed'
const updatingMode = ref(false);
const usernameInput = ref('');
const passwordInput = ref('');
const loginError = ref('');
const loginLoading = ref(false);

const isAdminLayout = computed(() => route.meta.layout === 'admin');

const adminNavItems = [
  { to: '/admin/dashboard', label: 'Dashboard IoT', icon: LayoutDashboard },
  { to: '/admin/ppk', label: 'Kontribusi PPK', icon: Layers },
  { to: '/admin/kelola', label: 'Kelas & Import JSON', icon: Users },
];

async function loadActiveMode() {
  try {
    const res = await api.getPublicMode();
    activeMode.value = res.active_mode || 'iot';
  } catch {
    // ignore
  }
}

async function switchStudentMode(mode) {
  if (updatingMode.value || activeMode.value === mode) return;
  updatingMode.value = true;
  try {
    const res = await api.updateAdminSettings({ active_mode: mode });
    activeMode.value = res.active_mode;
  } catch (err) {
    alert(err.message || 'Gagal mengganti mode aktif mahasiswa.');
  } finally {
    updatingMode.value = false;
  }
}

async function checkAdmin() {
  checkingAdmin.value = true;
  try {
    const res = await api.verifyAdmin();
    isAdmin.value = Boolean(res.authenticated);
    adminUser.value = res.user || null;
    if (res.authenticated) {
      dbStatus.value = { loaded: true, neon: Boolean(res.neon_configured) };
    }
  } catch {
    isAdmin.value = false;
    adminUser.value = null;
  } finally {
    checkingAdmin.value = false;
  }
}

async function handleLogin() {
  loginError.value = '';
  loginLoading.value = true;
  try {
    const res = await api.adminLogin(usernameInput.value.trim(), passwordInput.value);
    isAdmin.value = Boolean(res.authenticated);
    adminUser.value = res.user || null;
    passwordInput.value = '';
    await checkAdmin();
  } catch (err) {
    loginError.value = err.message || 'Username atau password salah.';
  } finally {
    loginLoading.value = false;
  }
}

async function handleLogout() {
  try {
    await api.adminLogout();
  } catch {
    // ignore
  }
  isAdmin.value = false;
  adminUser.value = null;
  dbStatus.value = { loaded: false, neon: false };
}

provide('adminAuth', {
  isAdmin,
  adminUser,
  logout: handleLogout,
  refreshAdmin: checkAdmin,
});

onMounted(async () => {
  await Promise.all([checkAdmin(), loadActiveMode()]);
});
</script>

<template>
  <!-- ========================================================= -->
  <!-- LAYOUT 1: TAMPILAN MAHASISWA (KHUSUS MENILAI, TANPA LOGIN) -->
  <!-- ========================================================= -->
  <div
    v-if="!isAdminLayout"
    class="min-h-screen flex flex-col bg-slate-50 text-slate-900"
  >
    <header class="sticky top-0 z-30 bg-white border-b border-slate-200">
      <div class="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <div
            class="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center"
          >
            <GraduationCap class="w-5 h-5" />
          </div>
          <div>
            <span class="font-extrabold text-base sm:text-lg tracking-tight text-slate-900">
              Peer Assessment Mahasiswa
            </span>
            <p class="text-[11px] text-slate-500 leading-none">
              Form Penilaian Mahasiswa
            </p>
          </div>
        </div>
      </div>
    </header>

    <main class="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <RouterView />
    </main>

    <footer class="border-t border-slate-200/70 bg-white/70 py-4 mt-8">
      <div class="max-w-4xl mx-auto px-4 sm:px-6 text-center text-xs text-slate-500">
        <span>PeerAssessment — Form Penilaian Presentasi Kelompok</span>
      </div>
    </footer>
  </div>

  <!-- ========================================================= -->
  <!-- LAYOUT 2: TAMPILAN DOSEN / ADMIN (DARK ADMIN PORTAL)      -->
  <!-- ========================================================= -->
  <div v-else class="min-h-screen flex flex-col bg-slate-100 text-slate-900">
    <!-- Jika belum login sebagai Dosen: Tampilkan Halaman Login Portal Dosen -->
    <div
      v-if="!isAdmin && !checkingAdmin"
      class="flex-1 flex flex-col items-center justify-center p-4 bg-slate-900"
    >
      <div class="w-full max-w-md bg-white rounded-3xl shadow-2xl p-7 sm:p-8 space-y-6">
        <div class="text-center space-y-2">
          <div class="w-14 h-14 rounded-2xl bg-slate-900 text-indigo-400 flex items-center justify-center mx-auto shadow-md">
            <ShieldCheck class="w-7 h-7" />
          </div>
          <h1 class="text-2xl font-extrabold text-slate-900 tracking-tight">
            Portal Dosen (Admin)
          </h1>
          <p class="text-sm text-slate-500">
            Masuk untuk melihat dashboard nilai tertinggi/terendah, filter per kelas, dan impor data mahasiswa (JSON).
          </p>
        </div>

        <form @submit.prevent="handleLogin" class="space-y-4">
          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Username
            </label>
            <div class="relative">
              <User class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                v-model="usernameInput"
                type="text"
                required
                autofocus
                autocomplete="username"
                placeholder="Masukkan username..."
                class="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Password
            </label>
            <div class="relative">
              <Lock class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                v-model="passwordInput"
                type="password"
                required
                autocomplete="current-password"
                placeholder="Masukkan password..."
                class="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div
            v-if="loginError"
            class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold"
          >
            {{ loginError }}
          </div>

          <button
            type="submit"
            :disabled="loginLoading"
            class="w-full py-3 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white font-bold text-sm transition cursor-pointer disabled:opacity-50"
          >
            {{ loginLoading ? 'Memverifikasi...' : 'Masuk ke Portal Dosen' }}
          </button>
        </form>

        <div class="pt-4 border-t border-slate-100 text-center">
          <RouterLink
            to="/"
            class="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 transition"
          >
            <ArrowLeft class="w-3.5 h-3.5" />
            <span>Kembali ke Form Penilaian Mahasiswa</span>
          </RouterLink>
        </div>
      </div>
    </div>

    <!-- Jika sudah login sebagai Dosen: Admin Shell -->
    <template v-else-if="isAdmin">
      <header class="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800 shadow-sm">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <!-- Brand Admin -->
          <RouterLink to="/admin/dashboard" class="flex items-center gap-2.5 shrink-0">
            <div class="w-9 h-9 rounded-xl bg-indigo-500 text-white flex items-center justify-center shadow-sm">
              <Sparkles class="w-5 h-5" />
            </div>
            <div class="hidden sm:block">
              <span class="font-extrabold text-base tracking-tight text-white">
                PeerScore <span class="text-indigo-400">Admin</span>
              </span>
              <p class="text-[11px] text-slate-400 leading-none">Portal Dosen</p>
            </div>
          </RouterLink>

          <!-- Admin Nav -->
          <nav class="flex items-center gap-1 bg-slate-800/90 p-1 rounded-xl">
            <RouterLink
              v-for="item in adminNavItems"
              :key="item.to"
              :to="item.to"
              class="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-all"
              :class="
                route.path === item.to
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-300 hover:text-white hover:bg-slate-700/60'
              "
            >
              <component :is="item.icon" class="w-4 h-4" />
              <span>{{ item.label }}</span>
            </RouterLink>
          </nav>

          <!-- Right Controls -->
          <div class="flex items-center gap-2 shrink-0">
            <div
              v-if="dbStatus.loaded"
              class="hidden lg:flex items-center gap-1.5 text-xs font-medium px-2.5 py-1.5 rounded-full border"
              :class="
                dbStatus.neon
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              "
            >
              <Database class="w-3.5 h-3.5" />
              <span>{{ dbStatus.neon ? 'Neon PostgreSQL' : 'Mode Demo' }}</span>
            </div>

            <RouterLink
              to="/"
              target="_blank"
              class="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
              title="Buka tampilan form penilaian mahasiswa di tab baru"
            >
              <ExternalLink class="w-3.5 h-3.5" />
              <span>Form Mahasiswa</span>
            </RouterLink>

            <span
              v-if="adminUser?.username"
              class="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold"
            >
              <User class="w-3.5 h-3.5 text-indigo-400" />
              <span>{{ adminUser.username }}</span>
            </span>

            <button
              @click="handleLogout"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-bold transition cursor-pointer"
            >
              <LogOut class="w-3.5 h-3.5" />
              <span class="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <!-- Bar Kontrol Mode Aktif Halaman Mahasiswa (Diatur oleh Admin) -->
      <div class="bg-white border-b border-slate-200">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div class="flex items-center gap-2 text-xs">
            <span class="w-2 h-2 rounded-full" :class="activeMode === 'closed' ? 'bg-rose-500' : 'bg-emerald-500 animate-pulse'" />
            <span class="font-bold text-slate-700">Tampilan Aktif Mahasiswa (<code class="font-mono text-[11px]">/</code>):</span>
            <span class="font-semibold text-slate-500 hidden sm:inline">
              {{
                activeMode === 'iot'
                  ? 'Presentasi Live (IoT)'
                  : activeMode === 'ppk'
                    ? 'Kontribusi Tim (PPK)'
                    : 'Ditutup / Nonaktif'
              }}
            </span>
          </div>

          <div class="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              :disabled="updatingMode"
              @click="switchStudentMode('iot')"
              class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50"
              :class="
                activeMode === 'iot'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              <Radio class="w-3.5 h-3.5" />
              <span>Aktifkan IoT</span>
            </button>
            <button
              type="button"
              :disabled="updatingMode"
              @click="switchStudentMode('ppk')"
              class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50"
              :class="
                activeMode === 'ppk'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
            >
              <Layers class="w-3.5 h-3.5" />
              <span>Aktifkan PPK</span>
            </button>
            <button
              type="button"
              :disabled="updatingMode"
              @click="switchStudentMode('closed')"
              class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-bold transition cursor-pointer disabled:opacity-50"
              :class="
                activeMode === 'closed'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-rose-600'
              "
            >
              <Lock class="w-3.5 h-3.5" />
              <span>Tutup</span>
            </button>
          </div>
        </div>
      </div>

      <main class="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <RouterView />
      </main>

      <footer class="border-t border-slate-200 bg-white py-4 mt-8">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>PeerAssessment Portal Dosen (Admin) — Vue.js 3 + Neon Console PostgreSQL</span>
          <RouterLink to="/" class="text-indigo-600 font-semibold hover:underline">
            Buka Halaman Penilaian Mahasiswa →
          </RouterLink>
        </div>
      </footer>
    </template>
  </div>
</template>
