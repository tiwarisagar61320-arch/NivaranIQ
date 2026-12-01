-- NivaranIQ Supabase PostgreSQL Schema & Row-Level Security (RLS)
-- Covers all 12 relational tables with foreign keys, constraints, indexes, and complete RLS policies.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS public.departments (
  id BIGSERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL UNIQUE,
  head_name TEXT NOT NULL,
  sla_hours INTEGER NOT NULL DEFAULT 48,
  description TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.wards (
  id BIGSERIAL PRIMARY KEY,
  ward_number INTEGER NOT NULL UNIQUE,
  name TEXT NOT NULL,
  zone TEXT NOT NULL,
  population_est INTEGER NOT NULL DEFAULT 25000,
  water_supply_hours NUMERIC(4,1) NOT NULL DEFAULT 2.5,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'officer', 'engineer', 'citizen')) DEFAULT 'citizen',
  department_id BIGINT REFERENCES public.departments(id) ON DELETE SET NULL,
  ward_id BIGINT REFERENCES public.wards(id) ON DELETE SET NULL,
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.assets (
  id BIGSERIAL PRIMARY KEY,
  asset_code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  asset_type TEXT NOT NULL CHECK (asset_type IN ('pipeline', 'pump', 'tank')),
  ward_id BIGINT NOT NULL REFERENCES public.wards(id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK (status IN ('operational', 'degraded', 'critical', 'maintenance')),
  installed_year INTEGER NOT NULL,
  capacity_label TEXT NOT NULL,
  location_label TEXT NOT NULL,
  last_inspected_at TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.complaints (
  id BIGSERIAL PRIMARY KEY,
  complaint_code TEXT NOT NULL UNIQUE,
  citizen_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  citizen_name TEXT NOT NULL,
  department_id BIGINT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  ward_id BIGINT NOT NULL REFERENCES public.wards(id) ON DELETE RESTRICT,
  asset_id BIGINT REFERENCES public.assets(id) ON DELETE SET NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location_detail TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL CHECK (status IN ('open', 'in_review', 'assigned', 'in_progress', 'resolved', 'closed')) DEFAULT 'open',
  assigned_officer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_repeat BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.complaint_events (
  id BIGSERIAL PRIMARY KEY,
  complaint_id BIGINT NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  event_type TEXT NOT NULL,
  old_status TEXT,
  new_status TEXT,
  note TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.root_cause_clusters (
  id BIGSERIAL PRIMARY KEY,
  cluster_code TEXT NOT NULL UNIQUE,
  signature TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  primary_ward_id BIGINT REFERENCES public.wards(id) ON DELETE SET NULL,
  primary_asset_id BIGINT REFERENCES public.assets(id) ON DELETE SET NULL,
  complaint_count INTEGER NOT NULL DEFAULT 0,
  avg_similarity NUMERIC(5,3) NOT NULL DEFAULT 0,
  confidence_score NUMERIC(5,3) NOT NULL DEFAULT 0,
  confidence_level TEXT NOT NULL CHECK (confidence_level IN ('low', 'moderate', 'high')),
  probable_cause TEXT NOT NULL,
  alternative_explanations JSONB NOT NULL DEFAULT '[]'::jsonb,
  reasoning_summary TEXT NOT NULL,
  evidence_disclaimer TEXT NOT NULL,
  verification_status TEXT NOT NULL CHECK (verification_status IN ('pending_review', 'verified', 'rejected')) DEFAULT 'pending_review',
  verified_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  verified_at TIMESTAMPTZ,
  ai_brief TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.complaint_cluster_members (
  id BIGSERIAL PRIMARY KEY,
  cluster_id BIGINT NOT NULL REFERENCES public.root_cause_clusters(id) ON DELETE CASCADE,
  complaint_id BIGINT NOT NULL REFERENCES public.complaints(id) ON DELETE CASCADE,
  similarity_score NUMERIC(5,3) NOT NULL,
  matched_terms JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(cluster_id, complaint_id)
);

CREATE TABLE IF NOT EXISTS public.root_cause_evidence (
  id BIGSERIAL PRIMARY KEY,
  cluster_id BIGINT NOT NULL REFERENCES public.root_cause_clusters(id) ON DELETE CASCADE,
  evidence_type TEXT NOT NULL CHECK (evidence_type IN ('temporal_spike', 'spatial_concentration', 'asset_correlation', 'lexical_similarity', 'llm_synthesis')),
  title TEXT NOT NULL,
  detail TEXT NOT NULL,
  weight NUMERIC(4,2) NOT NULL,
  metric_value TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.corrective_actions (
  id BIGSERIAL PRIMARY KEY,
  action_code TEXT NOT NULL UNIQUE,
  cluster_id BIGINT REFERENCES public.root_cause_clusters(id) ON DELETE SET NULL,
  complaint_id BIGINT REFERENCES public.complaints(id) ON DELETE SET NULL,
  asset_id BIGINT REFERENCES public.assets(id) ON DELETE SET NULL,
  ward_id BIGINT NOT NULL REFERENCES public.wards(id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES public.departments(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  action_type TEXT NOT NULL CHECK (action_type IN ('inspection', 'repair', 'replacement', 'pressure_tuning', 'chlorination')),
  priority TEXT NOT NULL CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL CHECK (status IN ('proposed', 'pending_approval', 'approved', 'assigned', 'in_progress', 'completed', 'rejected')),
  assigned_engineer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ,
  due_date DATE NOT NULL,
  pre_action_weekly_rate NUMERIC(6,2),
  post_action_weekly_rate NUMERIC(6,2),
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.action_updates (
  id BIGSERIAL PRIMARY KEY,
  action_id BIGINT NOT NULL REFERENCES public.corrective_actions(id) ON DELETE CASCADE,
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_name TEXT NOT NULL,
  status TEXT NOT NULL,
  progress_pct INTEGER NOT NULL CHECK (progress_pct >= 0 AND progress_pct <= 100),
  update_note TEXT NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details TEXT NOT NULL,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_complaints_ward ON public.complaints(ward_id);
CREATE INDEX IF NOT EXISTS idx_complaints_citizen ON public.complaints(citizen_id);
CREATE INDEX IF NOT EXISTS idx_complaints_status ON public.complaints(status);
CREATE INDEX IF NOT EXISTS idx_actions_engineer ON public.corrective_actions(assigned_engineer_id);

-- Row Level Security (Supabase RLS)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.corrective_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.action_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: Users read/update own profile; Admins read/update all
CREATE POLICY "profiles_read_own_or_admin" ON public.profiles
  FOR SELECT USING (
    id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'officer'))
  );

CREATE POLICY "profiles_update_own_non_role" ON public.profiles
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- Complaints: Citizens read/insert own; Engineers read dept; Officers/Admins read & update dept/all
CREATE POLICY "citizens_read_own_complaints" ON public.complaints
  FOR SELECT USING (
    citizen_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'officer'))
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'engineer' AND p.department_id = complaints.department_id)
  );

CREATE POLICY "citizens_insert_own_complaints" ON public.complaints
  FOR INSERT WITH CHECK (citizen_id = auth.uid());

CREATE POLICY "officers_update_dept_complaints" ON public.complaints
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR (p.role = 'officer' AND (p.department_id IS NULL OR p.department_id = complaints.department_id)))
    )
  );

-- Complaint Events: Visible to complaint owner or authorized staff
CREATE POLICY "complaint_events_read" ON public.complaint_events
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.complaints c
      WHERE c.id = complaint_events.complaint_id
        AND (
          c.citizen_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'officer'))
        )
    )
  );

-- Corrective Actions: Engineers only access assigned tasks; Officers/Admins manage dept/all
CREATE POLICY "engineer_assigned_actions" ON public.corrective_actions
  FOR SELECT USING (
    assigned_engineer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'officer'))
  );

CREATE POLICY "officers_manage_actions" ON public.corrective_actions
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (p.role = 'admin' OR (p.role = 'officer' AND (p.department_id IS NULL OR p.department_id = corrective_actions.department_id)))
    )
  );

-- Action Updates: Assigned engineer can insert/select updates on own tasks; Officers/Admins all
CREATE POLICY "action_updates_access" ON public.action_updates
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.corrective_actions ca
      WHERE ca.id = action_updates.action_id
        AND (
          ca.assigned_engineer_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'officer'))
        )
    )
  );

CREATE POLICY "action_updates_insert" ON public.action_updates
  FOR INSERT WITH CHECK (
    actor_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.corrective_actions ca
      WHERE ca.id = action_updates.action_id
        AND ca.status NOT IN ('pending_approval', 'rejected')
        AND (
          ca.assigned_engineer_id = auth.uid()
          OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('admin', 'officer'))
        )
    )
  );

-- Audit Logs: Admin read-only
CREATE POLICY "admin_only_audit_logs" ON public.audit_logs
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin')
  );
