import express from 'express';
import { protectedRoute } from '../middlewares/authMiddleware.js';
import {
  createTranscript,
  getTranscripts,
  getTranscriptById,
  updateTranscriptText,
  deleteTranscript,
  createKeywordGroup,
  getKeywordGroupsByTranscript,
  addKeywordToGroup,
  updateKeywordDefinition,
  removeKeywordFromGroup,
  createSummary,
  getSummariesBySubject,
  getSummaryByTranscript,
  updateSummaryText,
  deleteSummary,
  createKeywords,
  getKeywordsBySession,
  getNotesByTranscript,
  regenerateNotes,
} from '../controllers/contentController.js';
import { aiLimiter } from '../middlewares/limits.js';
import {
  requireOwn, ownsTranscript, ownsSubject, ownsSession, ownsKeyword, ownsKeywordGroup, ownsSummary, ownsLecture,
} from '../middlewares/ownership.js';

const router = express.Router();

// All routes require authentication
router.use(protectedRoute);

const transcriptParam = requireOwn(ownsTranscript, (req) => req.params.transcriptId);
const transcriptBody = requireOwn(ownsTranscript, (req) => req.body?.transcriptId);
const groupParam = requireOwn(ownsKeywordGroup, (req) => req.params.keywordGroupId);
// Ids that a new summary links to are populated back to the caller, so they must be theirs too.
const linkedBody = async (req, res, next) => {
  const { subjectId, lectureId, keywordGroupId } = req.body || {};
  try {
    const checks = [[ownsSubject, subjectId], [ownsLecture, lectureId], [ownsKeywordGroup, keywordGroupId]];
    for (const [owns, id] of checks) {
      if (id && !(await owns(id, req.userId))) return res.status(404).json({ error: 'Not found' });
    }
    return next();
  } catch (err) {
    console.error('[OWNERSHIP]', err.message);
    return res.status(500).json({ error: 'Server error' });
  }
};
const summaryParam = requireOwn(ownsSummary, (req) => req.params.summaryId);

// ==================== TRANSCRIPT ROUTES ====================

// Create transcript
router.post('/transcripts', aiLimiter, createTranscript);

// Get transcripts (optionally filtered by lectureId)
router.get('/transcripts', getTranscripts);

// Get transcript by ID
router.get('/transcripts/:transcriptId', getTranscriptById);

// Update transcript text
router.put('/transcripts/:transcriptId', updateTranscriptText);

// Delete transcript
router.delete('/transcripts/:transcriptId', deleteTranscript);

// ==================== KEYWORD GROUP ROUTES ====================

// Create keyword group
router.post('/keyword-groups', transcriptBody, createKeywordGroup);

// Get keyword groups by transcript
router.get('/transcripts/:transcriptId/keyword-groups', transcriptParam, getKeywordGroupsByTranscript);

// Add keyword to group
router.post('/keyword-groups/:keywordGroupId/keywords', groupParam, addKeywordToGroup);

// Update keyword definition
router.put('/keywords/:keywordId', requireOwn(ownsKeyword, (req) => req.params.keywordId), updateKeywordDefinition);

// Remove keyword from group
router.delete('/keyword-groups/:keywordGroupId/keywords/:keywordId', groupParam, requireOwn(ownsKeyword, (req) => req.params.keywordId), removeKeywordFromGroup);

// ==================== SUMMARY ROUTES ====================

// Create summary
router.post('/summaries', transcriptBody, linkedBody, createSummary);

// Get summaries by subject
router.get('/subjects/:subjectId/summaries', requireOwn(ownsSubject, (req) => req.params.subjectId), getSummariesBySubject);

// Get summary by transcript
router.get('/transcripts/:transcriptId/summary', transcriptParam, getSummaryByTranscript);

// Update summary text
router.put('/summaries/:summaryId', summaryParam, updateSummaryText);

// Delete summary
router.delete('/summaries/:summaryId', summaryParam, deleteSummary);

// ------------------- KEYWORD LIST (by session) -------------------
router.post('/keywords', requireOwn(ownsSession, (req) => req.body?.sessionId), aiLimiter, createKeywords);
router.get('/keywords', requireOwn(ownsSession, (req) => req.query.sessionId), getKeywordsBySession);

// ==================== NOTES ROUTES ====================
router.get('/transcripts/:transcriptId/notes', getNotesByTranscript);
router.post('/transcripts/:transcriptId/notes/regenerate', aiLimiter, regenerateNotes);

export default router;
