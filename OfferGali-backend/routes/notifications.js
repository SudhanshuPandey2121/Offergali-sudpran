import express from 'express';
import { notificationController } from '../controllers/notificationController.js';
import { authenticateUser } from '../middleware/auth.js';

const router = express.Router();

router.get('/', authenticateUser, notificationController.getUserNotifications);
router.patch('/:id/read', authenticateUser, notificationController.markAsRead);
// Get nearby deals for the user (for notifications)
router.get('/nearby-deals', authenticateUser, notificationController.getNearbyDealsForUser);
// Notify user of all active deals when entering a location (e.g., Andheri)
router.post('/notify-nearby', authenticateUser, notificationController.notifyNearbyDealsOnLocationEntry);
router.post('/push-token', authenticateUser, notificationController.savePushToken);

export const notificationRoutes = router;
