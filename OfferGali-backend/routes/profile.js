import express from 'express';
import multer from 'multer';                            
import {profileController} from '../controllers/profileController.js';
import { authenticateUser } from '../middleware/auth.js';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage()});

router.post('/feedback', authenticateUser, profileController.addFeedback);
router.put('/profileupdate', authenticateUser, profileController.updateProfile);
router.put('/profileimageupdate', upload.single('profile'), authenticateUser, profileController.updateProfileImage);

router.get('/get', authenticateUser, profileController.getProfile);


router.delete('/deleteuser', authenticateUser, profileController.deleteProfile);
router.delete('/profileimagedelete', authenticateUser, profileController.deleteProfileImage);

export const profileRoutes = router;
