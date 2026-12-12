import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.ts';
import type { StorageAdapter } from '../storage/index.ts';
import { listAudit } from '../audit.ts';
import { getProject } from '../repositories/projects.ts';
import { exportProject, importProject } from '../repositories/exchange.ts';
import { auditCsv, generateReport, getChecklist, getReport, listReports, saveChecklistItem, tableCsv } from '../repositories/report.ts';
import { ChecklistInput, ChecklistParams, reportToHtml, reportToMarkdown } from '../../shared/report.ts';
import { CSV_TABLES } from '../../shared/exchange.ts';
import { parse } from './validation.ts';

const IdParams = z.object({ id: z.string().uuid() });
const ReportParams = z.object({ id: z.string().uuid(), reportId: z.string().uuid() });
const DownloadQuery = z.object({ format: z.enum(['md', 'html']) });
const AuditParams = z.object({ id: z.string().uuid(), format: z.enum(['csv', 'json']) });
const CsvParams = z.object({ id: z.string().uuid(), table: z.enum(CSV_TABLES) });

/** Límite de tamaño del JSON importado: incluye el audio en base64. */
export const IMPORT_BODY_LIMIT = 200 * 1024 * 1024;

const slug = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'proyecto';

function attachment(reply: FastifyReply, filename: string, type: string, body: string) {
  reply.header('content-type', type);
  reply.header('content-disposition', `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
  reply.header('cache-control', 'no-store');
  return body;
}

export function reportRoutes(app: FastifyInstance, db: Db, storage: StorageAdapter) {
  app.get('/api/projects/:id/reports', async (req) => listReports(db, parse(IdParams, req.params).id));

  app.post('/api/projects/:id/reports', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    reply.code(201);
    return generateReport(db, id);
  });

  app.get('/api/projects/:id/reports/:reportId', async (req) => {
    const { id, reportId } = parse(ReportParams, req.params);
    return getReport(db, id, reportId);
  });

  app.get('/api/projects/:id/reports/:reportId/download', async (req, reply) => {
    const { id, reportId } = parse(ReportParams, req.params);
    const { format } = parse(DownloadQuery, req.query);
    const r = getReport(db, id, reportId);
    const name = `informe-${slug(r.title)}-v${r.versionNumber}.${format}`;
    return format === 'md'
      ? attachment(reply, name, 'text/markdown; charset=utf-8', reportToMarkdown(r.model))
      : attachment(reply, name, 'text/html; charset=utf-8', reportToHtml(r.model));
  });

  app.get('/api/projects/:id/checklist', async (req) => getChecklist(db, parse(IdParams, req.params).id));

  app.put('/api/projects/:id/checklist/:guideline/:itemKey', async (req) => {
    const { id, guideline, itemKey } = parse(ChecklistParams, req.params);
    return saveChecklistItem(db, id, guideline, itemKey, parse(ChecklistInput, req.body));
  });

  app.get('/api/projects/:id/export/project.json', async (req, reply) => {
    const { id } = parse(IdParams, req.params);
    const data = await exportProject(db, storage, id);
    return attachment(reply, `proyecto-${slug(getProject(db, id).title)}.json`, 'application/json; charset=utf-8', JSON.stringify(data, null, 2));
  });

  app.get('/api/projects/:id/export/audit/:format', async (req, reply) => {
    const { id, format } = parse(AuditParams, req.params);
    // Como la bitácora, su exportación no exige que el proyecto siga existiendo.
    const name = `bitacora-${id.slice(0, 8)}.${format}`;
    return format === 'csv'
      ? attachment(reply, name, 'text/csv; charset=utf-8', auditCsv(db, id))
      : attachment(reply, name, 'application/json; charset=utf-8', JSON.stringify(listAudit(db, id).reverse(), null, 2));
  });

  app.get('/api/projects/:id/export/csv/:table', async (req, reply) => {
    const { id, table } = parse(CsvParams, req.params);
    const title = getProject(db, id).title;
    return attachment(reply, `${table}-${slug(title)}.csv`, 'text/csv; charset=utf-8', tableCsv(db, id, table));
  });

  app.post('/api/projects/import', { bodyLimit: IMPORT_BODY_LIMIT }, async (req, reply) => {
    const result = await importProject(db, storage, req.body);
    reply.code(201);
    return result;
  });
}
