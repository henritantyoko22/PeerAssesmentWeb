<script setup>
import { ref, computed, inject, onMounted, watch } from 'vue';
import {
  ShieldCheck,
  Upload,
  FileJson,
  Download,
  Plus,
  Radio,
  CheckCircle2,
  Clock,
  Trash2,
  Users,
  AlertCircle,
  Pencil,
  X,
  Save,
  Search,
  UserPlus,
} from 'lucide-vue-next';
import { api } from '../lib/api';

const adminAuth = inject('adminAuth');

const activeTab = ref('manage'); // 'import' | 'manage'
const classes = ref([]);
const groups = ref([]);
const selectedClassId = ref('');
const groupSearch = ref('');
const loading = ref(true);
const error = ref('');
const success = ref('');

// JSON Import state
const jsonText = ref('');
const importing = ref(false);

// Edit Group Modal GUI state
const editingGroup = ref(null);
const editForm = ref({
  name: '',
  topic: '',
  status: 'waiting',
  students: [],
});
const savingEdit = ref(false);
const editError = ref('');

const sampleJsonObject = {
  class_name: 'IF-A 2026',
  description: 'Pemrograman Web Lanjut - Kelas A',
  groups: [
    {
      name: 'Kelompok 1',
      topic: 'Arsitektur Microservices & Cloud Native',
      members: [
        { nim: '23010001', name: 'Andi Pratama' },
        { nim: '23010002', name: 'Bela Kartika' },
        { nim: '23010003', name: 'Citra Dewi' },
      ],
    },
    {
      name: 'Kelompok 2',
      topic: 'Implementasi Machine Learning untuk Deteksi Fraud',
      members: [
        { nim: '23010004', name: 'Dimas Saputra' },
        { nim: '23010005', name: 'Eka Putri' },
        { nim: '23010006', name: 'Fajar Nugroho' },
      ],
    },
  ],
};

const filteredGroups = computed(() => {
  const q = groupSearch.value.trim().toLowerCase();
  if (!q) return groups.value;
  return groups.value.filter(
    (g) =>
      g.name.toLowerCase().includes(q) ||
      g.topic.toLowerCase().includes(q) ||
      (g.members || '').toLowerCase().includes(q) ||
      (g.students || []).some(
        (s) => s.name.toLowerCase().includes(q) || s.nim.toLowerCase().includes(q)
      )
  );
});

const jsonPreview = computed(() => {
  if (!jsonText.value.trim()) return { valid: false, empty: true };
  try {
    const parsed = JSON.parse(jsonText.value);
    const items = Array.isArray(parsed) ? parsed : [parsed];
    let totalGroups = 0;
    let totalStudents = 0;
    const classNames = [];

    for (const item of items) {
      const cName = item.class_name || item.kelas || item.class;
      if (!cName) return { valid: false, error: 'Field "class_name" wajib diisi.' };
      classNames.push(cName);
      if (Array.isArray(item.groups)) {
        totalGroups += item.groups.length;
        for (const g of item.groups) {
          if (Array.isArray(g.members)) totalStudents += g.members.length;
        }
      }
      if (Array.isArray(item.students)) {
        totalStudents += item.students.length;
        const uniqueG = new Set(item.students.map((s) => s.group || s.kelompok).filter(Boolean));
        totalGroups += uniqueG.size;
      }
    }

    return {
      valid: true,
      parsed,
      classNames,
      totalGroups,
      totalStudents,
    };
  } catch (e) {
    return { valid: false, error: `JSON tidak valid: ${e.message}` };
  }
});

async function loadData() {
  loading.value = true;
  error.value = '';
  try {
    const res = await api.getGroups(selectedClassId.value);
    classes.value = res.classes || [];
    groups.value = res.groups || [];
    if (classes.value.length === 0) {
      activeTab.value = 'import';
    }
  } catch (err) {
    error.value = err.message || 'Gagal memuat data.';
  } finally {
    loading.value = false;
  }
}

watch(selectedClassId, () => {
  loadData();
});

function loadSampleJson() {
  jsonText.value = JSON.stringify(sampleJsonObject, null, 2);
  error.value = '';
  success.value = '';
}

function downloadSampleJson() {
  const blob = new Blob([JSON.stringify(sampleJsonObject, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'contoh-import-kelas-kelompok.json';
  a.click();
  URL.revokeObjectURL(url);
}

function handleFileUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    jsonText.value = String(e.target?.result || '');
  };
  reader.readAsText(file);
  event.target.value = '';
}

async function handleImportJson() {
  error.value = '';
  success.value = '';
  if (!jsonPreview.value.valid) {
    error.value = jsonPreview.value.error || 'Masukkan JSON yang valid terlebih dahulu.';
    return;
  }

  importing.value = true;
  try {
    const res = await api.importJson(jsonPreview.value.parsed);
    success.value = `Berhasil mengimpor ${res.classes_processed} kelas, ${res.groups_processed} kelompok, dan ${res.students_processed} mahasiswa ke database!`;
    if (res.class_ids?.length === 1) {
      selectedClassId.value = res.class_ids[0];
    }
    await loadData();
    activeTab.value = 'manage';
  } catch (err) {
    error.value = err.message || 'Gagal mengimpor JSON.';
  } finally {
    importing.value = false;
  }
}

// ==========================================
// GUI EDIT KELOMPOK
// ==========================================

function openEditModal(group) {
  editingGroup.value = group;
  editError.value = '';
  editForm.value = {
    name: group.name,
    topic: group.topic,
    status: group.status,
    students: (group.students || []).map((s) => ({
      id: s.id,
      nim: s.nim || '',
      name: s.name || '',
    })),
  };
}

function closeEditModal() {
  editingGroup.value = null;
  editError.value = '';
}

function addMemberRow() {
  editForm.value.students.push({ id: null, nim: '', name: '' });
}

function removeMemberRow(index) {
  editForm.value.students.splice(index, 1);
}

async function handleSaveEdit() {
  editError.value = '';
  if (!editForm.value.name.trim() || !editForm.value.topic.trim()) {
    editError.value = 'Nama kelompok dan topik presentasi wajib diisi.';
    return;
  }

  savingEdit.value = true;
  try {
    await api.updateGroup(editingGroup.value.id, {
      name: editForm.value.name.trim(),
      topic: editForm.value.topic.trim(),
      status: editForm.value.status,
      students: editForm.value.students
        .map((s) => ({
          id: s.id || null,
          nim: String(s.nim || '').trim(),
          name: String(s.name || '').trim(),
        }))
        .filter((s) => s.name),
    });
    success.value = `Perubahan pada "${editForm.value.name.trim()}" berhasil disimpan.`;
    closeEditModal();
    await loadData();
  } catch (err) {
    editError.value = err.message || 'Gagal menyimpan perubahan kelompok.';
  } finally {
    savingEdit.value = false;
  }
}

async function setStatus(group, status) {
  error.value = '';
  success.value = '';
  try {
    await api.updateGroup(group.id, { status });
    success.value =
      status === 'presenting'
        ? `${group.name} (Kelas ${group.class_name}) sekarang SEDANG MAJU! Halaman penilaian mahasiswa otomatis mengarah ke kelompok ini.`
        : `Status ${group.name} diperbarui.`;
    await loadData();
  } catch (err) {
    error.value = err.message;
  }
}

async function handleDeleteGroup(group) {
  if (!confirm(`Hapus "${group.name}" dari kelas ${group.class_name}?`)) return;
  try {
    await api.deleteGroup(group.id);
    success.value = `${group.name} berhasil dihapus.`;
    await loadData();
  } catch (err) {
    error.value = err.message;
  }
}

async function handleDeleteClass(cls) {
  if (
    !confirm(
      `Hapus Kelas "${cls.name}" beserta seluruh kelompok, mahasiswa, dan nilai di dalamnya?`
    )
  ) {
    return;
  }
  try {
    await api.deleteClass(cls.id);
    if (String(selectedClassId.value) === String(cls.id)) {
      selectedClassId.value = '';
    }
    success.value = `Kelas ${cls.name} berhasil dihapus.`;
    await loadData();
  } catch (err) {
    error.value = err.message;
  }
}

onMounted(loadData);
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div>
        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold mb-1.5">
          <ShieldCheck class="w-3.5 h-3.5" />
          <span>Admin Mode · Dosen</span>
        </div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Kelola Kelas, Kelompok & Import JSON
        </h1>
        <p class="text-sm text-slate-500 mt-1">
          Impor data kelas berbasis JSON, edit kelompok & anggota lewat GUI, dan aktifkan kelompok yang sedang maju.
        </p>
      </div>

      <!-- Tabs -->
      <div class="inline-flex bg-slate-200/70 p-1 rounded-xl self-start">
        <button
          @click="activeTab = 'manage'"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition cursor-pointer"
          :class="
            activeTab === 'manage'
              ? 'bg-white text-indigo-600 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          "
        >
          <Users class="w-4 h-4" />
          <span>Kelola Kelas & Kelompok ({{ groups.length }})</span>
        </button>
        <button
          @click="activeTab = 'import'"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition cursor-pointer"
          :class="
            activeTab === 'import'
              ? 'bg-white text-indigo-600 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          "
        >
          <FileJson class="w-4 h-4" />
          <span>Import JSON</span>
        </button>
      </div>
    </div>

    <!-- Alerts -->
    <div
      v-if="error"
      class="flex items-center gap-2 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium"
    >
      <AlertCircle class="w-4 h-4 shrink-0" />
      <span>{{ error }}</span>
    </div>
    <div
      v-if="success"
      class="flex items-center gap-2 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-medium"
    >
      <CheckCircle2 class="w-4 h-4 shrink-0 text-emerald-600" />
      <span>{{ success }}</span>
    </div>

    <!-- TAB 1: IMPORT JSON -->
    <div v-if="activeTab === 'import'" class="grid grid-cols-1 lg:grid-cols-5 gap-6 items-start">
      <div class="lg:col-span-3 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-6 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-extrabold text-slate-900">Import Daftar Mahasiswa & Kelompok (JSON)</h2>
            <p class="text-xs text-slate-500">
              Tempel teks JSON di bawah atau unggah file <code class="bg-slate-100 px-1 rounded">.json</code>.
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button
              type="button"
              @click="loadSampleJson"
              class="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold transition cursor-pointer"
            >
              Muat Contoh JSON
            </button>
            <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition cursor-pointer">
              <Upload class="w-3.5 h-3.5" />
              <span>Upload .json</span>
              <input type="file" accept=".json,application/json" class="hidden" @change="handleFileUpload" />
            </label>
          </div>
        </div>

        <textarea
          v-model="jsonText"
          rows="16"
          spellcheck="false"
          placeholder='{
  "class_name": "IF-A 2026",
  "description": "Pemrograman Web Lanjut",
  "groups": [
    {
      "name": "Kelompok 1",
      "topic": "Judul Presentasi",
      "members": [
        { "nim": "23010001", "name": "Nama Mahasiswa 1" }
      ]
    }
  ]
}'
          class="w-full p-4 rounded-xl border border-slate-200 bg-slate-950 text-emerald-300 font-mono text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <div
          v-if="!jsonPreview.empty"
          class="p-3.5 rounded-xl text-xs font-medium border"
          :class="
            jsonPreview.valid
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          "
        >
          <template v-if="jsonPreview.valid">
            <strong>JSON Valid!</strong> Siap mengimpor
            <strong>{{ jsonPreview.classNames.join(', ') }}</strong> ·
            <strong>{{ jsonPreview.totalGroups }}</strong> kelompok ·
            <strong>{{ jsonPreview.totalStudents }}</strong> mahasiswa.
          </template>
          <template v-else>
            {{ jsonPreview.error }}
          </template>
        </div>

        <button
          type="button"
          @click="handleImportJson"
          :disabled="importing || !jsonPreview.valid"
          class="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm transition cursor-pointer shadow-xs"
        >
          <Upload class="w-4 h-4" />
          <span>{{ importing ? 'Mengimpor ke Database...' : 'Import Kelas, Kelompok & Mahasiswa' }}</span>
        </button>
      </div>

      <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
        <div class="flex items-center justify-between gap-2">
          <h3 class="font-extrabold text-slate-900 text-sm">Contoh Format JSON</h3>
          <button
            @click="downloadSampleJson"
            class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download class="w-3.5 h-3.5" />
            <span>Unduh</span>
          </button>
        </div>

        <p class="text-xs text-slate-600 leading-relaxed">
          Mendukung impor <strong>1 kelas</strong> (object) maupun <strong>banyak kelas sekaligus</strong> (array of objects). Setelah diimpor, kamu bisa mengedit topik, nama kelompok, maupun anggota langsung lewat GUI.
        </p>

        <pre class="p-3.5 rounded-xl bg-slate-900 text-slate-100 text-[11px] font-mono overflow-x-auto leading-relaxed">{
  "class_name": "IF-A 2026",
  "description": "Web Lanjut - Kelas A",
  "groups": [
    {
      "name": "Kelompok 1",
      "topic": "Microservices",
      "members": [
        { "nim": "23010001", "name": "Andi" },
        { "nim": "23010002", "name": "Bela" }
      ]
    }
  ]
}</pre>
      </div>
    </div>

    <!-- TAB 2: KELOLA KELAS & EDIT KELOMPOK (FULL WIDTH) -->
    <div v-else class="space-y-6">
      <!-- Daftar Kelas (Button Cards) -->
      <div class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 class="font-extrabold text-slate-900">Daftar Kelas</h2>
            <p class="text-xs text-slate-500">
              Klik kartu kelas untuk memfilter kelompok. Saat kamu klik <strong>Mulai Presentasi</strong> pada suatu kelompok, halaman penilaian mahasiswa otomatis mengarah ke kelompok tersebut.
            </p>
          </div>
          <button
            v-if="classes.length > 0"
            type="button"
            @click="selectedClassId = ''"
            class="px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer"
            :class="
              selectedClassId === ''
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            "
          >
            Semua Kelas ({{ classes.length }})
          </button>
        </div>

        <div v-if="classes.length === 0" class="text-sm text-slate-500 py-4 text-center">
          Belum ada kelas. Silakan gunakan tab <strong>Import JSON</strong> untuk menambahkan kelas beserta mahasiswa & kelompoknya.
        </div>
        <div v-else class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div
            v-for="c in classes"
            :key="c.id"
            role="button"
            tabindex="0"
            @click="selectedClassId = String(selectedClassId) === String(c.id) ? '' : c.id"
            @keydown.enter="selectedClassId = String(selectedClassId) === String(c.id) ? '' : c.id"
            class="p-4 rounded-xl border-2 transition flex flex-col justify-between gap-2 cursor-pointer text-left"
            :class="
              String(selectedClassId) === String(c.id)
                ? 'border-indigo-500 bg-indigo-50/60 ring-2 ring-indigo-100'
                : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-slate-50/70'
            "
          >
            <div class="flex items-start justify-between gap-2">
              <span
                class="font-extrabold text-sm sm:text-base"
                :class="String(selectedClassId) === String(c.id) ? 'text-indigo-700' : 'text-slate-900'"
              >
                Kelas {{ c.name }}
              </span>
              <button
                type="button"
                @click.stop="handleDeleteClass(c)"
                class="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                title="Hapus kelas"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
            <p v-if="c.description" class="text-xs text-slate-500 line-clamp-1">
              {{ c.description }}
            </p>
            <p class="text-[11px] text-slate-500">
              <strong>{{ c.group_count }}</strong> kelompok ·
              <strong>{{ c.student_count }}</strong> mahasiswa ·
              <strong>{{ c.assessment_count }}</strong> nilai
            </p>
          </div>
        </div>
      </div>

      <!-- Bar Pencarian Kelompok / Anggota -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div class="relative flex-1 max-w-md">
          <Search class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            v-model="groupSearch"
            type="text"
            placeholder="Cari kelompok, topik, nama mahasiswa, atau NIM..."
            class="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>
        <span class="text-xs font-semibold text-slate-500">
          Menampilkan {{ filteredGroups.length }} dari {{ groups.length }} kelompok
        </span>
      </div>

      <!-- Daftar Kelompok Full-Width (2 Kolom di Desktop) -->
      <div v-if="loading" class="bg-white rounded-2xl border border-slate-200/80 p-10 text-center text-sm text-slate-400">
        Memuat daftar kelompok...
      </div>
      <div
        v-else-if="filteredGroups.length === 0"
        class="bg-white rounded-2xl border border-slate-200/80 p-10 text-center text-sm text-slate-500"
      >
        Tidak ada kelompok yang cocok.
      </div>
      <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div
          v-for="g in filteredGroups"
          :key="g.id"
          class="bg-white rounded-2xl border p-5 shadow-xs transition flex flex-col justify-between gap-4"
          :class="
            g.status === 'presenting'
              ? 'border-indigo-500 ring-2 ring-indigo-100'
              : 'border-slate-200/80'
          "
        >
          <div class="space-y-2">
            <div class="flex items-start justify-between gap-2">
              <div class="flex items-center flex-wrap gap-2">
                <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold">
                  {{ g.class_name }}
                </span>
                <h3 class="font-extrabold text-slate-900 text-base">{{ g.name }}</h3>
                <span
                  v-if="g.status === 'presenting'"
                  class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-xs font-bold"
                >
                  <Radio class="w-3 h-3 animate-pulse" />
                  Sedang Maju
                </span>
                <span
                  v-else-if="g.status === 'done'"
                  class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold"
                >
                  <CheckCircle2 class="w-3 h-3" />
                  Selesai
                </span>
                <span
                  v-else
                  class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-bold"
                >
                  <Clock class="w-3 h-3" />
                  Menunggu
                </span>
              </div>
            </div>

            <p class="text-sm font-medium text-slate-700">{{ g.topic }}</p>

            <!-- Daftar Mahasiswa -->
            <div v-if="g.students && g.students.length > 0" class="flex flex-wrap gap-1.5 pt-1">
              <span
                v-for="st in g.students"
                :key="st.id"
                class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 border border-slate-200 text-[11px] text-slate-700"
              >
                <span class="font-mono text-slate-400">{{ st.nim }}</span>
                <span class="font-semibold">{{ st.name }}</span>
              </span>
            </div>
            <p v-else class="text-xs text-slate-500">
              Anggota: {{ g.members || 'Belum ada anggota' }}
            </p>
          </div>

          <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <span class="text-xs text-slate-400">
              {{ g.assessment_count }} nilai · Rata-rata:
              <strong class="text-slate-700">{{ g.avg_total !== null ? Number(g.avg_total).toFixed(2) : '-' }}</strong>
            </span>

            <div class="flex items-center gap-2">
              <button
                type="button"
                @click="openEditModal(g)"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer"
              >
                <Pencil class="w-3.5 h-3.5" />
                <span>Edit</span>
              </button>

              <button
                v-if="g.status !== 'presenting'"
                type="button"
                @click="setStatus(g, 'presenting')"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer"
              >
                <Radio class="w-3.5 h-3.5" />
                <span>Mulai Presentasi</span>
              </button>
              <button
                v-else
                type="button"
                @click="setStatus(g, 'done')"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
              >
                <CheckCircle2 class="w-3.5 h-3.5" />
                <span>Selesai</span>
              </button>

              <button
                type="button"
                @click="handleDeleteGroup(g)"
                class="p-1.5 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                title="Hapus kelompok"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- =================================================== -->
    <!-- MODAL EDIT KELOMPOK & ANGGOTA (GUI)                 -->
    <!-- =================================================== -->
    <div
      v-if="editingGroup"
      class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="closeEditModal"
    >
      <div class="bg-white rounded-2xl shadow-2xl max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        <!-- Modal Header -->
        <div class="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div>
            <span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[11px] font-bold">
              Kelas {{ editingGroup.class_name }}
            </span>
            <h3 class="text-lg font-extrabold text-slate-900 mt-1">
              Edit Kelompok: {{ editingGroup.name }}
            </h3>
          </div>
          <button
            type="button"
            @click="closeEditModal"
            class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Modal Body -->
        <form @submit.prevent="handleSaveEdit" class="p-5 overflow-y-auto space-y-5 flex-1">
          <div
            v-if="editError"
            class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold"
          >
            {{ editError }}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">
                Nama Kelompok <span class="text-rose-500">*</span>
              </label>
              <input
                v-model="editForm.name"
                type="text"
                required
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">
                Status Presentasi
              </label>
              <select
                v-model="editForm.status"
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="waiting">Menunggu</option>
                <option value="presenting">Sedang Maju</option>
                <option value="done">Selesai</option>
              </select>
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">
              Topik / Judul Presentasi <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="editForm.topic"
              type="text"
              required
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <!-- Editor Anggota Kelompok (NIM & Nama) -->
          <div class="space-y-3 pt-2 border-t border-slate-100">
            <div class="flex items-center justify-between">
              <div>
                <label class="block text-xs font-bold text-slate-700">
                  Anggota Kelompok ({{ editForm.students.length }} mahasiswa)
                </label>
                <p class="text-[11px] text-slate-400">
                  Ubah NIM/nama, hapus anggota, atau tambah anggota baru.
                </p>
              </div>
              <button
                type="button"
                @click="addMemberRow"
                class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold transition cursor-pointer"
              >
                <UserPlus class="w-3.5 h-3.5" />
                <span>Tambah Anggota</span>
              </button>
            </div>

            <div v-if="editForm.students.length === 0" class="text-xs text-slate-400 text-center py-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
              Belum ada anggota. Klik <strong>Tambah Anggota</strong> untuk menambahkan mahasiswa.
            </div>

            <div v-else class="space-y-2">
              <div
                v-for="(st, idx) in editForm.students"
                :key="idx"
                class="flex items-center gap-2"
              >
                <input
                  v-model="st.nim"
                  type="text"
                  placeholder="NIM"
                  class="w-32 sm:w-36 px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <input
                  v-model="st.name"
                  type="text"
                  required
                  placeholder="Nama Mahasiswa"
                  class="flex-1 px-3 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="button"
                  @click="removeMemberRow(idx)"
                  class="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                  title="Keluarkan dari kelompok"
                >
                  <Trash2 class="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          <!-- Modal Footer -->
          <div class="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              @click="closeEditModal"
              class="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              :disabled="savingEdit"
              class="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
            >
              <Save class="w-4 h-4" />
              <span>{{ savingEdit ? 'Menyimpan...' : 'Simpan Perubahan' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
