export interface UserProfile {
  id: number;
  firstName?: string;
  first_name?: string;
  lastName?: string;
  last_name?: string;
  email: string;
  role: string;
}

export interface AuthResponseData {
  accessToken: string;
  refreshToken?: string;
  user: UserProfile;
}

export interface JobItem {
  id: number;
  title: string;
  department_id: number;
  department_name?: string;
  location: string;
  employment_type: string;
  required_experience_years: number;
  vacancies: number;
  status: 'Draft' | 'Open' | 'Closed' | 'Archived';
  created_at?: string;
}

export interface CandidateItem {
  id: number;
  full_name: string;
  email: string;
  phone?: string | null;
  location?: string | null;
  experience_years: number;
  source: string;
  created_at?: string;
}

export interface ApplicationItem {
  id: number;
  job_id: number;
  job_title: string;
  candidate_id: number;
  candidate_name: string;
  candidate_email: string;
  stage: 'Applied' | 'Screening' | 'Interview' | 'Offer' | 'Hired' | 'Rejected';
  match_score: number | null;
  applied_at?: string;
}

export interface MatchScoreResult {
  jobId: number;
  jobTitle: string;
  candidateId: number;
  candidateName: string;
  matchScore: number;
  breakdown: {
    skillScore: number;
    experienceScore: number;
    matchedSkills: Array<{
      skillName: string;
      isRequired: boolean;
      weight: number;
      proficiency: string;
      earnedPoints: number;
    }>;
    missingRequiredSkills: string[];
  };
  updatedApplication: boolean;
}

export interface InterviewItem {
  id: number;
  application_id: number;
  candidate_name?: string;
  job_title?: string;
  round_name: string;
  mode: 'Online' | 'Onsite' | 'Phone';
  meeting_link?: string | null;
  scheduled_at: string;
  duration_minutes: number;
  status: 'Scheduled' | 'Completed' | 'Cancelled' | 'No-Show';
}