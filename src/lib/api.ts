import {
  ApplicationItem,
  AuthResponseData,
  CandidateItem,
  InterviewItem,
  JobItem,
  MatchScoreResult,
  UserProfile,
} from '@/types/hiresync';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, '') || 'http://localhost:5000/api/v1';

const TOKEN_KEY = 'hiresync_access_token';
const USER_KEY = 'hiresync_user';

export function getStoredToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser(): UserProfile | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

export function saveSession(data: AuthResponseData): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(TOKEN_KEY, data.accessToken);
  window.localStorage.setItem(USER_KEY, JSON.stringify(data.user));
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const authToken = token ?? getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.message || `Request failed (${res.status})`);
  }

  return payload as T;
}

export async function loginUser(email: string, password: string): Promise<AuthResponseData> {
  const res = await request<{ success: boolean; data: AuthResponseData }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  saveSession(res.data);
  return res.data;
}

export async function registerUser(input: {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}): Promise<AuthResponseData> {
  const res = await request<{ success: boolean; data: AuthResponseData }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  saveSession(res.data);
  return res.data;
}

export async function fetchHealth(): Promise<{
  status: string;
  database: boolean;
  redis: boolean;
}> {
  return request<{ status: string; database: boolean; redis: boolean }>('/health');
}

export async function fetchJobs(): Promise<JobItem[]> {
  const res = await request<{ success: boolean; data: JobItem[] }>('/jobs');
  return res.data ?? [];
}

export async function fetchCandidates(): Promise<CandidateItem[]> {
  const res = await request<{ success: boolean; data: CandidateItem[] }>('/candidates');
  return res.data ?? [];
}

export async function fetchApplications(): Promise<ApplicationItem[]> {
  const res = await request<{ success: boolean; data: ApplicationItem[] }>('/applications');
  return res.data ?? [];
}

export async function updateApplicationStage(
  applicationId: number,
  stage: ApplicationItem['stage']
): Promise<void> {
  await request(`/applications/${applicationId}/stage`, {
    method: 'PATCH',
    body: JSON.stringify({ stage }),
  });
}

export async function scoreMatch(
  jobId: number,
  candidateId: number
): Promise<MatchScoreResult> {
  const res = await request<{ success: boolean; data: MatchScoreResult }>('/matching/score', {
    method: 'POST',
    body: JSON.stringify({ jobId, candidateId, updateApplicationScore: true }),
  });
  return res.data;
}

export interface DepartmentItem {
  id: number;
  name: string;
  code: string;
}

export interface ResumeRecord {
  id: number;
  candidate_id: number | null;
  candidate_name?: string | null;
  original_filename: string;
  processing_status: 'Pending' | 'Processing' | 'Completed' | 'Failed';
  extracted_json?: Record<string, unknown> | string | null;
  created_at?: string;
}

export async function fetchDepartments(): Promise<DepartmentItem[]> {
  const res = await request<{ success: boolean; data: DepartmentItem[] }>('/departments');
  return res.data ?? [];
}

export async function createJobPosting(input: {
  title: string;
  departmentId: number;
  location: string;
  employmentType: 'Full-time' | 'Part-time' | 'Contract' | 'Internship' | 'Remote';
  description: string;
  requiredExperienceYears: number;
  vacancies: number;
  status: 'Draft' | 'Open' | 'Closed' | 'Archived';
  skills: Array<{ skillName: string; isRequired: boolean; weight: number }>;
}): Promise<void> {
  await request('/jobs', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function createCandidateProfile(input: {
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  experienceYears: number;
  source: 'Career Portal' | 'LinkedIn' | 'Referral' | 'Agency' | 'Job Board' | 'Email' | 'Direct';
  skills: Array<{
    skillName: string;
    proficiency: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
    yearsExperience: number;
  }>;
}): Promise<{ id: number; fullName: string; email: string }> {
  const res = await request<{
    success: boolean;
    data: { id: number; fullName: string; email: string };
  }>('/candidates', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return res.data;
}

export async function createJobApplication(
  jobId: number,
  candidateId: number
): Promise<void> {
  await request('/applications', {
    method: 'POST',
    body: JSON.stringify({ jobId, candidateId }),
  });
}

export async function uploadResumeFile(
  file: File,
  candidateId?: number | null
): Promise<{ id: number; processingStatus: string }> {
  const token = getStoredToken();
  const formData = new FormData();
  formData.append('resume', file);
  if (candidateId && candidateId > 0) {
    formData.append('candidateId', String(candidateId));
  }

  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}/resumes`, {
    method: 'POST',
    headers,
    body: formData,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.message || `Resume upload failed (${res.status})`);
  }

  return payload.data as { id: number; processingStatus: string };
}

export async function fetchResumeStatus(resumeId: number): Promise<ResumeRecord> {
  const res = await request<{ success: boolean; data: ResumeRecord }>(`/resumes/${resumeId}`);
  return res.data;
}

export async function fetchInterviews(): Promise<InterviewItem[]> {
  const res = await request<{ success: boolean; data: InterviewItem[] }>('/interviews');
  return res.data ?? [];
}

export async function scheduleInterviewRound(input: {
  applicationId: number;
  roundName: string;
  mode: 'Online' | 'Onsite' | 'Phone';
  meetingLink?: string;
  scheduledAt: string;
  durationMinutes: number;
}): Promise<void> {
  await request('/interviews', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function submitInterviewFeedback(
  interviewId: number,
  input: {
    rating: number;
    recommendation: 'Strong Hire' | 'Hire' | 'Hold' | 'No Hire';
    comments?: string;
  }
): Promise<void> {
  await request(`/interviews/${interviewId}/feedback`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}