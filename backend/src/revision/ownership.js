// Ownership rules for the revision feature. The client used to send its own
// student_id; the server now always uses the signed-in user instead.
import mongoose from 'mongoose';
import { RevisionSet, Flashcard, McqQuestion } from './models/revisionModels.js';

const valid = (id) => mongoose.Types.ObjectId.isValid(id);
const notFound = (res) => res.status(404).json({ message: 'Not found' });
const ownsSet = async (setId, userId) =>
  valid(setId) && !!(await RevisionSet.exists({ _id: setId, studentId: userId }));

const guard = (fn) => async (req, res, next) => {
  try {
    await fn(req, res, next);
  } catch (err) {
    console.error('[REVISION][OWNERSHIP]', err.message);
    res.status(500).json({ message: 'Server error' });
  }
};

export const useSignedInStudent = (req, res, next) => {
  if (req.body && typeof req.body === 'object') req.body.student_id = String(req.userId);
  next();
};

export const requireOwnSet = guard(async (req, res, next) =>
  (await ownsSet(req.params.setId, req.userId)) ? next() : notFound(res));

export const requireSelf = (req, res, next) =>
  req.params.studentId === String(req.userId) ? next() : notFound(res);

export const requireOwnFlashcard = guard(async (req, res, next) => {
  const id = req.body?.flashcard_id;
  const card = valid(id) ? await Flashcard.findById(id).select('setId').lean() : null;
  return card && (await ownsSet(String(card.setId), req.userId)) ? next() : notFound(res);
});

export const requireOwnQuestions = guard(async (req, res, next) => {
  const ids = (Array.isArray(req.body?.answers) ? req.body.answers : []).map((a) => a?.question_id);
  if (!ids.length || !ids.every(valid)) return next(); // the validator reports bad input
  const questions = await McqQuestion.find({ _id: { $in: ids } }).select('setId').lean();
  for (const setId of new Set(questions.map((q) => String(q.setId)))) {
    if (!(await ownsSet(setId, req.userId))) return notFound(res);
  }
  return next();
});
