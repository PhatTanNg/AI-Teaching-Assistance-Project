import express from 'express';
import { protectedRoute } from '../middlewares/authMiddleware.js';
import {
  createSubject,
  getSubjects,
  getSubjectById,
  updateSubject,
  deleteSubject,
  createLecture,
  getLecturesBySubject,
  updateLecture,
  deleteLecture,
} from '../controllers/subjectLectureController.js';
import { requireOwn, ownsSubject, ownsLecture } from '../middlewares/ownership.js';

const router = express.Router();

// All routes require authentication
router.use(protectedRoute);

const subjectParam = requireOwn(ownsSubject, (req) => req.params.subjectId);
const lectureParam = requireOwn(ownsLecture, (req) => req.params.lectureId);

// ==================== SUBJECT ROUTES ====================

// Create subject
router.post('/', createSubject);

// Get all subjects for authenticated user
router.get('/', getSubjects);

// Get subject by ID
router.get('/:subjectId', getSubjectById);

// Update subject
router.put('/:subjectId', updateSubject);

// Delete subject
router.delete('/:subjectId', deleteSubject);

// ==================== LECTURE ROUTES ====================

// Create lecture
router.post('/:subjectId/lectures', subjectParam, createLecture);

// Get lectures by subject
router.get('/:subjectId/lectures', subjectParam, getLecturesBySubject);

// Update lecture
router.put('/lectures/:lectureId', lectureParam, updateLecture);

// Delete lecture
router.delete('/lectures/:lectureId', lectureParam, deleteLecture);

export default router;
