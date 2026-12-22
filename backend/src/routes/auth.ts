import { Router } from 'express';
import { AuthenticatedRequest, requireAuth } from '../middleware/auth.js';

export const authRouter = Router();

authRouter.get('/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({
    user: req.user,
  });
});
