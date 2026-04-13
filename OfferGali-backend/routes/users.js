import express from 'express';
import { userController } from '../controllers/userController.js';
import { authenticateUser } from '../middleware/auth.js';
import multer from 'multer';

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage()});

router.post('/register', userController.register);
router.post('/register/google', userController.registerWithGoogle);
router.post('/login', userController.login);
router.post('/login/google', userController.loginWithGoogle);
router.post('/sendpasswordmail', userController.forgotPassword);


router.put('/setpassword', authenticateUser, userController.resetPassword);
router.put('/updatedata', authenticateUser, userController.updateUserData);

router.get('/')

export const userRoutes = router;
