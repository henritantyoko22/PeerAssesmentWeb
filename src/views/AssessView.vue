<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import {
  Radio,
  CheckCircle2,
  AlertCircle,
  Send,
  Sparkles,
  GraduationCap,
  Search,
  X,
  Users,
  Clock,
  RefreshCw,
  Loader2,
  UserCheck,
} from 'lucide-vue-next';
import { api } from '../lib/api';

const presentingGroup = ref(null);
const students = ref([]);
const alreadyScoredThisGroup = ref(false);
const scoredMode = ref(null); // 'presentation' | 'team' | null

// Searchable combobox state untuk Nama / NIM mahasiswa
const studentSearch = ref('');
const showStudentDropdown = ref(false);
const studentSectionRef = ref(null);

const loading = ref(true);
const submitting = ref(false);
const error = ref('');

// Modal konfirmasi sukses yang jelas setelah submit
const successModal = ref(null); // { mode, groupName, className, assessorName, score, teammateCount? }

const form = ref({
  assessor_student_id: '',
  assessor_name: '',
  assessor_nim: '',
  score_materi: 0,
  score_penyampaian: 0,
  score_visual: 0,
  comment: '',
});

// State nilai kontribusi teman setim: { [targetStudentId]: { score: 0, note: '' } }
const teamRatings = ref({});

const criteria = [
  {
    key: 'score_materi',
    label: 'Penguasaan Materi',
    weight: '35%',
    desc: 'Ketepatan konsep, kedalaman analisis, dan relevansi studi kasus.',
  },
  {
    key: 'score_penyampaian',
    label: 'Penyampaian & Komunikasi',
    weight: '35%',
    desc: 'Kejelasan suara, intonasi, penguasaan panggung, dan ketepatan waktu.',
  },
  {
    key: 'score_visual',
    label: 'Desain Slide / Visual',
    weight: '30%',
    desc: 'Kerapian tata letak, keterbacaan teks, dan penggunaan diagram/media.',
  },
];

const selectedStudentObj = computed(() =>
  students.value.find((s) => Number(s.id) === Number(form.value.assessor_student_id))
);

const filteredStudents = computed(() => {
  const q = studentSearch.value.trim().toLowerCase();
  if (!q) return students.value;
  return students.value.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      s.nim.toLowerCase().includes(q) ||
      (s.group_name || '').toLowerCase().includes(q)
  );
});

const isSelfGroup = computed(() => {
  if (!presentingGroup.value || !selectedStudentObj.value) return false;
  return Number(selectedStudentObj.value.group_id) === Number(presentingGroup.value.id);
});

// Daftar teman setim yang wajib dinilai saat anggota kelompok yang maju memilih namanya
const teammatesToRate = computed(() => {
  if (!isSelfGroup.value || !presentingGroup.value || !selectedStudentObj.value) return [];
  return students.value.filter(
    (s) =>
      Number(s.group_id) === Number(presentingGroup.value.id) &&
      Number(s.id) !== Number(selectedStudentObj.value.id)
  );
});

// Inisialisasi objek teamRatings setiap kali daftar teammates berubah
watch(
  teammatesToRate,
  (list) => {
    const next = {};
    for (const tm of list) {
      next[tm.id] = teamRatings.value[tm.id] || { score: 0, note: '' };
    }
    teamRatings.value = next;
  },
  { immediate: true }
);

function sanitizeScoreInput(key, event, isBlur = false) {
  const raw = event?.target?.value ?? form.value[key];
  if (raw === '' || raw === null || raw === undefined) {
    if (isBlur) {
      form.value[key] = 0;
    }
    return;
  }
  let num = Number(raw);
  if (!Number.isFinite(num)) num = 0;
  if (num < 0) num = 0;
  if (num > 100) num = 100;
  form.value[key] = Math.round(num);
  if (event?.target && String(event.target.value) !== String(form.value[key])) {
    event.target.value = String(form.value[key]);
  }
}

function sanitizeTeamScoreInput(targetId, event, isBlur = false) {
  if (!teamRatings.value[targetId]) {
    teamRatings.value[targetId] = { score: 0, note: '' };
  }
  const raw = event?.target?.value ?? teamRatings.value[targetId].score;
  if (raw === '' || raw === null || raw === undefined) {
    if (isBlur) {
      teamRatings.value[targetId].score = 0;
    }
    return;
  }
  let num = Number(raw);
  if (!Number.isFinite(num)) num = 0;
  if (num < 0) num = 0;
  if (num > 100) num = 100;
  teamRatings.value[targetId].score = Math.round(num);
  if (event?.target && String(event.target.value) !== String(teamRatings.value[targetId].score)) {
    event.target.value = String(teamRatings.value[targetId].score);
  }
}

// Bobot presentasi: Materi 35%, Penyampaian 35%, Visual 30%
const weightedTotal = computed(() => {
  const clamp = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.min(100, Math.max(0, n));
  };
  const total =
    clamp(form.value.score_materi) * 0.35 +
    clamp(form.value.score_penyampaian) * 0.35 +
    clamp(form.value.score_visual) * 0.3;
  return total.toFixed(2);
});

const avgTeamContributionGiven = computed(() => {
  if (teammatesToRate.value.length === 0) return '0.00';
  const sum = teammatesToRate.value.reduce((acc, tm) => {
    const n = Number(teamRatings.value[tm.id]?.score);
    return acc + (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);
  }, 0);
  return (sum / teammatesToRate.value.length).toFixed(2);
});

function selectStudent(st) {
  form.value.assessor_student_id = st.id;
  studentSearch.value = `${st.nim} — ${st.name}`;
  showStudentDropdown.value = false;
  error.value = '';
}

function clearStudentSelection() {
  form.value.assessor_student_id = '';
  studentSearch.value = '';
  showStudentDropdown.value = true;
}

function handleSearchInput() {
  if (form.value.assessor_student_id) {
    form.value.assessor_student_id = '';
  }
  error.value = '';
  showStudentDropdown.value = true;
}

function handleSearchBlur() {
  setTimeout(() => {
    showStudentDropdown.value = false;
    if (!form.value.assessor_student_id && studentSearch.value.trim()) {
      const q = studentSearch.value.trim().toLowerCase();
      const exact = students.value.find(
        (s) => s.name.toLowerCase() === q || s.nim.toLowerCase() === q
      );
      if (exact) {
        selectStudent(exact);
      } else if (filteredStudents.value.length === 1) {
        selectStudent(filteredStudents.value[0]);
      }
    }
  }, 240);
}

function handleSearchEnter() {
  if (filteredStudents.value.length === 1) {
    selectStudent(filteredStudents.value[0]);
  }
}

async function loadActiveSession() {
  loading.value = true;
  error.value = '';
  try {
    const res = await api.getActiveSession();
    presentingGroup.value = res.presenting_group || null;
    students.value = res.students || [];
    const localFlag =
      presentingGroup.value &&
      localStorage.getItem(`ps_scored_group_${presentingGroup.value.id}`);
    alreadyScoredThisGroup.value = Boolean(res.already_scored || localFlag);
    scoredMode.value = res.scored_mode || (localFlag === 'team' ? 'team' : localFlag ? 'presentation' : null);
    form.value.assessor_student_id = '';
    studentSearch.value = '';
  } catch (err) {
    error.value = err.message || 'Gagal memuat sesi presentasi aktif.';
  } finally {
    loading.value = false;
  }
}

async function handleSubmit() {
  error.value = '';

  if (!presentingGroup.value) {
    error.value = 'Belum ada kelompok yang sedang maju presentasi saat ini.';
    return;
  }

  const hasRegisteredStudents = students.value.length > 0;

  if (hasRegisteredStudents && !form.value.assessor_student_id && studentSearch.value.trim()) {
    const q = studentSearch.value.trim().toLowerCase();
    const exact = students.value.find(
      (s) => s.name.toLowerCase() === q || s.nim.toLowerCase() === q
    );
    if (exact) {
      selectStudent(exact);
    } else if (filteredStudents.value.length === 1) {
      selectStudent(filteredStudents.value[0]);
    }
  }

  if (hasRegisteredStudents && !form.value.assessor_student_id) {
    error.value =
      filteredStudents.value.length > 1
        ? 'Ada beberapa nama yang cocok. Silakan klik nama & NIM kamu pada daftar dropdown.'
        : 'Nama/NIM belum terpilih. Ketik dan klik nama kamu pada daftar mahasiswa.';
    showStudentDropdown.value = true;
    studentSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  if (!hasRegisteredStudents && !form.value.assessor_name.trim()) {
    error.value = 'Masukkan nama lengkap kamu sebagai penilai.';
    return;
  }

  // ==========================================================
  // MODE A: ANGGOTA TIM SENDIRI -> PENILAIAN KONTRIBUSI SETIM
  // ==========================================================
  if (isSelfGroup.value) {
    if (teammatesToRate.value.length === 0) {
      error.value = 'Tidak ada anggota lain di kelompokmu untuk dinilai.';
      return;
    }

    const ratingsPayload = [];
    for (const tm of teammatesToRate.value) {
      const entry = teamRatings.value[tm.id] || { score: 0, note: '' };
      const val = Number(entry.score);
      if (entry.score === '' || entry.score === null || !Number.isFinite(val) || val < 0 || val > 100) {
        error.value = `Nilai kontribusi untuk ${tm.name} harus antara 0 sampai 100.`;
        return;
      }
      ratingsPayload.push({
        target_student_id: Number(tm.id),
        score: val,
        note: String(entry.note || '').trim(),
      });
    }

    submitting.value = true;
    try {
      const submittedAssessorName = selectedStudentObj.value?.name || '';
      const submittedGroupName = presentingGroup.value.name;
      const submittedClassName = presentingGroup.value.class_name;
      const submittedAvg = avgTeamContributionGiven.value;
      const submittedCount = ratingsPayload.length;

      await api.submitPeerContributions({
        group_id: Number(presentingGroup.value.id),
        assessor_student_id: Number(form.value.assessor_student_id),
        ratings: ratingsPayload,
      });

      try {
        localStorage.setItem(`ps_scored_group_${presentingGroup.value.id}`, 'team');
      } catch {
        // ignore
      }

      successModal.value = {
        mode: 'team',
        groupName: submittedGroupName,
        className: submittedClassName,
        assessorName: submittedAssessorName,
        score: submittedAvg,
        teammateCount: submittedCount,
      };

      teamRatings.value = {};
      await loadActiveSession();
    } catch (err) {
      error.value = err.message || 'Gagal mengirim penilaian kontribusi tim.';
    } finally {
      submitting.value = false;
    }
    return;
  }

  // ==========================================================
  // MODE B: TEMAN KELAS LAIN -> PENILAIAN PRESENTASI KELOMPOK
  // ==========================================================
  for (const item of criteria) {
    const val = Number(form.value[item.key]);
    if (
      form.value[item.key] === '' ||
      form.value[item.key] === null ||
      !Number.isFinite(val) ||
      val < 0 ||
      val > 100
    ) {
      error.value = `Nilai ${item.label} harus berupa angka antara 0 sampai 100.`;
      return;
    }
  }

  submitting.value = true;
  try {
    const payload = {
      group_id: Number(presentingGroup.value.id),
      score_materi: Number(form.value.score_materi),
      score_penyampaian: Number(form.value.score_penyampaian),
      score_visual: Number(form.value.score_visual),
      comment: form.value.comment.trim(),
    };

    const submittedAssessorName = hasRegisteredStudents
      ? selectedStudentObj.value?.name || ''
      : form.value.assessor_name.trim();
    const submittedGroupName = presentingGroup.value.name;
    const submittedClassName = presentingGroup.value.class_name;
    const submittedScore = weightedTotal.value;

    if (hasRegisteredStudents) {
      payload.assessor_student_id = Number(form.value.assessor_student_id);
    } else {
      payload.assessor_name = form.value.assessor_name.trim();
      payload.assessor_nim = form.value.assessor_nim.trim();
    }

    await api.submitAssessment(payload);

    if (presentingGroup.value) {
      try {
        localStorage.setItem(`ps_scored_group_${presentingGroup.value.id}`, '1');
      } catch {
        // ignore
      }
    }

    successModal.value = {
      mode: 'presentation',
      groupName: submittedGroupName,
      className: submittedClassName,
      assessorName: submittedAssessorName,
      score: submittedScore,
    };

    form.value.comment = '';
    form.value.score_materi = 0;
    form.value.score_penyampaian = 0;
    form.value.score_visual = 0;
    await loadActiveSession();
  } catch (err) {
    error.value = err.message || 'Gagal mengirim penilaian.';
  } finally {
    submitting.value = false;
  }
}

onMounted(loadActiveSession);
</script>

<template>
  <div class="max-w-3xl mx-auto space-y-6">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div>
        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-200/80 text-slate-700 text-xs font-bold mb-2">
          <GraduationCap class="w-3.5 h-3.5" />
          <span>Penilaian Peer Assessment</span>
        </div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Form Penilaian Presentasi & Kontribusi Tim
        </h1>
        <p class="text-sm text-slate-500 mt-1">
          Teman kelas menilai presentasi kelompok yang maju; anggota kelompok yang maju otomatis menilai kontribusi teman setimnya.
        </p>
      </div>

      <button
        type="button"
        @click="loadActiveSession"
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition cursor-pointer self-start sm:self-auto"
      >
        <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': loading }" />
        <span>Muat Ulang Sesi</span>
      </button>
    </div>

    <!-- Alert Error (atas) -->
    <div
      v-if="error"
      class="flex items-start gap-2.5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium"
    >
      <AlertCircle class="w-5 h-5 shrink-0 mt-0.5" />
      <span>{{ error }}</span>
    </div>

    <!-- Jika Belum Ada Kelompok yang Sedang Maju -->
    <div
      v-if="!loading && !presentingGroup"
      class="bg-white rounded-2xl border border-amber-200 shadow-xs p-8 text-center space-y-3"
    >
      <div class="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
        <Clock class="w-6 h-6" />
      </div>
      <h2 class="text-lg font-extrabold text-slate-900">
        Belum Ada Kelompok yang Sedang Presentasi
      </h2>
      <p class="text-sm text-slate-500 max-w-md mx-auto">
        Tunggu Dosen mengaktifkan giliran kelompok yang maju, lalu klik tombol <strong>Muat Ulang Sesi</strong> di atas.
      </p>
    </div>

    <!-- Jika Device Ini Sudah Menilai Kelompok yang Sedang Maju -->
    <div
      v-else-if="!loading && presentingGroup && alreadyScoredThisGroup"
      class="bg-white rounded-2xl border border-emerald-200 shadow-xs p-8 text-center space-y-3"
    >
      <div class="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
        <CheckCircle2 class="w-6 h-6" />
      </div>
      <h2 class="text-lg font-extrabold text-slate-900">
        {{
          scoredMode === 'team'
            ? `Kontribusi Teman Setim (${presentingGroup.name}) Sudah Dikirim`
            : `Perangkat Ini Sudah Menilai ${presentingGroup.name}`
        }}
      </h2>
      <p class="text-sm text-slate-500 max-w-md mx-auto">
        Setiap perangkat hanya dapat mengirim <strong>1 kali penilaian</strong> untuk sesi kelompok yang sedang maju (<strong>{{ presentingGroup.name }}</strong> · Kelas {{ presentingGroup.class_name }}).
        Tunggu kelompok berikutnya maju, lalu klik <strong>Muat Ulang Sesi</strong>.
      </p>
    </div>

    <!-- Form Penilaian Otomatis untuk Kelompok yang Sedang Maju -->
    <form
      v-else
      @submit.prevent="handleSubmit"
      class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-7 space-y-6"
    >
      <!-- 1. Info Kelompok yang Sedang Maju -->
      <div class="space-y-2.5">
        <label class="block text-sm font-bold text-slate-800">
          1. Kelompok yang Sedang Maju
        </label>

        <div v-if="loading" class="p-6 rounded-2xl bg-slate-100 animate-pulse text-sm text-slate-400">
          Memuat sesi presentasi aktif...
        </div>

        <div
          v-else-if="presentingGroup"
          class="p-5 rounded-2xl bg-slate-900 text-white shadow-sm space-y-2"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-800 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                <Radio class="w-3 h-3 animate-pulse text-emerald-400" />
                Sedang Maju Sekarang
              </span>
              <span class="px-2.5 py-0.5 rounded-full bg-slate-800 text-slate-200 text-xs font-bold">
                Kelas {{ presentingGroup.class_name }}
              </span>
            </div>
            <span class="text-xs text-slate-300 font-medium">
              {{ presentingGroup.assessment_count }} teman sudah menilai
            </span>
          </div>
          <div class="text-xl font-extrabold">
            {{ presentingGroup.name }} — {{ presentingGroup.topic }}
          </div>
          <p v-if="presentingGroup.members" class="text-xs text-slate-300 flex items-center gap-1.5">
            <Users class="w-3.5 h-3.5 shrink-0 text-slate-400" />
            <span>Anggota: {{ presentingGroup.members }}</span>
          </p>
        </div>
      </div>

      <!-- 2. Cari & Pilih Nama / NIM Mahasiswa -->
      <div ref="studentSectionRef" class="pt-4 border-t border-slate-100 space-y-3">
        <label class="block text-sm font-bold text-slate-800">
          2. Identitas Penilai — Cari Nama atau NIM Kamu
          <span v-if="presentingGroup" class="text-slate-500 font-semibold">
            (Kelas {{ presentingGroup.class_name }})
          </span>
        </label>

        <div v-if="students.length > 0" class="space-y-2">
          <div class="relative">
            <Search class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              v-model="studentSearch"
              type="text"
              autocomplete="off"
              placeholder="Ketik NIM atau Nama kamu untuk mencari..."
              @focus="showStudentDropdown = true"
              @input="handleSearchInput"
              @blur="handleSearchBlur"
              @keydown.enter.prevent="handleSearchEnter"
              class="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-900 focus:border-slate-900"
            />
            <button
              v-if="studentSearch"
              type="button"
              @mousedown.prevent="clearStudentSelection"
              @click.prevent="clearStudentSelection"
              class="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              title="Hapus pencarian"
            >
              <X class="w-4 h-4" />
            </button>

            <!-- Dropdown hasil pencarian otomatis -->
            <div
              v-if="showStudentDropdown"
              class="absolute z-20 left-0 right-0 mt-1.5 bg-white rounded-xl border border-slate-200 shadow-lg max-h-64 overflow-y-auto divide-y divide-slate-100"
            >
              <div
                v-if="filteredStudents.length === 0"
                class="px-4 py-3 text-xs text-slate-500 text-center"
              >
                Tidak ada mahasiswa dengan kata kunci "{{ studentSearch }}".
              </div>
              <button
                v-for="s in filteredStudents"
                :key="s.id"
                type="button"
                @mousedown.prevent="selectStudent(s)"
                @click.prevent="selectStudent(s)"
                class="w-full text-left px-4 py-2.5 hover:bg-slate-100 transition flex items-center justify-between gap-2 cursor-pointer"
                :class="Number(form.assessor_student_id) === s.id ? 'bg-slate-100' : ''"
              >
                <div class="min-w-0">
                  <div class="text-sm font-bold text-slate-900 truncate">{{ s.name }}</div>
                  <div class="text-xs text-slate-500 font-mono">{{ s.nim }}</div>
                </div>
                <span
                  v-if="s.group_name"
                  class="px-2 py-0.5 rounded-md text-[11px] font-semibold shrink-0"
                  :class="
                    presentingGroup && Number(s.group_id) === Number(presentingGroup.id)
                      ? 'bg-blue-100 text-blue-700'
                      : 'bg-slate-100 text-slate-600'
                  "
                >
                  {{ s.group_name }}
                </span>
              </button>
            </div>
          </div>

          <!-- Status: Penilai dari Kelompok Lain -->
          <div
            v-if="selectedStudentObj && !isSelfGroup"
            class="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 rounded-xl font-medium flex items-center justify-between gap-2"
          >
            <span>
              Penilai terpilih: <strong>{{ selectedStudentObj.name }}</strong> ({{ selectedStudentObj.nim }})
              <span v-if="selectedStudentObj.group_name"> · {{ selectedStudentObj.group_name }}</span>
            </span>
            <CheckCircle2 class="w-4 h-4 text-emerald-600 shrink-0" />
          </div>

          <!-- Status: Anggota Kelompok yang Sedang Maju -> Mode Penilaian Kontribusi Setim -->
          <div
            v-if="isSelfGroup"
            class="text-xs text-blue-900 bg-blue-50 border border-blue-200 px-3.5 py-3 rounded-xl font-medium flex items-start gap-2.5"
          >
            <UserCheck class="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <p class="font-bold">Mode Penilaian Kontribusi Teman Setim Aktif</p>
              <p class="text-blue-800 mt-0.5">
                Kamu adalah anggota <strong>{{ presentingGroup?.name }}</strong> yang sedang maju. Silakan berikan penilaian objektif atas kontribusi masing-masing teman setimmu di bawah ini (kamu tidak menilai dirimu sendiri).
              </p>
            </div>
          </div>
        </div>

        <!-- Fallback manual jika kelas belum memiliki daftar mahasiswa -->
        <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">
              Nama Lengkap <span class="text-rose-500">*</span>
            </label>
            <input
              v-model="form.assessor_name"
              type="text"
              required
              placeholder="Contoh: Budi Santoso"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
          <div>
            <label class="block text-xs font-semibold text-slate-600 mb-1">
              NIM (Opsional)
            </label>
            <input
              v-model="form.assessor_nim"
              type="text"
              placeholder="Contoh: 23010045"
              class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>
      </div>

      <!-- ========================================================= -->
      <!-- MODE A: FORM PENILAIAN KONTRIBUSI TEMAN SETIM             -->
      <!-- ========================================================= -->
      <template v-if="isSelfGroup">
        <div class="pt-4 border-t border-slate-100 space-y-4">
          <div class="flex items-center justify-between gap-2">
            <label class="block text-sm font-bold text-slate-800">
              3. Nilai Kontribusi Teman Setim (Skala 0 – 100)
            </label>
            <span class="text-xs text-slate-500">{{ teammatesToRate.length }} rekan tim</span>
          </div>

          <div
            v-if="teammatesToRate.length === 0"
            class="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-medium"
          >
            Tidak ada anggota lain yang terdaftar di kelompok ini untuk dinilai.
          </div>

          <div
            v-else
            v-for="tm in teammatesToRate"
            :key="tm.id"
            class="p-4 rounded-xl bg-slate-50 border border-slate-200/80 space-y-3"
          >
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="font-extrabold text-sm text-slate-900 truncate">{{ tm.name }}</div>
                <div class="text-xs text-slate-500 font-mono">{{ tm.nim }}</div>
              </div>
              <input
                :value="teamRatings[tm.id]?.score ?? 0"
                @input="sanitizeTeamScoreInput(tm.id, $event, false)"
                @blur="sanitizeTeamScoreInput(tm.id, $event, true)"
                type="number"
                inputmode="numeric"
                min="0"
                max="100"
                step="1"
                class="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-extrabold text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>

            <input
              v-if="teamRatings[tm.id]"
              v-model.number="teamRatings[tm.id].score"
              type="range"
              min="0"
              max="100"
              step="1"
              class="w-full h-2 bg-slate-200 rounded-lg cursor-pointer accent-slate-900"
            />

            <input
              v-if="teamRatings[tm.id]"
              v-model="teamRatings[tm.id].note"
              type="text"
              placeholder="Catatan kontribusi / peran di tim (opsional)..."
              class="w-full px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>
      </template>

      <!-- ========================================================= -->
      <!-- MODE B: FORM PENILAIAN PRESENTASI (UNTUK TEMAN KELAS LAIN)-->
      <!-- ========================================================= -->
      <template v-else>
        <!-- 3. Rubrik Penilaian (3 Kriteria: 35%, 35%, 30%) -->
        <div class="pt-4 border-t border-slate-100 space-y-5">
          <div class="flex items-center justify-between">
            <label class="block text-sm font-bold text-slate-800">
              3. Rubrik Penilaian (Skala 0 – 100)
            </label>
            <span class="text-xs text-slate-500">Bobot: 35% · 35% · 30%</span>
          </div>

          <div
            v-for="item in criteria"
            :key="item.key"
            class="p-4 rounded-xl bg-slate-50/80 border border-slate-200/70 space-y-2.5"
          >
            <div class="flex items-start justify-between gap-3">
              <div>
                <div class="flex items-center gap-2">
                  <span class="font-bold text-sm text-slate-900">{{ item.label }}</span>
                  <span class="px-2 py-0.5 rounded-md bg-slate-200/80 text-slate-700 text-[11px] font-bold">
                    Bobot {{ item.weight }}
                  </span>
                </div>
                <p class="text-xs text-slate-500 mt-0.5">{{ item.desc }}</p>
              </div>
              <input
                :value="form[item.key]"
                @input="sanitizeScoreInput(item.key, $event, false)"
                @blur="sanitizeScoreInput(item.key, $event, true)"
                type="number"
                inputmode="numeric"
                min="0"
                max="100"
                step="1"
                class="w-20 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-center font-extrabold text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
            </div>
            <input
              v-model.number="form[item.key]"
              type="range"
              min="0"
              max="100"
              step="1"
              class="w-full h-2 bg-slate-200 rounded-lg cursor-pointer accent-slate-900"
            />
          </div>
        </div>

        <!-- 4. Komentar / Masukan -->
        <div class="pt-4 border-t border-slate-100 space-y-2">
          <label class="block text-sm font-bold text-slate-800">
            4. Komentar / Masukan untuk Kelompok (Opsional)
          </label>
          <textarea
            v-model="form.comment"
            rows="3"
            placeholder="Tuliskan apresiasi atau saran perbaikan untuk presentasi kelompok ini..."
            class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>
      </template>

      <!-- Alert Error Inline tepat di atas tombol Submit -->
      <div
        v-if="error"
        class="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-semibold"
      >
        <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
        <span>{{ error }}</span>
      </div>

      <!-- Preview Nilai & Tombol Submit -->
      <div
        class="p-4 sm:p-5 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row items-center justify-between gap-4"
      >
        <div class="flex items-center gap-3.5">
          <div class="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center">
            <UserCheck v-if="isSelfGroup" class="w-6 h-6 text-emerald-300" />
            <Sparkles v-else class="w-6 h-6 text-amber-300" />
          </div>
          <div>
            <div class="text-xs text-slate-300 font-medium">
              {{
                isSelfGroup
                  ? `Rata-rata Kontribusi Rekan (${teammatesToRate.length} orang)`
                  : `Nilai Akhir ${presentingGroup ? `(${presentingGroup.name})` : ''}`
              }}
            </div>
            <div class="text-3xl font-extrabold tracking-tight mt-0.5">
              {{ isSelfGroup ? avgTeamContributionGiven : weightedTotal }}
            </div>
          </div>
        </div>

        <button
          type="submit"
          :disabled="submitting || !presentingGroup || (isSelfGroup && teammatesToRate.length === 0)"
          class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-900 font-bold text-sm transition cursor-pointer shadow-sm"
        >
          <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
          <Send v-else class="w-4 h-4" />
          <span>
            {{
              submitting
                ? 'Menyimpan Penilaian...'
                : isSelfGroup
                  ? 'Kirim Penilaian Teman Setim'
                  : 'Kirim Penilaian'
            }}
          </span>
        </button>
      </div>
    </form>

    <!-- MODAL KONFIRMASI SUKSES SUBMIT -->
    <div
      v-if="successModal"
      class="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      @click.self="successModal = null"
    >
      <div class="bg-white rounded-3xl shadow-2xl max-w-sm w-full p-7 text-center space-y-4">
        <div class="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
          <CheckCircle2 class="w-9 h-9" />
        </div>
        <div class="space-y-1">
          <h3 class="text-xl font-extrabold text-slate-900">
            {{
              successModal.mode === 'team'
                ? 'Penilaian Kontribusi Tim Terkirim!'
                : 'Penilaian Berhasil Dikirim!'
            }}
          </h3>
          <p class="text-xs text-slate-500">
            Terima kasih <strong>{{ successModal.assessorName }}</strong>,
            {{
              successModal.mode === 'team'
                ? `nilai kontribusi untuk ${successModal.teammateCount} teman setimmu sudah tercatat.`
                : 'nilai kamu sudah tercatat di sistem.'
            }}
          </p>
        </div>

        <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
          <div class="text-xs font-semibold text-slate-500">
            {{ successModal.groupName }} · Kelas {{ successModal.className }}
          </div>
          <div class="text-3xl font-extrabold text-slate-900">
            {{ successModal.score }}
          </div>
          <div v-if="successModal.mode === 'team'" class="text-[11px] text-slate-400">
            Rata-rata skor kontribusi yang diberikan
          </div>
        </div>

        <button
          type="button"
          @click="successModal = null"
          class="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm transition cursor-pointer"
        >
          OK, Selesai
        </button>
      </div>
    </div>
  </div>
</template>
