'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthPanel } from '@/components/AuthPanel';
import { CandidateDrawer } from '@/components/CandidateDrawer';
import { InterviewPanel } from '@/components/InterviewPanel';
import { JobCandidateForms } from '@/components/JobCandidateForms';
import { ResumeUploadPanel } from '@/components/ResumeUploadPanel';
import { downloadApplicationsCsv } from '@/lib/exportCsv';
import {
  clearSession,
  DepartmentItem,
  fetchApplications,
  fetchCandidates,
  fetchDepartments,
  fetchHealth,
  fetchInterviews,
  fetchJobs,
  getStoredToken,
  getStoredUser,
  scoreMatch,
  updateApplicationStage,
} from '@/lib/api';
import { canManagePipeline, canPublishJobs } from '@/lib/rbac';
import {
  ApplicationItem,
  CandidateItem,
  InterviewItem,
  JobItem,
  MatchScoreResult,
  UserProfile,
} from '@/types/hiresync';

const STAGES: ApplicationItem['stage'][] = [
  'Applied',
  'Screening',
  'Interview',
  'Offer',
  'Hired',
  'Rejected',
];

const PAGE_SIZE = 5;

export default function HomePage() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [health, setHealth] = useState<{
    status: string;
    database: boolean;
    redis: boolean;
  } | null>(null);

  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [candidates, setCandidates] = useState<CandidateItem[]>([]);
  const [selectedCandidate, setSelectedCandidate] = useState<CandidateItem | null>(null);
  const [applications, setApplications] = useState<ApplicationItem[]>([]);
  const [interviews, setInterviews] = useState<InterviewItem[]>([]);
  const [matchResult, setMatchResult] = useState<MatchScoreResult | null>(null);
  const [loadingData, setLoadingData] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Filter & Pagination state for Applications Pipeline
  const [searchQuery, setSearchQuery] = useState('');
  const [stageFilter, setStageFilter] = useState<'ALL' | ApplicationItem['stage']>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  const isManager = canManagePipeline(user?.role);
  const isJobAdmin = canPublishJobs(user?.role);

  const loadWorkspace = useCallback(async () => {
    setLoadingData(true);
    setBannerError(null);
    try {
      const [deptData, jobsData, candidatesData, appsData, interviewsData] =
        await Promise.all([
          fetchDepartments().catch(() => []),
          fetchJobs(),
          fetchCandidates(),
          fetchApplications(),
          fetchInterviews().catch(() => []),
        ]);
      setDepartments(deptData);
      setJobs(jobsData);
      setCandidates(candidatesData);
      setApplications(appsData);
      setInterviews(interviewsData);
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to load Hire Sync data');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth()
      .then(setHealth)
      .catch(() => setHealth({ status: 'offline', database: false, redis: false }));

    const sessionTimer = setTimeout(() => {
      const token = getStoredToken();
      setHasToken(Boolean(token));
      setUser(token ? getStoredUser() : null);
      if (token) {
        void loadWorkspace();
      }
    }, 0);

    return () => {
      clearTimeout(sessionTimer);
    };
  }, [loadWorkspace]);

  const filteredApplications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return applications.filter((app) => {
      const matchesStage = stageFilter === 'ALL' || app.stage === stageFilter;
      const matchesQuery =
        !q ||
        app.candidate_name.toLowerCase().includes(q) ||
        app.candidate_email.toLowerCase().includes(q) ||
        app.job_title.toLowerCase().includes(q);
      return matchesStage && matchesQuery;
    });
  }, [applications, searchQuery, stageFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredApplications.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedApplications = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredApplications.slice(start, start + PAGE_SIZE);
  }, [filteredApplications, safePage]);

  function handleLogout() {
    clearSession();
    setHasToken(false);
    setUser(null);
    setDepartments([]);
    setJobs([]);
    setCandidates([]);
    setApplications([]);
    setInterviews([]);
    setMatchResult(null);
  }

  async function handleStageChange(appId: number, stage: ApplicationItem['stage']) {
    if (!isManager) return;
    try {
      await updateApplicationStage(appId, stage);
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to update stage');
    }
  }

  async function handleScoreApplication(app: ApplicationItem) {
    try {
      const result = await scoreMatch(app.job_id, app.candidate_id);
      setMatchResult(result);
      await loadWorkspace();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to compute skill match');
    }
  }

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-6 md:p-10">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Hire Sync</h1>
            <p className="text-sm text-zinc-400">
              Recruitment Pipeline, Candidate Skills &amp; Async Resume Matching
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {health && (
              <span className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1">
                API: {health.status} · DB: {health.database ? 'up' : 'down'} · Redis:{' '}
                {health.redis ? 'up' : 'down'}
              </span>
            )}
            {hasToken && (
              <>
                <span className="text-zinc-300">
                  {user?.email}{' '}
                  <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[11px] text-emerald-300">
                    {user?.role || 'Viewer'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 hover:bg-zinc-800"
                >
                  Sign Out
                </button>
              </>
            )}
          </div>
        </header>

        {!hasToken ? (
          <AuthPanel
            onAuthenticated={(session) => {
              setHasToken(true);
              setUser(session.user);
              void loadWorkspace();
            }}
          />
        ) : (
          <>
            {bannerError && (
              <div className="rounded-lg border border-red-800 bg-red-950/60 px-4 py-3 text-sm text-red-200">
                {bannerError}
              </div>
            )}

            {!isManager && (
              <div className="rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-3 text-xs text-amber-200">
                Signed in with read-only access ({user?.role || 'Viewer'}). Pipeline edits,
                job publishing, and interview scheduling require an HR Admin, Recruiter, or
                Hiring Manager role.
              </div>
            )}

            <section className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="text-xs text-zinc-400">Open &amp; Tracked Jobs</div>
                <div className="mt-1 text-2xl font-semibold">{jobs.length}</div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="text-xs text-zinc-400">Talent Pool Candidates</div>
                <div className="mt-1 text-2xl font-semibold">{candidates.length}</div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="text-xs text-zinc-400">Active Applications</div>
                <div className="mt-1 text-2xl font-semibold">{applications.length}</div>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
                <div className="text-xs text-zinc-400">Scheduled Interviews</div>
                <div className="mt-1 text-2xl font-semibold">{interviews.length}</div>
              </div>
            </section>

            {isJobAdmin && (
              <JobCandidateForms
                departments={departments}
                jobs={jobs}
                candidates={candidates}
                onCreated={loadWorkspace}
              />
            )}

            {isManager && <ResumeUploadPanel candidates={candidates} />}

            {matchResult && (
              <section className="rounded-xl border border-emerald-800/70 bg-zinc-900 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-emerald-300">
                    Skill Match Score: {matchResult.candidateName} → {matchResult.jobTitle}
                  </h2>
                  <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-sm font-bold text-emerald-300">
                    {matchResult.matchScore}%
                  </span>
                </div>
                <p className="mt-2 text-xs text-zinc-400">
                  Skills Score: {matchResult.breakdown.skillScore} · Experience Score:{' '}
                  {matchResult.breakdown.experienceScore} · Missing Required:{' '}
                  {matchResult.breakdown.missingRequiredSkills.length > 0
                    ? matchResult.breakdown.missingRequiredSkills.join(', ')
                    : 'None'}
                </p>
              </section>
            )}

            <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-semibold">Applications Pipeline</h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={filteredApplications.length === 0}
                    onClick={() => downloadApplicationsCsv(filteredApplications)}
                    className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs hover:bg-zinc-700 disabled:opacity-50"
                  >
                    Export CSV ({filteredApplications.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => void loadWorkspace()}
                    disabled={loadingData}
                    className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs hover:bg-zinc-700 disabled:opacity-50"
                  >
                    {loadingData ? 'Refreshing...' : 'Refresh'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  placeholder="Search candidate, email, or job..."
                  className="sm:col-span-2 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
                />
                <select
                  aria-label="Filter by stage"
                  value={stageFilter}
                  onChange={(e) => {
                    setStageFilter(e.target.value as 'ALL' | ApplicationItem['stage']);
                    setCurrentPage(1);
                  }}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
                >
                  <option value="ALL">All Stages</option>
                  {STAGES.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-zinc-800 text-xs uppercase text-zinc-400">
                    <tr>
                      <th className="py-2.5 pr-4">Candidate</th>
                      <th className="py-2.5 pr-4">Job</th>
                      <th className="py-2.5 pr-4">Match</th>
                      <th className="py-2.5 pr-4">Stage</th>
                      <th className="py-2.5">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/80">
                    {paginatedApplications.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-zinc-400">
                          {applications.length === 0
                            ? 'No applications found yet.'
                            : 'No applications match your current filters.'}
                        </td>
                      </tr>
                    ) : (
                      paginatedApplications.map((app) => (
                        <tr key={app.id}>
                          <td className="py-3 pr-4">
                            <button
                              type="button"
                              disabled={!candidates.some((candidate) => candidate.id === app.candidate_id)}
                              onClick={() =>
                                setSelectedCandidate(
                                  candidates.find((candidate) => candidate.id === app.candidate_id) ??
                                    null
                                )
                              }
                              className="text-left font-medium hover:text-emerald-300 disabled:cursor-default disabled:hover:text-inherit"
                              aria-label={`View details for ${app.candidate_name}`}
                            >
                              {app.candidate_name}
                            </button>
                            <div className="text-xs text-zinc-400">{app.candidate_email}</div>
                          </td>
                          <td className="py-3 pr-4">{app.job_title}</td>
                          <td className="py-3 pr-4">
                            {app.match_score !== null && app.match_score !== undefined
                              ? `${app.match_score}%`
                              : '—'}
                          </td>
                          <td className="py-3 pr-4">
                            <select
                              aria-label={`Stage for ${app.candidate_name}`}
                              value={app.stage}
                              disabled={!isManager}
                              onChange={(e) =>
                                void handleStageChange(
                                  app.id,
                                  e.target.value as ApplicationItem['stage']
                                )
                              }
                              className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs disabled:opacity-50"
                            >
                              {STAGES.map((stage) => (
                                <option key={stage} value={stage}>
                                  {stage}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3">
                            <button
                              type="button"
                              onClick={() => void handleScoreApplication(app)}
                              className="rounded-md bg-zinc-800 px-2.5 py-1 text-xs hover:bg-zinc-700"
                            >
                              Score Match
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {filteredApplications.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-800 pt-3 text-xs text-zinc-400">
                  <span>
                    Showing {(safePage - 1) * PAGE_SIZE + 1}–
                    {Math.min(safePage * PAGE_SIZE, filteredApplications.length)} of{' '}
                    {filteredApplications.length}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={safePage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 hover:bg-zinc-700 disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <span className="text-zinc-200">
                      Page {safePage} / {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePage >= totalPages}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="rounded border border-zinc-700 bg-zinc-800 px-2.5 py-1 hover:bg-zinc-700 disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </section>

            {isManager && (
              <InterviewPanel
                applications={applications}
                interviews={interviews}
                onRefresh={loadWorkspace}
              />
            )}
            <CandidateDrawer
              candidate={selectedCandidate}
              applications={applications}
              interviews={interviews}
              onClose={() => setSelectedCandidate(null)}
            />
          </>
        )}
      </div>
    </main>
  );
}