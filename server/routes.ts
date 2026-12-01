import bcrypt from 'bcryptjs';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { findSimilarComplaints, runClusteringEngine } from './aiEngine.ts';
import {
  type AuthenticatedRequest,
  logAudit,
  requireAuth,
  requireRole,
  signAuthToken,
} from './auth.ts';
import db from './db.ts';
import { generateEvidenceGroundedBrief } from './geminiService.ts';

function parsePositiveId(raw: string | string[] | undefined): number | null {
  const val = Array.isArray(raw) ? raw[0] : raw;
  if (!val || !/^\d+$/.test(val)) return null;
  const n = Number(val);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const router = Router();

// Rate limiters for sensitive endpoints
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please try again shortly.' },
});

const writeLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Rate limit exceeded for write operations. Please wait a moment.' },
});

const aiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI analysis rate limit exceeded. Please wait before re-running.' },
});

const CATEGORY_TO_DEPT_CODE: Record<string, string> = {
  'No water supply': 'DEPT-TANK',
  'Low water pressure': 'DEPT-DIST',
  'Pipeline leakage': 'DEPT-DIST',
  'Contaminated water': 'DEPT-QUAL',
  'Irregular water supply': 'DEPT-TANK',
  'Pump failure': 'DEPT-PUMP',
  'Delayed maintenance': 'DEPT-DIST',
};

// -------------------- AUTH ROUTES --------------------

const loginSchema = z.object({
  email: z.string().email().max(120),
  password: z.string().min(6).max(128),
});

router.post('/auth/login', authLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const user = db
    .prepare(
      `SELECT p.id, p.email, p.full_name, p.password_hash, p.role, p.department_id, p.ward_id,
              p.phone, p.avatar_url, p.is_active, d.name as department_name, w.name as ward_name, w.ward_number
       FROM profiles p
       LEFT JOIN departments d ON d.id = p.department_id
       LEFT JOIN wards w ON w.id = p.ward_id
       WHERE lower(p.email) = ?`
    )
    .get(email) as
    | {
        id: number;
        email: string;
        full_name: string;
        password_hash: string;
        role: 'admin' | 'officer' | 'engineer' | 'citizen';
        department_id: number | null;
        ward_id: number | null;
        phone: string | null;
        avatar_url: string | null;
        is_active: number;
        department_name: string | null;
        ward_name: string | null;
        ward_number: number | null;
      }
    | undefined;

  if (!user || !bcrypt.compareSync(parsed.data.password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (!user.is_active) {
    res.status(403).json({ error: 'Account is deactivated. Contact an administrator.' });
    return;
  }

  const token = signAuthToken({
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    department_id: user.department_id,
    ward_id: user.ward_id,
  });

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'USER_LOGIN',
    entityType: 'profile',
    entityId: user.id,
    details: 'Authenticated via JWT credentials.',
    ipAddress: req.ip,
  });

  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      full_name: user.full_name,
      role: user.role,
      department_id: user.department_id,
      department_name: user.department_name,
      ward_id: user.ward_id,
      ward_name: user.ward_name,
      ward_number: user.ward_number,
      phone: user.phone,
      avatar_url: user.avatar_url,
    },
  });
});

const registerSchema = z.object({
  email: z.string().email().max(120),
  full_name: z.string().min(2).max(100),
  password: z.string().min(8).max(128),
  ward_id: z.number().int().positive().optional(),
  phone: z.string().max(30).optional(),
});

router.post('/auth/register', authLimiter, (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registration details. Password must be at least 8 characters.' });
    return;
  }

  const email = parsed.data.email.trim().toLowerCase();
  const exists = db.prepare('SELECT id FROM profiles WHERE lower(email) = ?').get(email);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const passwordHash = bcrypt.hashSync(parsed.data.password, 10);
  // Role is strictly forced to 'citizen' on public registration
  const result = db
    .prepare(
      `INSERT INTO profiles (email, full_name, password_hash, role, ward_id, phone, is_active, is_demo)
       VALUES (?, ?, ?, 'citizen', ?, ?, 1, 0)`
    )
    .run(
      email,
      parsed.data.full_name.trim(),
      passwordHash,
      parsed.data.ward_id ?? null,
      parsed.data.phone?.trim() ?? null
    );

  const userId = Number(result.lastInsertRowid);
  const token = signAuthToken({
    id: userId,
    email,
    full_name: parsed.data.full_name.trim(),
    role: 'citizen',
    department_id: null,
    ward_id: parsed.data.ward_id ?? null,
  });

  logAudit({
    actorId: userId,
    actorEmail: email,
    actorRole: 'citizen',
    action: 'CITIZEN_REGISTERED',
    entityType: 'profile',
    entityId: userId,
    details: 'New citizen account registered.',
    ipAddress: req.ip,
  });

  res.status(201).json({
    token,
    user: {
      id: userId,
      email,
      full_name: parsed.data.full_name.trim(),
      role: 'citizen',
      department_id: null,
      department_name: null,
      ward_id: parsed.data.ward_id ?? null,
      phone: parsed.data.phone?.trim() ?? null,
      avatar_url: null,
    },
  });
});

router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = db
    .prepare(
      `SELECT p.id, p.email, p.full_name, p.role, p.department_id, p.ward_id, p.phone, p.avatar_url,
              d.name as department_name, w.name as ward_name, w.ward_number
       FROM profiles p
       LEFT JOIN departments d ON d.id = p.department_id
       LEFT JOIN wards w ON w.id = p.ward_id
       WHERE p.id = ?`
    )
    .get(req.user!.id);
  res.json({ user });
});

const profileUpdateSchema = z.object({
  full_name: z.string().min(2).max(100),
  phone: z.string().max(30).nullable().optional(),
  ward_id: z.number().int().positive().nullable().optional(),
});

router.patch('/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile fields.' });
    return;
  }
  db.prepare('UPDATE profiles SET full_name = ?, phone = ?, ward_id = ? WHERE id = ?').run(
    parsed.data.full_name.trim(),
    parsed.data.phone ?? null,
    parsed.data.ward_id ?? null,
    req.user!.id
  );
  logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'UPDATE_SELF_PROFILE',
    entityType: 'profile',
    entityId: req.user!.id,
    details: 'Updated personal profile settings.',
    ipAddress: req.ip,
  });
  const updated = db
    .prepare(
      `SELECT p.id, p.email, p.full_name, p.role, p.department_id, p.ward_id, p.phone, p.avatar_url,
              d.name as department_name, w.name as ward_name, w.ward_number
       FROM profiles p
       LEFT JOIN departments d ON d.id = p.department_id
       LEFT JOIN wards w ON w.id = p.ward_id
       WHERE p.id = ?`
    )
    .get(req.user!.id);
  res.json({ user: updated });
});

// -------------------- REFERENCE METADATA & ASSETS --------------------

router.get('/meta/wards', (_req, res) => {
  const wards = db
    .prepare(
      `SELECT w.*,
              (SELECT COUNT(*) FROM complaints c WHERE c.ward_id = w.id) as complaint_count,
              (SELECT COUNT(*) FROM assets a WHERE a.ward_id = w.id) as asset_count
       FROM wards w
       ORDER BY w.ward_number ASC`
    )
    .all();
  res.json({ wards });
});

router.get('/meta/departments', (_req, res) => {
  const departments = db
    .prepare(
      `SELECT d.*,
              (SELECT COUNT(*) FROM complaints c WHERE c.department_id = d.id) as complaint_count,
              (SELECT COUNT(*) FROM complaints c WHERE c.department_id = d.id AND c.status IN ('resolved', 'closed')) as resolved_count
       FROM departments d
       ORDER BY d.id ASC`
    )
    .all();
  res.json({ departments });
});

router.get('/meta/assets', requireAuth, (req: AuthenticatedRequest, res) => {
  const wardId = req.query.ward_id ? Number(req.query.ward_id) : null;
  const assetType = typeof req.query.asset_type === 'string' ? req.query.asset_type : null;

  let sql = `
    SELECT a.*, w.ward_number, w.name as ward_name, d.name as department_name,
           (SELECT COUNT(*) FROM complaints c WHERE c.asset_id = a.id) as linked_complaints,
           (SELECT COUNT(*) FROM complaints c WHERE c.asset_id = a.id AND c.status NOT IN ('resolved', 'closed')) as open_complaints
    FROM assets a
    JOIN wards w ON w.id = a.ward_id
    JOIN departments d ON d.id = a.department_id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (wardId) {
    sql += ' AND a.ward_id = ?';
    params.push(wardId);
  }
  if (assetType && ['pipeline', 'pump', 'tank'].includes(assetType)) {
    sql += ' AND a.asset_type = ?';
    params.push(assetType);
  }
  sql += ' ORDER BY open_complaints DESC, a.asset_code ASC';

  const assets = db.prepare(sql).all(...params);
  res.json({ assets });
});

const createAssetSchema = z.object({
  asset_code: z.string().min(4).max(32),
  name: z.string().min(3).max(120),
  asset_type: z.enum(['pipeline', 'pump', 'tank']),
  ward_id: z.number().int().positive(),
  department_id: z.number().int().positive(),
  status: z.enum(['operational', 'degraded', 'critical', 'maintenance']),
  installed_year: z.number().int().min(1960).max(2030),
  capacity_label: z.string().min(2).max(50),
  location_label: z.string().min(3).max(120),
});

router.post('/assets', requireAuth, requireRole('admin', 'officer'), writeLimiter, (req: AuthenticatedRequest, res) => {
  const parsed = createAssetSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid infrastructure asset payload.' });
    return;
  }
  const d = parsed.data;
  const exists = db.prepare('SELECT id FROM assets WHERE asset_code = ?').get(d.asset_code.trim());
  if (exists) {
    res.status(409).json({ error: 'Asset code already exists.' });
    return;
  }

  const r = db
    .prepare(
      `INSERT INTO assets (asset_code, name, asset_type, ward_id, department_id, status, installed_year, capacity_label, location_label, last_inspected_at, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), 1)`
    )
    .run(
      d.asset_code.trim(),
      d.name.trim(),
      d.asset_type,
      d.ward_id,
      d.department_id,
      d.status,
      d.installed_year,
      d.capacity_label.trim(),
      d.location_label.trim()
    );

  logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'CREATE_DEMO_ASSET',
    entityType: 'asset',
    entityId: d.asset_code,
    details: `Registered simulated asset ${d.name} (${d.asset_type}).`,
    ipAddress: req.ip,
  });

  const created = db.prepare('SELECT * FROM assets WHERE id = ?').get(Number(r.lastInsertRowid));
  res.status(201).json({ asset: created });
});

router.patch('/assets/:id', requireAuth, requireRole('admin', 'officer', 'engineer'), writeLimiter, (req: AuthenticatedRequest, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid asset ID.' });
    return;
  }
  const schema = z.object({
    status: z.enum(['operational', 'degraded', 'critical', 'maintenance']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid asset status.' });
    return;
  }

  const asset = db.prepare('SELECT id, asset_code, department_id FROM assets WHERE id = ?').get(id) as
    | { id: number; asset_code: string; department_id: number }
    | undefined;
  if (!asset) {
    res.status(404).json({ error: 'Asset not found.' });
    return;
  }

  // Enforce departmental scope for officers and engineers
  if (
    req.user!.role !== 'admin' &&
    req.user!.department_id &&
    req.user!.department_id !== asset.department_id
  ) {
    res.status(403).json({
      error: 'Departmental permission denied. You can only update assets belonging to your department.',
    });
    return;
  }

  db.prepare(`UPDATE assets SET status = ?, last_inspected_at = datetime('now') WHERE id = ?`).run(
    parsed.data.status,
    id
  );

  logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'UPDATE_ASSET_STATUS',
    entityType: 'asset',
    entityId: asset.asset_code,
    details: `Updated asset status to ${parsed.data.status}.`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

// -------------------- DASHBOARD ANALYTICS --------------------

router.get('/dashboard/summary', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const isCitizen = user.role === 'citizen';

  const whereClause = isCitizen ? 'WHERE c.citizen_id = ?' : '';
  const whereParams = isCitizen ? [user.id] : [];

  const totals = db
    .prepare(
      `SELECT
         COUNT(*) as total_complaints,
         SUM(CASE WHEN c.status IN ('open', 'in_review', 'assigned', 'in_progress') THEN 1 ELSE 0 END) as open_complaints,
         SUM(CASE WHEN c.status IN ('resolved', 'closed') THEN 1 ELSE 0 END) as resolved_complaints,
         SUM(CASE WHEN c.is_repeat = 1 THEN 1 ELSE 0 END) as repeat_complaints,
         SUM(CASE WHEN c.priority IN ('high', 'critical') THEN 1 ELSE 0 END) as high_priority_complaints
       FROM complaints c
       ${whereClause}`
    )
    .get(...whereParams) as {
    total_complaints: number;
    open_complaints: number;
    resolved_complaints: number;
    repeat_complaints: number;
    high_priority_complaints: number;
  };

  // Weekly complaint trends (last 12 weeks)
  const trends = db
    .prepare(
      `SELECT
         strftime('%Y-W%W', c.created_at) as week_label,
         MIN(date(c.created_at)) as week_start,
         COUNT(*) as total,
         SUM(CASE WHEN c.is_repeat = 1 THEN 1 ELSE 0 END) as repeats,
         SUM(CASE WHEN c.status IN ('resolved', 'closed') THEN 1 ELSE 0 END) as resolved
       FROM complaints c
       ${whereClause}
       GROUP BY week_label
       ORDER BY week_label ASC
       LIMIT 14`
    )
    .all(...whereParams);

  const wardDistribution = db
    .prepare(
      `SELECT w.id, w.ward_number, w.name, w.zone,
              COUNT(c.id) as total,
              SUM(CASE WHEN c.status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) as open_count,
              SUM(CASE WHEN c.is_repeat = 1 THEN 1 ELSE 0 END) as repeat_count
       FROM wards w
       LEFT JOIN complaints c ON c.ward_id = w.id ${isCitizen ? 'AND c.citizen_id = ?' : ''}
       GROUP BY w.id
       ORDER BY total DESC`
    )
    .all(...(isCitizen ? [user.id] : []));

  const departmentPerformance = db
    .prepare(
      `SELECT d.id, d.code, d.name, d.sla_hours,
              COUNT(c.id) as total,
              SUM(CASE WHEN c.status IN ('resolved', 'closed') THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN c.status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) as active,
              ROUND(AVG(CASE WHEN c.resolved_at IS NOT NULL THEN (julianday(c.resolved_at) - julianday(c.created_at)) * 24.0 END), 1) as avg_resolution_hours
       FROM departments d
       LEFT JOIN complaints c ON c.department_id = d.id ${isCitizen ? 'AND c.citizen_id = ?' : ''}
       GROUP BY d.id
       ORDER BY total DESC`
    )
    .all(...(isCitizen ? [user.id] : []));

  const categoryBreakdown = db
    .prepare(
      `SELECT c.category, COUNT(*) as count,
              SUM(CASE WHEN c.is_repeat = 1 THEN 1 ELSE 0 END) as repeat_count
       FROM complaints c
       ${whereClause}
       GROUP BY c.category
       ORDER BY count DESC`
    )
    .all(...whereParams);

  const recentActivity = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.title, c.category, c.priority, c.status, c.is_repeat, c.is_demo, c.created_at,
              w.ward_number, w.name as ward_name, d.name as department_name, a.asset_code
       FROM complaints c
       JOIN wards w ON w.id = c.ward_id
       JOIN departments d ON d.id = c.department_id
       LEFT JOIN assets a ON a.id = c.asset_id
       ${whereClause}
       ORDER BY c.created_at DESC
       LIMIT 10`
    )
    .all(...whereParams);

  const aiMetrics = isCitizen
    ? null
    : db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM root_cause_clusters) as total_clusters,
             (SELECT COUNT(*) FROM root_cause_clusters WHERE verification_status = 'verified') as verified_clusters,
             (SELECT COUNT(*) FROM corrective_actions WHERE status = 'pending_approval') as pending_approvals,
             (SELECT COUNT(*) FROM corrective_actions WHERE status = 'completed') as completed_actions`
        )
        .get();

  res.json({
    totals,
    trends,
    wardDistribution,
    departmentPerformance,
    categoryBreakdown,
    recentActivity,
    aiMetrics,
  });
});

// -------------------- COMPLAINT MANAGEMENT --------------------

router.get('/complaints', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const priority = typeof req.query.priority === 'string' ? req.query.priority : '';
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const wardId = req.query.ward_id ? Number(req.query.ward_id) : null;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 60));
  const offset = Math.max(0, Number(req.query.offset) || 0);

  const conditions: string[] = [];
  const params: unknown[] = [];

  // Strict server-side RBAC data isolation
  if (user.role === 'citizen') {
    conditions.push('c.citizen_id = ?');
    params.push(user.id);
  } else if (user.role === 'engineer' && user.department_id) {
    conditions.push('c.department_id = ?');
    params.push(user.department_id);
  }

  if (status && status !== 'all') {
    conditions.push('c.status = ?');
    params.push(status);
  }
  if (priority && priority !== 'all') {
    conditions.push('c.priority = ?');
    params.push(priority);
  }
  if (category && category !== 'all') {
    conditions.push('c.category = ?');
    params.push(category);
  }
  if (wardId) {
    conditions.push('c.ward_id = ?');
    params.push(wardId);
  }
  if (search) {
    conditions.push('(c.complaint_code LIKE ? OR c.title LIKE ? OR c.description LIKE ? OR c.location_detail LIKE ?)');
    const like = `%${search}%`;
    params.push(like, like, like, like);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderSql =
    sort === 'oldest'
      ? 'ORDER BY c.created_at ASC'
      : sort === 'priority'
      ? `ORDER BY CASE c.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END, c.created_at DESC`
      : 'ORDER BY c.created_at DESC';

  const countRow = db
    .prepare(`SELECT COUNT(*) as total FROM complaints c ${whereSql}`)
    .get(...params) as { total: number };

  const rows = db
    .prepare(
      `SELECT c.*, w.ward_number, w.name as ward_name, d.name as department_name,
              a.asset_code, a.name as asset_name,
              off.full_name as assigned_officer_name
       FROM complaints c
       JOIN wards w ON w.id = c.ward_id
       JOIN departments d ON d.id = c.department_id
       LEFT JOIN assets a ON a.id = c.asset_id
       LEFT JOIN profiles off ON off.id = c.assigned_officer_id
       ${whereSql}
       ${orderSql}
       LIMIT ? OFFSET ?`
    )
    .all(...params, limit, offset);

  res.json({ complaints: rows, total: countRow.total });
});

const createComplaintSchema = z.object({
  category: z.enum([
    'No water supply',
    'Low water pressure',
    'Pipeline leakage',
    'Contaminated water',
    'Irregular water supply',
    'Pump failure',
    'Delayed maintenance',
  ]),
  title: z.string().min(5).max(140),
  description: z.string().min(10).max(1200),
  ward_id: z.number().int().positive(),
  location_detail: z.string().min(4).max(200),
  asset_id: z.number().int().positive().nullable().optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  is_repeat: z.boolean().optional(),
});

router.post('/complaints', requireAuth, writeLimiter, (req: AuthenticatedRequest, res) => {
  const parsed = createComplaintSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required complaint fields accurately.' });
    return;
  }
  const d = parsed.data;
  const user = req.user!;

  const deptCode = CATEGORY_TO_DEPT_CODE[d.category] ?? 'DEPT-DIST';
  const dept = db.prepare('SELECT id FROM departments WHERE code = ?').get(deptCode) as { id: number } | undefined;
  if (!dept) {
    res.status(400).json({ error: 'Department routing failed.' });
    return;
  }

  const ward = db.prepare('SELECT id FROM wards WHERE id = ?').get(d.ward_id);
  if (!ward) {
    res.status(400).json({ error: 'Selected ward does not exist.' });
    return;
  }

  if (d.asset_id) {
    const assetExists = db.prepare('SELECT id FROM assets WHERE id = ?').get(d.asset_id);
    if (!assetExists) {
      res.status(400).json({ error: 'Selected infrastructure asset does not exist.' });
      return;
    }
  }

  // Detect automatic repeat indicator & privacy-safe similar count in same ward & category
  const recentSameWardCat = db
    .prepare(
      `SELECT COUNT(*) as cnt FROM complaints
       WHERE ward_id = ? AND category = ? AND created_at >= datetime('now', '-30 days')`
    )
    .get(d.ward_id, d.category) as { cnt: number };

  const isRepeat = d.is_repeat || recentSameWardCat.cnt >= 2 ? 1 : 0;

  const maxIdRow = db.prepare('SELECT COALESCE(MAX(id), 0) as max_id FROM complaints').get() as { max_id: number };
  const nextNum = 20260001 + maxIdRow.max_id;
  const complaintCode = `BPL-WTR-${nextNum}`;

  const result = db
    .prepare(
      `INSERT INTO complaints (
         complaint_code, citizen_id, citizen_name, department_id, ward_id, asset_id,
         category, title, description, location_detail, priority, status, is_repeat, is_demo
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, 0)`
    )
    .run(
      complaintCode,
      user.id,
      user.full_name,
      dept.id,
      d.ward_id,
      d.asset_id ?? null,
      d.category,
      d.title.trim(),
      d.description.trim(),
      d.location_detail.trim(),
      d.priority,
      isRepeat
    );

  const complaintId = Number(result.lastInsertRowid);

  db.prepare(
    `INSERT INTO complaint_events (complaint_id, actor_id, actor_name, event_type, old_status, new_status, note, is_demo)
     VALUES (?, ?, ?, 'submitted', NULL, 'open', ?, 0)`
  ).run(complaintId, user.id, user.full_name, 'Complaint logged and routed to responsible municipal department.');

  logAudit({
    actorId: user.id,
    actorEmail: user.email,
    actorRole: user.role,
    action: 'CREATE_COMPLAINT',
    entityType: 'complaint',
    entityId: complaintCode,
    details: `Submitted ${d.category} complaint in ward ${d.ward_id}.`,
    ipAddress: req.ip,
  });

  const created = db
    .prepare(
      `SELECT c.*, w.ward_number, w.name as ward_name, d.name as department_name, a.asset_code
       FROM complaints c
       JOIN wards w ON w.id = c.ward_id
       JOIN departments d ON d.id = c.department_id
       LEFT JOIN assets a ON a.id = c.asset_id
       WHERE c.id = ?`
    )
    .get(complaintId);

  res.status(201).json({
    complaint: created,
    similar_recent_count: recentSameWardCat.cnt,
  });
});

router.get('/complaints/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid complaint ID.' });
    return;
  }
  const complaint = db
    .prepare(
      `SELECT c.*, w.ward_number, w.name as ward_name, d.name as department_name,
              a.asset_code, a.name as asset_name, off.full_name as assigned_officer_name
       FROM complaints c
       JOIN wards w ON w.id = c.ward_id
       JOIN departments d ON d.id = c.department_id
       LEFT JOIN assets a ON a.id = c.asset_id
       LEFT JOIN profiles off ON off.id = c.assigned_officer_id
       WHERE c.id = ?`
    )
    .get(id) as { id: number; citizen_id: number; department_id: number } | undefined;

  if (!complaint) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }

  // Strict RBAC ownership check
  if (req.user!.role === 'citizen' && complaint.citizen_id !== req.user!.id) {
    res.status(403).json({ error: 'Access denied. Citizens can only view their own complaints.' });
    return;
  }
  if (req.user!.role === 'engineer' && req.user!.department_id && complaint.department_id !== req.user!.department_id) {
    res.status(403).json({ error: 'Access denied. Complaint belongs to another department.' });
    return;
  }

  const events = db
    .prepare('SELECT * FROM complaint_events WHERE complaint_id = ? ORDER BY created_at ASC')
    .all(id);

  res.json({ complaint, events });
});

// Live TF-IDF cosine similarity lookup for a specific complaint (staff only)
router.get(
  '/complaints/:id/similar',
  requireAuth,
  requireRole('admin', 'officer', 'engineer'),
  (req: AuthenticatedRequest, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid complaint ID.' });
      return;
    }

    const complaint = db
      .prepare('SELECT id, department_id FROM complaints WHERE id = ?')
      .get(id) as { id: number; department_id: number } | undefined;
    if (!complaint) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    if (
      req.user!.role === 'engineer' &&
      req.user!.department_id &&
      complaint.department_id !== req.user!.department_id
    ) {
      res.status(403).json({ error: 'Access denied. Complaint belongs to another department.' });
      return;
    }

    const deptScope = req.user!.role === 'engineer' ? req.user!.department_id : null;
    const similar = findSimilarComplaints(db, id, deptScope, 6);
    res.json({ similar });
  }
);

const updateComplaintSchema = z.object({
  status: z.enum(['open', 'in_review', 'assigned', 'in_progress', 'resolved', 'closed']).optional(),
  priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  assigned_officer_id: z.number().int().positive().nullable().optional(),
  asset_id: z.number().int().positive().nullable().optional(),
  note: z.string().max(400).optional(),
});

router.patch(
  '/complaints/:id',
  requireAuth,
  requireRole('admin', 'officer'),
  writeLimiter,
  (req: AuthenticatedRequest, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid complaint ID.' });
      return;
    }
    const parsed = updateComplaintSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid complaint update payload.' });
      return;
    }

    const existing = db.prepare('SELECT * FROM complaints WHERE id = ?').get(id) as
      | { id: number; complaint_code: string; status: string; priority: string; department_id: number; assigned_officer_id: number | null; asset_id: number | null }
      | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    // Departmental permission check for Officers
    if (
      req.user!.role === 'officer' &&
      req.user!.department_id &&
      req.user!.department_id !== existing.department_id
    ) {
      res.status(403).json({
        error: 'Departmental permission denied. Officers can only update complaints assigned to their department.',
      });
      return;
    }

    if (parsed.data.assigned_officer_id) {
      const officerProfile = db
        .prepare("SELECT id FROM profiles WHERE id = ? AND role IN ('officer', 'admin') AND is_active = 1")
        .get(parsed.data.assigned_officer_id);
      if (!officerProfile) {
        res.status(400).json({ error: 'Assigned officer must be an active officer or admin account.' });
        return;
      }
    }

    if (parsed.data.asset_id) {
      const assetExists = db.prepare('SELECT id FROM assets WHERE id = ?').get(parsed.data.asset_id);
      if (!assetExists) {
        res.status(400).json({ error: 'Referenced asset does not exist.' });
        return;
      }
    }

    const nextStatus = parsed.data.status ?? existing.status;
    const nextPriority = parsed.data.priority ?? existing.priority;
    const nextOfficer =
      parsed.data.assigned_officer_id !== undefined
        ? parsed.data.assigned_officer_id
        : existing.assigned_officer_id;
    const nextAsset =
      parsed.data.asset_id !== undefined ? parsed.data.asset_id : existing.asset_id;
    const resolvedAt =
      nextStatus === 'resolved' || nextStatus === 'closed'
        ? new Date().toISOString()
        : null;

    db.prepare(
      `UPDATE complaints
       SET status = ?, priority = ?, assigned_officer_id = ?, asset_id = ?,
           resolved_at = COALESCE(?, resolved_at), updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStatus, nextPriority, nextOfficer, nextAsset, resolvedAt, id);

    db.prepare(
      `INSERT INTO complaint_events (complaint_id, actor_id, actor_name, event_type, old_status, new_status, note, is_demo)
       VALUES (?, ?, ?, 'status_change', ?, ?, ?, 0)`
    ).run(
      id,
      req.user!.id,
      req.user!.full_name,
      existing.status,
      nextStatus,
      parsed.data.note?.trim() || `Updated status to ${nextStatus.replace('_', ' ')} (${nextPriority} priority).`
    );

    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'UPDATE_COMPLAINT',
      entityType: 'complaint',
      entityId: existing.complaint_code,
      details: `Status: ${existing.status} -> ${nextStatus}, Priority: ${nextPriority}.`,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

// -------------------- AI ROOT-CAUSE INTELLIGENCE --------------------

router.get('/clusters', requireAuth, requireRole('admin', 'officer', 'engineer'), (_req, res) => {
  const clusters = db
    .prepare(
      `SELECT rc.*, w.ward_number, w.name as ward_name,
              a.asset_code, a.name as asset_name, a.asset_type,
              v.full_name as verified_by_name
       FROM root_cause_clusters rc
       LEFT JOIN wards w ON w.id = rc.primary_ward_id
       LEFT JOIN assets a ON a.id = rc.primary_asset_id
       LEFT JOIN profiles v ON v.id = rc.verified_by
       ORDER BY rc.confidence_score DESC, rc.complaint_count DESC`
    )
    .all();

  res.json({ clusters });
});

router.get('/clusters/:id', requireAuth, requireRole('admin', 'officer', 'engineer'), (req, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid cluster ID.' });
    return;
  }
  const cluster = db
    .prepare(
      `SELECT rc.*, w.ward_number, w.name as ward_name,
              a.asset_code, a.name as asset_name, a.asset_type,
              v.full_name as verified_by_name
       FROM root_cause_clusters rc
       LEFT JOIN wards w ON w.id = rc.primary_ward_id
       LEFT JOIN assets a ON a.id = rc.primary_asset_id
       LEFT JOIN profiles v ON v.id = rc.verified_by
       WHERE rc.id = ?`
    )
    .get(id);

  if (!cluster) {
    res.status(404).json({ error: 'Cluster not found.' });
    return;
  }

  const evidence = db
    .prepare('SELECT * FROM root_cause_evidence WHERE cluster_id = ? ORDER BY weight DESC')
    .all(id);

  const members = db
    .prepare(
      `SELECT c.id, c.complaint_code, c.title, c.description, c.category, c.priority, c.status,
              c.created_at, w.ward_number, w.name as ward_name,
              m.similarity_score, m.matched_terms
       FROM complaint_cluster_members m
       JOIN complaints c ON c.id = m.complaint_id
       JOIN wards w ON w.id = c.ward_id
       WHERE m.cluster_id = ?
       ORDER BY m.similarity_score DESC
       LIMIT 35`
    )
    .all(id);

  const linkedActions = db
    .prepare(
      `SELECT ca.*, p.full_name as assigned_engineer_name
       FROM corrective_actions ca
       LEFT JOIN profiles p ON p.id = ca.assigned_engineer_id
       WHERE ca.cluster_id = ?
       ORDER BY ca.created_at DESC`
    )
    .all(id);

  res.json({ cluster, evidence, members, linkedActions });
});

router.post('/ai/analyze', requireAuth, requireRole('admin', 'officer'), aiLimiter, (req: AuthenticatedRequest, res) => {
  const result = runClusteringEngine(db);
  logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'RUN_TFIDF_CLUSTERING',
    entityType: 'ai_engine',
    entityId: 'tfidf-cosine',
    details: `Executed TF-IDF cosine clustering: ${result.clustersCreated} clusters, ${result.membersLinked} complaints linked.`,
    ipAddress: req.ip,
  });
  res.json(result);
});

router.post(
  '/clusters/:id/verify',
  requireAuth,
  requireRole('admin', 'officer'),
  writeLimiter,
  (req: AuthenticatedRequest, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid cluster ID.' });
      return;
    }
    const schema = z.object({
      decision: z.enum(['verified', 'rejected', 'pending_review']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification decision.' });
      return;
    }

    const cluster = db
      .prepare('SELECT id, cluster_code FROM root_cause_clusters WHERE id = ?')
      .get(id) as { id: number; cluster_code: string } | undefined;
    if (!cluster) {
      res.status(404).json({ error: 'Cluster not found.' });
      return;
    }

    db.prepare(
      `UPDATE root_cause_clusters
       SET verification_status = ?, verified_by = ?, verified_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(parsed.data.decision, req.user!.id, id);

    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: `CLUSTER_${parsed.data.decision.toUpperCase()}`,
      entityType: 'root_cause_cluster',
      entityId: cluster.cluster_code,
      details: `Officer marked probable root cause as ${parsed.data.decision}.`,
      ipAddress: req.ip,
    });

    res.json({ ok: true, verification_status: parsed.data.decision });
  }
);

router.post(
  '/clusters/:id/ai-brief',
  requireAuth,
  requireRole('admin', 'officer'),
  aiLimiter,
  async (req: AuthenticatedRequest, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid cluster ID.' });
      return;
    }
    const cluster = db
      .prepare('SELECT * FROM root_cause_clusters WHERE id = ?')
      .get(id) as
      | {
          id: number;
          cluster_code: string;
          title: string;
          category: string;
          complaint_count: number;
          confidence_score: number;
          probable_cause: string;
          alternative_explanations: string;
        }
      | undefined;

    if (!cluster) {
      res.status(404).json({ error: 'Cluster not found.' });
      return;
    }

    const evidence = db
      .prepare('SELECT title, detail, metric_value FROM root_cause_evidence WHERE cluster_id = ?')
      .all(id) as Array<{ title: string; detail: string; metric_value: string }>;

    const sampleComplaints = db
      .prepare(
        `SELECT c.complaint_code as code, c.description, ('Ward ' || w.ward_number || ' ' || w.name) as ward
         FROM complaint_cluster_members m
         JOIN complaints c ON c.id = m.complaint_id
         JOIN wards w ON w.id = c.ward_id
         WHERE m.cluster_id = ?
         ORDER BY m.similarity_score DESC
         LIMIT 6`
      )
      .all(id) as Array<{ code: string; description: string; ward: string }>;

    try {
      const result = await generateEvidenceGroundedBrief({
        clusterCode: cluster.cluster_code,
        title: cluster.title,
        category: cluster.category,
        complaintCount: cluster.complaint_count,
        confidenceScore: cluster.confidence_score,
        probableCause: cluster.probable_cause,
        alternatives: JSON.parse(cluster.alternative_explanations || '[]'),
        evidence,
        sampleComplaints,
      });

      db.prepare(`UPDATE root_cause_clusters SET ai_brief = ?, updated_at = datetime('now') WHERE id = ?`).run(
        result.brief,
        id
      );

      logAudit({
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        actorRole: req.user!.role,
        action: 'GENERATE_GEMINI_BRIEF',
        entityType: 'root_cause_cluster',
        entityId: cluster.cluster_code,
        details: `Generated evidence-grounded LLM brief via ${result.modelUsed}.`,
        ipAddress: req.ip,
      });

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate AI brief.';
      res.status(503).json({ error: message });
    }
  }
);

// -------------------- PREVENTION CENTER (CORRECTIVE ACTIONS) --------------------

router.get('/actions', requireAuth, requireRole('admin', 'officer', 'engineer'), (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const status = typeof req.query.status === 'string' ? req.query.status : '';
  const conditions: string[] = [];
  const params: unknown[] = [];

  // Strict RBAC: Engineers can ONLY access tasks assigned to them
  if (user.role === 'engineer') {
    conditions.push('ca.assigned_engineer_id = ?');
    params.push(user.id);
  }

  if (status && status !== 'all') {
    conditions.push('ca.status = ?');
    params.push(status);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const actions = db
    .prepare(
      `SELECT ca.*,
              w.ward_number, w.name as ward_name,
              d.name as department_name,
              a.asset_code, a.name as asset_name,
              rc.cluster_code, rc.title as cluster_title,
              eng.full_name as assigned_engineer_name,
              creator.full_name as created_by_name,
              approver.full_name as approved_by_name,
              (SELECT progress_pct FROM action_updates au WHERE au.action_id = ca.id ORDER BY au.created_at DESC LIMIT 1) as latest_progress
       FROM corrective_actions ca
       JOIN wards w ON w.id = ca.ward_id
       JOIN departments d ON d.id = ca.department_id
       LEFT JOIN assets a ON a.id = ca.asset_id
       LEFT JOIN root_cause_clusters rc ON rc.id = ca.cluster_id
       LEFT JOIN profiles eng ON eng.id = ca.assigned_engineer_id
       LEFT JOIN profiles creator ON creator.id = ca.created_by
       LEFT JOIN profiles approver ON approver.id = ca.approved_by
       ${whereSql}
       ORDER BY CASE ca.status WHEN 'pending_approval' THEN 1 WHEN 'in_progress' THEN 2 WHEN 'assigned' THEN 3 WHEN 'approved' THEN 4 ELSE 5 END, ca.created_at DESC`
    )
    .all(...params);

  res.json({ actions });
});

router.get('/actions/:id', requireAuth, requireRole('admin', 'officer', 'engineer'), (req: AuthenticatedRequest, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid corrective action ID.' });
    return;
  }
  const action = db
    .prepare(
      `SELECT ca.*, w.ward_number, w.name as ward_name, d.name as department_name,
              a.asset_code, a.name as asset_name, eng.full_name as assigned_engineer_name
       FROM corrective_actions ca
       JOIN wards w ON w.id = ca.ward_id
       JOIN departments d ON d.id = ca.department_id
       LEFT JOIN assets a ON a.id = ca.asset_id
       LEFT JOIN profiles eng ON eng.id = ca.assigned_engineer_id
       WHERE ca.id = ?`
    )
    .get(id) as { id: number; assigned_engineer_id: number | null } | undefined;

  if (!action) {
    res.status(404).json({ error: 'Corrective action not found.' });
    return;
  }

  if (req.user!.role === 'engineer' && action.assigned_engineer_id !== req.user!.id) {
    res.status(403).json({ error: 'Access denied. Engineers can only view tasks assigned to them.' });
    return;
  }

  const updates = db
    .prepare('SELECT * FROM action_updates WHERE action_id = ? ORDER BY created_at DESC')
    .all(id);

  res.json({ action, updates });
});

const createActionSchema = z.object({
  cluster_id: z.number().int().positive().nullable().optional(),
  asset_id: z.number().int().positive().nullable().optional(),
  ward_id: z.number().int().positive(),
  department_id: z.number().int().positive(),
  title: z.string().min(5).max(160),
  description: z.string().min(10).max(1000),
  action_type: z.enum(['inspection', 'repair', 'replacement', 'pressure_tuning', 'chlorination']),
  priority: z.enum(['low', 'medium', 'high', 'critical']),
  due_date: z.string().min(8).max(20),
});

router.post(
  '/actions',
  requireAuth,
  requireRole('admin', 'officer'),
  writeLimiter,
  (req: AuthenticatedRequest, res) => {
    const parsed = createActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid corrective action details.' });
      return;
    }

    const d = parsed.data;
    if (!db.prepare('SELECT id FROM wards WHERE id = ?').get(d.ward_id)) {
      res.status(400).json({ error: 'Selected ward does not exist.' });
      return;
    }
    if (!db.prepare('SELECT id FROM departments WHERE id = ?').get(d.department_id)) {
      res.status(400).json({ error: 'Selected department does not exist.' });
      return;
    }
    if (d.asset_id && !db.prepare('SELECT id FROM assets WHERE id = ?').get(d.asset_id)) {
      res.status(400).json({ error: 'Selected asset does not exist.' });
      return;
    }
    if (d.cluster_id && !db.prepare('SELECT id FROM root_cause_clusters WHERE id = ?').get(d.cluster_id)) {
      res.status(400).json({ error: 'Selected cluster does not exist.' });
      return;
    }

    const maxRow = db.prepare('SELECT COALESCE(MAX(id), 0) as max_id FROM corrective_actions').get() as { max_id: number };
    const actionCode = `ACT-BPL-${String(maxRow.max_id + 1).padStart(3, '0')}`;

    const preRateRow = db
      .prepare(
        `SELECT ROUND(COUNT(*) / 4.0, 1) as weekly_rate FROM complaints
         WHERE ward_id = ? AND created_at >= datetime('now', '-28 days')`
      )
      .get(d.ward_id) as { weekly_rate: number | null };

    const r = db
      .prepare(
        `INSERT INTO corrective_actions (
           action_code, cluster_id, asset_id, ward_id, department_id, title, description,
           action_type, priority, status, created_by, due_date, pre_action_weekly_rate, is_demo
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?, ?, ?, 0)`
      )
      .run(
        actionCode,
        d.cluster_id ?? null,
        d.asset_id ?? null,
        d.ward_id,
        d.department_id,
        d.title.trim(),
        d.description.trim(),
        d.action_type,
        d.priority,
        req.user!.id,
        d.due_date,
        preRateRow?.weekly_rate ?? 0
      );

    const actionId = Number(r.lastInsertRowid);
    db.prepare(
      `INSERT INTO action_updates (action_id, actor_id, actor_name, status, progress_pct, update_note, is_demo)
       VALUES (?, ?, ?, 'pending_approval', 0, 'Corrective action proposed; awaiting authorized Officer/Admin approval before field dispatch.', 0)`
    ).run(actionId, req.user!.id, req.user!.full_name);

    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'PROPOSE_CORRECTIVE_ACTION',
      entityType: 'corrective_action',
      entityId: actionCode,
      details: `Proposed ${d.action_type} task requiring human approval.`,
      ipAddress: req.ip,
    });

    res.status(201).json({ id: actionId, action_code: actionCode });
  }
);

const approveActionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  assigned_engineer_id: z.number().int().positive().nullable().optional(),
  note: z.string().max(400).optional(),
});

router.post(
  '/actions/:id/approve',
  requireAuth,
  requireRole('admin', 'officer'),
  writeLimiter,
  (req: AuthenticatedRequest, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid corrective action ID.' });
      return;
    }
    const parsed = approveActionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid approval payload.' });
      return;
    }

    const existing = db
      .prepare('SELECT id, action_code, status, department_id FROM corrective_actions WHERE id = ?')
      .get(id) as { id: number; action_code: string; status: string; department_id: number } | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Corrective action not found.' });
      return;
    }

    if (parsed.data.assigned_engineer_id) {
      const validEng = db
        .prepare("SELECT id FROM profiles WHERE id = ? AND role = 'engineer' AND is_active = 1")
        .get(parsed.data.assigned_engineer_id);
      if (!validEng) {
        res.status(400).json({ error: 'Selected assignee must be an active Engineer account.' });
        return;
      }
    }

    const nextStatus =
      parsed.data.decision === 'rejected'
        ? 'rejected'
        : parsed.data.assigned_engineer_id
        ? 'assigned'
        : 'approved';

    db.prepare(
      `UPDATE corrective_actions
       SET status = ?, assigned_engineer_id = COALESCE(?, assigned_engineer_id),
           approved_by = ?, approved_at = datetime('now'), updated_at = datetime('now')
       WHERE id = ?`
    ).run(nextStatus, parsed.data.assigned_engineer_id ?? null, req.user!.id, id);

    db.prepare(
      `INSERT INTO action_updates (action_id, actor_id, actor_name, status, progress_pct, update_note, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, 0)`
    ).run(
      id,
      req.user!.id,
      req.user!.full_name,
      nextStatus,
      nextStatus === 'rejected' ? 0 : 10,
      parsed.data.note?.trim() ||
        (parsed.data.decision === 'rejected'
          ? 'Action proposal rejected during authorization review.'
          : 'Authorized by officer and queued for field execution.')
    );

    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: parsed.data.decision === 'approved' ? 'APPROVE_CORRECTIVE_ACTION' : 'REJECT_CORRECTIVE_ACTION',
      entityType: 'corrective_action',
      entityId: existing.action_code,
      details: `Authorization decision: ${nextStatus}.`,
      ipAddress: req.ip,
    });

    res.json({ ok: true, status: nextStatus });
  }
);

const updateActionProgressSchema = z.object({
  status: z.enum(['assigned', 'in_progress', 'completed']),
  progress_pct: z.number().int().min(0).max(100),
  update_note: z.string().min(5).max(500),
});

router.post(
  '/actions/:id/updates',
  requireAuth,
  requireRole('admin', 'officer', 'engineer'),
  writeLimiter,
  (req: AuthenticatedRequest, res) => {
    const id = parsePositiveId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid corrective action ID.' });
      return;
    }
    const parsed = updateActionProgressSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid progress update fields.' });
      return;
    }

    const action = db
      .prepare('SELECT * FROM corrective_actions WHERE id = ?')
      .get(id) as
      | {
          id: number;
          action_code: string;
          status: string;
          assigned_engineer_id: number | null;
          ward_id: number;
          approved_at: string | null;
          pre_action_weekly_rate: number | null;
        }
      | undefined;

    if (!action) {
      res.status(404).json({ error: 'Corrective action not found.' });
      return;
    }

    if (action.status === 'pending_approval' || action.status === 'rejected') {
      res.status(400).json({ error: 'Action must be approved by an authorized officer before field execution.' });
      return;
    }

    if (req.user!.role === 'engineer' && action.assigned_engineer_id !== req.user!.id) {
      res.status(403).json({ error: 'Access denied. Only the assigned engineer can update this task.' });
      return;
    }

    // Compute real post-approval weekly rate from DB complaints in the target ward (minimum 1 week denominator if just completed)
    let postRate: number | null = null;
    if (parsed.data.status === 'completed') {
      const since = action.approved_at || new Date(Date.now() - 7 * 86400_000).toISOString();
      const elapsedDays = Math.max(7, (Date.now() - new Date(since).getTime()) / 86400_000);
      const postCountRow = db
        .prepare('SELECT COUNT(*) as cnt FROM complaints WHERE ward_id = ? AND created_at >= ?')
        .get(action.ward_id, since) as { cnt: number };
      postRate = Number((postCountRow.cnt / (elapsedDays / 7)).toFixed(1));
    }

    db.prepare(
      `UPDATE corrective_actions
       SET status = ?, post_action_weekly_rate = COALESCE(?, post_action_weekly_rate), updated_at = datetime('now')
       WHERE id = ?`
    ).run(parsed.data.status, postRate, id);

    db.prepare(
      `INSERT INTO action_updates (action_id, actor_id, actor_name, status, progress_pct, update_note, is_demo)
       VALUES (?, ?, ?, ?, ?, ?, 0)`
    ).run(id, req.user!.id, req.user!.full_name, parsed.data.status, parsed.data.progress_pct, parsed.data.update_note.trim());

    logAudit({
      actorId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'UPDATE_ACTION_PROGRESS',
      entityType: 'corrective_action',
      entityId: action.action_code,
      details: `Updated to ${parsed.data.status} (${parsed.data.progress_pct}%).`,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  }
);

// -------------------- REPEAT COMPLAINT MONITORING & IMPACT ANALYTICS --------------------

router.get('/monitoring/impact', requireAuth, requireRole('admin', 'officer', 'engineer'), (_req, res) => {
  const interventions = db
    .prepare(
      `SELECT ca.id, ca.action_code, ca.title, ca.action_type, ca.status, ca.approved_at, ca.updated_at,
              ca.pre_action_weekly_rate, ca.post_action_weekly_rate, ca.is_demo,
              w.ward_number, w.name as ward_name,
              a.asset_code, a.name as asset_name,
              (SELECT COUNT(*) FROM complaints c WHERE c.ward_id = ca.ward_id AND c.created_at < COALESCE(ca.approved_at, ca.created_at) AND c.created_at >= datetime(COALESCE(ca.approved_at, ca.created_at), '-28 days')) as pre_window_count,
              (SELECT COUNT(*) FROM complaints c WHERE c.ward_id = ca.ward_id AND c.created_at >= COALESCE(ca.approved_at, ca.created_at)) as post_window_count
       FROM corrective_actions ca
       JOIN wards w ON w.id = ca.ward_id
       LEFT JOIN assets a ON a.id = ca.asset_id
       WHERE ca.status IN ('completed', 'in_progress', 'assigned')
       ORDER BY CASE ca.status WHEN 'completed' THEN 1 ELSE 2 END, ca.updated_at DESC`
    )
    .all();

  const wardRepeatComparison = db
    .prepare(
      `SELECT w.ward_number, w.name as ward_name,
              COUNT(c.id) as total_complaints,
              SUM(CASE WHEN c.is_repeat = 1 THEN 1 ELSE 0 END) as repeat_complaints,
              SUM(CASE WHEN c.created_at >= datetime('now', '-21 days') THEN 1 ELSE 0 END) as last_21d_complaints,
              SUM(CASE WHEN c.created_at < datetime('now', '-21 days') AND c.created_at >= datetime('now', '-42 days') THEN 1 ELSE 0 END) as prev_21d_complaints
       FROM wards w
       LEFT JOIN complaints c ON c.ward_id = w.id
       GROUP BY w.id
       ORDER BY repeat_complaints DESC`
    )
    .all();

  const assetRepeatHotspots = db
    .prepare(
      `SELECT a.asset_code, a.name as asset_name, a.asset_type, a.status,
              w.ward_number, w.name as ward_name,
              COUNT(c.id) as total_complaints,
              SUM(CASE WHEN c.is_repeat = 1 THEN 1 ELSE 0 END) as repeat_complaints
       FROM assets a
       JOIN wards w ON w.id = a.ward_id
       LEFT JOIN complaints c ON c.asset_id = a.id
       GROUP BY a.id
       HAVING total_complaints > 0
       ORDER BY repeat_complaints DESC, total_complaints DESC
       LIMIT 10`
    )
    .all();

  // Before vs after weekly curve for completed interventions (comparing Ward 24 & 31 & 59 vs active Ward 48 & 37)
  const weeklyComparison = db
    .prepare(
      `SELECT strftime('%Y-W%W', c.created_at) as week_label,
              MIN(date(c.created_at)) as week_start,
              SUM(CASE WHEN c.ward_id IN (SELECT ward_id FROM corrective_actions WHERE status = 'completed') THEN 1 ELSE 0 END) as treated_wards_complaints,
              SUM(CASE WHEN c.ward_id IN (SELECT ward_id FROM corrective_actions WHERE status IN ('in_progress', 'pending_approval', 'assigned')) THEN 1 ELSE 0 END) as active_hotspot_complaints
       FROM complaints c
       GROUP BY week_label
       ORDER BY week_label ASC
       LIMIT 13`
    )
    .all();

  res.json({
    interventions,
    wardRepeatComparison,
    assetRepeatHotspots,
    weeklyComparison,
  });
});

// -------------------- ADMIN & SETTINGS MANAGEMENT --------------------

router.get('/admin/engineers', requireAuth, requireRole('admin', 'officer'), (_req, res) => {
  const engineers = db
    .prepare(
      `SELECT p.id, p.full_name, p.email, p.department_id, d.name as department_name
       FROM profiles p
       LEFT JOIN departments d ON d.id = p.department_id
       WHERE p.role = 'engineer' AND p.is_active = 1
       ORDER BY p.full_name ASC`
    )
    .all();
  res.json({ engineers });
});

router.get('/admin/users', requireAuth, requireRole('admin'), (_req, res) => {
  const users = db
    .prepare(
      `SELECT p.id, p.email, p.full_name, p.role, p.department_id, p.ward_id, p.phone, p.is_active, p.is_demo, p.created_at,
              d.name as department_name, w.ward_number, w.name as ward_name
       FROM profiles p
       LEFT JOIN departments d ON d.id = p.department_id
       LEFT JOIN wards w ON w.id = p.ward_id
       ORDER BY p.id ASC`
    )
    .all();
  res.json({ users });
});

router.patch('/admin/users/:id', requireAuth, requireRole('admin'), writeLimiter, (req: AuthenticatedRequest, res) => {
  const id = parsePositiveId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }
  const schema = z.object({
    role: z.enum(['admin', 'officer', 'engineer', 'citizen']),
    department_id: z.number().int().positive().nullable().optional(),
    ward_id: z.number().int().positive().nullable().optional(),
    is_active: z.boolean(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user management fields.' });
    return;
  }

  const target = db.prepare('SELECT id, email, role FROM profiles WHERE id = ?').get(id) as
    | { id: number; email: string; role: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (target.id === req.user!.id && !parsed.data.is_active) {
    res.status(400).json({ error: 'You cannot deactivate your own active admin account.' });
    return;
  }

  db.prepare(
    'UPDATE profiles SET role = ?, department_id = ?, ward_id = ?, is_active = ? WHERE id = ?'
  ).run(
    parsed.data.role,
    parsed.data.department_id ?? null,
    parsed.data.ward_id ?? null,
    parsed.data.is_active ? 1 : 0,
    id
  );

  logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'UPDATE_USER_ROLE',
    entityType: 'profile',
    entityId: target.email,
    details: `Role changed ${target.role} -> ${parsed.data.role}, active=${parsed.data.is_active}.`,
    ipAddress: req.ip,
  });

  res.json({ ok: true });
});

router.post('/admin/departments', requireAuth, requireRole('admin'), writeLimiter, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    code: z.string().min(3).max(20),
    name: z.string().min(3).max(100),
    head_name: z.string().min(2).max(80),
    sla_hours: z.number().int().min(4).max(240),
    description: z.string().min(5).max(300),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid department fields.' });
    return;
  }
  const d = parsed.data;
  const code = d.code.trim().toUpperCase();
  const name = d.name.trim();
  const dup = db
    .prepare('SELECT id FROM departments WHERE code = ? OR lower(name) = lower(?)')
    .get(code, name);
  if (dup) {
    res.status(409).json({ error: 'Department code or name already exists.' });
    return;
  }

  const r = db
    .prepare(
      'INSERT INTO departments (code, name, head_name, sla_hours, description, is_demo) VALUES (?, ?, ?, ?, ?, 0)'
    )
    .run(code, name, d.head_name.trim(), d.sla_hours, d.description.trim());

  logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'CREATE_DEPARTMENT',
    entityType: 'department',
    entityId: code,
    details: `Added department ${name} (SLA ${d.sla_hours}h).`,
    ipAddress: req.ip,
  });

  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.post('/admin/wards', requireAuth, requireRole('admin'), writeLimiter, (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    ward_number: z.number().int().min(1).max(200),
    name: z.string().min(2).max(80),
    zone: z.string().min(2).max(80),
    population_est: z.number().int().min(500).max(500000),
    water_supply_hours: z.number().min(0.5).max(24),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid ward fields.' });
    return;
  }
  const d = parsed.data;
  const exists = db.prepare('SELECT id FROM wards WHERE ward_number = ?').get(d.ward_number);
  if (exists) {
    res.status(409).json({ error: 'Ward number already exists.' });
    return;
  }

  const r = db
    .prepare(
      'INSERT INTO wards (ward_number, name, zone, population_est, water_supply_hours, is_demo) VALUES (?, ?, ?, ?, ?, 0)'
    )
    .run(d.ward_number, d.name.trim(), d.zone.trim(), d.population_est, d.water_supply_hours);

  logAudit({
    actorId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.role,
    action: 'CREATE_WARD',
    entityType: 'ward',
    entityId: `Ward ${d.ward_number}`,
    details: `Created Ward ${d.ward_number} (${d.name}).`,
    ipAddress: req.ip,
  });

  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.get('/admin/audit-logs', requireAuth, requireRole('admin'), (_req, res) => {
  const logs = db
    .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC, id DESC LIMIT 100')
    .all();
  res.json({ logs });
});

export default router;
