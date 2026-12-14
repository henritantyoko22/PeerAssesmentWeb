import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import {
  sql,
  isNeonConfigured,
  ensureNeonTables,
  getDemoState,
  hashPassword,
  verifyPassword,
  signAdminToken,
  verifyAdminToken,
} from './db.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3001);
const SESSION_COOKIE_NAME = 'ps_admin_session';
const DEVICE_COOKIE_NAME = 'ps_device_id';

app.disable('x-powered-by');
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(express.json({ limit: '5mb' }));

// Security headers & no-store untuk semua API response
app.use('/api', (_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

// Rate limiter sederhana in-memory untuk mencegah brute-force login admin
const loginAttempts = new Map();
const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;

function getClientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket?.remoteAddress || 'unknown';
}

function checkLoginRateLimit(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    return { allowed: true };
  }
  if (rec.count >= MAX_LOGIN_ATTEMPTS) {
    return { allowed: false, retryAfterSec: Math.ceil((rec.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

function recordFailedLogin(ip) {
  const now = Date.now();
  const rec = loginAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
  } else {
    rec.count += 1;
  }
}

function clearLoginAttempts(ip) {
  loginAttempts.delete(ip);
}

function parseCookies(req) {
  const header = String(req.headers.cookie || '');
  const result = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

function setSessionCookie(res, token) {
  const isProd = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${60 * 60 * 24 * 7}`,
  ];
  if (isProd) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function clearSessionCookie(res) {
  const isProd = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0',
  ];
  if (isProd) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}

function extractSessionToken(req) {
  const cookies = parseCookies(req);
  if (cookies[SESSION_COOKIE_NAME]) return cookies[SESSION_COOKIE_NAME];
  return '';
}

function getOrCreateDeviceId(req, res) {
  const cookies = parseCookies(req);
  const cookieDeviceId = String(cookies[DEVICE_COOKIE_NAME] || '').trim();
  const headerDeviceKey = String(req.headers['x-device-key'] || '').trim().slice(0, 80);

  if (cookieDeviceId) {
    return cookieDeviceId;
  }

  const newDeviceId = headerDeviceKey || crypto.randomUUID();
  const isProd = Boolean(process.env.VERCEL || process.env.NODE_ENV === 'production');
  const attrs = [
    `${DEVICE_COOKIE_NAME}=${encodeURIComponent(newDeviceId)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${60 * 60 * 24 * 365}`,
  ];
  if (isProd) attrs.push('Secure');
  const existing = res.getHeader('Set-Cookie');
  if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, attrs.join('; ')]);
  } else if (existing) {
    res.setHeader('Set-Cookie', [String(existing), attrs.join('; ')]);
  } else {
    res.setHeader('Set-Cookie', attrs.join('; '));
  }
  return newDeviceId;
}

// ==========================================
// HELPERS & MIDDLEWARE
// ==========================================

function requireAdmin(req, res, next) {
  const token = extractSessionToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Akses ditolak.' });
  }

  const decoded = verifyAdminToken(token);
  if (!decoded) {
    clearSessionCookie(res);
    return res.status(401).json({ error: 'Sesi tidak valid.' });
  }

  // Token sudah ditandatangani HMAC-SHA256 & disimpan di HttpOnly Cookie — verifikasi 0ms tanpa extra DB round-trip
  req.adminUser = {
    id: Number(decoded.id),
    username: decoded.username,
    full_name: decoded.full_name || '',
  };
  next();
}

function calculateWeightedScore(materi, penyampaian, visual) {
  const total = materi * 0.35 + penyampaian * 0.35 + visual * 0.3;
  return Number(total.toFixed(2));
}

function validateScore(value, fieldName) {
  if (value === '' || value === null || value === undefined) {
    throw new Error(`Nilai ${fieldName} wajib diisi (0 sampai 100).`);
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw new Error(`Nilai ${fieldName} harus berupa angka antara 0 sampai 100.`);
  }
  return Number(num.toFixed(2));
}

// Normalisasi payload JSON import agar mendukung format `groups` maupun flat `students`
function normalizeImportPayload(body) {
  const items = Array.isArray(body) ? body : [body];
  const normalizedClasses = [];

  for (const item of items) {
    if (!item || typeof item !== 'object') {
      throw new Error('Format JSON tidak valid. Harus berupa object kelas atau array kelas.');
    }

    const className = String(item.class_name || item.kelas || item.class || '').trim();
    const description = String(item.description || item.deskripsi || '').trim();

    if (!className) {
      throw new Error('Field "class_name" (nama kelas) wajib diisi pada JSON.');
    }

    const groupMap = new Map();
    const unassignedStudents = [];

    // Format 1: { class_name, groups: [ { name, topic, members: [{ nim, name }] } ] }
    if (Array.isArray(item.groups)) {
      for (const g of item.groups) {
        const gName = String(g.name || g.kelompok || '').trim();
        if (!gName) throw new Error(`Ada kelompok tanpa "name" di kelas ${className}.`);
        const isNoGroup = ['no group', 'tanpa kelompok', 'belum ada kelompok', '-'].includes(
          gName.toLowerCase()
        );
        const gTopic = String(g.topic || g.topik || `Presentasi ${gName}`).trim();
        const key = gName.toLowerCase();

        if (!isNoGroup && !groupMap.has(key)) {
          groupMap.set(key, { name: gName, topic: gTopic, members: [] });
        }
        const targetList = isNoGroup ? unassignedStudents : groupMap.get(key).members;
        if (Array.isArray(g.members)) {
          for (const m of g.members) {
            if (typeof m === 'string') {
              const sName = m.trim();
              if (sName) targetList.push({ nim: sName.toLowerCase().replace(/\s+/g, '-'), name: sName });
            } else if (m && typeof m === 'object') {
              const sName = String(m.name || m.nama || '').trim();
              const sNim = String(m.nim || m.id || '').trim() || sName.toLowerCase().replace(/\s+/g, '-');
              if (sName) targetList.push({ nim: sNim, name: sName });
            }
          }
        }
      }
    }

    // Format 2: { class_name, students: [ { nim, name, group?, topic? } ] }
    if (Array.isArray(item.students)) {
      for (const s of item.students) {
        const sName = String(s.name || s.nama || '').trim();
        const sNim = String(s.nim || s.id || '').trim() || sName.toLowerCase().replace(/\s+/g, '-');
        const gName = String(s.group || s.kelompok || '').trim();
        const isNoGroup =
          !gName ||
          ['no group', 'tanpa kelompok', 'belum ada kelompok', '-'].includes(gName.toLowerCase());

        if (!sName) {
          throw new Error(`Setiap mahasiswa di array "students" wajib memiliki "name".`);
        }

        if (isNoGroup) {
          unassignedStudents.push({ nim: sNim, name: sName });
        } else {
          const gTopic = String(s.topic || s.topik || `Presentasi ${gName}`).trim();
          const key = gName.toLowerCase();
          if (!groupMap.has(key)) {
            groupMap.set(key, { name: gName, topic: gTopic, members: [] });
          }
          groupMap.get(key).members.push({ nim: sNim, name: sName });
        }
      }
    }

    // Format opsional: unassigned_students: [{ nim, name }]
    if (Array.isArray(item.unassigned_students)) {
      for (const m of item.unassigned_students) {
        const sName = String(m?.name || m?.nama || (typeof m === 'string' ? m : '')).trim();
        const sNim =
          String(m?.nim || m?.id || '').trim() || sName.toLowerCase().replace(/\s+/g, '-');
        if (sName) unassignedStudents.push({ nim: sNim, name: sName });
      }
    }

    const groups = Array.from(groupMap.values());
    if (groups.length === 0 && unassignedStudents.length === 0) {
      throw new Error(`Kelas "${className}" belum memiliki data "groups" atau "students".`);
    }

    normalizedClasses.push({
      class_name: className,
      description,
      groups,
      unassigned_students: unassignedStudents,
    });
  }

  return normalizedClasses;
}

function buildDashboardData(classes, groups, students, assessments, filterClassId = null) {
  const classMap = new Map(classes.map((c) => [Number(c.id), c]));

  const filteredGroups = filterClassId
    ? groups.filter((g) => Number(g.class_id) === Number(filterClassId))
    : groups;

  const allowedGroupIds = new Set(filteredGroups.map((g) => Number(g.id)));
  const filteredAssessments = assessments.filter((a) =>
    allowedGroupIds.has(Number(a.group_id))
  );
  const filteredStudents = filterClassId
    ? students.filter((s) => Number(s.class_id) === Number(filterClassId))
    : students;

  const byGroup = new Map();
  for (const a of filteredAssessments) {
    const gid = Number(a.group_id);
    if (!byGroup.has(gid)) byGroup.set(gid, []);
    byGroup.get(gid).push(a);
  }

  const studentsByGroup = new Map();
  for (const s of filteredStudents) {
    const gid = Number(s.group_id);
    if (!gid) continue;
    if (!studentsByGroup.has(gid)) studentsByGroup.set(gid, []);
    studentsByGroup.get(gid).push(s);
  }

  const groupStats = filteredGroups.map((g) => {
    const gid = Number(g.id);
    const list = byGroup.get(gid) || [];
    const memberStudents = studentsByGroup.get(gid) || [];
    const count = list.length;

    const avg = (key) =>
      count === 0
        ? null
        : Number(
            (list.reduce((sum, item) => sum + Number(item[key]), 0) / count).toFixed(2)
          );

    const avgTotal = avg('total_score');
    const cls = classMap.get(Number(g.class_id));

    return {
      id: gid,
      class_id: g.class_id ? Number(g.class_id) : null,
      class_name: cls?.name || 'Tanpa Kelas',
      name: g.name,
      topic: g.topic,
      members:
        memberStudents.length > 0
          ? memberStudents.map((s) => s.name).join(', ')
          : g.members || '',
      student_count: memberStudents.length,
      students: memberStudents,
      status: g.status,
      created_at: g.created_at,
      assessment_count: count,
      avg_total: avgTotal,
      avg_materi: avg('score_materi'),
      avg_penyampaian: avg('score_penyampaian'),
      avg_visual: avg('score_visual'),
      avg_kompak: avg('score_kompak'),
      min_individual:
        count === 0
          ? null
          : Number(Math.min(...list.map((i) => Number(i.total_score))).toFixed(2)),
      max_individual:
        count === 0
          ? null
          : Number(Math.max(...list.map((i) => Number(i.total_score))).toFixed(2)),
    };
  });

  const rankedGroups = [...groupStats].sort((a, b) => {
    if (a.avg_total === null && b.avg_total === null) return a.id - b.id;
    if (a.avg_total === null) return 1;
    if (b.avg_total === null) return -1;
    if (b.avg_total !== a.avg_total) return b.avg_total - a.avg_total;
    return b.assessment_count - a.assessment_count;
  });

  const scoredGroups = rankedGroups.filter((g) => g.avg_total !== null);
  const highestGroup = scoredGroups.length > 0 ? scoredGroups[0] : null;
  const lowestGroup =
    scoredGroups.length > 0 ? scoredGroups[scoredGroups.length - 1] : null;

  const overallAverage =
    scoredGroups.length > 0
      ? Number(
          (
            scoredGroups.reduce((sum, g) => sum + g.avg_total, 0) / scoredGroups.length
          ).toFixed(2)
        )
      : null;

  const presentingGroups = groupStats.filter((g) => g.status === 'presenting');

  // Ringkasan per kelas untuk dropdown filter
  const classSummaries = classes.map((c) => {
    const cid = Number(c.id);
    const cGroups = groups.filter((g) => Number(g.class_id) === cid);
    const cGroupIds = new Set(cGroups.map((g) => Number(g.id)));
    const cStudents = students.filter((s) => Number(s.class_id) === cid);
    const cAssessments = assessments.filter((a) => cGroupIds.has(Number(a.group_id)));
    return {
      id: cid,
      name: c.name,
      description: c.description || '',
      group_count: cGroups.length,
      student_count: cStudents.length,
      assessment_count: cAssessments.length,
    };
  });

  return {
    classes: classSummaries,
    summary: {
      total_groups: filteredGroups.length,
      total_students: filteredStudents.length,
      scored_groups: scoredGroups.length,
      total_assessments: filteredAssessments.length,
      overall_average: overallAverage,
      highest_group: highestGroup,
      lowest_group: lowestGroup,
      presenting_group: presentingGroups[0] || null,
      presenting_groups: presentingGroups,
    },
    groups: rankedGroups,
  };
}

// ==========================================
// AUTH & USER MANAGEMENT ROUTES (DOSEN / ADMIN)
// ==========================================

app.post('/api/admin/login', async (req, res) => {
  try {
    const ip = getClientIp(req);
    const rate = checkLoginRateLimit(ip);
    if (!rate.allowed) {
      return res.status(429).json({
        error: 'Terlalu banyak percobaan login gagal. Coba lagi beberapa menit lagi.',
      });
    }

    const username = String(req.body.username || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!username || !password) {
      return res.status(400).json({ error: 'Username dan password wajib diisi.' });
    }

    let user = null;
    if (isNeonConfigured) {
      const rows = await sql`
        SELECT * FROM admin_users WHERE LOWER(TRIM(username)) = ${username}
      `;
      user = rows[0] || null;
    } else {
      const demo = getDemoState();
      user =
        demo.admin_users.find((u) => u.username.trim().toLowerCase() === username) ||
        null;
    }

    if (!user || !verifyPassword(password, user.password_hash)) {
      recordFailedLogin(ip);
      return res.status(401).json({ error: 'Username atau password salah.' });
    }

    clearLoginAttempts(ip);
    const safeUser = {
      id: Number(user.id),
      username: user.username,
      full_name: user.full_name || '',
    };
    const token = signAdminToken(safeUser);
    setSessionCookie(res, token);
    // Token disimpan di HttpOnly Cookie, TIDAK dikirim di JSON body
    return res.json({ authenticated: true, user: safeUser });
  } catch (err) {
    console.error('POST /api/admin/login error:', err);
    res.status(500).json({ error: 'Gagal melakukan login.' });
  }
});

app.post('/api/admin/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

app.get('/api/admin/verify', async (req, res) => {
  try {
    const token = extractSessionToken(req);
    const decoded = verifyAdminToken(token);
    if (!decoded) return res.json({ authenticated: false, user: null });

    if (isNeonConfigured) {
      const rows = await sql`
        SELECT id, username, full_name FROM admin_users WHERE id = ${decoded.id}
      `;
      if (rows.length === 0) {
        clearSessionCookie(res);
        return res.json({ authenticated: false, user: null });
      }
      return res.json({ authenticated: true, user: rows[0], neon_configured: true });
    }

    const demo = getDemoState();
    const found = demo.admin_users.find((u) => u.id === decoded.id);
    if (!found) {
      clearSessionCookie(res);
      return res.json({ authenticated: false, user: null });
    }
    return res.json({
      authenticated: true,
      user: { id: found.id, username: found.username, full_name: found.full_name },
      neon_configured: false,
    });
  } catch {
    res.json({ authenticated: false, user: null });
  }
});

app.get('/api/admin/users', requireAdmin, async (_req, res) => {
  try {
    if (isNeonConfigured) {
      const rows = await sql`
        SELECT id, username, full_name, created_at
        FROM admin_users
        ORDER BY id ASC
      `;
      return res.json({ users: rows });
    }

    const demo = getDemoState();
    return res.json({
      users: demo.admin_users.map(({ id, username, full_name, created_at }) => ({
        id,
        username,
        full_name,
        created_at,
      })),
    });
  } catch (err) {
    console.error('GET /api/admin/users error:', err);
    res.status(500).json({ error: 'Gagal memuat daftar user admin.' });
  }
});

app.post('/api/admin/users', requireAdmin, async (req, res) => {
  try {
    const username = String(req.body.username || '').trim();
    const full_name = String(req.body.full_name || '').trim();
    const password = String(req.body.password || '');

    if (!username || username.length < 3 || /\s/.test(username)) {
      return res.status(400).json({
        error: 'Username minimal 3 karakter dan tidak boleh mengandung spasi.',
      });
    }
    if (!password || password.length < 4) {
      return res.status(400).json({ error: 'Password minimal 4 karakter.' });
    }

    const password_hash = hashPassword(password);

    if (isNeonConfigured) {
      const existing = await sql`
        SELECT id FROM admin_users WHERE LOWER(TRIM(username)) = LOWER(TRIM(${username}))
      `;
      if (existing.length > 0) {
        return res.status(409).json({ error: `Username "${username}" sudah digunakan.` });
      }
      const rows = await sql`
        INSERT INTO admin_users (username, full_name, password_hash)
        VALUES (${username}, ${full_name}, ${password_hash})
        RETURNING id, username, full_name, created_at
      `;
      return res.status(201).json({ user: rows[0] });
    }

    const demo = getDemoState();
    if (demo.admin_users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      return res.status(409).json({ error: `Username "${username}" sudah digunakan.` });
    }
    const created = {
      id: demo.nextAdminId++,
      username,
      full_name,
      password_hash,
      created_at: new Date().toISOString(),
    };
    demo.admin_users.push(created);
    return res.status(201).json({
      user: {
        id: created.id,
        username: created.username,
        full_name: created.full_name,
        created_at: created.created_at,
      },
    });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Username sudah digunakan.' });
    }
    console.error('POST /api/admin/users error:', err);
    res.status(500).json({ error: 'Gagal menambahkan user admin.' });
  }
});

app.patch('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID user tidak valid.' });

    const { username, full_name, password } = req.body;
    if (username !== undefined) {
      const trimmed = String(username).trim();
      if (!trimmed || trimmed.length < 3 || /\s/.test(trimmed)) {
        return res.status(400).json({
          error: 'Username minimal 3 karakter dan tidak boleh mengandung spasi.',
        });
      }
    }
    if (password !== undefined && password !== '' && String(password).length < 4) {
      return res.status(400).json({ error: 'Password baru minimal 4 karakter.' });
    }

    if (isNeonConfigured) {
      const existing = await sql`SELECT * FROM admin_users WHERE id = ${id}`;
      if (existing.length === 0) return res.status(404).json({ error: 'User admin tidak ditemukan.' });

      const current = existing[0];
      const nextUsername = username !== undefined ? String(username).trim() : current.username;
      const nextFullName = full_name !== undefined ? String(full_name).trim() : current.full_name;
      const nextHash =
        password !== undefined && password !== ''
          ? hashPassword(password)
          : current.password_hash;

      const conflict = await sql`
        SELECT id FROM admin_users
        WHERE LOWER(TRIM(username)) = LOWER(TRIM(${nextUsername})) AND id <> ${id}
      `;
      if (conflict.length > 0) {
        return res.status(409).json({ error: `Username "${nextUsername}" sudah digunakan.` });
      }

      const updated = await sql`
        UPDATE admin_users
        SET username = ${nextUsername}, full_name = ${nextFullName}, password_hash = ${nextHash}
        WHERE id = ${id}
        RETURNING id, username, full_name, created_at
      `;
      return res.json({ user: updated[0] });
    }

    const demo = getDemoState();
    const user = demo.admin_users.find((u) => u.id === id);
    if (!user) return res.status(404).json({ error: 'User admin tidak ditemukan.' });

    const nextUsername = username !== undefined ? String(username).trim() : user.username;
    if (
      demo.admin_users.some(
        (u) => u.id !== id && u.username.toLowerCase() === nextUsername.toLowerCase()
      )
    ) {
      return res.status(409).json({ error: `Username "${nextUsername}" sudah digunakan.` });
    }
    user.username = nextUsername;
    if (full_name !== undefined) user.full_name = String(full_name).trim();
    if (password !== undefined && password !== '') {
      user.password_hash = hashPassword(password);
    }

    return res.json({
      user: {
        id: user.id,
        username: user.username,
        full_name: user.full_name,
        created_at: user.created_at,
      },
    });
  } catch (err) {
    console.error('PATCH /api/admin/users/:id error:', err);
    res.status(500).json({ error: 'Gagal memperbarui user admin.' });
  }
});

app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID user tidak valid.' });

    if (Number(req.adminUser.id) === id) {
      return res.status(400).json({
        error: 'Kamu tidak bisa menghapus akun admin yang sedang kamu gunakan untuk login.',
      });
    }

    if (isNeonConfigured) {
      const countRows = await sql`SELECT COUNT(*)::int AS cnt FROM admin_users`;
      if ((countRows[0]?.cnt || 0) <= 1) {
        return res.status(400).json({ error: 'Minimal harus tersisa 1 akun admin.' });
      }
      const deleted = await sql`DELETE FROM admin_users WHERE id = ${id} RETURNING id`;
      if (deleted.length === 0) return res.status(404).json({ error: 'User admin tidak ditemukan.' });
      return res.json({ deleted: true, id });
    }

    const demo = getDemoState();
    if (demo.admin_users.length <= 1) {
      return res.status(400).json({ error: 'Minimal harus tersisa 1 akun admin.' });
    }
    const idx = demo.admin_users.findIndex((u) => u.id === id);
    if (idx === -1) return res.status(404).json({ error: 'User admin tidak ditemukan.' });
    demo.admin_users.splice(idx, 1);
    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/admin/users/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus user admin.' });
  }
});

// ==========================================
// HEALTH & DASHBOARD
// ==========================================

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Mode aktif halaman Mahasiswa (diatur oleh Admin: 'iot' | 'ppk' | 'closed')
app.get('/api/public/mode', async (_req, res) => {
  try {
    if (isNeonConfigured) {
      try {
        const rows = await sql`
          SELECT value FROM app_settings WHERE key = 'active_mode' LIMIT 1
        `;
        const mode = rows[0]?.value || 'iot';
        return res.json({
          active_mode: ['iot', 'ppk', 'closed'].includes(mode) ? mode : 'iot',
        });
      } catch {
        // Fallback aman jika tabel app_settings belum dimigrasi
        return res.json({ active_mode: 'iot' });
      }
    }
    const demo = getDemoState();
    return res.json({ active_mode: demo.active_mode || 'iot' });
  } catch {
    return res.json({ active_mode: 'iot' });
  }
});

// Admin mengatur mode aktif mahasiswa ('iot' | 'ppk' | 'closed')
app.patch('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const active_mode = String(req.body.active_mode || '').trim().toLowerCase();
    if (!['iot', 'ppk', 'closed'].includes(active_mode)) {
      return res.status(400).json({ error: 'Mode tidak valid. Gunakan iot, ppk, atau closed.' });
    }

    if (isNeonConfigured) {
      await sql`
        CREATE TABLE IF NOT EXISTS app_settings (
          key VARCHAR(64) PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        INSERT INTO app_settings (key, value, updated_at)
        VALUES ('active_mode', ${active_mode}, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
      `;
      return res.json({ ok: true, active_mode });
    }

    const demo = getDemoState();
    demo.active_mode = active_mode;
    return res.json({ ok: true, active_mode });
  } catch (err) {
    console.error('PATCH /api/admin/settings error:', err);
    res.status(500).json({ error: 'Gagal mengubah mode aktif.' });
  }
});

// Sesi aktif untuk halaman Mahasiswa: otomatis mengembalikan kelompok yang sedang maju + daftar mahasiswa kelasnya
app.get('/api/active-session', async (req, res) => {
  try {
    const deviceId = getOrCreateDeviceId(req, res);

    if (isNeonConfigured) {
      const presentingRows = await sql`
        SELECT g.*, c.name AS class_name, c.description AS class_description
        FROM groups g
        LEFT JOIN classes c ON c.id = g.class_id
        WHERE g.status = 'presenting'
        ORDER BY g.id ASC
        LIMIT 1
      `;
      if (presentingRows.length === 0) {
        return res.json({ presenting_group: null, students: [], already_scored: false });
      }
      const grp = presentingRows[0];
      const [students, countRows, deviceScoredRows, deviceContribRows] = await Promise.all([
        sql`
          SELECT s.*, g.name AS group_name
          FROM students s
          LEFT JOIN groups g ON g.id = s.group_id
          WHERE s.class_id = ${grp.class_id}
          ORDER BY s.name ASC
        `,
        sql`SELECT COUNT(*)::int AS cnt FROM assessments WHERE group_id = ${grp.id}`,
        sql`
          SELECT id FROM assessments
          WHERE group_id = ${grp.id} AND device_id = ${deviceId}
          LIMIT 1
        `,
        sql`
          SELECT id FROM peer_contributions
          WHERE group_id = ${grp.id} AND device_id = ${deviceId}
          LIMIT 1
        `,
      ]);
      const groupMembers = students.filter((s) => Number(s.group_id) === Number(grp.id));
      const scoredMode =
        deviceScoredRows.length > 0
          ? 'presentation'
          : deviceContribRows.length > 0
            ? 'team'
            : null;
      return res.json({
        already_scored: Boolean(scoredMode),
        scored_mode: scoredMode,
        presenting_group: {
          id: Number(grp.id),
          name: grp.name,
          topic: grp.topic,
          class_name: grp.class_name || '',
          members:
            groupMembers.length > 0
              ? groupMembers.map((s) => s.name).join(', ')
              : grp.members || '',
          assessment_count: countRows[0]?.cnt || 0,
        },
        students: students.map((s) => ({
          id: Number(s.id),
          nim: s.nim,
          name: s.name,
          group_id: s.group_id ? Number(s.group_id) : null,
          group_name: s.group_name || null,
        })),
      });
    }

    const demo = getDemoState();
    const grp = demo.groups.find((g) => g.status === 'presenting');
    if (!grp) return res.json({ presenting_group: null, students: [], already_scored: false });
    const cls = demo.classes.find((c) => c.id === grp.class_id);
    const students = demo.students
      .filter((s) => s.class_id === grp.class_id)
      .map((s) => ({
        ...s,
        group_name: demo.groups.find((g) => g.id === s.group_id)?.name || null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const assessmentCount = demo.assessments.filter((a) => a.group_id === grp.id).length;
    const alreadyScoredPresentation = demo.assessments.some(
      (a) => a.group_id === grp.id && a.device_id === deviceId
    );
    const alreadyScoredTeam = (demo.peer_contributions || []).some(
      (c) => c.group_id === grp.id && c.device_id === deviceId
    );
    const scoredMode = alreadyScoredPresentation
      ? 'presentation'
      : alreadyScoredTeam
        ? 'team'
        : null;

    return res.json({
      already_scored: Boolean(scoredMode),
      scored_mode: scoredMode,
      presenting_group: {
        id: grp.id,
        name: grp.name,
        topic: grp.topic,
        members: grp.members,
        class_name: cls?.name || 'Tanpa Kelas',
        assessment_count: assessmentCount,
      },
      students,
    });
  } catch (err) {
    console.error('GET /api/active-session error:', err);
    res.status(500).json({ error: 'Gagal memuat sesi presentasi aktif.' });
  }
});

app.get('/api/dashboard', requireAdmin, async (req, res) => {
  try {
    const classId = req.query.class_id ? Number(req.query.class_id) : null;

    if (isNeonConfigured) {
      const [classes, groups, students, assessments] = await Promise.all([
        sql`SELECT * FROM classes ORDER BY name ASC`,
        sql`SELECT * FROM groups ORDER BY id ASC`,
        sql`SELECT * FROM students ORDER BY name ASC`,
        sql`SELECT * FROM assessments ORDER BY created_at DESC`,
      ]);
      return res.json({
        database: 'neon-postgresql',
        ...buildDashboardData(classes, groups, students, assessments, classId),
      });
    }

    const demo = getDemoState();
    return res.json({
      database: 'demo-memory',
      ...buildDashboardData(
        demo.classes,
        demo.groups,
        demo.students,
        demo.assessments,
        classId
      ),
    });
  } catch (err) {
    console.error('GET /api/dashboard error:', err);
    res.status(500).json({ error: 'Gagal memuat data dashboard.' });
  }
});

// ==========================================
// CLASSES ROUTES
// ==========================================

app.get('/api/classes', requireAdmin, async (_req, res) => {
  try {
    if (isNeonConfigured) {
      const [classes, groups, students, assessments] = await Promise.all([
        sql`SELECT * FROM classes ORDER BY name ASC`,
        sql`SELECT * FROM groups ORDER BY id ASC`,
        sql`SELECT * FROM students ORDER BY name ASC`,
        sql`SELECT * FROM assessments`,
      ]);
      const data = buildDashboardData(classes, groups, students, assessments);
      return res.json({ classes: data.classes });
    }

    const demo = getDemoState();
    const data = buildDashboardData(
      demo.classes,
      demo.groups,
      demo.students,
      demo.assessments
    );
    return res.json({ classes: data.classes });
  } catch (err) {
    console.error('GET /api/classes error:', err);
    res.status(500).json({ error: 'Gagal memuat daftar kelas.' });
  }
});

app.post('/api/classes', requireAdmin, async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const description = String(req.body.description || '').trim();
    if (!name) {
      return res.status(400).json({ error: 'Nama kelas wajib diisi.' });
    }

    if (isNeonConfigured) {
      const rows = await sql`
        INSERT INTO classes (name, description)
        VALUES (${name}, ${description})
        RETURNING *
      `;
      return res.status(201).json({ class: rows[0] });
    }

    const demo = getDemoState();
    if (demo.classes.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      return res.status(409).json({ error: 'Nama kelas sudah ada.' });
    }
    const created = {
      id: demo.nextClassId++,
      name,
      description,
      created_at: new Date().toISOString(),
    };
    demo.classes.push(created);
    return res.status(201).json({ class: created });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Nama kelas sudah terdaftar.' });
    }
    console.error('POST /api/classes error:', err);
    res.status(500).json({ error: 'Gagal membuat kelas.' });
  }
});

app.delete('/api/classes/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID kelas tidak valid.' });

    if (isNeonConfigured) {
      const deleted = await sql`DELETE FROM classes WHERE id = ${id} RETURNING id`;
      if (deleted.length === 0) return res.status(404).json({ error: 'Kelas tidak ditemukan.' });
      return res.json({ deleted: true, id });
    }

    const demo = getDemoState();
    const idx = demo.classes.findIndex((c) => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Kelas tidak ditemukan.' });
    demo.classes.splice(idx, 1);
    const removedGroupIds = new Set(
      demo.groups.filter((g) => g.class_id === id).map((g) => g.id)
    );
    demo.groups = demo.groups.filter((g) => g.class_id !== id);
    demo.students = demo.students.filter((s) => s.class_id !== id);
    demo.assessments = demo.assessments.filter((a) => !removedGroupIds.has(a.group_id));
    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/classes/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus kelas.' });
  }
});

// ==========================================
// JSON IMPORT (KELAS + KELOMPOK + MAHASISWA)
// ==========================================

app.post('/api/import/json', requireAdmin, async (req, res) => {
  try {
    const parsedClasses = normalizeImportPayload(req.body);

    let classesProcessed = 0;
    let groupsProcessed = 0;
    let studentsProcessed = 0;
    const importedClassIds = [];

    if (isNeonConfigured) {
      for (const cls of parsedClasses) {
        // Upsert class
        const existingCls = await sql`
          SELECT * FROM classes WHERE LOWER(TRIM(name)) = LOWER(TRIM(${cls.class_name}))
        `;
        let classRow;
        if (existingCls.length > 0) {
          const updated = await sql`
            UPDATE classes
            SET description = COALESCE(NULLIF(${cls.description}, ''), description)
            WHERE id = ${existingCls[0].id}
            RETURNING *
          `;
          classRow = updated[0];
        } else {
          const inserted = await sql`
            INSERT INTO classes (name, description)
            VALUES (${cls.class_name}, ${cls.description})
            RETURNING *
          `;
          classRow = inserted[0];
        }
        classesProcessed++;
        importedClassIds.push(classRow.id);

        for (const grp of cls.groups) {
          const membersText = grp.members.map((m) => m.name).join(', ');
          const existingGrp = await sql`
            SELECT * FROM groups
            WHERE class_id = ${classRow.id} AND LOWER(TRIM(name)) = LOWER(TRIM(${grp.name}))
          `;
          let groupRow;
          if (existingGrp.length > 0) {
            const updated = await sql`
              UPDATE groups
              SET topic = ${grp.topic}, members = ${membersText}
              WHERE id = ${existingGrp[0].id}
              RETURNING *
            `;
            groupRow = updated[0];
          } else {
            const inserted = await sql`
              INSERT INTO groups (class_id, name, topic, members, status)
              VALUES (${classRow.id}, ${grp.name}, ${grp.topic}, ${membersText}, 'waiting')
              RETURNING *
            `;
            groupRow = inserted[0];
          }
          groupsProcessed++;

          for (const st of grp.members) {
            const existingSt = await sql`
              SELECT * FROM students
              WHERE class_id = ${classRow.id} AND LOWER(TRIM(nim)) = LOWER(TRIM(${st.nim}))
            `;
            if (existingSt.length > 0) {
              await sql`
                UPDATE students
                SET name = ${st.name}, group_id = ${groupRow.id}
                WHERE id = ${existingSt[0].id}
              `;
            } else {
              await sql`
                INSERT INTO students (class_id, group_id, nim, name)
                VALUES (${classRow.id}, ${groupRow.id}, ${st.nim}, ${st.name})
              `;
            }
            studentsProcessed++;
          }
        }

        // Import mahasiswa tanpa kelompok (No Group -> group_id = NULL)
        for (const st of cls.unassigned_students || []) {
          const existingSt = await sql`
            SELECT * FROM students
            WHERE class_id = ${classRow.id} AND LOWER(TRIM(nim)) = LOWER(TRIM(${st.nim}))
          `;
          if (existingSt.length > 0) {
            await sql`
              UPDATE students
              SET name = ${st.name}, group_id = NULL
              WHERE id = ${existingSt[0].id}
            `;
          } else {
            await sql`
              INSERT INTO students (class_id, group_id, nim, name)
              VALUES (${classRow.id}, NULL, ${st.nim}, ${st.name})
            `;
          }
          studentsProcessed++;
        }
      }
    } else {
      const demo = getDemoState();
      for (const cls of parsedClasses) {
        let classRow = demo.classes.find(
          (c) => c.name.trim().toLowerCase() === cls.class_name.toLowerCase()
        );
        if (!classRow) {
          classRow = {
            id: demo.nextClassId++,
            name: cls.class_name,
            description: cls.description,
            created_at: new Date().toISOString(),
          };
          demo.classes.push(classRow);
        } else if (cls.description) {
          classRow.description = cls.description;
        }
        classesProcessed++;
        importedClassIds.push(classRow.id);

        for (const grp of cls.groups) {
          const membersText = grp.members.map((m) => m.name).join(', ');
          let groupRow = demo.groups.find(
            (g) =>
              g.class_id === classRow.id &&
              g.name.trim().toLowerCase() === grp.name.toLowerCase()
          );
          if (!groupRow) {
            groupRow = {
              id: demo.nextGroupId++,
              class_id: classRow.id,
              name: grp.name,
              topic: grp.topic,
              members: membersText,
              status: 'waiting',
              created_at: new Date().toISOString(),
            };
            demo.groups.push(groupRow);
          } else {
            groupRow.topic = grp.topic;
            groupRow.members = membersText;
          }
          groupsProcessed++;

          for (const st of grp.members) {
            let studentRow = demo.students.find(
              (s) =>
                s.class_id === classRow.id &&
                s.nim.trim().toLowerCase() === st.nim.toLowerCase()
            );
            if (!studentRow) {
              demo.students.push({
                id: demo.nextStudentId++,
                class_id: classRow.id,
                group_id: groupRow.id,
                nim: st.nim,
                name: st.name,
              });
            } else {
              studentRow.name = st.name;
              studentRow.group_id = groupRow.id;
            }
            studentsProcessed++;
          }
        }

        for (const st of cls.unassigned_students || []) {
          let studentRow = demo.students.find(
            (s) =>
              s.class_id === classRow.id &&
              s.nim.trim().toLowerCase() === st.nim.toLowerCase()
          );
          if (!studentRow) {
            demo.students.push({
              id: demo.nextStudentId++,
              class_id: classRow.id,
              group_id: null,
              nim: st.nim,
              name: st.name,
            });
          } else {
            studentRow.name = st.name;
            studentRow.group_id = null;
          }
          studentsProcessed++;
        }
      }
    }

    return res.status(201).json({
      success: true,
      classes_processed: classesProcessed,
      groups_processed: groupsProcessed,
      students_processed: studentsProcessed,
      class_ids: importedClassIds,
    });
  } catch (err) {
    console.error('POST /api/import/json error:', err);
    res.status(400).json({ error: err.message || 'Gagal mengimpor data JSON.' });
  }
});

// ==========================================
// STUDENTS ROUTES
// ==========================================

app.get('/api/students', requireAdmin, async (req, res) => {
  try {
    const classId = req.query.class_id ? Number(req.query.class_id) : null;

    if (isNeonConfigured) {
      const rows = classId
        ? await sql`
            SELECT s.*, g.name AS group_name, c.name AS class_name
            FROM students s
            LEFT JOIN groups g ON g.id = s.group_id
            LEFT JOIN classes c ON c.id = s.class_id
            WHERE s.class_id = ${classId}
            ORDER BY s.name ASC
          `
        : await sql`
            SELECT s.*, g.name AS group_name, c.name AS class_name
            FROM students s
            LEFT JOIN groups g ON g.id = s.group_id
            LEFT JOIN classes c ON c.id = s.class_id
            ORDER BY c.name ASC, s.name ASC
          `;
      return res.json({ students: rows });
    }

    const demo = getDemoState();
    const list = demo.students
      .filter((s) => (!classId ? true : Number(s.class_id) === classId))
      .map((s) => ({
        ...s,
        group_name: demo.groups.find((g) => g.id === s.group_id)?.name || null,
        class_name: demo.classes.find((c) => c.id === s.class_id)?.name || null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    return res.json({ students: list });
  } catch (err) {
    console.error('GET /api/students error:', err);
    res.status(500).json({ error: 'Gagal memuat daftar mahasiswa.' });
  }
});

// Assign / pindahkan mahasiswa (termasuk yang No Group) ke kelompok tertentu
app.patch('/api/students/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID mahasiswa tidak valid.' });

    const nextGroupId =
      req.body.group_id === null || req.body.group_id === '' || req.body.group_id === undefined
        ? null
        : Number(req.body.group_id);

    if (isNeonConfigured) {
      const existing = await sql`SELECT * FROM students WHERE id = ${id}`;
      if (existing.length === 0) return res.status(404).json({ error: 'Mahasiswa tidak ditemukan.' });
      const student = existing[0];
      const oldGroupId = student.group_id ? Number(student.group_id) : null;

      if (nextGroupId !== null) {
        const grp = await sql`SELECT id, class_id FROM groups WHERE id = ${nextGroupId}`;
        if (grp.length === 0) return res.status(404).json({ error: 'Kelompok tujuan tidak ditemukan.' });
        if (Number(grp[0].class_id) !== Number(student.class_id)) {
          return res.status(400).json({ error: 'Kelompok tujuan harus berada di kelas yang sama.' });
        }
      }

      const updated = await sql`
        UPDATE students
        SET group_id = ${nextGroupId}
        WHERE id = ${id}
        RETURNING *
      `;

      // Sinkronkan ringkasan teks `members` pada kelompok lama & baru
      for (const gid of [oldGroupId, nextGroupId].filter((x) => x !== null)) {
        const mems = await sql`SELECT name FROM students WHERE group_id = ${gid} ORDER BY name ASC`;
        const membersText = mems.map((m) => m.name).join(', ');
        await sql`UPDATE groups SET members = ${membersText} WHERE id = ${gid}`;
      }

      return res.json({ student: updated[0] });
    }

    const demo = getDemoState();
    const student = demo.students.find((s) => s.id === id);
    if (!student) return res.status(404).json({ error: 'Mahasiswa tidak ditemukan.' });

    const oldGroupId = student.group_id;
    if (nextGroupId !== null) {
      const grp = demo.groups.find((g) => g.id === nextGroupId);
      if (!grp) return res.status(404).json({ error: 'Kelompok tujuan tidak ditemukan.' });
      if (Number(grp.class_id) !== Number(student.class_id)) {
        return res.status(400).json({ error: 'Kelompok tujuan harus berada di kelas yang sama.' });
      }
    }

    student.group_id = nextGroupId;
    for (const gid of [oldGroupId, nextGroupId].filter((x) => x !== null)) {
      const grp = demo.groups.find((g) => g.id === gid);
      if (grp) {
        grp.members = demo.students
          .filter((s) => s.group_id === gid)
          .map((s) => s.name)
          .join(', ');
      }
    }

    return res.json({ student });
  } catch (err) {
    console.error('PATCH /api/students/:id error:', err);
    res.status(500).json({ error: 'Gagal memindahkan mahasiswa ke kelompok.' });
  }
});

app.delete('/api/students/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID mahasiswa tidak valid.' });

    if (isNeonConfigured) {
      const existing = await sql`SELECT group_id FROM students WHERE id = ${id}`;
      if (existing.length === 0) return res.status(404).json({ error: 'Mahasiswa tidak ditemukan.' });
      const oldGroupId = existing[0].group_id ? Number(existing[0].group_id) : null;
      await sql`DELETE FROM students WHERE id = ${id}`;
      if (oldGroupId) {
        const mems = await sql`SELECT name FROM students WHERE group_id = ${oldGroupId} ORDER BY name ASC`;
        await sql`UPDATE groups SET members = ${mems.map((m) => m.name).join(', ')} WHERE id = ${oldGroupId}`;
      }
      return res.json({ deleted: true, id });
    }

    const demo = getDemoState();
    const idx = demo.students.findIndex((s) => s.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Mahasiswa tidak ditemukan.' });
    const oldGroupId = demo.students[idx].group_id;
    demo.students.splice(idx, 1);
    if (oldGroupId) {
      const grp = demo.groups.find((g) => g.id === oldGroupId);
      if (grp) {
        grp.members = demo.students
          .filter((s) => s.group_id === oldGroupId)
          .map((s) => s.name)
          .join(', ');
      }
    }
    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/students/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus mahasiswa.' });
  }
});

// ==========================================
// GROUPS ROUTES
// ==========================================

app.get('/api/groups', requireAdmin, async (req, res) => {
  try {
    const classId = req.query.class_id ? Number(req.query.class_id) : null;

    if (isNeonConfigured) {
      const [classes, groups, students, assessments] = await Promise.all([
        sql`SELECT * FROM classes ORDER BY name ASC`,
        sql`SELECT * FROM groups ORDER BY id ASC`,
        sql`SELECT * FROM students ORDER BY name ASC`,
        sql`SELECT * FROM assessments`,
      ]);
      const data = buildDashboardData(classes, groups, students, assessments, classId);
      return res.json({ groups: data.groups, classes: data.classes });
    }

    const demo = getDemoState();
    const data = buildDashboardData(
      demo.classes,
      demo.groups,
      demo.students,
      demo.assessments,
      classId
    );
    return res.json({ groups: data.groups, classes: data.classes });
  } catch (err) {
    console.error('GET /api/groups error:', err);
    res.status(500).json({ error: 'Gagal memuat daftar kelompok.' });
  }
});

app.post('/api/groups', requireAdmin, async (req, res) => {
  try {
    const class_id = Number(req.body.class_id);
    const name = String(req.body.name || '').trim();
    const topic = String(req.body.topic || '').trim();
    const members = String(req.body.members || '').trim();
    const studentIds = Array.isArray(req.body.student_ids)
      ? req.body.student_ids.map(Number).filter(Number.isInteger)
      : [];
    const status = ['waiting', 'presenting', 'done'].includes(req.body.status)
      ? req.body.status
      : 'waiting';

    if (!Number.isInteger(class_id)) {
      return res.status(400).json({ error: 'Pilih kelas terlebih dahulu.' });
    }
    if (!name || !topic) {
      return res.status(400).json({ error: 'Nama kelompok dan topik presentasi wajib diisi.' });
    }

    if (isNeonConfigured) {
      if (status === 'presenting') {
        await sql`UPDATE groups SET status = 'done' WHERE status = 'presenting'`;
      }
      const rows = await sql`
        INSERT INTO groups (class_id, name, topic, members, status)
        VALUES (${class_id}, ${name}, ${topic}, ${members}, ${status})
        RETURNING *
      `;
      const created = rows[0];

      if (studentIds.length > 0) {
        for (const sid of studentIds) {
          await sql`
            UPDATE students
            SET group_id = ${created.id}
            WHERE id = ${sid} AND class_id = ${class_id}
          `;
        }
        const mems = await sql`
          SELECT name FROM students WHERE group_id = ${created.id} ORDER BY name ASC
        `;
        const membersText = mems.map((m) => m.name).join(', ');
        await sql`UPDATE groups SET members = ${membersText} WHERE id = ${created.id}`;
        created.members = membersText;
      }

      return res.status(201).json({ group: created });
    }

    const demo = getDemoState();
    const duplicate = demo.groups.some(
      (g) => g.class_id === class_id && g.name.toLowerCase() === name.toLowerCase()
    );
    if (duplicate) {
      return res.status(409).json({ error: 'Nama kelompok sudah terdaftar di kelas ini.' });
    }
    if (status === 'presenting') {
      demo.groups.forEach((g) => {
        if (g.status === 'presenting') g.status = 'done';
      });
    }
    const newGroup = {
      id: demo.nextGroupId++,
      class_id,
      name,
      topic,
      members,
      status,
      created_at: new Date().toISOString(),
    };
    demo.groups.push(newGroup);

    if (studentIds.length > 0) {
      demo.students.forEach((s) => {
        if (studentIds.includes(s.id) && s.class_id === class_id) {
          s.group_id = newGroup.id;
        }
      });
      newGroup.members = demo.students
        .filter((s) => s.group_id === newGroup.id)
        .map((s) => s.name)
        .join(', ');
    }

    return res.status(201).json({ group: newGroup });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Nama kelompok sudah terdaftar di kelas ini.' });
    }
    console.error('POST /api/groups error:', err);
    res.status(500).json({ error: 'Gagal menambahkan kelompok.' });
  }
});

app.patch('/api/groups/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID kelompok tidak valid.' });

    const { name, topic, members, status, students } = req.body;
    if (status && !['waiting', 'presenting', 'done'].includes(status)) {
      return res.status(400).json({ error: 'Status tidak valid.' });
    }

    if (isNeonConfigured) {
      const existing = await sql`SELECT * FROM groups WHERE id = ${id}`;
      if (existing.length === 0) return res.status(404).json({ error: 'Kelompok tidak ditemukan.' });

      const current = existing[0];
      const nextName = name !== undefined ? String(name).trim() : current.name;
      const nextTopic = topic !== undefined ? String(topic).trim() : current.topic;
      let nextMembers = members !== undefined ? String(members).trim() : current.members;
      const nextStatus = status !== undefined ? status : current.status;

      if (!nextName || !nextTopic) {
        return res.status(400).json({ error: 'Nama kelompok dan topik presentasi wajib diisi.' });
      }

      if (nextStatus === 'presenting') {
        await sql`
          UPDATE groups
          SET status = 'done'
          WHERE status = 'presenting' AND id <> ${id}
        `;
      }

      // Jika daftar mahasiswa (students) dikirim dari GUI Edit Kelompok, sinkronkan tabel students
      if (Array.isArray(students)) {
        const cleaned = students
          .map((s) => ({
            id: s.id ? Number(s.id) : null,
            nim: String(s.nim || '').trim(),
            name: String(s.name || '').trim(),
          }))
          .filter((s) => s.name);

        const keptIds = [];
        for (const st of cleaned) {
          const nimVal = st.nim || st.name.toLowerCase().replace(/\s+/g, '-');
          if (st.id) {
            await sql`
              UPDATE students
              SET nim = ${nimVal}, name = ${st.name}, group_id = ${id}
              WHERE id = ${st.id} AND class_id = ${current.class_id}
            `;
            keptIds.push(st.id);
          } else {
            const existingByNim = await sql`
              SELECT id FROM students
              WHERE class_id = ${current.class_id} AND LOWER(TRIM(nim)) = LOWER(TRIM(${nimVal}))
            `;
            if (existingByNim.length > 0) {
              await sql`
                UPDATE students
                SET name = ${st.name}, group_id = ${id}
                WHERE id = ${existingByNim[0].id}
              `;
              keptIds.push(Number(existingByNim[0].id));
            } else {
              const inserted = await sql`
                INSERT INTO students (class_id, group_id, nim, name)
                VALUES (${current.class_id}, ${id}, ${nimVal}, ${st.name})
                RETURNING id
              `;
              keptIds.push(Number(inserted[0].id));
            }
          }
        }

        // Lepaskan mahasiswa lama di kelompok ini yang tidak ada di daftar baru
        const currentStudents = await sql`SELECT id FROM students WHERE group_id = ${id}`;
        for (const cs of currentStudents) {
          if (!keptIds.includes(Number(cs.id))) {
            await sql`UPDATE students SET group_id = NULL WHERE id = ${cs.id}`;
          }
        }

        nextMembers = cleaned.map((s) => s.name).join(', ');
      }

      const updated = await sql`
        UPDATE groups
        SET name = ${nextName}, topic = ${nextTopic}, members = ${nextMembers}, status = ${nextStatus}
        WHERE id = ${id}
        RETURNING *
      `;
      return res.json({ group: updated[0] });
    }

    const demo = getDemoState();
    const group = demo.groups.find((g) => g.id === id);
    if (!group) return res.status(404).json({ error: 'Kelompok tidak ditemukan.' });

    if (status === 'presenting') {
      demo.groups.forEach((g) => {
        if (g.status === 'presenting' && g.id !== id) {
          g.status = 'done';
        }
      });
    }
    if (name !== undefined) group.name = String(name).trim();
    if (topic !== undefined) group.topic = String(topic).trim();
    if (members !== undefined) group.members = String(members).trim();
    if (status !== undefined) group.status = status;

    if (Array.isArray(students)) {
      const cleaned = students
        .map((s) => ({
          id: s.id ? Number(s.id) : null,
          nim: String(s.nim || '').trim(),
          name: String(s.name || '').trim(),
        }))
        .filter((s) => s.name);

      const keptIds = [];
      for (const st of cleaned) {
        const nimVal = st.nim || st.name.toLowerCase().replace(/\s+/g, '-');
        const existingSt =
          (st.id && demo.students.find((x) => x.id === st.id)) ||
          demo.students.find(
            (x) =>
              x.class_id === group.class_id &&
              x.nim.trim().toLowerCase() === nimVal.toLowerCase()
          );
        if (existingSt) {
          existingSt.nim = nimVal;
          existingSt.name = st.name;
          existingSt.group_id = id;
          keptIds.push(existingSt.id);
        } else {
          const newId = demo.nextStudentId++;
          demo.students.push({
            id: newId,
            class_id: group.class_id,
            group_id: id,
            nim: nimVal,
            name: st.name,
          });
          keptIds.push(newId);
        }
      }
      demo.students.forEach((s) => {
        if (s.group_id === id && !keptIds.includes(s.id)) {
          s.group_id = null;
        }
      });
      group.members = cleaned.map((s) => s.name).join(', ');
    }

    return res.json({ group });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Nama kelompok atau NIM sudah digunakan di kelas ini.' });
    }
    console.error('PATCH /api/groups/:id error:', err);
    res.status(500).json({ error: 'Gagal memperbarui kelompok.' });
  }
});

app.delete('/api/groups/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID kelompok tidak valid.' });

    if (isNeonConfigured) {
      const deleted = await sql`DELETE FROM groups WHERE id = ${id} RETURNING id`;
      if (deleted.length === 0) return res.status(404).json({ error: 'Kelompok tidak ditemukan.' });
      return res.json({ deleted: true, id });
    }

    const demo = getDemoState();
    const idx = demo.groups.findIndex((g) => g.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Kelompok tidak ditemukan.' });
    demo.groups.splice(idx, 1);
    demo.students.forEach((s) => {
      if (s.group_id === id) s.group_id = null;
    });
    demo.assessments = demo.assessments.filter((a) => a.group_id !== id);
    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/groups/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus kelompok.' });
  }
});

// ==========================================
// ASSESSMENTS ROUTES
// ==========================================

app.get('/api/groups/:id/assessments', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID kelompok tidak valid.' });

    if (isNeonConfigured) {
      const rows = await sql`
        SELECT a.*, g.name AS assessor_group_name
        FROM assessments a
        LEFT JOIN groups g ON g.id = a.assessor_group_id
        WHERE a.group_id = ${id}
        ORDER BY a.created_at DESC
      `;
      return res.json({ assessments: rows });
    }

    const demo = getDemoState();
    const rows = demo.assessments
      .filter((a) => a.group_id === id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .map((a) => ({
        ...a,
        assessor_group_name:
          demo.groups.find((g) => g.id === a.assessor_group_id)?.name || null,
      }));
    return res.json({ assessments: rows });
  } catch (err) {
    console.error('GET /api/groups/:id/assessments error:', err);
    res.status(500).json({ error: 'Gagal memuat detail penilaian.' });
  }
});

app.post('/api/assessments', async (req, res) => {
  try {
    const deviceId = getOrCreateDeviceId(req, res);
    const group_id = Number(req.body.group_id);
    const assessor_student_id = req.body.assessor_student_id
      ? Number(req.body.assessor_student_id)
      : null;
    let assessor_name = String(req.body.assessor_name || '').trim();
    let assessor_nim = String(req.body.assessor_nim || '').trim();
    let assessor_group_id = req.body.assessor_group_id
      ? Number(req.body.assessor_group_id)
      : null;
    const comment = String(req.body.comment || '').trim();

    if (!Number.isInteger(group_id)) {
      return res.status(400).json({ error: 'Pilih kelompok yang akan dinilai terlebih dahulu.' });
    }

    const score_materi = validateScore(req.body.score_materi, 'Penguasaan Materi');
    const score_penyampaian = validateScore(req.body.score_penyampaian, 'Penyampaian');
    const score_visual = validateScore(req.body.score_visual, 'Desain Slide / Visual');
    const score_kompak = 0;
    const total_score = calculateWeightedScore(
      score_materi,
      score_penyampaian,
      score_visual
    );

    if (isNeonConfigured) {
      const groupRows = await sql`SELECT * FROM groups WHERE id = ${group_id}`;
      if (groupRows.length === 0) {
        return res.status(404).json({ error: 'Kelompok yang dipilih tidak ditemukan.' });
      }
      const targetGroup = groupRows[0];

      if (assessor_student_id) {
        const studentRows = await sql`SELECT * FROM students WHERE id = ${assessor_student_id}`;
        if (studentRows.length === 0) {
          return res.status(404).json({ error: 'Data mahasiswa penilai tidak ditemukan.' });
        }
        const st = studentRows[0];
        if (Number(st.class_id) !== Number(targetGroup.class_id)) {
          return res.status(400).json({
            error: 'Mahasiswa hanya dapat menilai kelompok yang berada di kelasnya sendiri.',
          });
        }
        assessor_name = st.name;
        assessor_nim = st.nim;
        assessor_group_id = st.group_id ? Number(st.group_id) : null;
      }

      if (!assessor_name || assessor_name.length < 2) {
        return res.status(400).json({ error: 'Pilih atau isi nama mahasiswa penilai.' });
      }
      if (assessor_group_id && assessor_group_id === group_id) {
        return res.status(400).json({
          error: 'Kamu tidak dapat menilai kelompokmu sendiri. Pilih kelompok lain yang sedang maju.',
        });
      }

      // Cek 1 device hanya bisa menilai 1x untuk kelompok yang sama
      const deviceCheck = await sql`
        SELECT id FROM assessments
        WHERE group_id = ${group_id} AND device_id = ${deviceId}
        LIMIT 1
      `;
      if (deviceCheck.length > 0) {
        return res.status(409).json({
          error: 'Perangkat ini sudah memberikan nilai untuk kelompok ini. 1 perangkat hanya dapat menilai 1 kali per kelompok yang maju.',
        });
      }

      await sql`
        INSERT INTO assessments (
          group_id, assessor_student_id, assessor_name, assessor_nim, assessor_group_id,
          score_materi, score_penyampaian, score_visual, score_kompak,
          total_score, comment, device_id
        )
        VALUES (
          ${group_id}, ${assessor_student_id}, ${assessor_name}, ${assessor_nim}, ${assessor_group_id},
          ${score_materi}, ${score_penyampaian}, ${score_visual}, ${score_kompak},
          ${total_score}, ${comment}, ${deviceId}
        )
      `;
      return res.status(201).json({ ok: true });
    }

    const demo = getDemoState();
    const targetGroup = demo.groups.find((g) => g.id === group_id);
    if (!targetGroup) {
      return res.status(404).json({ error: 'Kelompok yang dipilih tidak ditemukan.' });
    }

    if (assessor_student_id) {
      const st = demo.students.find((s) => s.id === assessor_student_id);
      if (!st) return res.status(404).json({ error: 'Data mahasiswa penilai tidak ditemukan.' });
      if (Number(st.class_id) !== Number(targetGroup.class_id)) {
        return res.status(400).json({
          error: 'Mahasiswa hanya dapat menilai kelompok yang berada di kelasnya sendiri.',
        });
      }
      assessor_name = st.name;
      assessor_nim = st.nim;
      assessor_group_id = st.group_id || null;
    }

    if (!assessor_name || assessor_name.length < 2) {
      return res.status(400).json({ error: 'Pilih atau isi nama mahasiswa penilai.' });
    }
    if (assessor_group_id && assessor_group_id === group_id) {
      return res.status(400).json({
        error: 'Kamu tidak dapat menilai kelompokmu sendiri. Pilih kelompok lain yang sedang maju.',
      });
    }

    const duplicate = demo.assessments.some(
      (a) =>
        a.group_id === group_id &&
        a.assessor_name.trim().toLowerCase() === assessor_name.toLowerCase()
    );
    if (duplicate) {
      return res.status(409).json({
        error: `Penilai "${assessor_name}" sudah memberikan nilai untuk kelompok ini.`,
      });
    }

    const deviceDup = demo.assessments.some(
      (a) => a.group_id === group_id && a.device_id === deviceId
    );
    if (deviceDup) {
      return res.status(409).json({
        error: 'Perangkat ini sudah memberikan nilai untuk kelompok ini. 1 perangkat hanya dapat menilai 1 kali per kelompok yang maju.',
      });
    }

    const newAssessment = {
      id: demo.nextAssessmentId++,
      group_id,
      assessor_student_id,
      assessor_name,
      assessor_nim,
      assessor_group_id,
      score_materi,
      score_penyampaian,
      score_visual,
      score_kompak,
      total_score,
      comment,
      device_id: deviceId,
      created_at: new Date().toISOString(),
    };
    demo.assessments.push(newAssessment);
    return res.status(201).json({ ok: true });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'Kamu sudah pernah memberikan nilai untuk kelompok ini.',
      });
    }
    if (err.message?.startsWith('Nilai ')) {
      return res.status(400).json({ error: err.message });
    }
    console.error('POST /api/assessments error:', err);
    res.status(500).json({ error: 'Gagal menyimpan penilaian.' });
  }
});

app.delete('/api/assessments/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID penilaian tidak valid.' });

    if (isNeonConfigured) {
      const deleted = await sql`DELETE FROM assessments WHERE id = ${id} RETURNING id`;
      if (deleted.length === 0) return res.status(404).json({ error: 'Data penilaian tidak ditemukan.' });
      return res.json({ deleted: true, id });
    }

    const demo = getDemoState();
    const idx = demo.assessments.findIndex((a) => a.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Data penilaian tidak ditemukan.' });
    demo.assessments.splice(idx, 1);
    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/assessments/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus penilaian.' });
  }
});

// ==========================================
// INTRA-TEAM PEER CONTRIBUTIONS ROUTES
// ==========================================

// Submit penilaian kontribusi teman setim (oleh anggota kelompok yang sedang maju)
app.post('/api/peer-contributions', async (req, res) => {
  try {
    const deviceId = getOrCreateDeviceId(req, res);
    const group_id = Number(req.body.group_id);
    const assessor_student_id = Number(req.body.assessor_student_id);
    const ratings = Array.isArray(req.body.ratings) ? req.body.ratings : [];

    if (!Number.isInteger(group_id) || !Number.isInteger(assessor_student_id)) {
      return res.status(400).json({ error: 'Data kelompok atau penilai tidak valid.' });
    }
    if (ratings.length === 0) {
      return res.status(400).json({ error: 'Belum ada nilai kontribusi teman setim yang diisi.' });
    }

    const parsedRatings = [];
    const seenTargets = new Set();
    for (const r of ratings) {
      const targetId = Number(r.target_student_id);
      if (!Number.isInteger(targetId)) {
        return res.status(400).json({ error: 'ID anggota yang dinilai tidak valid.' });
      }
      if (targetId === assessor_student_id) {
        return res.status(400).json({ error: 'Kamu tidak bisa menilai dirimu sendiri.' });
      }
      if (seenTargets.has(targetId)) continue;
      seenTargets.add(targetId);

      const score = validateScore(r.score, 'Kontribusi');
      const note = String(r.note || '').trim().slice(0, 500);
      parsedRatings.push({ target_student_id: targetId, score, note });
    }

    if (parsedRatings.length === 0) {
      return res.status(400).json({ error: 'Minimal 1 teman setim harus dinilai.' });
    }

    if (isNeonConfigured) {
      const members = await sql`
        SELECT id, name FROM students WHERE group_id = ${group_id}
      `;
      const memberIds = new Set(members.map((m) => Number(m.id)));
      if (!memberIds.has(assessor_student_id)) {
        return res.status(403).json({
          error: 'Hanya anggota kelompok ini yang dapat menilai kontribusi teman setimnya.',
        });
      }
      for (const pr of parsedRatings) {
        if (!memberIds.has(pr.target_student_id)) {
          return res.status(400).json({
            error: 'Mahasiswa yang dinilai bukan anggota kelompok ini.',
          });
        }
      }

      // Cek apakah penilai atau perangkat sudah pernah submit kontribusi untuk kelompok ini
      const [existingByStudent, existingByDevice] = await Promise.all([
        sql`
          SELECT id FROM peer_contributions
          WHERE group_id = ${group_id} AND assessor_student_id = ${assessor_student_id}
          LIMIT 1
        `,
        sql`
          SELECT id FROM peer_contributions
          WHERE group_id = ${group_id} AND device_id = ${deviceId}
          LIMIT 1
        `,
      ]);
      if (existingByStudent.length > 0) {
        return res.status(409).json({
          error: 'Kamu sudah mengirimkan penilaian kontribusi teman setim untuk kelompok ini.',
        });
      }
      if (existingByDevice.length > 0) {
        return res.status(409).json({
          error: 'Perangkat ini sudah mengirimkan penilaian kontribusi untuk kelompok ini.',
        });
      }

      for (const pr of parsedRatings) {
        await sql`
          INSERT INTO peer_contributions (
            group_id, assessor_student_id, target_student_id, score, note, device_id
          )
          VALUES (
            ${group_id}, ${assessor_student_id}, ${pr.target_student_id}, ${pr.score}, ${pr.note}, ${deviceId}
          )
        `;
      }
      return res.status(201).json({ ok: true });
    }

    const demo = getDemoState();
    const members = demo.students.filter((s) => Number(s.group_id) === group_id);
    const memberIds = new Set(members.map((m) => Number(m.id)));
    if (!memberIds.has(assessor_student_id)) {
      return res.status(403).json({
        error: 'Hanya anggota kelompok ini yang dapat menilai kontribusi teman setimnya.',
      });
    }
    for (const pr of parsedRatings) {
      if (!memberIds.has(pr.target_student_id)) {
        return res.status(400).json({ error: 'Mahasiswa yang dinilai bukan anggota kelompok ini.' });
      }
    }

    if (!demo.peer_contributions) demo.peer_contributions = [];
    if (
      demo.peer_contributions.some(
        (c) => c.group_id === group_id && c.assessor_student_id === assessor_student_id
      )
    ) {
      return res.status(409).json({
        error: 'Kamu sudah mengirimkan penilaian kontribusi teman setim untuk kelompok ini.',
      });
    }
    if (
      demo.peer_contributions.some(
        (c) => c.group_id === group_id && c.device_id === deviceId
      )
    ) {
      return res.status(409).json({
        error: 'Perangkat ini sudah mengirimkan penilaian kontribusi untuk kelompok ini.',
      });
    }

    for (const pr of parsedRatings) {
      demo.peer_contributions.push({
        id: demo.nextContributionId++,
        group_id,
        assessor_student_id,
        target_student_id: pr.target_student_id,
        score: pr.score,
        note: pr.note,
        device_id: deviceId,
        created_at: new Date().toISOString(),
      });
    }
    return res.status(201).json({ ok: true });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({
        error: 'Kamu sudah mengirimkan penilaian kontribusi teman setim untuk kelompok ini.',
      });
    }
    if (err.message?.startsWith('Nilai ')) {
      return res.status(400).json({ error: err.message });
    }
    console.error('POST /api/peer-contributions error:', err);
    res.status(500).json({ error: 'Gagal menyimpan penilaian kontribusi tim.' });
  }
});

// Ambil rekap kontribusi anggota setim untuk 1 kelompok (khusus Dosen / Admin)
app.get('/api/groups/:id/contributions', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID kelompok tidak valid.' });

    let members = [];
    let rows = [];

    if (isNeonConfigured) {
      [members, rows] = await Promise.all([
        sql`SELECT id, nim, name FROM students WHERE group_id = ${id} ORDER BY name ASC`,
        sql`
          SELECT pc.id, pc.assessor_student_id, pc.target_student_id, pc.score, pc.note, pc.created_at,
                 a.name AS assessor_name, a.nim AS assessor_nim
          FROM peer_contributions pc
          JOIN students a ON a.id = pc.assessor_student_id
          WHERE pc.group_id = ${id}
          ORDER BY pc.created_at DESC
        `,
      ]);
    } else {
      const demo = getDemoState();
      members = demo.students
        .filter((s) => Number(s.group_id) === id)
        .sort((a, b) => a.name.localeCompare(b.name));
      rows = (demo.peer_contributions || [])
        .filter((c) => Number(c.group_id) === id)
        .map((c) => {
          const assessor = demo.students.find((s) => s.id === c.assessor_student_id);
          return {
            ...c,
            assessor_name: assessor?.name || 'Unknown',
            assessor_nim: assessor?.nim || '',
          };
        })
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }

    const uniqueAssessors = new Set(rows.map((r) => Number(r.assessor_student_id)));
    const memberSummaries = members.map((m) => {
      const mid = Number(m.id);
      const received = rows.filter((r) => Number(r.target_student_id) === mid);
      const avgScore =
        received.length > 0
          ? Number(
              (
                received.reduce((sum, item) => sum + Number(item.score), 0) / received.length
              ).toFixed(2)
            )
          : null;
      return {
        id: mid,
        nim: m.nim,
        name: m.name,
        avg_score: avgScore,
        rating_count: received.length,
        ratings: received.map((r) => ({
          id: Number(r.id),
          assessor_name: r.assessor_name,
          assessor_nim: r.assessor_nim,
          score: Number(r.score),
          note: r.note || '',
          created_at: r.created_at,
        })),
      };
    });

    // Urutkan dari kontribusi tertinggi ke terendah
    memberSummaries.sort((a, b) => {
      if (a.avg_score === null && b.avg_score === null) return a.name.localeCompare(b.name);
      if (a.avg_score === null) return 1;
      if (b.avg_score === null) return -1;
      return b.avg_score - a.avg_score;
    });

    return res.json({
      total_assessors: uniqueAssessors.size,
      total_members: members.length,
      members: memberSummaries,
    });
  } catch (err) {
    console.error('GET /api/groups/:id/contributions error:', err);
    res.status(500).json({ error: 'Gagal memuat data kontribusi anggota tim.' });
  }
});

app.delete('/api/peer-contributions/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID tidak valid.' });

    if (isNeonConfigured) {
      const deleted = await sql`DELETE FROM peer_contributions WHERE id = ${id} RETURNING id`;
      if (deleted.length === 0) return res.status(404).json({ error: 'Data tidak ditemukan.' });
      return res.json({ deleted: true, id });
    }

    const demo = getDemoState();
    const list = demo.peer_contributions || [];
    const idx = list.findIndex((c) => c.id === id);
    if (idx === -1) return res.status(404).json({ error: 'Data tidak ditemukan.' });
    list.splice(idx, 1);
    return res.json({ deleted: true, id });
  } catch (err) {
    console.error('DELETE /api/peer-contributions/:id error:', err);
    res.status(500).json({ error: 'Gagal menghapus data kontribusi.' });
  }
});

// Admin edit nilai kontribusi yang sudah ada
app.patch('/api/peer-contributions/:id', requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID tidak valid.' });

    const score = validateScore(req.body.score, 'Kontribusi');
    const note = req.body.note !== undefined ? String(req.body.note || '').trim().slice(0, 500) : undefined;

    if (isNeonConfigured) {
      const existing = await sql`SELECT * FROM peer_contributions WHERE id = ${id}`;
      if (existing.length === 0) return res.status(404).json({ error: 'Data kontribusi tidak ditemukan.' });
      const nextNote = note !== undefined ? note : existing[0].note;
      const updated = await sql`
        UPDATE peer_contributions
        SET score = ${score}, note = ${nextNote}
        WHERE id = ${id}
        RETURNING id, group_id, assessor_student_id, target_student_id, score, note, created_at
      `;
      return res.json({ ok: true, contribution: updated[0] });
    }

    const demo = getDemoState();
    const item = (demo.peer_contributions || []).find((c) => c.id === id);
    if (!item) return res.status(404).json({ error: 'Data kontribusi tidak ditemukan.' });
    item.score = score;
    if (note !== undefined) item.note = note;
    return res.json({ ok: true, contribution: item });
  } catch (err) {
    if (err.message?.startsWith('Nilai ')) {
      return res.status(400).json({ error: err.message });
    }
    console.error('PATCH /api/peer-contributions/:id error:', err);
    res.status(500).json({ error: 'Gagal memperbarui nilai kontribusi.' });
  }
});

// Admin menambahkan / memperbarui nilai kontribusi untuk mahasiswa tertentu (tanpa batasan device)
app.post('/api/admin/peer-contributions', requireAdmin, async (req, res) => {
  try {
    const group_id = Number(req.body.group_id);
    const assessor_student_id = Number(req.body.assessor_student_id);
    const target_student_id = Number(req.body.target_student_id);
    const score = validateScore(req.body.score, 'Kontribusi');
    const note = String(req.body.note || '').trim().slice(0, 500);

    if (
      !Number.isInteger(group_id) ||
      !Number.isInteger(assessor_student_id) ||
      !Number.isInteger(target_student_id)
    ) {
      return res.status(400).json({ error: 'Data kelompok, penilai, dan mahasiswa tujuan wajib dipilih.' });
    }
    if (assessor_student_id === target_student_id) {
      return res.status(400).json({ error: 'Penilai dan mahasiswa yang dinilai tidak boleh sama.' });
    }

    if (isNeonConfigured) {
      const members = await sql`SELECT id FROM students WHERE group_id = ${group_id}`;
      const memberIds = new Set(members.map((m) => Number(m.id)));
      if (!memberIds.has(assessor_student_id) || !memberIds.has(target_student_id)) {
        return res.status(400).json({ error: 'Penilai dan target harus merupakan anggota kelompok ini.' });
      }

      const upserted = await sql`
        INSERT INTO peer_contributions (
          group_id, assessor_student_id, target_student_id, score, note, device_id
        )
        VALUES (
          ${group_id}, ${assessor_student_id}, ${target_student_id}, ${score}, ${note}, ''
        )
        ON CONFLICT (group_id, assessor_student_id, target_student_id)
        DO UPDATE SET score = EXCLUDED.score, note = EXCLUDED.note
        RETURNING id, group_id, assessor_student_id, target_student_id, score, note, created_at
      `;
      return res.status(201).json({ ok: true, contribution: upserted[0] });
    }

    const demo = getDemoState();
    if (!demo.peer_contributions) demo.peer_contributions = [];
    const existing = demo.peer_contributions.find(
      (c) =>
        c.group_id === group_id &&
        c.assessor_student_id === assessor_student_id &&
        c.target_student_id === target_student_id
    );
    if (existing) {
      existing.score = score;
      existing.note = note;
      return res.status(201).json({ ok: true, contribution: existing });
    }
    const created = {
      id: demo.nextContributionId++,
      group_id,
      assessor_student_id,
      target_student_id,
      score,
      note,
      device_id: '',
      created_at: new Date().toISOString(),
    };
    demo.peer_contributions.push(created);
    return res.status(201).json({ ok: true, contribution: created });
  } catch (err) {
    if (err.message?.startsWith('Nilai ')) {
      return res.status(400).json({ error: err.message });
    }
    console.error('POST /api/admin/peer-contributions error:', err);
    res.status(500).json({ error: 'Gagal menyimpan nilai kontribusi.' });
  }
});

// ==========================================
// MATA KULIAH: PENGEMBANGAN PLATFORM KHUSUS (PPK)
// (Tanpa Live Presentation — Penilaian Kontribusi Teman Setim)
// ==========================================

function isPpkClass(cls) {
  const n = String(cls?.name || '').toLowerCase();
  const d = String(cls?.description || '').toLowerCase();
  return n.startsWith('ppk') || d.includes('pengembangan platform khusus');
}

// Sesi publik PPK untuk Mahasiswa: langsung cari nama/NIM (seluruh kelas PPK) -> otomatis muncul anggota tim lainnya
app.get('/api/ppk/session', async (req, res) => {
  try {
    const deviceId = getOrCreateDeviceId(req, res);

    if (isNeonConfigured) {
      const allClasses = await sql`SELECT id, name, description FROM classes ORDER BY name ASC`;
      const ppkClasses = allClasses.filter(isPpkClass);

      if (ppkClasses.length === 0) {
        return res.json({ classes: [], students: [], submitted_group_ids: [] });
      }

      const ppkClassIds = ppkClasses.map((c) => Number(c.id));
      const classMap = new Map(ppkClasses.map((c) => [Number(c.id), c]));

      const [students, submittedRows] = await Promise.all([
        sql`
          SELECT s.id, s.class_id, s.nim, s.name, s.group_id, g.name AS group_name, g.topic AS group_topic
          FROM students s
          LEFT JOIN groups g ON g.id = s.group_id
          WHERE s.class_id = ANY(${ppkClassIds})
          ORDER BY s.name ASC
        `,
        sql`
          SELECT DISTINCT group_id FROM peer_contributions
          WHERE device_id = ${deviceId}
        `,
      ]);

      return res.json({
        classes: ppkClasses.map((c) => ({
          id: Number(c.id),
          name: c.name,
          description: c.description || '',
        })),
        students: students.map((s) => ({
          id: Number(s.id),
          class_id: Number(s.class_id),
          class_name: classMap.get(Number(s.class_id))?.name || '',
          nim: s.nim,
          name: s.name,
          group_id: s.group_id ? Number(s.group_id) : null,
          group_name: s.group_name || null,
          group_topic: s.group_topic || '',
        })),
        submitted_group_ids: submittedRows.map((r) => Number(r.group_id)),
      });
    }

    const demo = getDemoState();
    const ppkClasses = demo.classes.filter(isPpkClass);
    if (ppkClasses.length === 0) {
      return res.json({ classes: [], students: [], submitted_group_ids: [] });
    }
    const ppkClassIds = new Set(ppkClasses.map((c) => Number(c.id)));
    const classMap = new Map(ppkClasses.map((c) => [Number(c.id), c]));
    const students = demo.students
      .filter((s) => ppkClassIds.has(Number(s.class_id)))
      .map((s) => {
        const g = demo.groups.find((x) => x.id === s.group_id);
        return {
          id: s.id,
          class_id: Number(s.class_id),
          class_name: classMap.get(Number(s.class_id))?.name || '',
          nim: s.nim,
          name: s.name,
          group_id: s.group_id || null,
          group_name: g?.name || null,
          group_topic: g?.topic || '',
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    const submittedGroupIds = Array.from(
      new Set(
        (demo.peer_contributions || [])
          .filter((c) => c.device_id === deviceId)
          .map((c) => Number(c.group_id))
      )
    );
    return res.json({
      classes: ppkClasses,
      students,
      submitted_group_ids: submittedGroupIds,
    });
  } catch (err) {
    console.error('GET /api/ppk/session error:', err);
    res.status(500).json({ error: 'Gagal memuat data sesi PPK.' });
  }
});

// Dashboard Admin khusus Pengembangan Platform Khusus (PPK)
app.get('/api/ppk/dashboard', requireAdmin, async (req, res) => {
  try {
    const filterClassId = req.query.class_id ? Number(req.query.class_id) : null;

    let allClasses = [];
    let allGroups = [];
    let allStudents = [];
    let allContribs = [];

    if (isNeonConfigured) {
      [allClasses, allGroups, allStudents, allContribs] = await Promise.all([
        sql`SELECT id, name, description FROM classes ORDER BY name ASC`,
        sql`SELECT id, class_id, name, topic, members FROM groups ORDER BY id ASC`,
        sql`SELECT id, class_id, group_id, nim, name FROM students ORDER BY name ASC`,
        sql`SELECT id, group_id, assessor_student_id, target_student_id, score, note, created_at FROM peer_contributions ORDER BY created_at DESC`,
      ]);
    } else {
      const demo = getDemoState();
      allClasses = demo.classes;
      allGroups = demo.groups;
      allStudents = demo.students;
      allContribs = demo.peer_contributions || [];
    }

    const ppkClasses = allClasses.filter(isPpkClass);
    const ppkClassIds = new Set(ppkClasses.map((c) => Number(c.id)));
    const classMap = new Map(ppkClasses.map((c) => [Number(c.id), c]));

    const ppkGroupsAll = allGroups.filter((g) => ppkClassIds.has(Number(g.class_id)));
    const ppkStudentsAll = allStudents.filter((s) => ppkClassIds.has(Number(s.class_id)));
    const studentMap = new Map(ppkStudentsAll.map((s) => [Number(s.id), s]));

    const targetGroups = filterClassId
      ? ppkGroupsAll.filter((g) => Number(g.class_id) === filterClassId)
      : ppkGroupsAll;
    const targetGroupIds = new Set(targetGroups.map((g) => Number(g.id)));
    const targetStudents = filterClassId
      ? ppkStudentsAll.filter((s) => Number(s.class_id) === filterClassId)
      : ppkStudentsAll;
    const targetContribs = allContribs.filter((c) => targetGroupIds.has(Number(c.group_id)));

    const assessorsSet = new Set(targetContribs.map((c) => Number(c.assessor_student_id)));
    const allStudentSummaries = [];

    const groupCards = targetGroups.map((g) => {
      const gid = Number(g.id);
      const cls = classMap.get(Number(g.class_id));
      const gMembers = targetStudents.filter((s) => Number(s.group_id) === gid);
      const gContribs = targetContribs.filter((c) => Number(c.group_id) === gid);
      const gAssessors = new Set(gContribs.map((c) => Number(c.assessor_student_id)));

      const memberStats = gMembers.map((m) => {
        const mid = Number(m.id);
        const received = gContribs.filter((c) => Number(c.target_student_id) === mid);
        const avgScore =
          received.length > 0
            ? Number(
                (
                  received.reduce((sum, item) => sum + Number(item.score), 0) / received.length
                ).toFixed(2)
              )
            : null;
        const stat = {
          id: mid,
          nim: m.nim,
          name: m.name,
          class_name: cls?.name || '',
          group_id: gid,
          group_name: g.name,
          group_topic: g.topic || '',
          avg_score: avgScore,
          rating_count: received.length,
          has_submitted: gAssessors.has(mid),
          ratings: received.map((r) => {
            const assessor = studentMap.get(Number(r.assessor_student_id));
            return {
              id: Number(r.id),
              assessor_name: assessor?.name || 'Rekan Tim',
              assessor_nim: assessor?.nim || '',
              score: Number(r.score),
              note: r.note || '',
              created_at: r.created_at,
            };
          }),
        };
        allStudentSummaries.push(stat);
        return stat;
      });

      const scoredMembers = memberStats.filter((m) => m.avg_score !== null);
      const groupAvg =
        scoredMembers.length > 0
          ? Number(
              (
                scoredMembers.reduce((sum, m) => sum + m.avg_score, 0) / scoredMembers.length
              ).toFixed(2)
            )
          : null;

      return {
        id: gid,
        class_id: Number(g.class_id),
        class_name: cls?.name || '',
        name: g.name,
        topic: g.topic || '',
        member_count: gMembers.length,
        submitted_count: gAssessors.size,
        avg_score: groupAvg,
        members: memberStats,
      };
    });

    const scoredAll = allStudentSummaries
      .filter((s) => s.avg_score !== null)
      .sort((a, b) => b.avg_score - a.avg_score);

    const highestStudent = scoredAll.length > 0 ? scoredAll[0] : null;
    const lowestStudent = scoredAll.length > 0 ? scoredAll[scoredAll.length - 1] : null;
    const overallAverage =
      scoredAll.length > 0
        ? Number(
            (scoredAll.reduce((sum, s) => sum + s.avg_score, 0) / scoredAll.length).toFixed(2)
          )
        : null;

    const classSummaries = ppkClasses.map((c) => {
      const cid = Number(c.id);
      const cGroups = ppkGroupsAll.filter((g) => Number(g.class_id) === cid);
      const cGroupIds = new Set(cGroups.map((g) => Number(g.id)));
      const cStudents = ppkStudentsAll.filter((s) => Number(s.class_id) === cid);
      const cContribs = allContribs.filter((x) => cGroupIds.has(Number(x.group_id)));
      const cAssessors = new Set(cContribs.map((x) => Number(x.assessor_student_id)));
      return {
        id: cid,
        name: c.name,
        description: c.description || '',
        group_count: cGroups.length,
        student_count: cStudents.length,
        submitted_students: cAssessors.size,
      };
    });

    return res.json({
      classes: classSummaries,
      summary: {
        total_groups: targetGroups.length,
        total_students: targetStudents.length,
        total_assessors: assessorsSet.size,
        overall_average: overallAverage,
        highest_student: highestStudent,
        lowest_student: lowestStudent,
      },
      groups: groupCards,
    });
  } catch (err) {
    console.error('GET /api/ppk/dashboard error:', err);
    res.status(500).json({ error: 'Gagal memuat dashboard PPK.' });
  }
});

// Serve static Vue build when running locally via `npm start`
if (!process.env.VERCEL) {
  const distDir = path.resolve(__dirname, '../dist');
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'), (err) => {
      if (err) res.status(404).send('Frontend belum di-build. Jalankan `npm run dev` atau `npm run build`.');
    });
  });

  async function start() {
    if (isNeonConfigured) {
      try {
        await ensureNeonTables();
        console.log('✅ Terhubung ke Neon Console (PostgreSQL) & tabel siap digunakan.');
      } catch (err) {
        console.error('❌ Gagal terhubung ke Neon PostgreSQL:', err.message);
        process.exit(1);
      }
    } else {
      console.log('ℹ️  DATABASE_URL belum diatur di .env — berjalan dalam Mode Demo (in-memory).');
    }

    app.listen(PORT, () => {
      console.log(`🚀 Peer Assessment API berjalan di http://localhost:${PORT}`);
    });
  }

  start();
}

export default app;
