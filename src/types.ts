export type UserRole = 'admin' | 'officer' | 'engineer' | 'citizen';

export interface UserProfile {
  id: number;
  email: string;
  full_name: string;
  role: UserRole;
  department_id: number | null;
  department_name?: string | null;
  ward_id: number | null;
  ward_name?: string | null;
  ward_number?: number | null;
  phone?: string | null;
  avatar_url?: string | null;
  is_active?: number;
  is_demo?: number;
  created_at?: string;
}

export interface Ward {
  id: number;
  ward_number: number;
  name: string;
  zone: string;
  population_est: number;
  water_supply_hours: number;
  is_demo: number;
  complaint_count?: number;
  asset_count?: number;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  head_name: string;
  sla_hours: number;
  description: string;
  is_demo: number;
  complaint_count?: number;
  resolved_count?: number;
}

export interface Asset {
  id: number;
  asset_code: string;
  name: string;
  asset_type: 'pipeline' | 'pump' | 'tank';
  ward_id: number;
  ward_number: number;
  ward_name: string;
  department_id: number;
  department_name: string;
  status: 'operational' | 'degraded' | 'critical' | 'maintenance';
  installed_year: number;
  capacity_label: string;
  location_label: string;
  last_inspected_at: string | null;
  linked_complaints?: number;
  open_complaints?: number;
  is_demo: number;
}

export interface Complaint {
  id: number;
  complaint_code: string;
  citizen_id: number;
  citizen_name: string;
  department_id: number;
  department_name: string;
  ward_id: number;
  ward_number: number;
  ward_name: string;
  asset_id: number | null;
  asset_code: string | null;
  asset_name: string | null;
  category: string;
  title: string;
  description: string;
  location_detail: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'in_review' | 'assigned' | 'in_progress' | 'resolved' | 'closed';
  assigned_officer_id: number | null;
  assigned_officer_name: string | null;
  is_repeat: number;
  is_demo: number;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
}

export interface ComplaintEvent {
  id: number;
  complaint_id: number;
  actor_name: string;
  event_type: string;
  old_status: string | null;
  new_status: string | null;
  note: string;
  created_at: string;
}

export interface SimilarComplaint {
  id: number;
  complaint_code: string;
  title: string;
  category: string;
  ward_number: number;
  ward_name: string;
  asset_code: string | null;
  status: string;
  created_at: string;
  similarity_score: number;
  matched_terms: string[];
}

export interface RootCauseCluster {
  id: number;
  cluster_code: string;
  title: string;
  category: string;
  primary_ward_id: number;
  ward_number: number;
  ward_name: string;
  primary_asset_id: number | null;
  asset_code: string | null;
  asset_name: string | null;
  asset_type: string | null;
  complaint_count: number;
  avg_similarity: number;
  confidence_score: number;
  confidence_level: 'low' | 'moderate' | 'high';
  probable_cause: string;
  alternative_explanations: string;
  reasoning_summary: string;
  evidence_disclaimer: string;
  verification_status: 'pending_review' | 'verified' | 'rejected';
  verified_by_name: string | null;
  verified_at: string | null;
  ai_brief: string | null;
  is_demo: number;
  updated_at: string;
}

export interface RootCauseEvidence {
  id: number;
  cluster_id: number;
  evidence_type: string;
  title: string;
  detail: string;
  weight: number;
  metric_value: string;
}

export interface ClusterMemberComplaint {
  id: number;
  complaint_code: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  created_at: string;
  ward_number: number;
  ward_name: string;
  similarity_score: number;
  matched_terms: string;
}

export interface CorrectiveAction {
  id: number;
  action_code: string;
  cluster_id: number | null;
  cluster_code: string | null;
  cluster_title: string | null;
  asset_id: number | null;
  asset_code: string | null;
  asset_name: string | null;
  ward_id: number;
  ward_number: number;
  ward_name: string;
  department_id: number;
  department_name: string;
  title: string;
  description: string;
  action_type: 'inspection' | 'repair' | 'replacement' | 'pressure_tuning' | 'chlorination';
  priority: 'low' | 'medium' | 'high' | 'critical';
  status:
    | 'proposed'
    | 'pending_approval'
    | 'approved'
    | 'assigned'
    | 'in_progress'
    | 'completed'
    | 'rejected';
  assigned_engineer_id: number | null;
  assigned_engineer_name: string | null;
  created_by_name: string | null;
  approved_by_name: string | null;
  approved_at: string | null;
  due_date: string;
  pre_action_weekly_rate: number | null;
  post_action_weekly_rate: number | null;
  latest_progress: number | null;
  is_demo: number;
  created_at: string;
  updated_at: string;
}

export interface ActionUpdate {
  id: number;
  action_id: number;
  actor_name: string;
  status: string;
  progress_pct: number;
  update_note: string;
  created_at: string;
}

export interface AuditLog {
  id: number;
  actor_email: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: string;
  details: string;
  ip_address: string | null;
  created_at: string;
}
