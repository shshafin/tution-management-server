import express from 'express';
import rateLimit from 'express-rate-limit';
import { GeoController } from './geo.controller';

const router = express.Router();

const geoLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many location searches. Please try again shortly.',
  },
});

router.get('/autocomplete', geoLimiter, GeoController.autocomplete);
router.get('/resolve-upazila', geoLimiter, GeoController.resolveUpazila);

export const GeoRoutes = router;
