import express from 'express';
import { protectedRoute } from '../../middlewares/authMiddleware.js';
import {
  generateFlashcards,
  listFlashcardsBySet,
  rateFlashcard,
} from '../controllers/flashcardController.js';
import { generateMcqs, listMcqsBySet, submitMcqs } from '../controllers/mcqController.js';
import {
  getProgress,
  getSetMetadata,
  getWeakTopicsForStudent,
  listSets,
} from '../controllers/progressController.js';
import { generateAnkiCsv, generateSetPdf } from '../services/exportService.js';
import { validateIdParam } from '../validators/revisionValidator.js';

import { aiLimiter } from '../../middlewares/limits.js';
import {
  requireOwnFlashcard, requireOwnQuestions, requireOwnSet, requireSelf, useSignedInStudent,
} from '../ownership.js';

const router = express.Router();

router.use(protectedRoute);
router.use(useSignedInStudent);

router.post('/flashcards/generate', aiLimiter, generateFlashcards);
router.post('/mcq/generate', aiLimiter, generateMcqs);

router.get('/sets', listSets);
router.get('/sets/:setId', requireOwnSet, getSetMetadata);
router.get('/flashcards/:setId', requireOwnSet, listFlashcardsBySet);
router.get('/mcq/:setId', requireOwnSet, listMcqsBySet);

router.post('/mcq/submit', requireOwnQuestions, submitMcqs);
router.post('/flashcard/rate', requireOwnFlashcard, rateFlashcard);

router.get('/progress/:studentId', requireSelf, getProgress);
router.get('/weak-topics/:studentId', requireSelf, getWeakTopicsForStudent);

router.get('/export/pdf/:setId', requireOwnSet, async (req, res) => {
  try {
    const validation = validateIdParam(req.params.setId);
    if (!validation.valid) {
      return res.status(400).json({ errors: validation.errors });
    }

    const payload = await generateSetPdf({ setId: req.params.setId });
    if (!payload) {
      return res.status(404).json({ message: 'Revision set not found' });
    }

    res.setHeader('Content-Type', payload.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${payload.filename}"`);
    return res.status(200).send(payload.body);
  } catch (error) {
    console.error('[REVISION][EXPORT][PDF]', error);
    const status = error.statusCode || 500;
    return res.status(status).json({ message: error.message || 'Failed to export PDF' });
  }
});

router.get('/export/anki/:setId', requireOwnSet, async (req, res) => {
  try {
    const validation = validateIdParam(req.params.setId);
    if (!validation.valid) {
      return res.status(400).json({ errors: validation.errors });
    }

    const payload = await generateAnkiCsv({ setId: req.params.setId });
    if (!payload) {
      return res.status(404).json({ message: 'Flashcard set not found' });
    }

    res.setHeader('Content-Type', payload.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${payload.filename}"`);
    return res.status(200).send(payload.body);
  } catch (error) {
    console.error('[REVISION][EXPORT][ANKI]', error);
    return res.status(500).json({ message: 'Failed to export Anki CSV' });
  }
});

export default router;
