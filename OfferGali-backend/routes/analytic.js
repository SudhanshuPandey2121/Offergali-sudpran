import express from 'express';
import { analyticsController } from '../controllers/analyticsController.js';
import { authenticateUser } from '../middleware/auth.js';

const router = express.Router();

// Record interaction route - requires authentication
router.post('/interactions', authenticateUser, analyticsController.recordInteraction);

// Get analytics for a specific deal
router.get('/deals/:deal_id', authenticateUser, analyticsController.getDealAnalytics);

// Get analytics for all deals by the logged-in retailer
router.get('/retailer', authenticateUser, analyticsController.getRetailerAnalytics);

// Get analytics specific to the logged-in user
router.get('/user', authenticateUser, analyticsController.getUserAnalytics);

// Get trending deals
router.get('/trending', analyticsController.getTrendingDeals);

// Get summary analytics (could be admin-only with additional middleware)
router.get('/summary', authenticateUser, analyticsController.getAnalyticsSummary);

export const analyticsRoutes= router;