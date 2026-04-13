import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { userRoutes } from './routes/users.js';
import { retailerRoutes } from './routes/retailers.js';
import { dealRoutes } from './routes/deals.js';
import { notificationRoutes } from './routes/notifications.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import { analyticsRoutes } from './routes/analytic.js';
import { profileRoutes } from './routes/profile.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());
app.use(requestLogger)

// Routes
app.use('/api/users', userRoutes);
app.use('/api/retailers', retailerRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/deals', dealRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/analytics', analyticsRoutes); // Assuming you have an analytics route

// Error handling
app.use(errorHandler);


// Test Route
app.get('/', (req, res)=>{
   res.status(200).json({message: "Welcome to Offer Gali"})
})

const server = app.listen(PORT, "0.0.0.0", () => {
  const { address, port } = server.address();
  console.log(`Server running on http://${address === '::' ? 'localhost' : address}:${port}`);
});
