import express from 'express';
import multer from 'multer';
import { transcribeWithWhisper, correctTranscriptHandler, analyzeKeywordsHandler } from '../controllers/transcribeController.js';
import { protectedRoute } from '../middlewares/authMiddleware.js';
import { aiLimiter } from '../middlewares/limits.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

// Signed-in users only, checked before the upload is read into memory.
router.use(protectedRoute, aiLimiter);

router.post('/upload', upload.single('audio'), transcribeWithWhisper);
router.post('/correct', correctTranscriptHandler);
router.post('/analyze', analyzeKeywordsHandler);

export default router;
