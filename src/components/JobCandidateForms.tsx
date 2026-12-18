'use client';

import React, { useState } from 'react';
import {
  createCandidateProfile,
  createJobApplication,
  createJobPosting,
  DepartmentItem,
} from '@/lib/api';
import { CandidateItem, JobItem } from '@/types/hiresync';

interface JobCandidateFormsProps {
  departments: DepartmentItem[];
  jobs: JobItem[];
  candidates: CandidateItem[];
  onCreated: () => Promise<void>;
}

export function JobCandidateForms({
  departments,
  jobs,
  candidates,
  onCreated,
}: JobCandidateFormsProps) {
  const [jobTitle, setJobTitle] = useState('');
  const [departmentId, setDepartmentId] = useState<number>(departments[0]?.id || 1);
  const [location, setLocation] = useState('Remote');
  const [employmentType, setEmploymentType] = useState<
    'Full-time' | 'Part-time' | 'Contract' | 'Internship' | 'Remote'
  >('Full-time');
  const [experienceYears, setExperienceYears] = useState(2);
  const [skillsCsv, setSkillsCsv] = useState('TypeScript, Node.js, MySQL, React');
  const [description, setDescription] = useState(
    'Build and maintain scalable recruitment workflows and full-stack modules.'
  );

  const [candName, setCandName] = useState('');
  const [candEmail, setCandEmail] = useState('');
  const [candExp, setCandExp] = useState(2);
  const [candSkillsCsv, setCandSkillsCsv] = useState('TypeScript, Node.js, MySQL');

  const [selectedJobId, setSelectedJobId] = useState<number>(jobs[0]?.id || 0);
  const [selectedCandidateId, setSelectedCandidateId] = useState<number>(candidates[0]?.id || 0);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  function parseSkills(raw: string) {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }

  async function handleCreateJob(e: React.FormEvent) {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const targetDeptId = departmentId || departments[0]?.id || 1;
      const skills = parseSkills(skillsCsv).map((skillName, idx) => ({
        skillName,
        isRequired: idx < 3,
        weight: idx < 2 ? 2.0 : 1.0,
      }));

      await createJobPosting({
        title: jobTitle,
        departmentId: targetDeptId,
        location,
        employmentType,
        description,
        requiredExperienceYears: experienceYears,
        vacancies: 1,
        status: 'Open',
        skills,
      });

      setJobTitle('');
      setStatusMessage('Job posting created with weighted skills.');
      await onCreated();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create job');
    }
  }

  async function handleCreateCandidate(e: React.FormEvent) {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const skills = parseSkills(candSkillsCsv).map((skillName) => ({
        skillName,
        proficiency: 'Advanced' as const,
        yearsExperience: Math.max(1, candExp),
      }));

      const created = await createCandidateProfile({
        fullName: candName,
        email: candEmail,
        experienceYears: candExp,
        source: 'Career Portal',
        skills,
      });

      setCandName('');
      setCandEmail('');
      setSelectedCandidateId(created.id);
      setStatusMessage(`Candidate "${created.fullName}" added to talent pool.`);
      await onCreated();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create candidate');
    }
  }

  async function handleLinkApplication(e: React.FormEvent) {
    e.preventDefault();
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const jobId = selectedJobId || jobs[0]?.id;
      const candidateId = selectedCandidateId || candidates[0]?.id;
      if (!jobId || !candidateId) {
        setErrorMessage('Select both a job and a candidate first.');
        return;
      }
      await createJobApplication(jobId, candidateId);
      setStatusMessage('Application linked to pipeline.');
      await onCreated();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create application');
    }
  }

  return (
    <section className="space-y-4">
      {statusMessage && (
        <div className="rounded-lg border border-emerald-800 bg-emerald-950/60 px-4 py-2.5 text-xs text-emerald-200">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="rounded-lg border border-red-800 bg-red-950/60 px-4 py-2.5 text-xs text-red-200">
          {errorMessage}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleCreateJob}
          className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-5"
        >
          <h3 className="text-base font-semibold">New Open Job</h3>
          <input
            type="text"
            required
            placeholder="Job title (e.g. Backend Engineer)"
            value={jobTitle}
            onChange={(e) => setJobTitle(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={departmentId}
              onChange={(e) => setDepartmentId(Number(e.target.value))}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs"
            >
              {departments.length > 0 ? (
                departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.code})
                  </option>
                ))
              ) : (
                <option value={1}>Department #1</option>
              )}
            </select>
            <select
              value={employmentType}
              onChange={(e) =>
                setEmploymentType(
                  e.target.value as
                    | 'Full-time'
                    | 'Part-time'
                    | 'Contract'
                    | 'Internship'
                    | 'Remote'
                )
              }
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-2 text-xs"
            >
              <option value="Full-time">Full-time</option>
              <option value="Part-time">Part-time</option>
              <option value="Contract">Contract</option>
              <option value="Internship">Internship</option>
              <option value="Remote">Remote</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              required
              placeholder="Location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={0}
              max={40}
              value={experienceYears}
              onChange={(e) => setExperienceYears(Number(e.target.value))}
              placeholder="Min yrs exp"
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
            />
          </div>
          <input
            type="text"
            placeholder="Skills (comma-separated)"
            value={skillsCsv}
            onChange={(e) => setSkillsCsv(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
          />
          <textarea
            rows={2}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-emerald-500 px-3 py-2 text-xs font-semibold text-zinc-950 hover:bg-emerald-400"
          >
            Publish Job
          </button>
        </form>

        <form
          onSubmit={handleCreateCandidate}
          className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-5"
        >
          <h3 className="text-base font-semibold">Add Candidate</h3>
          <input
            type="text"
            required
            placeholder="Candidate full name"
            value={candName}
            onChange={(e) => setCandName(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
          />
          <input
            type="email"
            required
            placeholder="candidate@example.com"
            value={candEmail}
            onChange={(e) => setCandEmail(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm"
          />
          <input
            type="number"
            min={0}
            max={40}
            value={candExp}
            onChange={(e) => setCandExp(Number(e.target.value))}
            placeholder="Experience (years)"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
          />
          <input
            type="text"
            placeholder="Skills (comma-separated)"
            value={candSkillsCsv}
            onChange={(e) => setCandSkillsCsv(e.target.value)}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-zinc-100 px-3 py-2 text-xs font-semibold text-zinc-900 hover:bg-white"
          >
            Save Candidate
          </button>
        </form>

        <form
          onSubmit={handleLinkApplication}
          className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-5"
        >
          <h3 className="text-base font-semibold">Apply Candidate to Job</h3>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Job</label>
            <select
              value={selectedJobId || jobs[0]?.id || ''}
              onChange={(e) => setSelectedJobId(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
            >
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  #{j.id} — {j.title} ({j.status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-zinc-400">Candidate</label>
            <select
              value={selectedCandidateId || candidates[0]?.id || ''}
              onChange={(e) => setSelectedCandidateId(Number(e.target.value))}
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs"
            >
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  #{c.id} — {c.full_name} ({c.email})
                </option>
              ))}
            </select>
          </div>
          <button
            type="submit"
            className="w-full rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-semibold hover:bg-zinc-700"
          >
            Create Application
          </button>
        </form>
      </div>
    </section>
  );
}