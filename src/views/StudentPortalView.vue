<script setup>
import { ref, onMounted } from 'vue';
import { Lock, RefreshCw } from 'lucide-vue-next';
import { api } from '../lib/api';
import AssessView from './AssessView.vue';
import PpkPeerView from './PpkPeerView.vue';

const loading = ref(true);
const activeMode = ref('iot'); // 'iot' | 'ppk' | 'closed'

async function loadMode() {
  loading.value = true;
  try {
    const res = await api.getPublicMode();
    activeMode.value = res.active_mode || 'iot';
  } catch {
    activeMode.value = 'iot';
  } finally {
    loading.value = false;
  }
}

onMounted(loadMode);
</script>

<template>
  <div v-if="loading" class="max-w-3xl mx-auto py-16 text-center text-sm text-slate-400">
    Memuat sesi penilaian aktif...
  </div>

  <AssessView v-else-if="activeMode === 'iot'" />

  <PpkPeerView v-else-if="activeMode === 'ppk'" />

  <div
    v-else
    class="max-w-lg mx-auto my-10 bg-white rounded-2xl border border-slate-200 shadow-xs p-8 text-center space-y-4"
  >
    <div class="w-14 h-14 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center mx-auto">
      <Lock class="w-7 h-7" />
    </div>
    <div class="space-y-1">
      <h1 class="text-xl font-extrabold text-slate-900">Sesi Penilaian Sedang Ditutup</h1>
      <p class="text-sm text-slate-500">
        Dosen belum mengaktifkan sesi penilaian saat ini. Silakan tunggu arahan Dosen lalu klik tombol muat ulang.
      </p>
    </div>
    <button
      type="button"
      @click="loadMode"
      class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition cursor-pointer"
    >
      <RefreshCw class="w-4 h-4" />
      <span>Muat Ulang</span>
    </button>
  </div>
</template>
