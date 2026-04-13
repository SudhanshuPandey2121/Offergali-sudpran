import express from 'express';
import { retailerController } from '../controllers/retailerController.js';
import { authenticateUser } from '../middleware/auth.js';

const router = express.Router();

router.post('/register', retailerController.register);
router.post('/register/google', retailerController.registerWithGoogle);
router.post('/login', retailerController.login);
router.post('/login/google', retailerController.loginWithGoogle);

router.put('/setpassword', authenticateUser, retailerController.resetPassword);
router.put('/profileupdate', authenticateUser, retailerController.updateProfile);

router.get('/profile', authenticateUser, retailerController.getProfile);
router.get('/')
router.post('/sendpasswordmail', retailerController.forgotPassword);


router.delete('/deleteuser', authenticateUser, retailerController.deleteProfile);


export const retailerRoutes = router;