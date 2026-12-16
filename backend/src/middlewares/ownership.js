// Every record a user can address by id must belong to that user. A record
// that exists but belongs to someone else answers 404, same as a missing one,
// so ids cannot be probed.
import mongoose from 'mongoose';
import Transcript from '../models/Transcript.js';
import Subject from '../models/Subject.js';
import Lecture from '../models/Lecture.js';
import KeywordGroup from '../models/KeywordGroup.js';
import Keyword from '../models/Keyword.js';
import Summary from '../models/Summary.js';
import StudySession from '../models/StudySession.js';

const valid = (id) => typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);

export const ownsTranscript = async (id, userId) => valid(id) && !!(await Transcript.exists({ _id: id, userId }));
export const ownsSubject = async (id, userId) => valid(id) && !!(await Subject.exists({ _id: id, userId }));
export const ownsSession = async (id, userId) => valid(id) && !!(await StudySession.exists({ _id: id, userId }));

export const ownsLecture = async (id, userId) => {
  if (!valid(id)) return false;
  const lecture = await Lecture.findById(id).select('subjectId').lean();
  return !!lecture && ownsSubject(String(lecture.subjectId), userId);
};

export const ownsKeywordGroup = async (id, userId) => {
  if (!valid(id)) return false;
  const group = await KeywordGroup.findById(id).select('transcriptId').lean();
  return !!group && ownsTranscript(String(group.transcriptId), userId);
};

export const ownsKeyword = async (id, userId) => {
  if (!valid(id)) return false;
  const keyword = await Keyword.findById(id).select('sessionId').lean();
  if (!keyword) return false;
  if (keyword.sessionId && (await ownsSession(String(keyword.sessionId), userId))) return true;
  const groups = await KeywordGroup.find({ keywords: id }).select('transcriptId').lean();
  for (const g of groups) {
    if (await ownsTranscript(String(g.transcriptId), userId)) return true;
  }
  return false;
};

export const ownsSummary = async (id, userId) => {
  if (!valid(id)) return false;
  const summary = await Summary.findById(id).select('transcriptId').lean();
  return !!summary && ownsTranscript(String(summary.transcriptId), userId);
};

/** Route guard: `pick(req)` returns the id, `check` decides ownership. */
export const requireOwn = (check, pick) => async (req, res, next) => {
  try {
    if (!(await check(pick(req), req.userId))) return res.status(404).json({ error: 'Not found' });
    return next();
  } catch (err) {
    console.error('[OWNERSHIP]', err.message);
    return res.status(500).json({ error: 'Server error' });
  }
};
