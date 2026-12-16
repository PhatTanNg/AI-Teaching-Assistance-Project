import Notes from '../models/Notes.js';
import Transcript from '../models/Transcript.js';

// One notes job per transcript at a time. The initial generation and a
// "regenerate" click used to race and hit the unique index on Notes.
const running = new Map();

const setStatus = (transcriptId, notesStatus) =>
  Transcript.updateOne({ _id: transcriptId }, { notesStatus });

export const startNotesJob = (transcriptId, sessionId, generate) => {
  const key = String(transcriptId);
  if (running.has(key)) return running.get(key);

  const job = (async () => {
    await setStatus(transcriptId, 'pending');
    const text = await generate();
    await Notes.findOneAndUpdate(
      { transcriptId },
      { text, ...(sessionId ? { sessionId } : {}) },
      { upsert: true },
    );
    await setStatus(transcriptId, 'ready');
    console.log(`[NOTES] Saved notes for transcript ${key}`);
  })()
    .catch(async (e) => {
      console.warn('[NOTES] generation failed:', e?.message || e);
      await setStatus(transcriptId, 'failed').catch(() => {});
    })
    .finally(() => running.delete(key));

  running.set(key, job);
  return job;
};

// A stored "pending" with no job in memory means the server restarted mid-job.
export const notesStatusOf = (transcript) => {
  if (running.has(String(transcript._id))) return 'pending';
  return transcript.notesStatus === 'pending' ? 'failed' : transcript.notesStatus;
};
