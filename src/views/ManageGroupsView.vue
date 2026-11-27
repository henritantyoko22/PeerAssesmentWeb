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
  GripVertical,
  FolderPlus,
  KeyRound,
  List,
  LayoutGrid,
} from 'lucide-vue-next';
import { api } from '../lib/api';

const adminAuth = inject('adminAuth');

const activeTab = ref('manage'); // 'manage' | 'import' | 'users'
const classes = ref([]);
const groups = ref([]);
const allStudents = ref([]);
const adminUsers = ref([]);
const loadingUsers = ref(false);
const newAdminForm = ref({ username: '', full_name: '', password: '' });
const savingNewAdmin = ref(false);
const editingAdmin = ref(null);
const editAdminForm = ref({ username: '', full_name: '', password: '' });
const savingEditAdmin = ref(false);
const editAdminError = ref('');
const assignTarget = ref({}); // { [studentId]: groupId }
const assigningId = ref(null);
const selectedClassId = ref('');
const groupSearch = ref('');
const viewMode = ref(localStorage.getItem('ps_manage_view_mode') || 'list'); // 'list' | 'grid'

function setViewMode(mode) {
  viewMode.value = mode;
  try {
    localStorage.setItem('ps_manage_view_mode', mode);
  } catch {
    // ignore
  }
}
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

// Drag & Drop state (No Group -> Existing Group / Create New Group)
const draggedStudent = ref(null);
const dragOverGroupId = ref(null);
const dragOverCreateZone = ref(false);

// Modal Create New Group (dibuka otomatis saat drop mahasiswa ke Dropzone "Buat Kelompok Baru")
const showCreateGroupModal = ref(false);
const createGroupForm = ref({
  class_id: '',
  name: '',
  topic: '',
  students: [],
});
const creatingGroup = ref(false);
const createGroupError = ref('');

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

const unassignedStudents = computed(() =>
  allStudents.value.filter((s) => !s.group_id)
);

const unassignedForEditingClass = computed(() => {
  if (!editingGroup.value) return [];
  const alreadyInForm = new Set(
    editForm.value.students.map((s) => Number(s.id)).filter(Boolean)
  );
  return allStudents.value.filter(
    (s) =>
      !s.group_id &&
      Number(s.class_id) === Number(editingGroup.value.class_id) &&
      !alreadyInForm.has(Number(s.id))
  );
});

const unassignedForCreatingClass = computed(() => {
  if (!createGroupForm.value.class_id) return [];
  const picked = new Set(createGroupForm.value.students.map((s) => Number(s.id)));
  return allStudents.value.filter(
    (s) =>
      !s.group_id &&
      Number(s.class_id) === Number(createGroupForm.value.class_id) &&
      !picked.has(Number(s.id))
  );
});

function groupsForClass(classId) {
  return groups.value.filter((g) => Number(g.class_id) === Number(classId));
}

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
    const [res, stuRes] = await Promise.all([
      api.getGroups(selectedClassId.value),
      api.getStudents(selectedClassId.value),
    ]);
    classes.value = res.classes || [];
    groups.value = res.groups || [];
    allStudents.value = stuRes.students || [];
    if (classes.value.length === 0) {
      activeTab.value = 'import';
    }
  } catch (err) {
    error.value = err.message || 'Gagal memuat data.';
  } finally {
    loading.value = false;
  }
}

async function handleAssignStudent(student) {
  const targetGroupId = Number(assignTarget.value[student.id]);
  if (!targetGroupId) {
    error.value = `Pilih kelompok tujuan terlebih dahulu untuk ${student.name}.`;
    return;
  }
  error.value = '';
  success.value = '';
  assigningId.value = student.id;
  try {
    await api.assignStudentGroup(student.id, targetGroupId);
    const targetGrp = groups.value.find((g) => g.id === targetGroupId);
    success.value = `${student.name} (${student.nim}) berhasil dimasukkan ke ${targetGrp?.name || 'kelompok tujuan'}.`;
    delete assignTarget.value[student.id];
    await loadData();
  } catch (err) {
    error.value = err.message || 'Gagal memasukkan mahasiswa ke kelompok.';
  } finally {
    assigningId.value = null;
  }
}

async function handleDeleteStudent(student) {
  if (!confirm(`Hapus mahasiswa "${student.name}" (${student.nim}) dari daftar?`)) return;
  try {
    await api.deleteStudent(student.id);
    success.value = `Mahasiswa ${student.name} berhasil dihapus.`;
    await loadData();
  } catch (err) {
    error.value = err.message;
  }
}

function pullUnassignedIntoEdit(student) {
  editForm.value.students.push({
    id: student.id,
    nim: student.nim || '',
    name: student.name || '',
  });
}

// ==========================================
// DRAG & DROP HANDLERS
// ==========================================

function onStudentDragStart(event, student) {
  draggedStudent.value = student;
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', String(student.id));
  }
}

function onStudentDragEnd() {
  draggedStudent.value = null;
  dragOverGroupId.value = null;
  dragOverCreateZone.value = false;
}

function resolveDraggedStudent(event) {
  if (draggedStudent.value) return draggedStudent.value;
  const rawId = event.dataTransfer?.getData('text/plain');
  if (!rawId) return null;
  return allStudents.value.find((s) => String(s.id) === String(rawId)) || null;
}

function onGroupDragOver(event, group) {
  const st = draggedStudent.value;
  if (!st) return;
  if (Number(st.class_id) !== Number(group.class_id)) return;
  if (Number(st.group_id) === Number(group.id)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  dragOverGroupId.value = group.id;
}

function onGroupDragLeave(event, group) {
  if (event.currentTarget?.contains(event.relatedTarget)) return;
  if (dragOverGroupId.value === group.id) {
    dragOverGroupId.value = null;
  }
}

async function onGroupDrop(event, group) {
  event.preventDefault();
  const st = resolveDraggedStudent(event);
  dragOverGroupId.value = null;
  draggedStudent.value = null;

  if (!st) return;
  if (Number(st.group_id) === Number(group.id)) return;
  if (Number(st.class_id) !== Number(group.class_id)) {
    error.value = `${st.name} berada di kelas berbeda, tidak bisa dimasukkan ke ${group.name} (${group.class_name}).`;
    return;
  }

  error.value = '';
  success.value = '';
  assigningId.value = st.id;
  try {
    await api.assignStudentGroup(st.id, group.id);
    success.value = `${st.name} (${st.nim}) berhasil dipindahkan ke ${group.name} lewat drag & drop!`;
    await loadData();
  } catch (err) {
    error.value = err.message || 'Gagal memindahkan mahasiswa.';
  } finally {
    assigningId.value = null;
  }
}

function onCreateZoneDragOver(event) {
  if (!draggedStudent.value) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  dragOverCreateZone.value = true;
}

function onCreateZoneDragLeave(event) {
  if (event.currentTarget?.contains(event.relatedTarget)) return;
  dragOverCreateZone.value = false;
}

function openCreateGroupModal(initialStudent = null) {
  createGroupError.value = '';
  const targetClassId =
    initialStudent?.class_id ||
    selectedClassId.value ||
    classes.value[0]?.id ||
    '';

  const existingInClass = groups.value.filter(
    (g) => Number(g.class_id) === Number(targetClassId)
  );
  const nextNum = existingInClass.length + 1;

  createGroupForm.value = {
    class_id: targetClassId,
    name: `Kelompok ${nextNum}`,
    topic: `Presentasi Kelompok ${nextNum}`,
    students: initialStudent ? [initialStudent] : [],
  };
  showCreateGroupModal.value = true;
}

function onCreateZoneDrop(event) {
  event.preventDefault();
  const st = resolveDraggedStudent(event);
  dragOverCreateZone.value = false;
  draggedStudent.value = null;
  if (st) {
    openCreateGroupModal(st);
  }
}

function closeCreateGroupModal() {
  showCreateGroupModal.value = false;
  createGroupError.value = '';
}

function addStudentToCreateModal(st) {
  createGroupForm.value.students.push(st);
}

function removeStudentFromCreateModal(idx) {
  createGroupForm.value.students.splice(idx, 1);
}

async function handleSaveCreateGroup() {
  createGroupError.value = '';
  if (!createGroupForm.value.class_id) {
    createGroupError.value = 'Pilih kelas terlebih dahulu.';
    return;
  }
  if (!createGroupForm.value.name.trim() || !createGroupForm.value.topic.trim()) {
    createGroupError.value = 'Nama kelompok dan topik presentasi wajib diisi.';
    return;
  }

  creatingGroup.value = true;
  try {
    await api.createGroup({
      class_id: Number(createGroupForm.value.class_id),
      name: createGroupForm.value.name.trim(),
      topic: createGroupForm.value.topic.trim(),
      student_ids: createGroupForm.value.students.map((s) => s.id),
    });
    success.value = `${createGroupForm.value.name.trim()} berhasil dibuat dengan ${createGroupForm.value.students.length} anggota!`;
    closeCreateGroupModal();
    await loadData();
  } catch (err) {
    createGroupError.value = err.message || 'Gagal membuat kelompok baru.';
  } finally {
    creatingGroup.value = false;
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

async function loadAdminUsers() {
  loadingUsers.value = true;
  try {
    const res = await api.getAdminUsers();
    adminUsers.value = res.users || [];
  } catch (err) {
    error.value = err.message || 'Gagal memuat daftar user admin.';
  } finally {
    loadingUsers.value = false;
  }
}

watch(activeTab, (tab) => {
  if (tab === 'users') {
    loadAdminUsers();
  }
});

async function handleCreateAdminUser() {
  error.value = '';
  success.value = '';
  if (!newAdminForm.value.username.trim() || !newAdminForm.value.password) {
    error.value = 'Username dan password wajib diisi.';
    return;
  }
  savingNewAdmin.value = true;
  try {
    await api.createAdminUser({
      username: newAdminForm.value.username.trim(),
      full_name: newAdminForm.value.full_name.trim(),
      password: newAdminForm.value.password,
    });
    success.value = `Akun admin "${newAdminForm.value.username.trim()}" berhasil ditambahkan.`;
    newAdminForm.value = { username: '', full_name: '', password: '' };
    await loadAdminUsers();
  } catch (err) {
    error.value = err.message || 'Gagal menambahkan akun admin.';
  } finally {
    savingNewAdmin.value = false;
  }
}

function openEditAdminModal(u) {
  editingAdmin.value = u;
  editAdminError.value = '';
  editAdminForm.value = {
    username: u.username,
    full_name: u.full_name || '',
    password: '',
  };
}

function closeEditAdminModal() {
  editingAdmin.value = null;
  editAdminError.value = '';
}

async function handleSaveEditAdmin() {
  editAdminError.value = '';
  if (!editAdminForm.value.username.trim()) {
    editAdminError.value = 'Username wajib diisi.';
    return;
  }
  savingEditAdmin.value = true;
  try {
    const payload = {
      username: editAdminForm.value.username.trim(),
      full_name: editAdminForm.value.full_name.trim(),
    };
    if (editAdminForm.value.password) {
      payload.password = editAdminForm.value.password;
    }
    await api.updateAdminUser(editingAdmin.value.id, payload);
    success.value = `Akun admin "${payload.username}" berhasil diperbarui.`;
    closeEditAdminModal();
    await loadAdminUsers();
    if (adminAuth.refreshAdmin) await adminAuth.refreshAdmin();
  } catch (err) {
    editAdminError.value = err.message || 'Gagal memperbarui akun admin.';
  } finally {
    savingEditAdmin.value = false;
  }
}

async function handleDeleteAdminUser(u) {
  if (!confirm(`Hapus akun admin "${u.username}"?`)) return;
  error.value = '';
  success.value = '';
  try {
    await api.deleteAdminUser(u.id);
    success.value = `Akun admin "${u.username}" berhasil dihapus.`;
    await loadAdminUsers();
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
        <button
          @click="activeTab = 'users'"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-bold transition cursor-pointer"
          :class="
            activeTab === 'users'
              ? 'bg-white text-indigo-600 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          "
        >
          <KeyRound class="w-4 h-4" />
          <span>User Admin</span>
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

    <!-- TAB 3: USER MANAGEMENT ADMIN (USERNAME & PASSWORD) -->
    <div v-else-if="activeTab === 'users'" class="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
      <!-- Form Tambah Admin Baru -->
      <form
        @submit.prevent="handleCreateAdminUser"
        class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 space-y-4"
      >
        <div class="flex items-center gap-2">
          <div class="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <UserPlus class="w-4 h-4" />
          </div>
          <div>
            <h2 class="font-extrabold text-slate-900 text-sm">Tambah User Admin</h2>
            <p class="text-[11px] text-slate-500">Buat akun dosen/admin baru</p>
          </div>
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Username *</label>
          <input
            v-model="newAdminForm.username"
            type="text"
            required
            placeholder="Contoh: dosen_iot"
            class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <p class="text-[11px] text-slate-400 mt-1">Minimal 3 karakter, tanpa spasi.</p>
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Nama Lengkap</label>
          <input
            v-model="newAdminForm.full_name"
            type="text"
            placeholder="Contoh: Dr. Budi Santoso"
            class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label class="block text-xs font-bold text-slate-600 mb-1">Password *</label>
          <input
            v-model="newAdminForm.password"
            type="password"
            required
            minlength="4"
            placeholder="Minimal 4 karakter..."
            class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <button
          type="submit"
          :disabled="savingNewAdmin"
          class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm transition cursor-pointer"
        >
          <Plus class="w-4 h-4" />
          <span>{{ savingNewAdmin ? 'Menyimpan...' : 'Tambah Akun Admin' }}</span>
        </button>
      </form>

      <!-- Daftar Akun Admin -->
      <div class="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div class="p-5 border-b border-slate-100">
          <h2 class="font-extrabold text-slate-900">Daftar Akun Admin (Dosen)</h2>
          <p class="text-xs text-slate-500 mt-0.5">
            Kelola username, nama, dan reset password admin yang memiliki akses ke Portal Dosen.
          </p>
        </div>

        <div v-if="loadingUsers" class="p-8 text-center text-sm text-slate-400">
          Memuat daftar akun admin...
        </div>
        <div v-else-if="adminUsers.length === 0" class="p-8 text-center text-sm text-slate-500">
          Belum ada akun admin terdaftar.
        </div>
        <div v-else class="divide-y divide-slate-100">
          <div
            v-for="u in adminUsers"
            :key="u.id"
            class="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
          >
            <div class="space-y-0.5">
              <div class="flex items-center gap-2">
                <span class="font-extrabold text-slate-900 text-sm font-mono">{{ u.username }}</span>
                <span
                  v-if="adminAuth.adminUser?.value?.id === u.id"
                  class="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 text-[10px] font-bold"
                >
                  Akun Aktif Kamu
                </span>
              </div>
              <div class="text-xs text-slate-600">{{ u.full_name || 'Dosen / Admin' }}</div>
              <div class="text-[11px] text-slate-400">
                Dibuat: {{ new Date(u.created_at).toLocaleString('id-ID') }}
              </div>
            </div>

            <div class="flex items-center gap-2 shrink-0">
              <button
                type="button"
                @click="openEditAdminModal(u)"
                class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer"
              >
                <KeyRound class="w-3.5 h-3.5" />
                <span>Edit / Ganti Password</span>
              </button>
              <button
                type="button"
                :disabled="adminAuth.adminUser?.value?.id === u.id || adminUsers.length <= 1"
                @click="handleDeleteAdminUser(u)"
                class="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                title="Hapus akun admin"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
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

      <!-- Mahasiswa Belum Punya Kelompok (No Group) -->
      <div
        v-if="unassignedStudents.length > 0"
        class="bg-amber-50/70 rounded-2xl border border-amber-200 p-5 space-y-3"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-extrabold text-amber-950 text-sm sm:text-base flex items-center gap-2">
              <span>Mahasiswa Belum Punya Kelompok (No Group)</span>
              <span class="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 text-xs font-bold">
                {{ unassignedStudents.length }}
              </span>
            </h2>
            <p class="text-xs text-amber-800 mt-0.5">
              <strong>Tarik (drag & drop)</strong> kartu mahasiswa langsung ke kartu kelompok di bawah atau ke kotak <strong>+ Buat Kelompok Baru</strong>, atau pilih kelompok lewat dropdown.
            </p>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          <div
            v-for="st in unassignedStudents"
            :key="st.id"
            draggable="true"
            @dragstart="onStudentDragStart($event, st)"
            @dragend="onStudentDragEnd"
            class="bg-white rounded-xl border border-amber-200/80 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 cursor-grab active:cursor-grabbing select-none hover:border-indigo-300 hover:shadow-xs transition"
            :class="draggedStudent?.id === st.id ? 'opacity-50 ring-2 ring-indigo-300' : ''"
          >
            <div class="flex items-center gap-2 min-w-0">
              <GripVertical class="w-4 h-4 text-slate-300 shrink-0" />
              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <span class="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold shrink-0">
                    {{ st.class_name }}
                  </span>
                  <span class="font-bold text-slate-900 text-sm truncate">{{ st.name }}</span>
                </div>
                <div class="text-xs text-slate-500 font-mono mt-0.5">{{ st.nim }}</div>
              </div>
            </div>

            <div class="flex items-center gap-1.5 shrink-0">
              <select
                v-model="assignTarget[st.id]"
                class="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 max-w-[160px]"
              >
                <option value="">— Pilih Kelompok —</option>
                <option
                  v-for="g in groupsForClass(st.class_id)"
                  :key="g.id"
                  :value="g.id"
                >
                  {{ g.name }}
                </option>
              </select>
              <button
                type="button"
                :disabled="!assignTarget[st.id] || assigningId === st.id"
                @click="handleAssignStudent(st)"
                class="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold transition cursor-pointer"
              >
                {{ assigningId === st.id ? '...' : 'Masukkan' }}
              </button>
              <button
                type="button"
                @click="handleDeleteStudent(st)"
                class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                title="Hapus mahasiswa"
              >
                <Trash2 class="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Bar Pencarian Kelompok / Anggota + Toggle 2 View (List / Grid) -->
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
        <div class="flex items-center justify-between sm:justify-end gap-3">
          <span class="text-xs font-semibold text-slate-500">
            Menampilkan {{ filteredGroups.length }} dari {{ groups.length }} kelompok
          </span>
          <div class="inline-flex items-center bg-slate-200/70 p-1 rounded-xl">
            <button
              type="button"
              @click="setViewMode('list')"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer"
              :class="
                viewMode === 'list'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
              title="Tampilan Daftar (List)"
            >
              <List class="w-3.5 h-3.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              @click="setViewMode('grid')"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer"
              :class="
                viewMode === 'grid'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              "
              title="Tampilan Kartu (Grid)"
            >
              <LayoutGrid class="w-3.5 h-3.5" />
              <span>Grid</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Dropzone Buat Kelompok Baru (selalu tersedia saat ada kelas) -->
      <div
        v-if="classes.length > 0"
        @dragover="onCreateZoneDragOver"
        @dragleave="onCreateZoneDragLeave($event)"
        @drop="onCreateZoneDrop"
        @click="openCreateGroupModal()"
        class="rounded-2xl border-2 border-dashed p-5 text-center transition cursor-pointer flex flex-col sm:flex-row items-center justify-center gap-3"
        :class="
          dragOverCreateZone
            ? 'border-emerald-500 bg-emerald-50 text-emerald-800 scale-[1.01] shadow-sm'
            : draggedStudent
              ? 'border-indigo-400 bg-indigo-50/50 text-indigo-800'
              : 'border-slate-300 bg-white/70 hover:border-indigo-400 hover:bg-indigo-50/30 text-slate-600'
        "
      >
        <div
          class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
          :class="dragOverCreateZone ? 'bg-emerald-500 text-white' : 'bg-indigo-100 text-indigo-600'"
        >
          <FolderPlus class="w-5 h-5" />
        </div>
        <div class="text-left">
          <div class="font-extrabold text-sm">
            {{
              dragOverCreateZone
                ? `Lepaskan untuk membuat kelompok baru bersama ${draggedStudent?.name}`
                : 'Tarik Mahasiswa ke Sini untuk Buat Kelompok Baru'
            }}
          </div>
          <p class="text-xs opacity-75">
            Tarik chip mahasiswa (dari No Group maupun kelompok lain) ke kotak ini atau ke kartu kelompok tujuan, atau klik di sini untuk buat kelompok baru.
          </p>
        </div>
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
      <!-- VIEW 1: COMPACT LIST VIEW (MUDAH SCAN NAMA KELOMPOK) -->
      <div
        v-else-if="viewMode === 'list'"
        class="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden"
      >
        <div class="overflow-x-auto">
          <table class="w-full text-left border-collapse">
            <thead>
              <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th class="py-3 px-4 w-10">#</th>
                <th class="py-3 px-4">Nama Kelompok</th>
                <th class="py-3 px-4">Status</th>
                <th class="py-3 px-4">Anggota (Bisa Drag & Drop)</th>
                <th class="py-3 px-4 text-center">Nilai</th>
                <th class="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 text-sm">
              <tr
                v-for="(g, idx) in filteredGroups"
                :key="g.id"
                @dragover="onGroupDragOver($event, g)"
                @dragleave="onGroupDragLeave($event, g)"
                @drop="onGroupDrop($event, g)"
                class="transition"
                :class="
                  dragOverGroupId === g.id
                    ? 'bg-emerald-50 ring-2 ring-inset ring-emerald-400'
                    : g.status === 'presenting'
                      ? 'bg-indigo-50/60'
                      : 'hover:bg-slate-50/70'
                "
              >
                <td class="py-3 px-4 font-bold text-slate-400 text-xs">{{ idx + 1 }}</td>
                <td class="py-3 px-4 align-top">
                  <div class="flex items-center flex-wrap gap-1.5">
                    <span
                      v-if="!selectedClassId"
                      class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-bold"
                    >
                      {{ g.class_name }}
                    </span>
                    <span class="font-extrabold text-slate-900">{{ g.name }}</span>
                  </div>
                  <div
                    v-if="dragOverGroupId === g.id"
                    class="mt-1 text-[11px] font-bold text-emerald-700"
                  >
                    ↓ Lepaskan untuk masukkan {{ draggedStudent?.name }} ke {{ g.name }}
                  </div>
                </td>
                <td class="py-3 px-4 align-top whitespace-nowrap">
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
                </td>
                <td class="py-3 px-4 align-top">
                  <div v-if="g.students && g.students.length > 0" class="flex flex-wrap gap-1">
                    <span
                      v-for="st in g.students"
                      :key="st.id"
                      draggable="true"
                      @dragstart="onStudentDragStart($event, { ...st, class_id: g.class_id, class_name: g.class_name, group_id: g.id })"
                      @dragend="onStudentDragEnd"
                      class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-[11px] text-slate-700 cursor-grab active:cursor-grabbing select-none"
                      :class="draggedStudent?.id === st.id ? 'opacity-40' : ''"
                      :title="`${st.nim} — ${st.name} (Tarik untuk pindahkan)`"
                    >
                      <GripVertical class="w-3 h-3 text-slate-300 shrink-0" />
                      <span class="font-semibold">{{ st.name }}</span>
                    </span>
                  </div>
                  <span v-else class="text-xs text-slate-400">Belum ada anggota</span>
                </td>
                <td class="py-3 px-4 align-top text-center whitespace-nowrap">
                  <div class="font-extrabold text-slate-800 text-sm">
                    {{ g.avg_total !== null ? Number(g.avg_total).toFixed(2) : '-' }}
                  </div>
                  <div class="text-[11px] text-slate-400">{{ g.assessment_count }} penilai</div>
                </td>
                <td class="py-3 px-4 align-top text-right whitespace-nowrap">
                  <div class="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      @click="openEditModal(g)"
                      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer"
                    >
                      <Pencil class="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      v-if="g.status !== 'presenting'"
                      type="button"
                      @click="setStatus(g, 'presenting')"
                      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition cursor-pointer"
                    >
                      <Radio class="w-3.5 h-3.5" />
                      <span>Mulai</span>
                    </button>
                    <button
                      v-else
                      type="button"
                      @click="setStatus(g, 'done')"
                      class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer"
                    >
                      <CheckCircle2 class="w-3.5 h-3.5" />
                      <span>Selesai</span>
                    </button>
                    <button
                      type="button"
                      @click="handleDeleteGroup(g)"
                      class="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      title="Hapus kelompok"
                    >
                      <Trash2 class="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- VIEW 2: GRID CARD VIEW -->
      <div v-else class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div
          v-for="g in filteredGroups"
          :key="g.id"
          @dragover="onGroupDragOver($event, g)"
          @dragleave="onGroupDragLeave($event, g)"
          @drop="onGroupDrop($event, g)"
          class="bg-white rounded-2xl border-2 p-5 shadow-xs transition flex flex-col justify-between gap-4"
          :class="
            dragOverGroupId === g.id
              ? 'border-emerald-500 bg-emerald-50/60 ring-2 ring-emerald-200 scale-[1.01]'
              : draggedStudent &&
                  Number(draggedStudent.class_id) === Number(g.class_id) &&
                  Number(draggedStudent.group_id) !== Number(g.id)
                ? 'border-dashed border-indigo-300'
                : g.status === 'presenting'
                  ? 'border-indigo-500 ring-2 ring-indigo-100'
                  : 'border-slate-200/80'
          "
        >
          <div
            v-if="dragOverGroupId === g.id"
            class="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold text-center"
          >
            Lepaskan untuk memasukkan {{ draggedStudent?.name }} ke {{ g.name }}
          </div>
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

            <!-- Daftar Mahasiswa (Semua chip bisa di-drag & drop ke kelompok lain / Buat Kelompok Baru) -->
            <div v-if="g.students && g.students.length > 0" class="flex flex-wrap gap-1.5 pt-1">
              <span
                v-for="st in g.students"
                :key="st.id"
                draggable="true"
                @dragstart="onStudentDragStart($event, { ...st, class_id: g.class_id, class_name: g.class_name, group_id: g.id })"
                @dragend="onStudentDragEnd"
                class="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-300 text-[11px] text-slate-700 cursor-grab active:cursor-grabbing select-none transition"
                :class="draggedStudent?.id === st.id ? 'opacity-40 ring-2 ring-indigo-300' : ''"
                title="Tarik untuk memindahkan mahasiswa ke kelompok lain atau buat kelompok baru"
              >
                <GripVertical class="w-3 h-3 text-slate-300 shrink-0" />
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

            <!-- Tarik cepat mahasiswa yang belum punya kelompok (No Group) di kelas yang sama -->
            <div
              v-if="unassignedForEditingClass.length > 0"
              class="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2"
            >
              <p class="text-[11px] font-bold text-amber-900">
                Masukkan dari Mahasiswa Belum Punya Kelompok (klik untuk menambahkan):
              </p>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="u in unassignedForEditingClass"
                  :key="u.id"
                  type="button"
                  @click="pullUnassignedIntoEdit(u)"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 border border-amber-300 hover:border-indigo-400 text-[11px] font-semibold text-slate-800 transition cursor-pointer"
                >
                  <Plus class="w-3 h-3 text-indigo-600" />
                  <span>{{ u.name }}</span>
                  <span class="text-slate-400 font-mono">({{ u.nim }})</span>
                </button>
              </div>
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

    <!-- =================================================== -->
    <!-- MODAL BUAT KELOMPOK BARU (DARI DRAG & DROP)         -->
    <!-- =================================================== -->
    <div
      v-if="showCreateGroupModal"
      class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="closeCreateGroupModal"
    >
      <div class="bg-white rounded-2xl shadow-2xl max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden">
        <div class="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <FolderPlus class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-lg font-extrabold text-slate-900">Buat Kelompok Baru</h3>
              <p class="text-xs text-slate-500">Masukkan mahasiswa No Group ke kelompok baru</p>
            </div>
          </div>
          <button
            type="button"
            @click="closeCreateGroupModal"
            class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <form @submit.prevent="handleSaveCreateGroup" class="p-5 overflow-y-auto space-y-4 flex-1">
          <div
            v-if="createGroupError"
            class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold"
          >
            {{ createGroupError }}
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Kelas *</label>
              <select
                v-model="createGroupForm.class_id"
                required
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option v-for="c in classes" :key="c.id" :value="c.id">
                  Kelas {{ c.name }}
                </option>
              </select>
            </div>

            <div>
              <label class="block text-xs font-bold text-slate-600 mb-1">Nama Kelompok *</label>
              <input
                v-model="createGroupForm.name"
                type="text"
                required
                placeholder="Contoh: Kelompok 20"
                class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Topik Presentasi *</label>
            <input
              v-model="createGroupForm.topic"
              type="text"
              required
              placeholder="Judul presentasi..."
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <!-- Anggota Terpilih -->
          <div class="space-y-2 pt-2 border-t border-slate-100">
            <label class="block text-xs font-bold text-slate-700">
              Anggota Kelompok Baru ({{ createGroupForm.students.length }} mahasiswa)
            </label>
            <div v-if="createGroupForm.students.length === 0" class="text-xs text-slate-400 italic">
              Belum ada mahasiswa dipilih.
            </div>
            <div v-else class="flex flex-wrap gap-1.5">
              <span
                v-for="(st, idx) in createGroupForm.students"
                :key="st.id"
                class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-800"
              >
                <span>{{ st.name }}</span>
                <span class="font-mono text-[10px] text-indigo-500">({{ st.nim }})</span>
                <button
                  type="button"
                  @click="removeStudentFromCreateModal(idx)"
                  class="text-indigo-400 hover:text-rose-600 cursor-pointer"
                >
                  <X class="w-3.5 h-3.5" />
                </button>
              </span>
            </div>

            <!-- Tambah cepat mahasiswa No Group lain di kelas yang sama -->
            <div
              v-if="unassignedForCreatingClass.length > 0"
              class="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-2 mt-2"
            >
              <p class="text-[11px] font-bold text-amber-900">
                Tambah mahasiswa No Group lain di kelas ini:
              </p>
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="u in unassignedForCreatingClass"
                  :key="u.id"
                  type="button"
                  @click="addStudentToCreateModal(u)"
                  class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 border border-amber-300 hover:border-indigo-400 text-[11px] font-semibold text-slate-800 transition cursor-pointer"
                >
                  <Plus class="w-3 h-3 text-indigo-600" />
                  <span>{{ u.name }}</span>
                  <span class="text-slate-400 font-mono">({{ u.nim }})</span>
                </button>
              </div>
            </div>
          </div>

          <div class="pt-4 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              @click="closeCreateGroupModal"
              class="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              :disabled="creatingGroup"
              class="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
            >
              <FolderPlus class="w-4 h-4" />
              <span>{{ creatingGroup ? 'Membuat...' : 'Buat Kelompok' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- =================================================== -->
    <!-- MODAL EDIT USER ADMIN & GANTI PASSWORD              -->
    <!-- =================================================== -->
    <div
      v-if="editingAdmin"
      class="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="closeEditAdminModal"
    >
      <div class="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
        <div class="p-5 border-b border-slate-100 flex items-center justify-between gap-3">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <KeyRound class="w-5 h-5" />
            </div>
            <div>
              <h3 class="text-base font-extrabold text-slate-900">Edit User Admin</h3>
              <p class="text-xs text-slate-500">Ubah username, nama, atau password</p>
            </div>
          </div>
          <button
            type="button"
            @click="closeEditAdminModal"
            class="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <form @submit.prevent="handleSaveEditAdmin" class="p-5 space-y-4">
          <div
            v-if="editAdminError"
            class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold"
          >
            {{ editAdminError }}
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Username *</label>
            <input
              v-model="editAdminForm.username"
              type="text"
              required
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">Nama Lengkap</label>
            <input
              v-model="editAdminForm.full_name"
              type="text"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label class="block text-xs font-bold text-slate-600 mb-1">
              Password Baru <span class="font-normal text-slate-400">(kosongkan jika tidak ingin mengubah)</span>
            </label>
            <input
              v-model="editAdminForm.password"
              type="password"
              minlength="4"
              placeholder="Masukkan password baru..."
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div class="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
            <button
              type="button"
              @click="closeEditAdminModal"
              class="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-bold transition cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              :disabled="savingEditAdmin"
              class="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold transition cursor-pointer"
            >
              <Save class="w-4 h-4" />
              <span>{{ savingEditAdmin ? 'Menyimpan...' : 'Simpan Perubahan' }}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
