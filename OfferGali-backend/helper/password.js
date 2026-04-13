import bcrypt from "bcrypt"

export const hashPassword = async (plainTextPassword) => {
    const saltRounds = 4; 
    const hashedPassword = await bcrypt.hash(plainTextPassword, saltRounds);
    return hashedPassword;
  };

export const verifyPassword = async (plainTextPassword, hashedPassword) => {
    const isMatch = await bcrypt.compare(plainTextPassword, hashedPassword);
    return isMatch;
};

