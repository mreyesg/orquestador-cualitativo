import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { recordAudit } from '../audit.ts';
import { NotFoundError, getProject } from './projects.ts';
import { assessPertinence, type PertinenceAnswers } from '../../shared/pertinence.ts';
import type { PertinenceDto } from '../../shared/api.ts';

const now = () => new Date().toISOString();
const HUMAN = { actor: 'human' as const, actorLabel: 'investigador/a' };

interface Row { id: string; answers: string; outcome: string; decision: PertinenceDto['decision']; justification: string | null; decided_at: string | null; created_at: string }
const toDto = (r: Row): PertinenceDto => ({
  id: r.id, answers: JSON.parse(r.answers) as PertinenceDto['answers'], outcome: JSON.parse(r.outcome) as PertinenceDto['outcome'],
  decision: r.decision, justification: r.justification, decidedAt: r.decided_at, createdAt: r.created_at,
});

export function listAssessments(db: Db, projectId: string): PertinenceDto[] {
  getProject(db, projectId);
  return (db.prepare('SELECT * FROM pertinence_assessments WHERE project_id = ? ORDER BY created_at DESC, rowid DESC').all(projectId) as Row[]).map(toDto);
}

export function createAssessment(db: Db, projectId: string, answers: PertinenceAnswers): PertinenceDto {
  getProject(db, projectId);
  const outcome = assessPertinence(answers);
  const id = randomUUID();
  db.transaction(() => {
    db.prepare('INSERT INTO pertinence_assessments (id, project_id, answers, outcome, rules_version, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, projectId, JSON.stringify(answers), JSON.stringify(outcome), outcome.rulesVersion, now());
    recordAudit(db, { projectId, ...HUMAN, action: 'pertinence.assessed', entityType: 'pertinence_assessment', entityId: id, details: { result: outcome.result, rulesVersion: outcome.rulesVersion } });
  })();
  return toDto(db.prepare('SELECT * FROM pertinence_assessments WHERE id = ?').get(id) as Row);
}

/** La persona decide; puede continuar contra la recomendación con una justificación registrada (REQ-052). */
export function decideAssessment(db: Db, projectId: string, id: string, input: { decision: 'follow' | 'proceed_against'; justification?: string | undefined }): PertinenceDto {
  const row = db.prepare('SELECT * FROM pertinence_assessments WHERE id = ? AND project_id = ?').get(id, projectId) as Row | undefined;
  if (!row) throw new NotFoundError('La evaluación');
  const result = (JSON.parse(row.outcome) as PertinenceDto['outcome']).result;
  const justification = input.justification?.trim() || null;
  db.transaction(() => {
    db.prepare('UPDATE pertinence_assessments SET decision = ?, justification = ?, decided_at = ? WHERE id = ?').run(input.decision, justification, now(), id);
    recordAudit(db, { projectId, ...HUMAN, action: input.decision === 'follow' ? 'pertinence.followed' : 'pertinence.proceeded_against', entityType: 'pertinence_assessment', entityId: id, details: { result, justification } });
  })();
  return toDto(db.prepare('SELECT * FROM pertinence_assessments WHERE id = ?').get(id) as Row);
}
