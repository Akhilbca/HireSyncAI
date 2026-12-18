export function canManagePipeline(role?: string | null): boolean {
  if (!role) return false;
  const normalized = role.trim().toLowerCase();
  return [
    'admin',
    'hr admin',
    'hr_admin',
    'super admin',
    'recruiter',
    'hiring manager',
    'hiring_manager',
  ].includes(normalized);
}

export function canPublishJobs(role?: string | null): boolean {
  if (!role) return false;
  const normalized = role.trim().toLowerCase();
  return ['admin', 'hr admin', 'hr_admin', 'super admin'].includes(normalized);
}