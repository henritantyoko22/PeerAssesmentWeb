<script setup>
import { ref, computed, inject, onMounted, watch } from 'vue';
import {
  Trophy,
  TrendingDown,
  BarChart3,
  Users,
  Radio,
  Download,
  RefreshCw,
  Eye,
  X,
  Trash2,
  ArrowRight,
  MessageSquare,
  Filter,
  Copy,
  Check,
} from 'lucide-vue-next';
import { api } from '../lib/api';

const adminAuth = inject('adminAuth');

const loading = ref(true);
const error = ref('');
const classes = ref([]);
const selectedClassId = ref('');
const copiedLink = ref(false);

const summary = ref({
  total_groups: 0,
  total_students: 0,
  scored_groups: 0,
  total_assessments: 0,
  overall_average: null,
  highest_group: null,
  lowest_group: null,
  presenting_group: null,
  presenting_groups: [],
});
const groups = ref([]);

// Detail modal state
const selectedGroup = ref(null);
const detailTab = ref('presentation'); // 'presentation' | 'contributions'
const detailLoading = ref(false);
const detailAssessments = ref([]);
const detailContributions = ref({
  total_assessors: 0,
  total_members: 0,
  members: [],
});

const selectedClassObj = computed(() =>
  classes.value.find((c) => String(c.id) === String(selectedClassId.value))
);

async function loadDashboard() {
  loading.value = true;
  error.value = '';
  try {
    const data = await api.getDashboard(selectedClassId.value);
    classes.value = data.classes || [];
    summary.value = data.summary;
    groups.value = data.groups;
  } catch (err) {
    error.value = err.message || 'Gagal memuat data dashboard.';
  } finally {
    loading.value = false;
  }
}

watch(selectedClassId, () => {
  loadDashboard();
});

async function openGroupDetail(group) {
  selectedGroup.value = group;
  detailTab.value = 'presentation';
  detailLoading.value = true;
  detailAssessments.value = [];
  detailContributions.value = { total_assessors: 0, total_members: 0, members: [] };
  try {
    const [res, contribRes] = await Promise.all([
      api.getGroupAssessments(group.id),
      api.getGroupContributions(group.id),
    ]);
    detailAssessments.value = res.assessments || [];
    detailContributions.value = contribRes || {
      total_assessors: 0,
      total_members: 0,
      members: [],
    };
  } catch (err) {
    error.value = err.message;
  } finally {
    detailLoading.value = false;
  }
}

function closeDetail() {
  selectedGroup.value = null;
  detailAssessments.value = [];
  detailContributions.value = { total_assessors: 0, total_members: 0, members: [] };
}

async function handleDeleteContribution(contribId) {
  if (!confirm('Hapus penilaian kontribusi ini?')) return;
  try {
    await api.deletePeerContribution(contribId);
    if (selectedGroup.value) {
      const contribRes = await api.getGroupContributions(selectedGroup.value.id);
      detailContributions.value = contribRes;
    }
  } catch (err) {
    alert(err.message);
  }
}

async function handleDeleteAssessment(assessmentId) {
  if (!adminAuth.isAdmin.value) {
    adminAuth.openLogin();
    return;
  }
  if (!confirm('Hapus penilaian individu ini?')) return;
  try {
    await api.deleteAssessment(assessmentId);
    detailAssessments.value = detailAssessments.value.filter((a) => a.id !== assessmentId);
    await loadDashboard();
    if (selectedGroup.value) {
      const updated = groups.value.find((g) => g.id === selectedGroup.value.id);
      if (updated) selectedGroup.value = updated;
    }
  } catch (err) {
    alert(err.message);
  }
}

function copyClassFormLink() {
  if (!selectedClassId.value) return;
  const url = `${window.location.origin}/?class_id=${selectedClassId.value}`;
  navigator.clipboard.writeText(url);
  copiedLink.value = true;
  setTimeout(() => {
    copiedLink.value = false;
  }, 2000);
}

function statusBadge(status) {
  if (status === 'presenting') {
    return { text: 'Sedang Maju', cls: 'bg-indigo-100 text-indigo-700 border-indigo-200' };
  }
  if (status === 'done') {
    return { text: 'Selesai', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  return { text: 'Menunggu', cls: 'bg-slate-100 text-slate-600 border-slate-200' };
}

function scoreColor(score) {
  if (score === null || score === undefined) return 'bg-slate-200';
  if (score >= 85) return 'bg-emerald-500';
  if (score >= 75) return 'bg-indigo-500';
  if (score >= 65) return 'bg-amber-500';
  return 'bg-rose-500';
}

function formatScore(val) {
  if (val === null || val === undefined) return '-';
  return Number(val).toFixed(2);
}

function exportCSV() {
  const headers = [
    'Peringkat',
    'Kelas',
    'Kelompok',
    'Topik',
    'Anggota',
    'Status',
    'Jumlah Penilai',
    'Rata-rata Materi (35%)',
    'Rata-rata Penyampaian (35%)',
    'Rata-rata Visual (30%)',
    'Nilai Akhir',
  ];

  const rows = groups.value.map((g, idx) => [
    g.avg_total !== null ? idx + 1 : '-',
    `"${(g.class_name || '').replaceAll('"', '""')}"`,
    `"${(g.name || '').replaceAll('"', '""')}"`,
    `"${(g.topic || '').replaceAll('"', '""')}"`,
    `"${(g.members || '').replaceAll('"', '""')}"`,
    g.status,
    g.assessment_count,
    g.avg_materi ?? '',
    g.avg_penyampaian ?? '',
    g.avg_visual ?? '',
    g.avg_total ?? '',
  ]);

  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const suffix = selectedClassObj.value
    ? selectedClassObj.value.name.toLowerCase().replace(/\s+/g, '-')
    : 'semua-kelas';
  a.href = url;
  a.download = `rekap-peer-assessment-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

onMounted(loadDashboard);
</script>

<template>
  <div class="space-y-6">
    <!-- Header & Filter per Kelas -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Dashboard Peer Assessment
        </h1>
        <p class="text-sm text-slate-500 mt-1">
          Pantau kelompok nilai tertinggi & terendah secara real-time — dapat difilter per kelas.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          @click="loadDashboard"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
        >
          <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': loading }" />
          <span class="hidden sm:inline">Muat Ulang</span>
        </button>

        <button
          @click="exportCSV"
          :disabled="groups.length === 0"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50 transition cursor-pointer"
        >
          <Download class="w-4 h-4" />
          <span>Export CSV</span>
        </button>
      </div>
    </div>

    <!-- Filter Kelas Berupa Button Pills -->
    <div v-if="classes.length > 0" class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        @click="selectedClassId = ''"
        class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer"
        :class="
          selectedClassId === ''
            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-slate-50'
        "
      >
        Semua Kelas ({{ classes.length }})
      </button>
      <button
        v-for="c in classes"
        :key="c.id"
        type="button"
        @click="selectedClassId = String(selectedClassId) === String(c.id) ? '' : c.id"
        class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer"
        :class="
          String(selectedClassId) === String(c.id)
            ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
            : 'bg-white text-slate-700 border-slate-200 hover:border-indigo-300 hover:bg-slate-50'
        "
      >
        {{ c.name }}
        <span
          class="ml-1 text-[11px] font-semibold"
          :class="String(selectedClassId) === String(c.id) ? 'text-indigo-200' : 'text-slate-400'"
        >
          ({{ c.group_count }})
        </span>
      </button>
    </div>

    <!-- Error Alert -->
    <div
      v-if="error"
      class="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium"
    >
      {{ error }}
    </div>

    <!-- Banner Kelompok Sedang Maju -->
    <div
      v-for="pg in summary.presenting_groups"
      :key="pg.id"
      class="relative overflow-hidden rounded-2xl bg-slate-900 text-white p-5 sm:p-6 shadow-sm"
    >
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div class="space-y-1">
          <div class="flex items-center flex-wrap gap-2">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800 text-emerald-300 text-xs font-bold uppercase tracking-wider">
              <Radio class="w-3.5 h-3.5 animate-pulse text-emerald-400" />
              Sedang Presentasi
            </span>
            <span class="px-2.5 py-1 rounded-full bg-slate-800 text-slate-200 text-xs font-bold">
              Kelas {{ pg.class_name }}
            </span>
          </div>
          <h2 class="text-xl sm:text-2xl font-extrabold">
            {{ pg.name }}
          </h2>
          <p class="text-sm text-slate-300">
            Anggota: {{ pg.members || 'Belum diisi' }} ·
            <strong>{{ pg.assessment_count }}</strong> teman sudah memberi nilai
          </p>
        </div>
        <RouterLink
          :to="{ path: '/', query: { class_id: pg.class_id, group: pg.id } }"
          target="_blank"
          class="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white text-slate-900 font-bold text-sm hover:bg-slate-100 transition shrink-0"
        >
          <span>Buka Form Penilaian</span>
          <ArrowRight class="w-4 h-4" />
        </RouterLink>
      </div>
    </div>

    <!-- Highlight Cards: Nilai Tertinggi & Nilai Terendah + Statistik -->
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <!-- NILAI TERTINGGI -->
      <div
        class="rounded-2xl bg-emerald-600 text-white p-5 shadow-xs flex flex-col justify-between"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-emerald-100">
            Nilai Tertinggi {{ selectedClassObj ? `(${selectedClassObj.name})` : '' }}
          </span>
          <div class="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
            <Trophy class="w-5 h-5 text-amber-200" />
          </div>
        </div>
        <div v-if="summary.highest_group" class="mt-4 space-y-1.5">
          <div class="font-extrabold text-lg leading-snug break-words">
            {{ summary.highest_group.name }}
          </div>
          <div v-if="!selectedClassId" class="text-xs font-semibold text-emerald-100">
            Kelas {{ summary.highest_group.class_name }}
          </div>
          <div class="text-3xl font-extrabold tracking-tight pt-1">
            {{ formatScore(summary.highest_group.avg_total) }}
          </div>
          <div class="text-xs text-emerald-100/90">
            Dari {{ summary.highest_group.assessment_count }} penilai individu
          </div>
        </div>
        <div v-else class="mt-4 text-sm text-emerald-100">
          Belum ada kelompok yang dinilai.
        </div>
      </div>

      <!-- NILAI TERENDAH -->
      <div
        class="rounded-2xl bg-rose-600 text-white p-5 shadow-xs flex flex-col justify-between"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-rose-100">
            Nilai Terendah {{ selectedClassObj ? `(${selectedClassObj.name})` : '' }}
          </span>
          <div class="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
            <TrendingDown class="w-5 h-5 text-white" />
          </div>
        </div>
        <div v-if="summary.lowest_group" class="mt-4 space-y-1.5">
          <div class="font-extrabold text-lg leading-snug break-words">
            {{ summary.lowest_group.name }}
          </div>
          <div v-if="!selectedClassId" class="text-xs font-semibold text-rose-100">
            Kelas {{ summary.lowest_group.class_name }}
          </div>
          <div class="text-3xl font-extrabold tracking-tight pt-1">
            {{ formatScore(summary.lowest_group.avg_total) }}
          </div>
          <div class="text-xs text-rose-100/90">
            Dari {{ summary.lowest_group.assessment_count }} penilai individu
          </div>
        </div>
        <div v-else class="mt-4 text-sm text-rose-100">
          Belum ada kelompok yang dinilai.
        </div>
      </div>

      <!-- RATA-RATA KELAS -->
      <div class="rounded-2xl bg-blue-600 text-white p-5 shadow-xs flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-blue-100">
            Rata-Rata {{ selectedClassObj ? selectedClassObj.name : 'Semua Kelas' }}
          </span>
          <div class="w-9 h-9 rounded-xl bg-white/20 text-white flex items-center justify-center">
            <BarChart3 class="w-5 h-5" />
          </div>
        </div>
        <div class="mt-4">
          <div class="text-3xl font-extrabold tracking-tight text-white">
            {{ formatScore(summary.overall_average) }}
          </div>
          <p class="text-xs text-blue-100 mt-1">
            {{ summary.scored_groups }} dari {{ summary.total_groups }} kelompok telah dinilai
          </p>
        </div>
      </div>

      <!-- TOTAL PENILAIAN MASUK -->
      <div class="rounded-2xl bg-slate-900 text-white p-5 shadow-xs flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-slate-300">
            Total Penilaian & Mahasiswa
          </span>
          <div class="w-9 h-9 rounded-xl bg-white/15 text-white flex items-center justify-center">
            <Users class="w-5 h-5" />
          </div>
        </div>
        <div class="mt-4">
          <div class="text-3xl font-extrabold tracking-tight text-white">
            {{ summary.total_assessments }}
          </div>
          <p class="text-xs text-slate-300 mt-1">
            Penilaian masuk · {{ summary.total_students }} mahasiswa terdaftar
          </p>
        </div>
      </div>
    </div>

    <!-- Grafik Perbandingan Nilai Kelompok -->
    <div class="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-xs">
      <div class="flex items-center justify-between mb-5">
        <div>
          <h2 class="text-lg font-bold text-slate-900">
            Grafik Perbandingan Nilai Kelompok
            <span v-if="selectedClassObj" class="text-indigo-600">— Kelas {{ selectedClassObj.name }}</span>
          </h2>
          <p class="text-xs text-slate-500">
            Diurutkan dari nilai rata-rata tertinggi hingga terendah (skala 0–100)
          </p>
        </div>
      </div>

      <div v-if="loading" class="py-10 text-center text-sm text-slate-400">
        Memuat data peringkat...
      </div>
      <div v-else-if="groups.length === 0" class="py-10 text-center text-sm text-slate-500">
        Belum ada kelompok pada filter ini. Dosen dapat mengimpor data kelas & kelompok melalui
        <RouterLink to="/admin/kelola" class="text-indigo-600 font-semibold underline">Kelas & Import JSON</RouterLink>.
      </div>
      <div v-else class="space-y-4">
        <div
          v-for="(g, index) in groups"
          :key="g.id"
          class="group cursor-pointer p-3 -mx-3 rounded-xl hover:bg-slate-50/90 transition"
          @click="openGroupDetail(g)"
        >
          <div class="flex items-start justify-between text-sm mb-1.5 gap-3">
            <div class="space-y-1 min-w-0">
              <div class="flex items-center flex-wrap gap-2">
                <span
                  class="w-6 h-6 rounded-lg text-xs font-bold flex items-center justify-center shrink-0"
                  :class="
                    g.avg_total !== null && index === 0
                      ? 'bg-emerald-100 text-emerald-700'
                      : summary.lowest_group && g.id === summary.lowest_group.id && summary.scored_groups > 1
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-slate-100 text-slate-600'
                  "
                >
                  {{ g.avg_total !== null ? index + 1 : '-' }}
                </span>
                <span
                  v-if="!selectedClassId"
                  class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-bold shrink-0"
                >
                  {{ g.class_name }}
                </span>
                <span class="font-extrabold text-slate-900 group-hover:text-indigo-600 transition">
                  {{ g.name }}
                </span>
                <span
                  v-if="summary.highest_group && g.id === summary.highest_group.id"
                  class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[11px] font-bold shrink-0"
                >
                  Tertinggi
                </span>
                <span
                  v-else-if="
                    summary.lowest_group &&
                    g.id === summary.lowest_group.id &&
                    summary.scored_groups > 1
                  "
                  class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[11px] font-bold shrink-0"
                >
                  Terendah
                </span>
              </div>
              <div class="pl-8 space-y-0.5">
                <p v-if="g.topic" class="text-xs font-medium text-slate-700 line-clamp-1">
                  Tema: {{ g.topic }}
                </p>
                <p v-if="g.members" class="text-[11px] text-slate-500">
                  Anggota: {{ g.members }}
                </p>
              </div>
            </div>
            <div class="flex items-center gap-3 shrink-0 pt-0.5">
              <span class="text-xs text-slate-500">{{ g.assessment_count }} penilai</span>
              <span class="font-extrabold text-slate-900 w-14 text-right">
                {{ formatScore(g.avg_total) }}
              </span>
            </div>
          </div>
          <div class="w-full h-3 bg-slate-100 rounded-full overflow-hidden mt-2">
            <div
              class="h-full rounded-full transition-all duration-500"
              :class="scoreColor(g.avg_total)"
              :style="{ width: `${g.avg_total ?? 0}%` }"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- Tabel Rincian Peringkat Kelompok -->
    <div class="rounded-2xl bg-white border border-slate-200/80 shadow-xs overflow-hidden">
      <div class="p-5 sm:p-6 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h2 class="text-lg font-bold text-slate-900">Rekap Peringkat & Rincian Kriteria</h2>
          <p class="text-xs text-slate-500">
            Klik tombol <strong>Detail</strong> untuk melihat semua nilai individu dan komentar dari teman kelas.
          </p>
        </div>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full text-left border-collapse">
          <thead>
            <tr class="bg-slate-50/80 border-b border-slate-200/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
              <th class="py-3 px-4">#</th>
              <th v-if="!selectedClassId" class="py-3 px-4">Kelas</th>
              <th class="py-3 px-4">Nama Kelompok</th>
              <th class="py-3 px-4">Status</th>
              <th class="py-3 px-4 text-center">Penilai</th>
              <th class="py-3 px-4 text-center">Materi (35%)</th>
              <th class="py-3 px-4 text-center">Penyampaian (35%)</th>
              <th class="py-3 px-4 text-center">Visual (30%)</th>
              <th class="py-3 px-4 text-right">Nilai Akhir</th>
              <th class="py-3 px-4 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 text-sm">
            <tr
              v-for="(g, idx) in groups"
              :key="g.id"
              class="hover:bg-slate-50/70 transition"
            >
              <td class="py-3.5 px-4 font-bold text-slate-500">
                {{ g.avg_total !== null ? idx + 1 : '-' }}
              </td>
              <td v-if="!selectedClassId" class="py-3.5 px-4">
                <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold">
                  {{ g.class_name }}
                </span>
              </td>
              <td class="py-3.5 px-4 max-w-md">
                <div class="font-extrabold text-slate-900">{{ g.name }}</div>
                <div v-if="g.topic" class="text-xs font-medium text-slate-700 line-clamp-1 mt-0.5">
                  Tema: {{ g.topic }}
                </div>
                <div v-if="g.members" class="text-[11px] text-slate-500 mt-0.5">
                  {{ g.members }}
                </div>
              </td>
              <td class="py-3.5 px-4">
                <span
                  class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border"
                  :class="statusBadge(g.status).cls"
                >
                  {{ statusBadge(g.status).text }}
                </span>
              </td>
              <td class="py-3.5 px-4 text-center font-semibold text-slate-700">
                {{ g.assessment_count }}
              </td>
              <td class="py-3.5 px-4 text-center text-slate-600">{{ formatScore(g.avg_materi) }}</td>
              <td class="py-3.5 px-4 text-center text-slate-600">{{ formatScore(g.avg_penyampaian) }}</td>
              <td class="py-3.5 px-4 text-center text-slate-600">{{ formatScore(g.avg_visual) }}</td>
              <td class="py-3.5 px-4 text-right">
                <span
                  class="inline-block px-2.5 py-1 rounded-lg font-extrabold text-sm"
                  :class="
                    summary.highest_group && g.id === summary.highest_group.id
                      ? 'bg-emerald-100 text-emerald-800'
                      : summary.lowest_group && g.id === summary.lowest_group.id && summary.scored_groups > 1
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-slate-100 text-slate-800'
                  "
                >
                  {{ formatScore(g.avg_total) }}
                </span>
              </td>
              <td class="py-3.5 px-4 text-right">
                <button
                  @click="openGroupDetail(g)"
                  class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition cursor-pointer"
                >
                  <Eye class="w-3.5 h-3.5" />
                  <span>Detail</span>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- Modal Detail Penilaian Individu -->
    <div
      v-if="selectedGroup"
      class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="closeDetail"
    >
      <div class="bg-white rounded-2xl shadow-xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden">
        <div class="p-5 border-b border-slate-100 flex items-start justify-between gap-4">
          <div>
            <div class="flex items-center gap-2">
              <span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-xs font-bold">
                Kelas {{ selectedGroup.class_name }}
              </span>
              <h3 class="text-lg font-extrabold text-slate-900">
                {{ selectedGroup.name }}
              </h3>
            </div>
            <p class="text-xs text-slate-500 mt-1">{{ selectedGroup.topic }}</p>
            <p v-if="selectedGroup.members" class="text-xs text-slate-500 mt-1">
              <strong>Anggota:</strong> {{ selectedGroup.members }}
            </p>
          </div>
          <button
            @click="closeDetail"
            class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Tabs Detail Modal: Penilaian Presentasi vs Kontribusi Anggota Setim -->
        <div class="px-5 pt-3 border-b border-slate-100 flex items-center gap-2 bg-slate-50/70">
          <button
            type="button"
            @click="detailTab = 'presentation'"
            class="px-3.5 py-2 text-xs font-bold border-b-2 transition cursor-pointer"
            :class="
              detailTab === 'presentation'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            "
          >
            Penilaian Presentasi ({{ detailAssessments.length }})
          </button>
          <button
            type="button"
            @click="detailTab = 'contributions'"
            class="px-3.5 py-2 text-xs font-bold border-b-2 transition cursor-pointer"
            :class="
              detailTab === 'contributions'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            "
          >
            Kontribusi Anggota Setim ({{ detailContributions.total_assessors }}/{{ detailContributions.total_members }} menilai)
          </button>
        </div>

        <div class="p-5 overflow-y-auto space-y-3 flex-1">
          <div v-if="detailLoading" class="py-10 text-center text-sm text-slate-400">
            Memuat detail penilaian...
          </div>

          <!-- TAB 1: PENILAIAN PRESENTASI (DARI TEMAN KELAS) -->
          <template v-else-if="detailTab === 'presentation'">
            <div
              v-if="detailAssessments.length === 0"
              class="py-10 text-center text-sm text-slate-500"
            >
              Belum ada penilaian presentasi yang masuk untuk kelompok ini.
            </div>
            <div
              v-else
              v-for="item in detailAssessments"
              :key="item.id"
              class="p-4 rounded-xl border border-slate-200/80 bg-slate-50/50 space-y-2.5"
            >
              <div class="flex items-start justify-between gap-3">
                <div>
                  <div class="font-bold text-slate-900 text-sm">
                    {{ item.assessor_name }}
                    <span v-if="item.assessor_nim" class="text-xs font-normal text-slate-500">
                      ({{ item.assessor_nim }})
                    </span>
                  </div>
                  <div class="text-[11px] text-slate-500">
                    <span v-if="item.assessor_group_name">Asal: {{ item.assessor_group_name }} · </span>
                    {{ new Date(item.created_at).toLocaleString('id-ID') }}
                  </div>
                </div>
                <div class="flex items-center gap-2">
                  <span class="px-2.5 py-1 rounded-lg bg-indigo-100 text-indigo-800 font-extrabold text-sm">
                    {{ formatScore(item.total_score) }}
                  </span>
                  <button
                    v-if="adminAuth.isAdmin.value"
                    @click="handleDeleteAssessment(item.id)"
                    class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                    title="Hapus penilaian ini (Khusus Dosen)"
                  >
                    <Trash2 class="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div class="grid grid-cols-3 gap-2 text-xs">
                <div class="bg-white rounded-lg p-2 border border-slate-100">
                  <span class="text-slate-400 block">Materi (35%)</span>
                  <span class="font-bold text-slate-800">{{ item.score_materi }}</span>
                </div>
                <div class="bg-white rounded-lg p-2 border border-slate-100">
                  <span class="text-slate-400 block">Penyampaian (35%)</span>
                  <span class="font-bold text-slate-800">{{ item.score_penyampaian }}</span>
                </div>
                <div class="bg-white rounded-lg p-2 border border-slate-100">
                  <span class="text-slate-400 block">Visual (30%)</span>
                  <span class="font-bold text-slate-800">{{ item.score_visual }}</span>
                </div>
              </div>

              <div
                v-if="item.comment"
                class="flex items-start gap-2 text-xs text-slate-600 bg-white p-2.5 rounded-lg border border-slate-100"
              >
                <MessageSquare class="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                <span>{{ item.comment }}</span>
              </div>
            </div>
          </template>

          <!-- TAB 2: KONTRIBUSI ANGGOTA SETIM -->
          <template v-else>
            <div
              v-if="detailContributions.members.length === 0"
              class="py-10 text-center text-sm text-slate-500"
            >
              Belum ada anggota terdaftar di kelompok ini.
            </div>
            <div
              v-else
              v-for="m in detailContributions.members"
              :key="m.id"
              class="p-4 rounded-xl border border-slate-200/80 bg-slate-50/60 space-y-3"
            >
              <div class="flex items-center justify-between gap-3">
                <div class="min-w-0">
                  <div class="font-extrabold text-slate-900 text-sm truncate">{{ m.name }}</div>
                  <div class="text-xs text-slate-500 font-mono">{{ m.nim }}</div>
                </div>
                <div class="text-right shrink-0">
                  <span
                    class="inline-block px-2.5 py-1 rounded-lg font-extrabold text-sm"
                    :class="
                      m.avg_score === null
                        ? 'bg-slate-100 text-slate-500'
                        : m.avg_score >= 80
                          ? 'bg-emerald-100 text-emerald-800'
                          : m.avg_score >= 65
                            ? 'bg-blue-100 text-blue-800'
                            : 'bg-rose-100 text-rose-800'
                    "
                  >
                    {{ formatScore(m.avg_score) }}
                  </span>
                  <div class="text-[11px] text-slate-400 mt-0.5">
                    Dari {{ m.rating_count }} rekan setim
                  </div>
                </div>
              </div>

              <div class="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  class="h-full rounded-full transition-all duration-300"
                  :class="scoreColor(m.avg_score)"
                  :style="{ width: `${m.avg_score ?? 0}%` }"
                />
              </div>

              <div v-if="m.ratings.length === 0" class="text-xs text-slate-400 italic">
                Belum ada penilaian kontribusi dari rekan setim.
              </div>
              <div v-else class="space-y-1.5">
                <div
                  v-for="r in m.ratings"
                  :key="r.id"
                  class="bg-white rounded-lg px-3 py-2 border border-slate-100 flex items-start justify-between gap-2 text-xs"
                >
                  <div class="min-w-0">
                    <span class="font-bold text-slate-800">{{ r.assessor_name }}</span>
                    <span class="text-slate-400"> menilai </span>
                    <strong class="text-slate-900">{{ r.score }}</strong>
                    <p v-if="r.note" class="text-slate-600 mt-0.5">"{{ r.note }}"</p>
                  </div>
                  <button
                    v-if="adminAuth.isAdmin.value"
                    @click="handleDeleteContribution(r.id)"
                    class="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 shrink-0 cursor-pointer"
                    title="Hapus nilai kontribusi ini"
                  >
                    <Trash2 class="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>
  </div>
</template>
