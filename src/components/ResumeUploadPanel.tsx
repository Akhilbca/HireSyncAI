'use client';

import React, { useState } from 'react';
import { fetchResumeStatus, ResumeRecord, uploadResumeFile } from '@/lib/api';
import { CandidateItem } from '@/types/hiresync';

interface ResumeUploadPanelProps {
  candidates: CandidateItem[];
}

export function ResumeUploadPanel({ candidates }: ResumeUploadPanelProps) {
  const [file, setFile] = useState<File | null>(null);
  const [candidateId, setCandidateId] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [resumeRecord, setResumeRecord] = useState<ResumeRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError('Choose a PDF, DOC, DOCX, or TXT resume file first.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const parsedCandidateId = candidateId ? Number(candidateId) : null;
      const queued = await uploadResumeFile(file, parsedCandidateId);
      const initial = await fetchResumeStatus(queued.id);
      setResumeRecord(initial);

      setTimeout(async () => {
        try {
          const updated = await fetchResumeStatus(queued.id);
          setResumeRecord(updated);
        } catch {
          // Ignore transient poll errors
        }
      }, 1500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Resume upload failed');
    } finally {
      setUploading(false);
    }
  }

  return (
    <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">Resume Upload &amp; Async Queue Status</h2>
          <p className="text-xs text-zinc-400">
            Deduplicates via SHA-256 and enqueues background parsing on Bull/Redis
          </p>
        </div>
        {resumeRecord && (
          <button
            type="button"
            onClick={async () => setResumeRecord(await fetchResumeStatus(resumeRecord.id))}
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-1.5 text-xs hover:bg-zinc-700"
          >
            Check Queue Status
          </button>
        )}
      </div>

      <form onSubmit={handleUpload} className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <input
          type="file"
          accept=".pdf,.doc,.docx,.txt"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs file:mr-3 file:rounded file:border-0 file:bg-zinc-800 file:px-2.5 file:py-1 file:text-xs file:text-zinc-100"
        />
        <select
          value={candidateId}
          onChange={(e) => setCandidateId(e.target.value)}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
        >
          <option value="">Unlinked resume (optional candidate)</option>
          {candidates.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.full_name} ({c.email})
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={uploading}
          className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
        >
          {uploading ? 'Uploading...' : 'Upload & Parse Resume'}
        </button>
      </form>

      {error && (
        <div className="rounded-lg border border-red-800 bg-red-950/60 px-3 py-2 text-xs text-red-200">
          {error}
        </div>
      )}

      {resumeRecord && (
        <div className="rounded-lg border border-zinc-800 bg-zinc-950 p-4 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-medium text-zinc-200">
              #{resumeRecord.id} — {resumeRecord.original_filename}
            </span>
            <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-emerald-300">
              {resumeRecord.processing_status}
            </span>
          </div>
          {resumeRecord.extracted_json && (
            <pre className="overflow-x-auto rounded bg-zinc-900 p-3 text-[11px] text-zinc-300">
              {typeof resumeRecord.extracted_json === 'string'
                ? resumeRecord.extracted_json
                : JSON.stringify(resumeRecord.extracted_json, null, 2)}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}