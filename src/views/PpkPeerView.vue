<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import {
  CheckCircle2,
  AlertCircle,
  Send,
  Search,
  X,
  Users,
  RefreshCw,
  Loader2,
  UserCheck,
  Layers,
} from 'lucide-vue-next';
import { api } from '../lib/api';

const classes = ref([]);
const selectedClassId = ref('');
const students = ref([]);
const submittedGroupIds = ref([]);

const studentSearch = ref('');
const showStudentDropdown = ref(false);
const studentSectionRef = ref(null);
const selectedStudentId = ref('');

const teamRatings = ref({}); // { [targetStudentId]: { score: 0, note: '' } }

const loading = ref(true);
const submitting = ref(false);
const error = ref('');
const successModal = ref(null);

const selectedClassObj = computed(() =>
  classes.value.find((c) => Number(c.id) === Number(selectedClassId.value))
);

const selectedStudentObj = computed(() =>
  students.value.find((s) => Number(s.id) === Number(selectedStudentId.value))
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

const teammatesToRate = computed(() => {
  if (!selectedStudentObj.value || !selectedStudentObj.value.group_id) return [];
  const gid = Number(selectedStudentObj.value.group_id);
  const myId = Number(selectedStudentObj.value.id);
  return students.value.filter(
    (s) => Number(s.group_id) === gid && Number(s.id) !== myId
  );
});

const alreadySubmittedForMyGroup = computed(() => {
  if (!selectedStudentObj.value?.group_id) return false;
  const gid = Number(selectedStudentObj.value.group_id);
  const localFlag = localStorage.getItem(`ps_ppk_group_${gid}`) === '1';
  return submittedGroupIds.value.includes(gid) || localFlag;
});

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

function sanitizeTeamScoreInput(targetId, event, isBlur = false) {
  if (!teamRatings.value[targetId]) {
    teamRatings.value[targetId] = { score: 0, note: '' };
  }
  const raw = event?.target?.value ?? teamRatings.value[targetId].score;
  if (raw === '' || raw === null || raw === undefined) {
    if (isBlur) teamRatings.value[targetId].score = 0;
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

const avgContributionGiven = computed(() => {
  if (teammatesToRate.value.length === 0) return '0.00';
  const sum = teammatesToRate.value.reduce((acc, tm) => {
    const n = Number(teamRatings.value[tm.id]?.score);
    return acc + (Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 0);
  }, 0);
  return (sum / teammatesToRate.value.length).toFixed(2);
});

function selectStudent(st) {
  selectedStudentId.value = st.id;
  studentSearch.value = `${st.nim} — ${st.name}`;
  showStudentDropdown.value = false;
  error.value = '';
}

function clearStudentSelection() {
  selectedStudentId.value = '';
  studentSearch.value = '';
  showStudentDropdown.value = true;
}

function handleSearchInput() {
  if (selectedStudentId.value) selectedStudentId.value = '';
  error.value = '';
  showStudentDropdown.value = true;
}

function handleSearchBlur() {
  setTimeout(() => {
    showStudentDropdown.value = false;
    if (!selectedStudentId.value && studentSearch.value.trim()) {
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

async function loadPpkSession(classId = '') {
  loading.value = true;
  error.value = '';
  try {
    const res = await api.getPpkSession(classId);
    classes.value = res.classes || [];
    selectedClassId.value = res.selected_class_id || '';
    students.value = res.students || [];
    submittedGroupIds.value = res.submitted_group_ids || [];
    selectedStudentId.value = '';
    studentSearch.value = '';
    teamRatings.value = {};
  } catch (err) {
    error.value = err.message || 'Gagal memuat data kelas PPK.';
  } finally {
    loading.value = false;
  }
}

function chooseClass(cid) {
  if (Number(selectedClassId.value) === Number(cid)) return;
  loadPpkSession(cid);
}

async function handleSubmit() {
  error.value = '';

  if (!selectedStudentId.value && studentSearch.value.trim()) {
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

  if (!selectedStudentId.value || !selectedStudentObj.value) {
    error.value = 'Cari dan pilih nama & NIM kamu terlebih dahulu.';
    showStudentDropdown.value = true;
    studentSectionRef.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  if (!selectedStudentObj.value.group_id) {
    error.value = 'Kamu belum terdaftar dalam kelompok mana pun.';
    return;
  }

  if (alreadySubmittedForMyGroup.value) {
    error.value = 'Perangkat ini sudah mengirimkan penilaian kontribusi untuk kelompok ini.';
    return;
  }

  if (teammatesToRate.value.length === 0) {
    error.value = 'Tidak ada teman setim lain di kelompokmu untuk dinilai.';
    return;
  }

  const ratingsPayload = [];
  for (const tm of teammatesToRate.value) {
    const entry = teamRatings.value[tm.id] || { score: 0, note: '' };
    const val = Number(entry.score);
    if (entry.score === '' || entry.score === null || !Number.isFinite(val) || val < 0 || val > 100) {
      error.value = `Nilai kontribusi untuk ${tm.name} harus berupa angka antara 0 sampai 100.`;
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
    const gid = Number(selectedStudentObj.value.group_id);
    const assessorName = selectedStudentObj.value.name;
    const groupName = selectedStudentObj.value.group_name || 'Kelompok';
    const className = selectedClassObj.value?.name || '';
    const avgScore = avgContributionGiven.value;
    const count = ratingsPayload.length;

    await api.submitPeerContributions({
      group_id: gid,
      assessor_student_id: Number(selectedStudentObj.value.id),
      ratings: ratingsPayload,
    });

    try {
      localStorage.setItem(`ps_ppk_group_${gid}`, '1');
    } catch {
      // ignore
    }

    successModal.value = {
      assessorName,
      groupName,
      className,
      score: avgScore,
      teammateCount: count,
    };

    await loadPpkSession(selectedClassId.value);
  } catch (err) {
    error.value = err.message || 'Gagal mengirim penilaian kontribusi.';
  } finally {
    submitting.value = false;
  }
}

onMounted(() => loadPpkSession());
</script>

<template>
  <div class="max-w-3xl mx-auto space-y-6">
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
      <div>
        <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-200/80 text-slate-700 text-xs font-bold mb-2">
          <Layers class="w-3.5 h-3.5" />
          <span>Pengembangan Platform Khusus (PPK)</span>
        </div>
        <h1 class="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
          Peer Assessment Kontribusi Tim
        </h1>
        <p class="text-sm text-slate-500 mt-1">
          Pilih kelas, cari nama/NIM kamu, lalu nilai kontribusi masing-masing teman setimmu secara objektif.
        </p>
      </div>

      <button
        type="button"
        @click="loadPpkSession(selectedClassId)"
        class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition cursor-pointer self-start sm:self-auto"
      >
        <RefreshCw class="w-3.5 h-3.5" :class="{ 'animate-spin': loading }" />
        <span>Muat Ulang</span>
      </button>
    </div>

    <div
      v-if="error"
      class="flex items-start gap-2.5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium"
    >
      <AlertCircle class="w-5 h-5 shrink-0 mt-0.5" />
      <span>{{ error }}</span>
    </div>

    <div
      v-if="!loading && classes.length === 0"
      class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500"
    >
      Data kelas Pengembangan Platform Khusus belum tersedia.
    </div>

    <form
      v-else
      @submit.prevent="handleSubmit"
      class="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 sm:p-7 space-y-6"
    >
      <!-- 1. Pilih Kelas PPK (Button Pills) -->
      <div class="space-y-2.5">
        <label class="block text-sm font-bold text-slate-800">
          1. Pilih Kelas (Pengembangan Platform Khusus)
        </label>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="c in classes"
            :key="c.id"
            type="button"
            @click="chooseClass(c.id)"
            class="px-4 py-2 rounded-xl text-xs sm:text-sm font-bold border transition cursor-pointer"
            :class="
              Number(selectedClassId) === Number(c.id)
                ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:bg-slate-50'
            "
          >
            {{ c.name }}
          </button>
        </div>
      </div>

      <!-- 2. Cari & Pilih Nama / NIM -->
      <div ref="studentSectionRef" class="pt-4 border-t border-slate-100 space-y-3">
        <label class="block text-sm font-bold text-slate-800">
          2. Identitas Penilai — Cari Nama atau NIM Kamu
          <span v-if="selectedClassObj" class="text-slate-500 font-semibold">
            ({{ selectedClassObj.name }})
          </span>
        </label>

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
          >
            <X class="w-4 h-4" />
          </button>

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
              :class="Number(selectedStudentId) === s.id ? 'bg-slate-100' : ''"
            >
              <div class="min-w-0">
                <div class="text-sm font-bold text-slate-900 truncate">{{ s.name }}</div>
                <div class="text-xs text-slate-500 font-mono">{{ s.nim }}</div>
              </div>
              <span
                v-if="s.group_name"
                class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-semibold shrink-0"
              >
                {{ s.group_name }}{{ s.group_topic ? ` · ${s.group_topic}` : '' }}
              </span>
            </button>
          </div>
        </div>

        <!-- Info Kelompok Terdeteksi -->
        <div
          v-if="selectedStudentObj"
          class="p-4 rounded-xl bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2"
        >
          <div>
            <div class="text-xs text-slate-300">Identitas Terpilih</div>
            <div class="font-extrabold text-sm sm:text-base">
              {{ selectedStudentObj.name }}
              <span class="font-mono text-xs text-slate-300 font-normal">({{ selectedStudentObj.nim }})</span>
            </div>
          </div>
          <div class="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-800 text-xs font-bold text-emerald-300">
            <Users class="w-3.5 h-3.5" />
            <span>
              {{ selectedStudentObj.group_name || 'Belum ada kelompok' }}
              <template v-if="selectedStudentObj.group_topic"> · {{ selectedStudentObj.group_topic }}</template>
            </span>
          </div>
        </div>
      </div>

      <!-- Jika Perangkat Sudah Pernah Submit untuk Kelompok Ini -->
      <div
        v-if="selectedStudentObj && alreadySubmittedForMyGroup"
        class="p-6 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2"
      >
        <CheckCircle2 class="w-8 h-8 text-emerald-600 mx-auto" />
        <p class="font-extrabold text-slate-900 text-sm">
          Penilaian Kontribusi untuk {{ selectedStudentObj.group_name }} Sudah Dikirim
        </p>
        <p class="text-xs text-slate-600">
          Setiap perangkat hanya dapat mengirim 1 kali penilaian kontribusi untuk kelompok ini.
        </p>
      </div>

      <!-- 3. Form Nilai Kontribusi Teman Setim -->
      <template v-else-if="selectedStudentObj">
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
            Tidak ada teman setim lain yang terdaftar di kelompok ini.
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

        <!-- Error inline di atas tombol Submit -->
        <div
          v-if="error"
          class="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs sm:text-sm font-semibold"
        >
          <AlertCircle class="w-4 h-4 shrink-0 mt-0.5" />
          <span>{{ error }}</span>
        </div>

        <!-- Submit Bar -->
        <div
          class="p-4 sm:p-5 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row items-center justify-between gap-4"
        >
          <div class="flex items-center gap-3.5">
            <div class="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center">
              <UserCheck class="w-6 h-6 text-emerald-300" />
            </div>
            <div>
              <div class="text-xs text-slate-300 font-medium">
                Rata-rata Kontribusi ({{ teammatesToRate.length }} rekan tim)
              </div>
              <div class="text-3xl font-extrabold tracking-tight mt-0.5">
                {{ avgContributionGiven }}
              </div>
            </div>
          </div>

          <button
            type="submit"
            :disabled="submitting || teammatesToRate.length === 0"
            class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-900 font-bold text-sm transition cursor-pointer shadow-sm"
          >
            <Loader2 v-if="submitting" class="w-4 h-4 animate-spin" />
            <Send v-else class="w-4 h-4" />
            <span>{{ submitting ? 'Menyimpan...' : 'Kirim Penilaian Teman Setim' }}</span>
          </button>
        </div>
      </template>

      <div v-else class="p-6 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-500">
        Pilih nama & NIM kamu di atas untuk menampilkan daftar teman setim yang perlu dinilai.
      </div>
    </form>

    <!-- MODAL KONFIRMASI SUKSES -->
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
          <h3 class="text-xl font-extrabold text-slate-900">Kontribusi Tim Terkirim!</h3>
          <p class="text-xs text-slate-500">
            Terima kasih <strong>{{ successModal.assessorName }}</strong>, penilaian untuk
            <strong>{{ successModal.teammateCount }}</strong> teman setimmu sudah tercatat.
          </p>
        </div>
        <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
          <div class="text-xs font-semibold text-slate-500">
            {{ successModal.groupName }} · {{ successModal.className }}
          </div>
          <div class="text-3xl font-extrabold text-slate-900">{{ successModal.score }}</div>
          <div class="text-[11px] text-slate-400">Rata-rata skor kontribusi yang diberikan</div>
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
