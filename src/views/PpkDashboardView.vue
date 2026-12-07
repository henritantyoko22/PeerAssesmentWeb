<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import {
  Trophy,
  TrendingDown,
  BarChart3,
  Users,
  Download,
  RefreshCw,
  Search,
  Trash2,
  CheckCircle2,
  Clock,
  Layers,
} from 'lucide-vue-next';
import { api } from '../lib/api';

const loading = ref(true);
const error = ref('');
const classes = ref([]);
const selectedClassId = ref('');
const searchQuery = ref('');

const summary = ref({
  total_groups: 0,
  total_students: 0,
  total_assessors: 0,
  overall_average: null,
  highest_student: null,
  lowest_student: null,
});
const groups = ref([]);

const selectedClassObj = computed(() =>
  classes.value.find((c) => String(c.id) === String(selectedClassId.value))
);

const filteredGroups = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return groups.value;
  return groups.value.filter(
    (g) =>
      g.name.toLowerCase().includes(q) ||
      (g.topic || '').toLowerCase().includes(q) ||
      g.members.some(
        (m) => m.name.toLowerCase().includes(q) || m.nim.toLowerCase().includes(q)
      )
  );
});

async function loadPpkDashboard() {
  loading.value = true;
  error.value = '';
  try {
    const data = await api.getPpkDashboard(selectedClassId.value);
    classes.value = data.classes || [];
    summary.value = data.summary;
    groups.value = data.groups || [];
  } catch (err) {
    error.value = err.message || 'Gagal memuat dashboard PPK.';
  } finally {
    loading.value = false;
  }
}

watch(selectedClassId, () => {
  loadPpkDashboard();
});

async function handleDeleteContribution(contribId) {
  if (!confirm('Hapus nilai kontribusi ini?')) return;
  try {
    await api.deletePeerContribution(contribId);
    await loadPpkDashboard();
  } catch (err) {
    alert(err.message);
  }
}

function formatScore(val) {
  if (val === null || val === undefined) return '-';
  return Number(val).toFixed(2);
}

function scoreBarColor(score) {
  if (score === null || score === undefined) return 'bg-slate-200';
  if (score >= 80) return 'bg-emerald-500';
  if (score >= 65) return 'bg-blue-500';
  if (score >= 50) return 'bg-amber-500';
  return 'bg-rose-500';
}

function exportCSV() {
  const headers = [
    'Kelas',
    'Kelompok',
    'Lab',
    'NIM',
    'Nama Mahasiswa',
    'Sudah Menilai Rekan',
    'Jumlah Penilai',
    'Rata-rata Kontribusi',
    'Catatan Rekan',
  ];

  const rows = [];
  for (const g of groups.value) {
    for (const m of g.members) {
      const notes = m.ratings
        .filter((r) => r.note)
        .map((r) => `${r.assessor_name}: ${r.note}`)
        .join(' | ');
      rows.push([
        `"${g.class_name}"`,
        `"${g.name}"`,
        `"${g.topic || ''}"`,
        `"${m.nim}"`,
        `"${m.name.replaceAll('"', '""')}"`,
        m.has_submitted ? 'Ya' : 'Belum',
        m.rating_count,
        m.avg_score ?? '',
        `"${notes.replaceAll('"', '""')}"`,
      ]);
    }
  }

  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const suffix = selectedClassObj.value
    ? selectedClassObj.value.name.toLowerCase().replace(/\s+/g, '-')
    : 'semua-kelas-ppk';
  a.href = url;
  a.download = `rekap-kontribusi-${suffix}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

onMounted(loadPpkDashboard);
</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
      <div>
        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-200/80 text-slate-700 text-xs font-bold mb-1.5">
          <Layers class="w-3.5 h-3.5" />
          <span>Mata Kuliah · Pengembangan Platform Khusus</span>
        </div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Dashboard Kontribusi Tim (PPK)
        </h1>
        <p class="text-sm text-slate-500 mt-1">
          Pantau penilaian kontribusi antar teman setim per kelas tanpa sesi presentasi live.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <button
          @click="loadPpkDashboard"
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
          <span>Export CSV PPK</span>
        </button>
      </div>
    </div>

    <!-- Filter Kelas PPK (Button Pills) -->
    <div v-if="classes.length > 0" class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        @click="selectedClassId = ''"
        class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer"
        :class="
          selectedClassId === ''
            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:bg-slate-50'
        "
      >
        Semua Kelas PPK ({{ classes.length }})
      </button>
      <button
        v-for="c in classes"
        :key="c.id"
        type="button"
        @click="selectedClassId = String(selectedClassId) === String(c.id) ? '' : c.id"
        class="px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer"
        :class="
          String(selectedClassId) === String(c.id)
            ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:bg-slate-50'
        "
      >
        {{ c.name }}
        <span
          class="ml-1 text-[11px] font-semibold"
          :class="String(selectedClassId) === String(c.id) ? 'text-slate-300' : 'text-slate-400'"
        >
          ({{ c.submitted_students }}/{{ c.student_count }})
        </span>
      </button>
    </div>

    <div
      v-if="error"
      class="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium"
    >
      {{ error }}
    </div>

    <!-- 4 Kartu Sorotan Solid -->
    <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <div class="rounded-2xl bg-emerald-600 text-white p-5 shadow-xs flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-emerald-100">
            Kontribusi Tertinggi
          </span>
          <div class="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
            <Trophy class="w-5 h-5 text-amber-200" />
          </div>
        </div>
        <div v-if="summary.highest_student" class="mt-4 space-y-1">
          <div class="font-extrabold text-base leading-snug break-words">
            {{ summary.highest_student.name }}
          </div>
          <div class="text-xs text-emerald-100">
            {{ summary.highest_student.class_name }} · {{ summary.highest_student.group_name }}
          </div>
          <div class="text-3xl font-extrabold tracking-tight pt-1">
            {{ formatScore(summary.highest_student.avg_score) }}
          </div>
        </div>
        <div v-else class="mt-4 text-sm text-emerald-100">Belum ada penilaian masuk.</div>
      </div>

      <div class="rounded-2xl bg-rose-600 text-white p-5 shadow-xs flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-rose-100">
            Kontribusi Terendah
          </span>
          <div class="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
            <TrendingDown class="w-5 h-5 text-white" />
          </div>
        </div>
        <div v-if="summary.lowest_student" class="mt-4 space-y-1">
          <div class="font-extrabold text-base leading-snug break-words">
            {{ summary.lowest_student.name }}
          </div>
          <div class="text-xs text-rose-100">
            {{ summary.lowest_student.class_name }} · {{ summary.lowest_student.group_name }}
          </div>
          <div class="text-3xl font-extrabold tracking-tight pt-1">
            {{ formatScore(summary.lowest_student.avg_score) }}
          </div>
        </div>
        <div v-else class="mt-4 text-sm text-rose-100">Belum ada penilaian masuk.</div>
      </div>

      <div class="rounded-2xl bg-blue-600 text-white p-5 shadow-xs flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-blue-100">
            Rata-Rata Kontribusi
          </span>
          <div class="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center">
            <BarChart3 class="w-5 h-5" />
          </div>
        </div>
        <div class="mt-4">
          <div class="text-3xl font-extrabold tracking-tight">
            {{ formatScore(summary.overall_average) }}
          </div>
          <p class="text-xs text-blue-100 mt-1">
            {{ summary.total_groups }} kelompok · {{ summary.total_students }} mahasiswa
          </p>
        </div>
      </div>

      <div class="rounded-2xl bg-slate-900 text-white p-5 shadow-xs flex flex-col justify-between">
        <div class="flex items-center justify-between">
          <span class="text-xs font-bold uppercase tracking-wider text-slate-300">
            Partisipasi Penilai
          </span>
          <div class="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
            <Users class="w-5 h-5" />
          </div>
        </div>
        <div class="mt-4">
          <div class="text-3xl font-extrabold tracking-tight">
            {{ summary.total_assessors }}
            <span class="text-base font-semibold text-slate-400">/ {{ summary.total_students }}</span>
          </div>
          <p class="text-xs text-slate-300 mt-1">
            Mahasiswa telah menilai teman setimnya
          </p>
        </div>
      </div>
    </div>

    <!-- Search Bar -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="relative flex-1 max-w-md">
        <Search class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Cari kelompok, lab, nama mahasiswa, atau NIM..."
          class="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
        />
      </div>
      <span class="text-xs font-semibold text-slate-500">
        Menampilkan {{ filteredGroups.length }} dari {{ groups.length }} kelompok PPK
      </span>
    </div>

    <!-- Daftar Kelompok & Kontribusi Anggota -->
    <div v-if="loading" class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-400">
      Memuat data kontribusi PPK...
    </div>
    <div
      v-else-if="filteredGroups.length === 0"
      class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500"
    >
      Belum ada data kelompok PPK yang cocok.
    </div>
    <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div
        v-for="g in filteredGroups"
        :key="g.id"
        class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4"
      >
        <div class="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <div class="flex items-center flex-wrap gap-2">
              <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold">
                {{ g.class_name }}
              </span>
              <h3 class="font-extrabold text-slate-900 text-base">{{ g.name }}</h3>
              <span
                v-if="g.topic"
                class="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[11px] font-bold"
              >
                {{ g.topic }}
              </span>
            </div>
            <p class="text-xs text-slate-500 mt-1">
              Partisipasi: <strong>{{ g.submitted_count }} / {{ g.member_count }}</strong> anggota sudah menilai
            </p>
          </div>
          <div class="text-right shrink-0">
            <div class="text-[10px] uppercase font-bold text-slate-400">Rata-rata</div>
            <div class="font-extrabold text-lg text-slate-900">{{ formatScore(g.avg_score) }}</div>
          </div>
        </div>

        <div class="space-y-3">
          <div
            v-for="m in g.members"
            :key="m.id"
            class="p-3 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2"
          >
            <div class="flex items-center justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="font-bold text-slate-900 text-sm truncate">{{ m.name }}</span>
                  <span
                    v-if="m.has_submitted"
                    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[10px] font-bold shrink-0"
                    title="Sudah menilai rekan setim"
                  >
                    <CheckCircle2 class="w-2.5 h-2.5" />
                    Sudah Nilai
                  </span>
                  <span
                    v-else
                    class="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-600 text-[10px] font-semibold shrink-0"
                    title="Belum menilai rekan setim"
                  >
                    <Clock class="w-2.5 h-2.5" />
                    Belum
                  </span>
                </div>
                <div class="text-[11px] text-slate-500 font-mono">{{ m.nim }}</div>
              </div>
              <div class="text-right shrink-0">
                <span
                  class="inline-block px-2 py-0.5 rounded-lg font-extrabold text-xs"
                  :class="
                    m.avg_score === null
                      ? 'bg-slate-200 text-slate-600'
                      : m.avg_score >= 80
                        ? 'bg-emerald-100 text-emerald-800'
                        : m.avg_score >= 65
                          ? 'bg-blue-100 text-blue-800'
                          : 'bg-rose-100 text-rose-800'
                  "
                >
                  {{ formatScore(m.avg_score) }}
                </span>
                <div class="text-[10px] text-slate-400">{{ m.rating_count }} penilai</div>
              </div>
            </div>

            <div class="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
              <div
                class="h-full rounded-full"
                :class="scoreBarColor(m.avg_score)"
                :style="{ width: `${m.avg_score ?? 0}%` }"
              />
            </div>

            <div v-if="m.ratings.length > 0" class="space-y-1 pt-1">
              <div
                v-for="r in m.ratings"
                :key="r.id"
                class="flex items-start justify-between gap-2 text-[11px] bg-white px-2.5 py-1.5 rounded-lg border border-slate-100"
              >
                <div class="min-w-0">
                  <span class="font-semibold text-slate-700">{{ r.assessor_name }}</span>:
                  <strong class="text-slate-900">{{ r.score }}</strong>
                  <span v-if="r.note" class="text-slate-500"> — "{{ r.note }}"</span>
                </div>
                <button
                  type="button"
                  @click="handleDeleteContribution(r.id)"
                  class="p-0.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                  title="Hapus nilai ini"
                >
                  <Trash2 class="w-3 h-3" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
