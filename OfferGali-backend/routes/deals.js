import express from 'express';
import { dealController } from '../controllers/dealController.js';
import { authenticateUser } from '../middleware/auth.js';
import multer from 'multer';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage() });


router.post('/add', upload.single('image'), authenticateUser, dealController.addRetailerDeal);

router.get('/all', authenticateUser, dealController.getAllSelDeals);
router.get('/analytics', authenticateUser, dealController.getAnalyticsData);
router.get('/location', authenticateUser, dealController.getLocationData);
router.get('/recommended', authenticateUser, dealController.getRecommendedDeals);
router.get('/:id', authenticateUser, dealController.getDealsByID);

router.put('/edit/:deal_id',upload.single('image'),  authenticateUser, dealController.editRetailerDeal);

// Test endpoint to check if deals are accessible
router.get('/test/all', authenticateUser, dealController.getAllDeals);



export const dealRoutes = router;
