import { ApplicationItem } from '@/types/hiresync';

function escapeCsvCell(value: string | number | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadApplicationsCsv(
  applications: ApplicationItem[],
  filenamePrefix = 'hiresync-applications'
): void {
  const headers = [
    'Application ID',
    'Candidate Name',
    'Candidate Email',
    'Job Title',
    'Stage',
    'Match Score (%)',
    'Applied At',
  ];

  const rows = applications.map((app) =>
    [
      app.id,
      app.candidate_name,
      app.candidate_email,
      app.job_title,
      app.stage,
      app.match_score ?? '',
      app.applied_at ?? '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csvContent = [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const dateStamp = new Date().toISOString().slice(0, 10);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `${filenamePrefix}-${dateStamp}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}