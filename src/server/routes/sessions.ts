import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/index.ts';
import type { StorageAdapter } from '../storage/index.ts';
import type { TranscriptionProviders } from '../transcription/index.ts';
import { ProviderUnavailableError } from '../transcription/index.ts';
import { ConsentInput, MediaUploadInput, MarkerInput, ParticipantInput, SessionAction, SessionInput, SessionPatch, SummaryInput } from '../../shared/session.ts';
import { CorrectionInput, ImportTranscriptInput, LocalTranscriptInput, ManualTranscriptInput, UnsupportedTranscriptFormat } from '../../shared/transcript.ts';
import { createParticipant, listParticipants, recordConsent } from '../repositories/participants.ts';
import { addMarker, addMedia, closeSession, confirmSummary, createSession, getSession, listMedia, listSessions, mediaFile, sessionAction, updateSession } from '../repositories/sessions.ts';
import { correctTranscript, createLocalTranscript, createManualTranscript, getTranscript, importTranscript, listTranscripts } from '../repositories/transcripts.ts';
import { parse, ValidationError } from './validation.ts';

const P = z.object({ id: z.string().uuid() });
const PP = P.extend({ participantId: z.string().uuid() });
const PS = P.extend({ sessionId: z.string().uuid() });
const PM = P.extend({ mediaId: z.string().uuid() });
const PT = P.extend({ transcriptId: z.string().uuid() });
const VersionQuery = z.object({ version: z.string().uuid().optional() });

/** Participantes, sesiones, audio y transcripciones (REQ-090 a REQ-094). */
export function sessionRoutes(app: FastifyInstance, db: Db, storage: StorageAdapter, transcription: TranscriptionProviders) {
  app.get('/api/projects/:id/participants', async (req) => listParticipants(db, parse(P, req.params).id));
  app.post('/api/projects/:id/participants', async (req, reply) => {
    const body = parse(ParticipantInput, req.body);
    reply.code(201);
    return createParticipant(db, parse(P, req.params).id, body);
  });
  app.post('/api/projects/:id/participants/:participantId/consent', async (req, reply) => {
    const { id, participantId } = parse(PP, req.params);
    const body = parse(ConsentInput, req.body);
    reply.code(201);
    return recordConsent(db, id, participantId, body);
  });

  app.get('/api/projects/:id/sessions', async (req) => listSessions(db, parse(P, req.params).id));
  app.post('/api/projects/:id/sessions', async (req, reply) => {
    const body = parse(SessionInput, req.body);
    reply.code(201);
    return createSession(db, parse(P, req.params).id, body);
  });
  app.get('/api/projects/:id/sessions/:sessionId', async (req) => {
    const { id, sessionId } = parse(PS, req.params);
    return getSession(db, id, sessionId);
  });
  app.patch('/api/projects/:id/sessions/:sessionId', async (req) => {
    const { id, sessionId } = parse(PS, req.params);
    return updateSession(db, id, sessionId, parse(SessionPatch, req.body));
  });
  app.post('/api/projects/:id/sessions/:sessionId/actions', async (req) => {
    const { id, sessionId } = parse(PS, req.params);
    const { action } = parse(z.object({ action: SessionAction }).strict(), req.body);
    return sessionAction(db, id, sessionId, action);
  });
  app.post('/api/projects/:id/sessions/:sessionId/markers', async (req, reply) => {
    const { id, sessionId } = parse(PS, req.params);
    const body = parse(MarkerInput, req.body);
    reply.code(201);
    return addMarker(db, id, sessionId, body);
  });
  app.post('/api/projects/:id/sessions/:sessionId/close', async (req) => {
    const { id, sessionId } = parse(PS, req.params);
    return closeSession(db, id, sessionId);
  });
  app.post('/api/projects/:id/sessions/:sessionId/summary', async (req) => {
    const { id, sessionId } = parse(PS, req.params);
    return confirmSummary(db, id, sessionId, parse(SummaryInput, req.body).summary);
  });
  app.post('/api/projects/:id/sessions/:sessionId/media', { bodyLimit: 140 * 1024 * 1024 }, async (req, reply) => {
    const { id, sessionId } = parse(PS, req.params);
    const body = parse(MediaUploadInput, req.body);
    reply.code(201);
    return addMedia(db, storage, id, sessionId, body);
  });

  app.get('/api/projects/:id/media', async (req) => listMedia(db, parse(P, req.params).id));
  /** Sirve el audio con soporte de rangos para poder saltar a una marca temporal. */
  app.get('/api/projects/:id/media/:mediaId', async (req, reply) => {
    const { id, mediaId } = parse(PM, req.params);
    const f = mediaFile(db, id, mediaId);
    const data = await storage.read(id, f.relativePath);
    reply.header('Accept-Ranges', 'bytes').header('Cache-Control', 'no-store').type(f.mimeType);
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, data.length - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
      if (start >= data.length || start > end) return reply.code(416).header('Content-Range', `bytes */${data.length}`).send();
      return reply.code(206).header('Content-Range', `bytes ${start}-${end}/${data.length}`).send(data.subarray(start, end + 1));
    }
    return reply.send(data);
  });

  app.get('/api/transcription/providers', async () => transcription.list());

  app.get('/api/projects/:id/transcripts', async (req) => listTranscripts(db, parse(P, req.params).id));
  app.get('/api/projects/:id/transcripts/:transcriptId', async (req) => {
    const { id, transcriptId } = parse(PT, req.params);
    return getTranscript(db, id, transcriptId, parse(VersionQuery, req.query).version);
  });
  app.post('/api/projects/:id/transcripts', async (req, reply) => {
    const body = parse(ManualTranscriptInput, req.body);
    reply.code(201);
    return createManualTranscript(db, parse(P, req.params).id, body);
  });
  app.post('/api/projects/:id/transcripts/import', { bodyLimit: 6 * 1024 * 1024 }, async (req, reply) => {
    const body = parse(ImportTranscriptInput, req.body);
    try {
      const t = importTranscript(db, parse(P, req.params).id, body);
      reply.code(201);
      return t;
    } catch (e) {
      if (e instanceof UnsupportedTranscriptFormat) throw new ValidationError([`filename: ${e.message}`]);
      throw e;
    }
  });
  app.post('/api/projects/:id/transcripts/local', async (req, reply) => {
    const { id } = parse(P, req.params);
    const body = parse(LocalTranscriptInput, req.body);
    const status = await transcription.localWhisper.status();
    if (!status.available) throw new ProviderUnavailableError();
    const f = mediaFile(db, id, body.mediaFileId);
    const segments = await transcription.localWhisper.transcribe(storage.absolutePath(id, f.relativePath));
    reply.code(201);
    return createLocalTranscript(db, id, body, segments, status.engine ?? 'local');
  });
  app.post('/api/projects/:id/transcripts/:transcriptId/versions', async (req, reply) => {
    const { id, transcriptId } = parse(PT, req.params);
    const body = parse(CorrectionInput, req.body);
    reply.code(201);
    return correctTranscript(db, id, transcriptId, body);
  });
}
