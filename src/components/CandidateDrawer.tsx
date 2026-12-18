'use client';

import React from 'react';
import { ApplicationItem, CandidateItem, InterviewItem } from '@/types/hiresync';

interface CandidateDrawerProps {
  candidate: CandidateItem | null;
  applications: ApplicationItem[];
  interviews: InterviewItem[];
  onClose: () => void;
}

export function CandidateDrawer({
  candidate,
  applications,
  interviews,
  onClose,
}: CandidateDrawerProps) {
  if (!candidate) return null;

  const candidateApps = applications.filter((a) => a.candidate_id === candidate.id);
  const candidateAppIds = new Set(candidateApps.map((a) => a.id));
  const candidateInterviews = interviews.filter((iv) =>
    candidateAppIds.has(iv.application_id)
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`Candidate details for ${candidate.full_name || candidate.email}`}
      onClick={onClose}
    >
      <aside
        className="h-full w-full max-w-md overflow-y-auto border-l border-zinc-800 bg-zinc-950 p-6 text-zinc-100 shadow-2xl space-y-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
          <div>
            <h2 className="text-lg font-semibold">
              {candidate.full_name || `Candidate #${candidate.id}`}
            </h2>
            <p className="text-xs text-zinc-400">{candidate.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs hover:bg-zinc-800"
          >
            Close
          </button>
        </div>

        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
            Profile Summary
          </h3>
          <div className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs space-y-1.5">
            <div>
              <span className="text-zinc-400">Candidate ID:</span> #{candidate.id}
            </div>
            {'phone' in candidate && candidate.phone && (
              <div>
                <span className="text-zinc-400">Phone:</span> {String(candidate.phone)}
              </div>
            )}
            {'experience_years' in candidate && candidate.experience_years !== undefined && (
              <div>
                <span className="text-zinc-400">Experience:</span>{' '}
                {String(candidate.experience_years)} yrs
              </div>
            )}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
            Applications ({candidateApps.length})
          </h3>
          {candidateApps.length === 0 ? (
            <p className="text-xs text-zinc-500">No applications recorded for this candidate.</p>
          ) : (
            <div className="space-y-2">
              {candidateApps.map((app) => (
                <div
                  key={app.id}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-medium text-zinc-100">{app.job_title}</div>
                    <div className="text-zinc-400">Stage: {app.stage}</div>
                  </div>
                  <span className="rounded-full bg-zinc-800 px-2.5 py-1 font-semibold text-emerald-300">
                    {app.match_score !== null && app.match_score !== undefined
                      ? `${app.match_score}%`
                      : '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-400">
            Interviews ({candidateInterviews.length})
          </h3>
          {candidateInterviews.length === 0 ? (
            <p className="text-xs text-zinc-500">No interviews scheduled yet.</p>
          ) : (
            <div className="space-y-2">
              {candidateInterviews.map((iv) => (
                <div
                  key={iv.id}
                  className="rounded-lg border border-zinc-800 bg-zinc-900 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-zinc-100">{iv.round_name}</span>
                    <span className="text-zinc-400">{iv.status}</span>
                  </div>
                  <div className="text-zinc-400">
                    {iv.mode} · {new Date(iv.scheduled_at).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}