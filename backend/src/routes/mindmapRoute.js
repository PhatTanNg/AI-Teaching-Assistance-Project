import { Router } from 'express';
import {
  generate,
  list,
  getOne,
  rename,
  remove,
  regenerate,
  overwrite,
} from '../controllers/mindmapController.js';
import { aiLimiter } from '../middlewares/limits.js';

const router = Router();


router.post('/generate', aiLimiter, generate);
router.get('/', list);
router.get('/:id', getOne);
router.put('/:id/overwrite', overwrite);
router.put('/:id', rename);
router.delete('/:id', remove);
router.post('/:id/regenerate', aiLimiter, regenerate);

export default router;
