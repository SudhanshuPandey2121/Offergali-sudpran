import jwt from 'jsonwebtoken';

export const authenticateUser = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
};


export const GoogleMiddleware = (accessToken, refreshToken, profile, done)=>{
  dotenv(null, profile)
}

export const cookieMiddleware = (user, done) => {
  done(null, user);
}

export const isUserAuthenticated = (req, res, next)=>{
  if (req.user) next()
    else{
  res.send('You must Login')
  }
}
