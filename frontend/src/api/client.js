// In production /api/* is proxied by Vercel, so requests stay on the same origin.
const defaultBaseUrl = import.meta.env.DEV ? 'http://localhost:5001' : '';
const baseUrl = import.meta.env.VITE_API_BASE_URL ?? defaultBaseUrl;
const AUTH_TOKEN_KEY = 'aita_access_token';

// Deduplicate concurrent refresh calls — only one in-flight at a time
let refreshPromise = null;

const silentRefresh = async () => {
  if (refreshPromise) return refreshPromise;
  refreshPromise = fetch(`${baseUrl}/api/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
  })
    .then(async (res) => {
      if (!res.ok) throw new Error('Refresh failed');
      const { accessToken } = await res.json();
      try { localStorage.setItem(AUTH_TOKEN_KEY, accessToken); } catch (e) { /* ignore */ }
      return accessToken;
    })
    .finally(() => { refreshPromise = null; });
  return refreshPromise;
};

export const apiClient = async (endpoint, { method = 'GET', data, token, _retry = false } = {}) => {
  const headers = new Headers({ 'Content-Type': 'application/json' });

  // fallback to stored token if not provided
  const effectiveToken = token || (typeof window !== 'undefined' ? localStorage.getItem(AUTH_TOKEN_KEY) : null);
  if (effectiveToken) {
    headers.append('Authorization', `Bearer ${String(effectiveToken).trim()}`);
  }

  const response = await fetch(`${baseUrl}${endpoint}`, {
    method,
    headers,
    credentials: 'include',
    body: data ? JSON.stringify(data) : undefined,
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    // On 401: attempt a silent token refresh once, then retry the original request
    if (response.status === 401 && !_retry) {
      try {
        const newToken = await silentRefresh();
        return apiClient(endpoint, { method, data, token: newToken, _retry: true });
      } catch (_refreshErr) {
        // Refresh failed — clear stored token, notify app, and surface the 401
        try { localStorage.removeItem(AUTH_TOKEN_KEY); } catch (e) { /* ignore */ }
        if (typeof window !== 'undefined') {
          try { sessionStorage.setItem('session_expired', '1'); } catch (e) { /* ignore */ }
          window.dispatchEvent(new CustomEvent('session-expired'));
        }
        console.warn('[API] Session expired — please sign in again');
      }
    }

    const error = new Error(payload.message ?? 'Request failed');
    error.status = response.status;
    error.payload = payload;
    throw error;
  }

  return payload;
};

// ==================== SUBJECT ENDPOINTS ====================

export const createSubject = (token, { name, description }) =>
  apiClient('/api/subjects', {
    method: 'POST',
    token,
    data: { name, description },
  });

export const getSubjects = (token) =>
  apiClient('/api/subjects', { method: 'GET', token });

export const getSubjectById = (token, subjectId) =>
  apiClient(`/api/subjects/${subjectId}`, { method: 'GET', token });

export const updateSubject = (token, subjectId, { name, description }) =>
  apiClient(`/api/subjects/${subjectId}`, {
    method: 'PUT',
    token,
    data: { name, description },
  });

export const deleteSubject = (token, subjectId) =>
  apiClient(`/api/subjects/${subjectId}`, { method: 'DELETE', token });

// ==================== LECTURE ENDPOINTS ====================

export const createLecture = (token, subjectId, { name, description }) =>
  apiClient(`/api/subjects/${subjectId}/lectures`, {
    method: 'POST',
    token,
    data: { subjectId, name, description },
  });

export const getLecturesBySubject = (token, subjectId) =>
  apiClient(`/api/subjects/${subjectId}/lectures`, { method: 'GET', token });

export const updateLecture = (token, lectureId, { name, description }) =>
  apiClient(`/api/subjects/lectures/${lectureId}`, {
    method: 'PUT',
    token,
    data: { name, description },
  });

export const deleteLecture = (token, lectureId) =>
  apiClient(`/api/subjects/lectures/${lectureId}`, { method: 'DELETE', token });

// ==================== TRANSCRIPT ENDPOINTS ====================

export const createTranscript = (token, { subject, rawTranscript, lang }) =>
  apiClient('/api/content/transcripts', {
    method: 'POST',
    token,
    data: { subject, rawTranscript, lang },
  });

export const getTranscripts = (token) =>
  apiClient('/api/content/transcripts', {
    method: 'GET',
    token,
  });

export const getTranscriptById = (token, transcriptId) =>
  apiClient(`/api/content/transcripts/${transcriptId}`, { method: 'GET', token });

export const updateTranscriptText = (token, transcriptId, { rawTranscript, summary }) =>
  apiClient(`/api/content/transcripts/${transcriptId}`, {
    method: 'PUT',
    token,
    data: { rawTranscript, summary },
  });

export const deleteTranscript = (token, transcriptId) =>
  apiClient(`/api/content/transcripts/${transcriptId}`, { method: 'DELETE', token });

// ==================== KEYWORD GROUP ENDPOINTS ====================

export const createKeywordGroup = (token, { transcriptId, lectureId, studyDate, keywords }) =>
  apiClient('/api/content/keyword-groups', {
    method: 'POST',
    token,
    data: { transcriptId, lectureId, studyDate, keywords },
  });

export const getKeywordGroupsByTranscript = (token, transcriptId) =>
  apiClient(`/api/content/transcripts/${transcriptId}/keyword-groups`, {
    method: 'GET',
    token,
  });

export const addKeywordToGroup = (token, keywordGroupId, { keywordText, definition }) =>
  apiClient(`/api/content/keyword-groups/${keywordGroupId}/keywords`, {
    method: 'POST',
    token,
    data: { keywordText, definition },
  });

export const updateKeywordDefinition = (token, keywordId, { definition }) =>
  apiClient(`/api/content/keywords/${keywordId}`, {
    method: 'PUT',
    token,
    data: { definition },
  });

export const removeKeywordFromGroup = (token, keywordGroupId, keywordId) =>
  apiClient(`/api/content/keyword-groups/${keywordGroupId}/keywords/${keywordId}`, {
    method: 'DELETE',
    token,
  });

// ==================== SUMMARY ENDPOINTS ====================

export const createSummary = (token, { transcriptId, lectureId, subjectId, text, keywordGroupId }) =>
  apiClient('/api/content/summaries', {
    method: 'POST',
    token,
    data: { transcriptId, lectureId, subjectId, text, keywordGroupId },
  });

export const getSummariesBySubject = (token, subjectId) =>
  apiClient(`/api/content/subjects/${subjectId}/summaries`, { method: 'GET', token });

export const getSummaryByTranscript = (token, transcriptId) =>
  apiClient(`/api/content/transcripts/${transcriptId}/summary`, { method: 'GET', token });

export const updateSummaryText = (token, summaryId, { text }) =>
  apiClient(`/api/content/summaries/${summaryId}`, {
    method: 'PUT',
    token,
    data: { text },
  });

export const deleteSummary = (token, summaryId) =>
  apiClient(`/api/content/summaries/${summaryId}`, { method: 'DELETE', token });

// ==================== KEYWORD LIST ENDPOINTS ====================

export const createKeywords = (token, { sessionId, keywords }) =>
  apiClient('/api/content/keywords', {
    method: 'POST',
    token,
    data: { sessionId, keywords },
  });

export const getKeywordsBySession = (token, sessionId) =>
  apiClient(`/api/content/keywords?sessionId=${sessionId}`, { method: 'GET', token });

// ==================== TRANSCRIBE / AI CORRECTION ====================

export const transcribeFile = async (token, audioFile, language = 'vi') => {
  const form = new FormData();
  form.append('audio', audioFile);
  form.append('language', language);
  const response = await fetch(`${baseUrl}/api/transcribe/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
    credentials: 'include',
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Transcription failed');
  return payload; // { transcript }
};

export const correctTranscript = async (token, text, language = 'vi', context = {}) => {
  const response = await fetch(`${baseUrl}/api/transcribe/correct`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ text, language, ...context }),
    credentials: 'include',
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'Correction failed');
  return payload; // { corrected }
};

// ==================== CHAT STREAM ====================

export const streamChat = (token, messages, context = {}) =>
  fetch(`${baseUrl}/api/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ messages, context }),
    credentials: 'include',
  });

// ==================== MINDMAP ENDPOINTS ====================

export const getMindMaps = (token) =>
  apiClient('/api/mindmaps', { token });

export const getMindMap = (token, id) =>
  apiClient(`/api/mindmaps/${id}`, { token });

export const generateMindMap = (token, transcriptIds) =>
  apiClient('/api/mindmaps/generate', { method: 'POST', token, data: { transcriptIds } });

export const overwriteMindMap = (token, id, transcriptIds) =>
  apiClient(`/api/mindmaps/${id}/overwrite`, { method: 'PUT', token, data: { transcriptIds } });

export const renameMindMap = (token, id, title) =>
  apiClient(`/api/mindmaps/${id}`, { method: 'PUT', token, data: { title } });

export const deleteMindMap = (token, id) =>
  apiClient(`/api/mindmaps/${id}`, { method: 'DELETE', token });

export const regenerateMindMap = (token, id) =>
  apiClient(`/api/mindmaps/${id}/regenerate`, { method: 'POST', token });

