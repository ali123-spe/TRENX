import { Router } from 'express';
import { z } from 'zod';
import { researchKeyword } from '../services/keyword-intelligence/orchestrator.js';

export const keywordIntelligenceRouter = Router();

const keywordResearchSchema = z.object({
  keyword: z.string().trim().min(2).max(120),
  country: z.string().trim().min(2).max(10).default('US'),
  language: z.string().trim().min(2).max(10).default('en'),
  industryProfileId: z.string().optional(),
  industry: z.string().max(100).optional(),
  industryFocusAreas: z.array(z.string().max(100)).max(20).optional(),
});

keywordIntelligenceRouter.post('/', async (req, res, next) => {
  try {
    const request = keywordResearchSchema.parse(req.body);
    const result = await researchKeyword(request);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
