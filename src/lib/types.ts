export type Role = 'admin' | 'member';
export type AccountStatus = 'pending' | 'active' | 'suspended' | 'cancelled' | 'rejected';
export type ProjectType = 'work' | 'month';
export type ContentType = 'Song' | 'Story' | 'YouTube';
export type ProjectStatus = 'Proposed' | 'Planned' | 'In progress' | 'Completed' | 'Cancelled';
export type TaskStatus = 'Idea' | 'Ready' | 'In progress' | 'Done';
export type Priority = 'Low' | 'Medium' | 'High';

export interface JobTitle { id: string; name: string; }
export interface Responsibility { id: string; name: string; }

export interface Profile {
  id: string;
  email: string;
  name: string;
  job_title_id: string | null;
  responsibilities: string[];
  role: Role;
  status: AccountStatus;
  settings: Record<string, unknown>;
  created_at: string;
  last_sign_in_at: string | null;
  job_titles?: JobTitle | null;
}

export interface YearPlan { id: string; year: number; name: string; created_at: string; }

export interface Project {
  id: string;
  type: ProjectType;
  name: string;
  content_type: ContentType | null;
  goal: string | null;
  status: ProjectStatus;
  start_date: string | null;
  end_date: string | null;
  year_plan_id: string | null;
  month: number | null;
  supervisor_id: string | null;
  drive_links: string | null;
  created_at: string;
  deleted_at?: string | null;
  year_plan?: { year: number } | null;
}

export interface Task {
  id: string;
  title: string;
  work_project_id: string | null;
  month_project_id: string;
  assignee_id: string | null;
  stage: string | null;
  planned_start: string | null;
  planned_due: string | null;
  actual_start: string | null;
  actual_due: string | null;
  notes: string | null;
  status: TaskStatus;
  priority: Priority;
  description: string | null;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
  assignee?: Profile | null;
  work_project?: Project | null;
  month_project?: Project | null;
}

export interface Comment {
  id: string;
  task_id: string | null;
  project_id: string | null;
  author_id: string;
  body: string;
  created_at: string;
  author?: Profile | null;
}

export interface AppNotification {
  id: string;
  recipient_id: string;
  type: string;
  task_id: string | null;
  project_id: string | null;
  payload: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
}

export interface Activity {
  id: number;
  actor_id: string | null;
  entity_type: string;
  entity_id: string;
  change_type: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
  actor?: Profile | null;
}

export interface CompanySettings { id: number; week_start: number; }

export const STAGES: Record<ContentType, string[]> = {
  Song: ['Audio (Initial)', 'Audio (Final)', 'Script Writing', 'Illustration', 'Animation', 'Final Review'],
  Story: ['Script Writing', 'Voice Over', 'Sound Effects', 'Illustration', 'Animation', 'Final Review'],
  YouTube: ['YouTube Publishing'],
};

export const CONTENT_BLOCKS: { type: ContentType; label: string }[] = [
  { type: 'Song', label: 'Songs' },
  { type: 'Story', label: 'Stories' },
  { type: 'YouTube', label: 'YouTube' },
];

export const TASK_STATUSES: TaskStatus[] = ['Idea', 'Ready', 'In progress', 'Done'];
export const PROJECT_STATUSES: ProjectStatus[] = ['Proposed', 'Planned', 'In progress', 'Completed', 'Cancelled'];
export const PRIORITIES: Priority[] = ['Low', 'Medium', 'High'];
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
