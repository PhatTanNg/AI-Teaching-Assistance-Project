import express from 'express';
import { chatStreamHandler } from '../controllers/chatController.js';
import { protectedRoute } from '../middlewares/authMiddleware.js';
import { aiLimiter } from '../middlewares/limits.js';

const router = express.Router();

router.post('/stream', protectedRoute, aiLimiter, chatStreamHandler);

export default router;
