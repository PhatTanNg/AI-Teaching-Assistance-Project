import helmet from 'helmet';
import mongoose from 'mongoose';
import { authLimiter } from './middlewares/limits.js';
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import authRoute from "./routes/authRoute.js";
import userRoute from "./routes/userRoute.js";
import transcribeRoute from "./routes/transcribeRoute.js";
import subjectRoute from "./routes/subjectRoute.js";
import contentRoute from "./routes/contentRoute.js";
import revisionRouter from "./revision/routes/revisionRouter.js";
import chatRoute from "./routes/chatRoute.js";
import mindmapRoute from "./routes/mindmapRoute.js";
import { protectedRoute } from "./middlewares/authMiddleware.js";

const app = express();

// Render terminates TLS in front of the app.
app.set('trust proxy', 1);

const allowedOrigins = [
  process.env.FRONTEND_URL,
  'https://ai-teaching-assistance-project.vercel.app',
  ...(process.env.NODE_ENV === 'production'
    ? []
    : ['http://localhost:5173', 'http://localhost:5174', 'http://localhost:5175', 'http://localhost:5176']),
].filter(Boolean);

app.use(helmet());
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, db: mongoose.connection.readyState === 1 });
});

//public routes
app.use("/api/auth", authLimiter, authRoute);
app.use("/api/transcribe", transcribeRoute);

//private routes
//app.use(protectedRoute);
app.use("/api/users",protectedRoute , userRoute);
app.use("/api/subjects", subjectRoute);
app.use("/api/content", contentRoute);
app.use('/api/revision', revisionRouter);
app.use('/api/chat', chatRoute);
app.use('/api/mindmaps', protectedRoute, mindmapRoute);

// Proxy endpoint for keyword analysis (forwards to Python backend)
app.post('/api/analyze', protectedRoute, async (req, res) => {
  try {
    const { transcript } = req.body;
    console.log('[ANALYZE] Received analyze request, transcript length:', transcript?.length);
    
    if (!transcript) {
      console.warn('[ANALYZE] No transcript provided');
      return res.status(400).json({ error: 'No transcript provided' });
    }

    // Determine Python backend URL based on environment
    // In production (Render), use the dedicated Python service URL
    // In development, use localhost
    let pythonBackendUrl = process.env.PYTHON_BACKEND_URL;
    
    if (!pythonBackendUrl) {
      const isProduction = process.env.NODE_ENV === 'production' || process.env.RENDER === 'true';
      if (isProduction) {
        // Use the Render-hosted Python backend service name or external URL
        pythonBackendUrl = 'https://ai-teaching-keyword-service.onrender.com';
      } else {
        pythonBackendUrl = 'http://localhost:5002';
      }
    }
    
    console.log('[ANALYZE] Forwarding to Python backend:', pythonBackendUrl);
    
    try {
      const response = await fetch(`${pythonBackendUrl}/api/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transcript }),
        timeout: 10000
      });

      console.log('[ANALYZE] Python backend response status:', response.status);

      if (!response.ok) {
        console.error(`[ANALYZE] Python backend error: ${response.status}`);
        const errorText = await response.text();
        console.error('[ANALYZE] Error response:', errorText);
        return res.status(response.status).json({ error: 'Keyword analysis failed', details: errorText });
      }

      const data = await response.json();
      console.log('[ANALYZE] Successfully got keywords:', data.keywords?.length, 'keywords');
      res.json(data);
    } catch (fetchError) {
      console.error('[ANALYZE] Python backend connection error:', fetchError.message);
      console.error('[ANALYZE] Attempted URL:', pythonBackendUrl);
      console.warn('[ANALYZE] Python backend is unavailable. Returning empty keywords.');
      
      // Return empty keywords array instead of error
      res.status(200).json({ 
        transcript: transcript,
        keywords: [],
        note: `Keyword analysis service unavailable at ${pythonBackendUrl}. Please ensure Python backend is running.`
      });
    }
  } catch (error) {
    console.error('[ANALYZE] Keyword analysis error:', error);
    res.status(500).json({ error: 'Failed to analyze transcript', details: error.message });
  }
});

export default app;
