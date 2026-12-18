import { Request, Response, NextFunction } from 'express';
import Joi from 'joi';
import { pool } from '../config/db';
import { recordAuditLog } from '../services/auditService';

const matchSchema = Joi.object({
  jobId: Joi.number().integer().positive().required(),
  candidateId: Joi.number().integer().positive().required(),
  updateApplicationScore: Joi.boolean().default(true),
});

const PROFICIENCY_MULTIPLIER: Record<string, number> = {
  Beginner: 0.4,
  Intermediate: 0.7,
  Advanced: 0.9,
  Expert: 1.0,
};

export async function scoreCandidateForJob(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { error, value } = matchSchema.validate(req.body, { abortEarly: false });
    if (error) {
      res.status(400).json({
        success: false,
        message: 'Validation failed',
        details: error.details.map((d) => d.message),
      });
      return;
    }

    const [jobRows] = await pool.execute<any[]>(
      'SELECT id, title, required_experience_years, status FROM jobs WHERE id = ? LIMIT 1',
      [value.jobId]
    );
    if (jobRows.length === 0) {
      res.status(404).json({ success: false, message: 'Job not found' });
      return;
    }

    const [candidateRows] = await pool.execute<any[]>(
      'SELECT id, full_name, experience_years FROM candidates WHERE id = ? LIMIT 1',
      [value.candidateId]
    );
    if (candidateRows.length === 0) {
      res.status(404).json({ success: false, message: 'Candidate not found' });
      return;
    }

    const [jobSkills] = await pool.execute<any[]>(
      'SELECT skill_name, is_required, weight FROM job_skills WHERE job_id = ?',
      [value.jobId]
    );
    const [candidateSkills] = await pool.execute<any[]>(
      'SELECT skill_name, proficiency, years_experience FROM candidate_skills WHERE candidate_id = ?',
      [value.candidateId]
    );

    const candidateSkillMap = new Map<
      string,
      { skillName: string; proficiency: string; yearsExperience: number }
    >();
    for (const cs of candidateSkills) {
      candidateSkillMap.set(String(cs.skill_name).trim().toLowerCase(), {
        skillName: cs.skill_name,
        proficiency: cs.proficiency,
        yearsExperience: Number(cs.years_experience) || 0,
      });
    }

    let totalWeight = 0;
    let earnedWeight = 0;
    const matchedSkills: Array<Record<string, unknown>> = [];
    const missingRequiredSkills: string[] = [];

    for (const js of jobSkills) {
      const weight = Number(js.weight) || 1;
      totalWeight += weight;
      const key = String(js.skill_name).trim().toLowerCase();
      const candSkill = candidateSkillMap.get(key);

      if (candSkill) {
        const mult = PROFICIENCY_MULTIPLIER[candSkill.proficiency] ?? 0.7;
        const points = weight * mult;
        earnedWeight += points;
        matchedSkills.push({
          skillName: js.skill_name,
          isRequired: Boolean(js.is_required),
          weight,
          proficiency: candSkill.proficiency,
          earnedPoints: Number(points.toFixed(2)),
        });
      } else if (js.is_required) {
        missingRequiredSkills.push(js.skill_name);
      }
    }

    const skillScore = totalWeight > 0 ? (earnedWeight / totalWeight) * 80 : 80;
    const reqExp = Number(jobRows[0].required_experience_years) || 0;
    const candExp = Number(candidateRows[0].experience_years) || 0;
    const experienceScore = reqExp <= 0 ? 20 : Math.min(20, (candExp / reqExp) * 20);
    const rawScore = skillScore + experienceScore;
    const matchScore = Number(Math.min(100, Math.max(0, rawScore)).toFixed(2));

    let updatedApplication = false;
    if (value.updateApplicationScore) {
      const [updateResult] = await pool.execute<any>(
        `UPDATE applications
         SET match_score = ?, updated_at = NOW()
         WHERE job_id = ? AND candidate_id = ?`,
        [matchScore, value.jobId, value.candidateId]
      );
      updatedApplication = (updateResult.affectedRows || 0) > 0;
    }

    await recordAuditLog({
      userId: req.user?.id ?? null,
      action: 'CANDIDATE_JOB_MATCH_COMPUTED',
      entityType: 'application',
      entityId: `${value.jobId}:${value.candidateId}`,
      metadata: {
        jobId: value.jobId,
        candidateId: value.candidateId,
        matchScore,
        missingRequiredSkills,
      },
      req,
    });

    res.json({
      success: true,
      data: {
        jobId: value.jobId,
        jobTitle: jobRows[0].title,
        candidateId: value.candidateId,
        candidateName: candidateRows[0].full_name,
        matchScore,
        breakdown: {
          skillScore: Number(skillScore.toFixed(2)),
          experienceScore: Number(experienceScore.toFixed(2)),
          matchedSkills,
          missingRequiredSkills,
        },
        updatedApplication,
      },
    });
  } catch (err) {
    next(err);
  }
}
