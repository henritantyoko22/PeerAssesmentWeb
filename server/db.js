import dotenv from 'dotenv';
import crypto from 'crypto';
import { neon } from '@neondatabase/serverless';

dotenv.config();

const databaseUrl = (process.env.DATABASE_URL || '').trim();
export const isNeonConfigured = Boolean(databaseUrl && databaseUrl.startsWith('postgres'));
export const ADMIN_USERNAME = (process.env.ADMIN_USERNAME || '').trim();
export const ADMIN_PASSWORD = (process.env.ADMIN_PASSWORD || '').trim();
export const SESSION_SECRET = (
  process.env.SESSION_SECRET ||
  crypto
    .createHash('sha256')
    .update(`${databaseUrl || 'local'}:${ADMIN_PASSWORD || 'peerscore-ephemeral'}`)
    .digest('hex')
).trim();

export const sql = isNeonConfigured ? neon(databaseUrl) : null;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function signAdminToken(user) {
  const payload = Buffer.from(
    JSON.stringify({
      id: Number(user.id),
      username: user.username,
      full_name: user.full_name || '',
      exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 hari
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token) {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

export async function ensureNeonTables() {
  if (!isNeonConfigured) return false;

  // Pengaturan global aplikasi (mode aktif mahasiswa: 'iot' | 'ppk' | 'closed')
  await sql`
    CREATE TABLE IF NOT EXISTS app_settings (
      key VARCHAR(64) PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    INSERT INTO app_settings (key, value)
    VALUES ('active_mode', 'iot')
    ON CONFLICT (key) DO NOTHING
  `;

  // 0. Tabel admin_users (User Management Dosen / Admin)
  await sql`
    CREATE TABLE IF NOT EXISTS admin_users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(80) NOT NULL UNIQUE,
      full_name VARCHAR(120) NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Seed admin awal HANYA jika tabel masih kosong DAN ADMIN_PASSWORD diisi di environment variable
  const existingAdmins = await sql`SELECT id FROM admin_users LIMIT 1`;
  if (existingAdmins.length === 0 && ADMIN_PASSWORD) {
    const seedUsername = ADMIN_USERNAME || 'admin';
    await sql`
      INSERT INTO admin_users (username, full_name, password_hash)
      VALUES (${seedUsername}, 'Dosen Admin', ${hashPassword(ADMIN_PASSWORD)})
      ON CONFLICT (username) DO NOTHING
    `;
  }

  // 1. Tabel classes (Kelas)
  await sql`
    CREATE TABLE IF NOT EXISTS classes (
      id SERIAL PRIMARY KEY,
      name VARCHAR(100) NOT NULL UNIQUE,
      description VARCHAR(255) NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // 2. Tabel groups (Kelompok per kelas)
  await sql`
    CREATE TABLE IF NOT EXISTS groups (
      id SERIAL PRIMARY KEY,
      class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
      name VARCHAR(120) NOT NULL,
      topic VARCHAR(255) NOT NULL,
      members TEXT NOT NULL DEFAULT '',
      status VARCHAR(20) NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'presenting', 'done')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  // Migrasi aman untuk tabel groups yang sudah terlanjur dibuat sebelumnya
  await sql`ALTER TABLE groups ADD COLUMN IF NOT EXISTS class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE`;
  await sql`ALTER TABLE groups DROP CONSTRAINT IF EXISTS groups_name_key`;
  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_group_per_class
      ON groups (class_id, LOWER(TRIM(name)))
  `;

  // 3. Tabel students (Daftar mahasiswa per kelas & kelompok)
  await sql`
    CREATE TABLE IF NOT EXISTS students (
      id SERIAL PRIMARY KEY,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
      nim VARCHAR(60) NOT NULL,
      name VARCHAR(120) NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_student_nim_per_class
      ON students (class_id, LOWER(TRIM(nim)))
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_students_class_id ON students (class_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_students_group_id ON students (group_id)`;

  // 4. Tabel assessments (Penilaian individu per kelompok)
  await sql`
    CREATE TABLE IF NOT EXISTS assessments (
      id SERIAL PRIMARY KEY,
      group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      assessor_student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
      assessor_name VARCHAR(120) NOT NULL,
      assessor_nim VARCHAR(60) NOT NULL DEFAULT '',
      assessor_group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
      score_materi NUMERIC(5, 2) NOT NULL CHECK (score_materi >= 0 AND score_materi <= 100),
      score_penyampaian NUMERIC(5, 2) NOT NULL CHECK (score_penyampaian >= 0 AND score_penyampaian <= 100),
      score_visual NUMERIC(5, 2) NOT NULL CHECK (score_visual >= 0 AND score_visual <= 100),
      score_kompak NUMERIC(5, 2) NOT NULL CHECK (score_kompak >= 0 AND score_kompak <= 100),
      total_score NUMERIC(5, 2) NOT NULL CHECK (total_score >= 0 AND total_score <= 100),
      comment TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`ALTER TABLE assessments ADD COLUMN IF NOT EXISTS assessor_student_id INTEGER REFERENCES students(id) ON DELETE SET NULL`;
  await sql`ALTER TABLE assessments ADD COLUMN IF NOT EXISTS device_id VARCHAR(120) NOT NULL DEFAULT ''`;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_assessor_per_group
      ON assessments (group_id, LOWER(TRIM(assessor_name)))
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_device_per_group
      ON assessments (group_id, device_id)
      WHERE device_id <> ''
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_assessments_group_id
      ON assessments (group_id)
  `;

  // 5. Tabel peer_contributions (Penilaian kontribusi antar teman setim)
  await sql`
    CREATE TABLE IF NOT EXISTS peer_contributions (
      id SERIAL PRIMARY KEY,
      group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      assessor_student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      target_student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      score NUMERIC(5, 2) NOT NULL CHECK (score >= 0 AND score <= 100),
      note TEXT NOT NULL DEFAULT '',
      device_id VARCHAR(120) NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      CHECK (assessor_student_id <> target_student_id)
    )
  `;

  await sql`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_peer_contribution
      ON peer_contributions (group_id, assessor_student_id, target_student_id)
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_peer_contributions_group_id
      ON peer_contributions (group_id)
  `;

  // Jika ada kelompok lama tanpa class_id, buat kelas default & tautkan
  const orphanGroups = await sql`SELECT id FROM groups WHERE class_id IS NULL LIMIT 1`;
  if (orphanGroups.length > 0) {
    const defaultCls = await sql`
      INSERT INTO classes (name, description)
      VALUES ('Kelas Umum', 'Kelas default untuk kelompok yang sudah ada')
      ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
      RETURNING id
    `;
    await sql`UPDATE groups SET class_id = ${defaultCls[0].id} WHERE class_id IS NULL`;
  }

  return true;
}

// In-memory demo store (jika DATABASE_URL belum diatur di .env)
const demoState = {
  nextAdminId: 2,
  nextClassId: 3,
  nextGroupId: 5,
  nextStudentId: 13,
  nextAssessmentId: 6,
  nextContributionId: 1,
  active_mode: 'iot',
  peer_contributions: [],
  admin_users: [
    {
      id: 1,
      username: 'admin',
      full_name: 'Dosen Admin',
      password_hash: hashPassword(ADMIN_PASSWORD),
      created_at: new Date().toISOString(),
    },
  ],
  classes: [
    {
      id: 1,
      name: 'IF-A 2026',
      description: 'Pemrograman Web Lanjut - Kelas A',
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      name: 'IF-B 2026',
      description: 'Pemrograman Web Lanjut - Kelas B',
      created_at: new Date().toISOString(),
    },
  ],
  groups: [
    {
      id: 1,
      class_id: 1,
      name: 'Kelompok 1',
      topic: 'Arsitektur Microservices & Cloud Native',
      members: 'Andi Pratama, Bela Kartika, Citra Dewi',
      status: 'done',
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      class_id: 1,
      name: 'Kelompok 2',
      topic: 'Implementasi Machine Learning untuk Deteksi Fraud',
      members: 'Dimas Saputra, Eka Putri, Fajar Nugroho',
      status: 'presenting',
      created_at: new Date().toISOString(),
    },
    {
      id: 3,
      class_id: 1,
      name: 'Kelompok 3',
      topic: 'Keamanan Aplikasi Web & OWASP Top 10',
      members: 'Gita Lestari, Hendra Wijaya, Intan Permata',
      status: 'done',
      created_at: new Date().toISOString(),
    },
    {
      id: 4,
      class_id: 2,
      name: 'Kelompok 1',
      topic: 'Optimasi Query PostgreSQL di Neon Serverless',
      members: 'Joko Susilo, Kartika Sari, Lukman Hakim',
      status: 'presenting',
      created_at: new Date().toISOString(),
    },
  ],
  students: [
    { id: 1, class_id: 1, group_id: 1, nim: '23010001', name: 'Andi Pratama' },
    { id: 2, class_id: 1, group_id: 1, nim: '23010002', name: 'Bela Kartika' },
    { id: 3, class_id: 1, group_id: 1, nim: '23010003', name: 'Citra Dewi' },
    { id: 4, class_id: 1, group_id: 2, nim: '23010004', name: 'Dimas Saputra' },
    { id: 5, class_id: 1, group_id: 2, nim: '23010005', name: 'Eka Putri' },
    { id: 6, class_id: 1, group_id: 2, nim: '23010006', name: 'Fajar Nugroho' },
    { id: 7, class_id: 1, group_id: 3, nim: '23010007', name: 'Gita Lestari' },
    { id: 8, class_id: 1, group_id: 3, nim: '23010008', name: 'Hendra Wijaya' },
    { id: 9, class_id: 1, group_id: 3, nim: '23010009', name: 'Intan Permata' },
    { id: 10, class_id: 2, group_id: 4, nim: '23020001', name: 'Joko Susilo' },
    { id: 11, class_id: 2, group_id: 4, nim: '23020002', name: 'Kartika Sari' },
    { id: 12, class_id: 2, group_id: 4, nim: '23020003', name: 'Lukman Hakim' },
  ],
  assessments: [
    {
      id: 1,
      group_id: 1,
      assessor_student_id: 4,
      assessor_name: 'Dimas Saputra',
      assessor_nim: '23010004',
      assessor_group_id: 2,
      score_materi: 92,
      score_penyampaian: 88,
      score_visual: 90,
      score_kompak: 91,
      total_score: 90.4,
      comment: 'Penjelasan arsitektur sangat runtut.',
      created_at: new Date().toISOString(),
    },
    {
      id: 2,
      group_id: 1,
      assessor_student_id: 7,
      assessor_name: 'Gita Lestari',
      assessor_nim: '23010007',
      assessor_group_id: 3,
      score_materi: 90,
      score_penyampaian: 92,
      score_visual: 88,
      score_kompak: 94,
      total_score: 90.9,
      comment: 'Sesi Q&A sangat kompak!',
      created_at: new Date().toISOString(),
    },
    {
      id: 3,
      group_id: 2,
      assessor_student_id: 1,
      assessor_name: 'Andi Pratama',
      assessor_nim: '23010001',
      assessor_group_id: 1,
      score_materi: 85,
      score_penyampaian: 84,
      score_visual: 86,
      score_kompak: 82,
      total_score: 84.35,
      comment: 'Demo model ML berjalan lancar.',
      created_at: new Date().toISOString(),
    },
    {
      id: 4,
      group_id: 3,
      assessor_student_id: 2,
      assessor_name: 'Bela Kartika',
      assessor_nim: '23010002',
      assessor_group_id: 1,
      score_materi: 76,
      score_penyampaian: 74,
      score_visual: 72,
      score_kompak: 78,
      total_score: 75.1,
      comment: 'Slide agak padat, bisa diringkas lagi.',
      created_at: new Date().toISOString(),
    },
    {
      id: 5,
      group_id: 3,
      assessor_student_id: 5,
      assessor_name: 'Eka Putri',
      assessor_nim: '23010005',
      assessor_group_id: 2,
      score_materi: 78,
      score_penyampaian: 75,
      score_visual: 70,
      score_kompak: 76,
      total_score: 75.25,
      comment: 'Perlu latihan transisi antar pemateri.',
      created_at: new Date().toISOString(),
    },
  ],
};

export function getDemoState() {
  return demoState;
}
