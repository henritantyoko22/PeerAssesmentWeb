-- Schema Database Peer Assessment (Multi-Kelas, Mahasiswa, Kelompok, & Penilaian)
-- Untuk Neon Console (PostgreSQL)

CREATE TABLE IF NOT EXISTS app_settings (
  key VARCHAR(64) PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO app_settings (key, value)
VALUES ('active_mode', 'iot')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS admin_users (
  id SERIAL PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS classes (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL UNIQUE,
  description VARCHAR(255) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS groups (
  id SERIAL PRIMARY KEY,
  class_id INTEGER REFERENCES classes(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  topic VARCHAR(255) NOT NULL,
  members TEXT NOT NULL DEFAULT '',
  status VARCHAR(20) NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'presenting', 'done')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_group_per_class
  ON groups (class_id, LOWER(TRIM(name)));

CREATE TABLE IF NOT EXISTS students (
  id SERIAL PRIMARY KEY,
  class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  group_id INTEGER REFERENCES groups(id) ON DELETE SET NULL,
  nim VARCHAR(60) NOT NULL,
  name VARCHAR(120) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_student_nim_per_class
  ON students (class_id, LOWER(TRIM(nim)));

CREATE INDEX IF NOT EXISTS idx_students_class_id ON students (class_id);
CREATE INDEX IF NOT EXISTS idx_students_group_id ON students (group_id);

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
  device_id VARCHAR(120) NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_assessor_per_group
  ON assessments (group_id, LOWER(TRIM(assessor_name)));

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_device_per_group
  ON assessments (group_id, device_id)
  WHERE device_id <> '';

CREATE INDEX IF NOT EXISTS idx_assessments_group_id
  ON assessments (group_id);

-- Penilaian kontribusi antar teman setim (intra-team peer assessment)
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
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_peer_contribution
  ON peer_contributions (group_id, assessor_student_id, target_student_id);

CREATE INDEX IF NOT EXISTS idx_peer_contributions_group_id
  ON peer_contributions (group_id);
