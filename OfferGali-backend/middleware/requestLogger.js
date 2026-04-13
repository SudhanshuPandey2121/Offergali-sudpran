// middleware/requestLogger.js

// Logs every incoming request
export function requestLogger(req, res, next) {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl} received`);
  next();
}
