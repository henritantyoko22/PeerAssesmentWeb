import { ensureNeonTables, isNeonConfigured } from './db.js';

async function main() {
  if (!isNeonConfigured) {
    console.error('❌ DATABASE_URL belum diisi di file .env.');
    console.error('   Salin .env.example ke .env dan masukkan Connection String dari Neon Console.');
    process.exit(1);
  }

  try {
    await ensureNeonTables();
    console.log('✅ Tabel Neon PostgreSQL (classes, groups, students, assessments) berhasil diinisialisasi!');
  } catch (err) {
    console.error('❌ Gagal menginisialisasi database Neon:', err.message);
    process.exit(1);
  }
}

main();
