import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'nivaraniq.db');
const db = new Database(DB_PATH);

// Enable foreign keys and WAL mode for concurrent reads/writes
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

export function initDatabase() {
  db.exec(`
    -- 1. Departments
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      head_name TEXT NOT NULL,
      sla_hours INTEGER NOT NULL DEFAULT 48,
      description TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 2. Wards (Bhopal municipal zones - synthetic demo attributes)
    CREATE TABLE IF NOT EXISTS wards (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ward_number INTEGER NOT NULL UNIQUE,
      name TEXT NOT NULL,
      zone TEXT NOT NULL,
      population_est INTEGER NOT NULL DEFAULT 25000,
      water_supply_hours REAL NOT NULL DEFAULT 2.5,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 3. Profiles (Users with RBAC roles)
    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      full_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'officer', 'engineer', 'citizen')),
      department_id INTEGER REFERENCES departments(id) ON DELETE SET NULL,
      ward_id INTEGER REFERENCES wards(id) ON DELETE SET NULL,
      phone TEXT,
      avatar_url TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 4. Infrastructure Assets (Simulated demo assets)
    CREATE TABLE IF NOT EXISTS assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      asset_type TEXT NOT NULL CHECK (asset_type IN ('pipeline', 'pump', 'tank')),
      ward_id INTEGER NOT NULL REFERENCES wards(id) ON DELETE RESTRICT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
      status TEXT NOT NULL CHECK (status IN ('operational', 'degraded', 'critical', 'maintenance')),
      installed_year INTEGER NOT NULL,
      capacity_label TEXT NOT NULL,
      location_label TEXT NOT NULL,
      last_inspected_at TEXT,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 5. Complaints
    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_code TEXT NOT NULL UNIQUE,
      citizen_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
      citizen_name TEXT NOT NULL,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
      ward_id INTEGER NOT NULL REFERENCES wards(id) ON DELETE RESTRICT,
      asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      location_detail TEXT NOT NULL,
      priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
      status TEXT NOT NULL CHECK (status IN ('open', 'in_review', 'assigned', 'in_progress', 'resolved', 'closed')),
      assigned_officer_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
      is_repeat INTEGER NOT NULL DEFAULT 0,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at TEXT
    );

    -- 6. Complaint Events (Audit & Timeline)
    CREATE TABLE IF NOT EXISTS complaint_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      actor_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      event_type TEXT NOT NULL,
      old_status TEXT,
      new_status TEXT,
      note TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 7. Root-Cause Clusters
    CREATE TABLE IF NOT EXISTS root_cause_clusters (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cluster_code TEXT NOT NULL UNIQUE,
      signature TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      primary_ward_id INTEGER REFERENCES wards(id) ON DELETE SET NULL,
      primary_asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL,
      complaint_count INTEGER NOT NULL DEFAULT 0,
      avg_similarity REAL NOT NULL DEFAULT 0,
      confidence_score REAL NOT NULL DEFAULT 0,
      confidence_level TEXT NOT NULL CHECK (confidence_level IN ('low', 'moderate', 'high')),
      probable_cause TEXT NOT NULL,
      alternative_explanations TEXT NOT NULL,
      reasoning_summary TEXT NOT NULL,
      evidence_disclaimer TEXT NOT NULL,
      verification_status TEXT NOT NULL CHECK (verification_status IN ('pending_review', 'verified', 'rejected')) DEFAULT 'pending_review',
      verified_by INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
      verified_at TEXT,
      ai_brief TEXT,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 8. Complaint Cluster Members
    CREATE TABLE IF NOT EXISTS complaint_cluster_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cluster_id INTEGER NOT NULL REFERENCES root_cause_clusters(id) ON DELETE CASCADE,
      complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
      similarity_score REAL NOT NULL,
      matched_terms TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(cluster_id, complaint_id)
    );

    -- 9. Root-Cause Evidence
    CREATE TABLE IF NOT EXISTS root_cause_evidence (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cluster_id INTEGER NOT NULL REFERENCES root_cause_clusters(id) ON DELETE CASCADE,
      evidence_type TEXT NOT NULL CHECK (evidence_type IN ('temporal_spike', 'spatial_concentration', 'asset_correlation', 'lexical_similarity', 'llm_synthesis')),
      title TEXT NOT NULL,
      detail TEXT NOT NULL,
      weight REAL NOT NULL,
      metric_value TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 10. Corrective Actions (Prevention Center)
    CREATE TABLE IF NOT EXISTS corrective_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action_code TEXT NOT NULL UNIQUE,
      cluster_id INTEGER REFERENCES root_cause_clusters(id) ON DELETE SET NULL,
      complaint_id INTEGER REFERENCES complaints(id) ON DELETE SET NULL,
      asset_id INTEGER REFERENCES assets(id) ON DELETE SET NULL,
      ward_id INTEGER NOT NULL REFERENCES wards(id) ON DELETE RESTRICT,
      department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      action_type TEXT NOT NULL CHECK (action_type IN ('inspection', 'repair', 'replacement', 'pressure_tuning', 'chlorination')),
      priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
      status TEXT NOT NULL CHECK (status IN ('proposed', 'pending_approval', 'approved', 'assigned', 'in_progress', 'completed', 'rejected')),
      assigned_engineer_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
      created_by INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
      approved_by INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
      approved_at TEXT,
      due_date TEXT NOT NULL,
      pre_action_weekly_rate REAL,
      post_action_weekly_rate REAL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 11. Action Updates
    CREATE TABLE IF NOT EXISTS action_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action_id INTEGER NOT NULL REFERENCES corrective_actions(id) ON DELETE CASCADE,
      actor_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE RESTRICT,
      actor_name TEXT NOT NULL,
      status TEXT NOT NULL,
      progress_pct INTEGER NOT NULL CHECK (progress_pct >= 0 AND progress_pct <= 100),
      update_note TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 12. Audit Logs
    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
      actor_email TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      details TEXT NOT NULL,
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Performance indexes
    CREATE INDEX IF NOT EXISTS idx_complaints_ward ON complaints(ward_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_dept ON complaints(department_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_asset ON complaints(asset_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_citizen ON complaints(citizen_id);
    CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
    CREATE INDEX IF NOT EXISTS idx_complaints_created ON complaints(created_at);
    CREATE INDEX IF NOT EXISTS idx_cluster_members_cluster ON complaint_cluster_members(cluster_id);
    CREATE INDEX IF NOT EXISTS idx_cluster_members_complaint ON complaint_cluster_members(complaint_id);
    CREATE INDEX IF NOT EXISTS idx_actions_engineer ON corrective_actions(assigned_engineer_id);
    CREATE INDEX IF NOT EXISTS idx_actions_status ON corrective_actions(status);
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
  `);
}

export default db;
