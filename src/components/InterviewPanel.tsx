'use client';

import React, { useState } from 'react';
import { scheduleInterviewRound, submitInterviewFeedback } from '@/lib/api';
import { ApplicationItem, InterviewItem } from '@/types/hiresync';

interface InterviewPanelProps {
  applications: ApplicationItem[];
  interviews: InterviewItem[];
  onRefresh: () => Promise<void>;
}

export function InterviewPanel({
  applications,
  interviews,
  onRefresh,
}: InterviewPanelProps) {
  const [applicationId, setApplicationId] = useState<number>(applications[0]?.id || 0);
  const [roundName, setRoundName] = useState('Technical Screen');
  const [mode, setMode] = useState<'Online' | 'Onsite' | 'Phone'>('Online');
  const [meetingLink, setMeetingLink] = useState('https://meet.google.com/new');
  const [scheduledAt, setScheduledAt] = useState(() => {
    const dt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return dt.toISOString().slice(0, 16);
  });
  const [durationMinutes, setDurationMinutes] = useState(45);

  const [selectedInterviewId, setSelectedInterviewId] = useState<number>(interviews[0]?.id || 0);
  const [rating, setRating] = useState(4);
  const [recommendation, setRecommendation] = useState<
    'Strong Hire' | 'Hire' | 'Hold' | 'No Hire'
  >('Hire');
  const [comments, setComments] = useState('Strong problem-solving and clear system design.');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSchedule(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const targetAppId = applicationId || applications[0]?.id;
      if (!targetAppId) {
        setErrorMsg('Select an application before scheduling an interview.');
        return;
      }
      await scheduleInterviewRound({
        applicationId: targetAppId,
        roundName,
        mode,
        meetingLink: mode === 'Online' ? meetingLink : undefined,
        scheduledAt: new Date(scheduledAt).toISOString(),
        durationMinutes,
      });
      setStatusMsg('Interview round scheduled.');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to schedule interview');
    }
  }

  async function handleFeedback(e: React.FormEvent) {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const targetInterviewId = selectedInterviewId || interviews[0]?.id;
      if (!targetInterviewId) {
        setErrorMsg('Select a scheduled interview to submit feedback.');
        return;
      }
      await submitInterviewFeedback(targetInterviewId, {
        rating,
        recommendation,
        comments,
      });
      setStatusMsg(`Feedback (${recommendation}, ${rating}/5) recorded.`);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit feedback');
    }
  }

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Interviews &amp; Hiring Feedback</h2>
          <p className="text-xs text-zinc-400">
            Schedule interview rounds and log structured scorecards
          </p>
        </div>
        <span className="text-xs text-zinc-400">{interviews.length} scheduled</span>
      </div>

      {statusMsg && (
        <div className="rounded-lg border border-emerald-800 bg-emerald-950/60 px-4 py-2 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-lg border border-red-800 bg-red-950/60 px-4 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleSchedule}
          className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4"
        >
          <h3 className="text-sm font-semibold">Schedule Interview</h3>
          <select
            value={applicationId || applications[0]?.id || ''}
            onChange={(e) => setApplicationId(Number(e.target.value))}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
          >
            {applications.map((a) => (
              <option key={a.id} value={a.id}>
                #{a.id} — {a.candidate_name} ({a.job_title})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={roundName}
              onChange={(e) => setRoundName(e.target.value)}
              placeholder="Round name"
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
            />
            <select
              value={mode}
              onChange={(e) => setMode(e.target.value as 'Online' | 'Onsite' | 'Phone')}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
            >
              <option value="Online">Online</option>
              <option value="Onsite">Onsite</option>
              <option value="Phone">Phone</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="datetime-local"
              required
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={15}
              max={240}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value))}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
            />
          </div>
          {mode === 'Online' && (
            <input
              type="url"
              value={meetingLink}
              onChange={(e) => setMeetingLink(e.target.value)}
              placeholder="Meeting link"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
            />
          )}
          <button
            type="submit"
            className="w-full rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            Schedule Round
          </button>
        </form>

        <form
          onSubmit={handleFeedback}
          className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-950 p-4"
        >
          <h3 className="text-sm font-semibold">Submit Interview Feedback</h3>
          <select
            value={selectedInterviewId || interviews[0]?.id || ''}
            onChange={(e) => setSelectedInterviewId(Number(e.target.value))}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
          >
            {interviews.map((iv) => (
              <option key={iv.id} value={iv.id}>
                #{iv.id} — {iv.round_name} ({iv.mode} · {iv.status})
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
            >
              {[5, 4, 3, 2, 1].map((r) => (
                <option key={r} value={r}>
                  Rating: {r} / 5
                </option>
              ))}
            </select>
            <select
              value={recommendation}
              onChange={(e) =>
                setRecommendation(
                  e.target.value as 'Strong Hire' | 'Hire' | 'Hold' | 'No Hire'
                )
              }
              className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
            >
              <option value="Strong Hire">Strong Hire</option>
              <option value="Hire">Hire</option>
              <option value="Hold">Hold</option>
              <option value="No Hire">No Hire</option>
            </select>
          </div>
          <textarea
            rows={2}
            value={comments}
            onChange={(e) => setComments(e.target.value)}
            placeholder="Interviewer notes..."
            className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-white"
          >
            Submit Feedback
          </button>
        </form>
      </div>

      {interviews.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800 uppercase text-zinc-400">
              <tr>
                <th className="py-2 pr-4">Round</th>
                <th className="py-2 pr-4">Candidate / Role</th>
                <th className="py-2 pr-4">Mode</th>
                <th className="py-2 pr-4">Scheduled</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/80">
              {interviews.map((iv) => (
                <tr key={iv.id}>
                  <td className="py-2.5 pr-4 font-medium">{iv.round_name}</td>
                  <td className="py-2.5 pr-4 text-zinc-300">
                    {iv.candidate_name || `App #${iv.application_id}`}
                    {iv.job_title ? ` — ${iv.job_title}` : ''}
                  </td>
                  <td className="py-2.5 pr-4">{iv.mode}</td>
                  <td className="py-2.5 pr-4">
                    {new Date(iv.scheduled_at).toLocaleString()}
                  </td>
                  <td className="py-2.5">{iv.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}