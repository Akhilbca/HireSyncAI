import fs from 'fs';
import Queue, { Job } from 'bull';
import { pool } from '../config/db';

export interface ResumeParseJobData {
  resumeId: number;
  storagePath: string;
  mimeType: string;
  originalFilename: string;
}

const redisConfig = {
  redis: {
    host: process.env.REDIS_HOST || '127.0.0.1',
    port: Number(process.env.REDIS_PORT) || 6379,
    password: process.env.REDIS_PASSWORD || undefined,
  },
};

export const resumeQueue = new Queue<ResumeParseJobData>('resume-parsing', redisConfig);

const COMMON_SKILLS = [
  'JavaScript',
  'TypeScript',
  'Node.js',
  'React',
  'Next.js',
  'Python',
  'Java',
  'SQL',
  'MySQL',
  'PostgreSQL',
  'Docker',
  'Redis',
  'AWS',
  'Git',
];

function extractBasicResumeData(rawText: string, filename: string) {
  const emailMatch = rawText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const phoneMatch = rawText.match(/(\+?\d{1,3}[\s-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/);
  const yearsMatch = rawText.match(/(\d{1,2})\+?\s*(?:years?|yrs?)\s+(?:of\s+)?experience/i);

  const lowerText = rawText.toLowerCase();
  const detectedSkills = COMMON_SKILLS.filter((skill) =>
    lowerText.includes(skill.toLowerCase())
  );

  return {
    filename,
    email: emailMatch ? emailMatch[0].toLowerCase() : null,
    phone: phoneMatch ? phoneMatch[0].trim() : null,
    estimatedExperienceYears: yearsMatch ? Number(yearsMatch[1]) : null,
    skills: detectedSkills,
    charCount: rawText.length,
    parsedAt: new Date().toISOString(),
  };
}

resumeQueue.process(async (job: Job<ResumeParseJobData>) => {
  const { resumeId, storagePath, originalFilename } = job.data;

  await pool.execute(
    `UPDATE resumes
     SET processing_status = 'Processing', error_message = NULL
     WHERE id = ?`,
    [resumeId]
  );

  try {
    let rawContent = '';
    if (fs.existsSync(storagePath)) {
      const buffer = fs.readFileSync(storagePath);
      rawContent = buffer.toString('utf8').replace(/[^\x20-\x7E\r\n]+/g, ' ');
    }

    const extracted = extractBasicResumeData(rawContent, originalFilename);

    await pool.execute(
      `UPDATE resumes
       SET processing_status = 'Completed',
           extracted_json = ?,
           error_message = NULL
       WHERE id = ?`,
      [JSON.stringify(extracted), resumeId]
    );

    return extracted;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Resume parsing failed';
    await pool.execute(
      `UPDATE resumes
       SET processing_status = 'Failed',
           error_message = ?
       WHERE id = ?`,
      [message.slice(0, 1000), resumeId]
    );
    throw err;
  }
});

resumeQueue.on('failed', (job, err) => {
  console.error(`[ResumeQueue] Job ${job.id} (resumeId=${job.data.resumeId}) failed:`, err.message);
});