import { supabase } from "../config/supabase.js";
import { hashPassword, verifyPassword } from "../helper/password.js";
import jwt from "jsonwebtoken";
import { HTMLTemplate, transport } from "../helper/email.js";

export const userController = {
  // Register Api for User
  async register(req, res) {
    let { email, password, name, phone_number, latitude, longitude } = req.body;
    password = await hashPassword(password);

    if (!email || !password || !name || !phone_number) {
      return res.status(400).json({ message: "Please fill all fields" });
    }

    
    try {
      const { data: existingUser, error: userCheckError } = await supabase
        .from("users")
        .select("*")
        .eq("email", email)
        .single();

      if (existingUser) {
        return res.status(400).json({ message: "User already Exist" });
      }
      const { data, error } = await supabase
        .from("users")
        .insert([{ email, name, password, phone_number, latitude, longitude }])
        .select();

      if (error) throw error;
      const token = jwt.sign(
        { id: data[0].id, email },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
      );

      res
        .status(201)
        .json({
          message: "User registered successfully",
          user: data[0],
          token,
        });
    } catch (error) {
      console.log(error);
      res.status(400).json({ error: error.message });
    }
  },

  async registerWithGoogle(req, res) {
    let { email, name, phone_number, latitude, longitude, image } = req.body;
    if (!email || !name) {
      return res.status(400).json({ message: "Please fill all fields" });
    }
    try {
      const { data: existingUser, error: userCheckError } = await supabase
        .from("users")
        .select("*")
        .eq("email", email)
        .single();

      if (existingUser) {
        return res
          .status(400)
          .json({ message: "User already Exist! Please Login" });
      }
      const { data, error } = await supabase
        .from("users")
        .insert([{ email, name, phone_number, latitude, longitude, image }])
        .select();

      if (error) throw error;
      const token = jwt.sign(
        { id: data[0].id, email },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
      );

      res
        .status(201)
        .json({
          message: "User registered successfully",
          user: data[0],
          token,
        });
    } catch (error) {
      console.log(error);
      res.status(400).json({ error: error.message });
    }
  },

  //
  // Loging Api for User
  async login(req, res) {
    const { email, password } = req.body;
    try {
      const { data: user, error } = await supabase
        .from("users")
        .select("*")
        .eq("email", email)
        .single();

      if (error) throw error;
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }

      const isValidPassword = await verifyPassword(password, user.password);

      if (isValidPassword) {
        const token = jwt.sign({ id: user.id, email }, process.env.JWT_SECRET, {
          expiresIn: "1d",
        });
        res.status(200).json({ user, message: "Login Successful!", token });
      } else {
        res
          .status(400)
          .json({
            message: "Authentication fail",
            error: "Incorrect Email or Password",
          });
      }
    } catch (error) {
      if (error.code == "PGRST116")
        return res.status(404).json({ message: "User not found" });
      res.status(401).json({ error: error.message });
    }
  },

  async loginWithGoogle(req, res) {
    const { email } = req.body;
    try {
      const { data: user, error } = await supabase
        .from("users")
        .select("*")
        .eq("email", email)
        .single();

      if (error) throw error;
      if (!user) {
        return res.status(404).json({ message: "User not found" });
      }
      const token = jwt.sign({ id: user.id, email }, process.env.JWT_SECRET, {
        expiresIn: "1d",
      });
      res.status(200).json({ user, message: "Login Successful!", token });
    } catch (error) {
      if (error.code == "PGRST116")
        return res.status(404).json({ message: "User not found" });
      res.status(401).json({ error: error.message });
    }
  },

  // forgot password get link
  async forgotPassword(req, res) {
    const { email } = req.body;
    try {
      const { data: existingUser, error: userCheckError } = await supabase
        .from("users")
        .select("*")
        .eq("email", email)
        .single();

      if (!existingUser) {
        return res
          .status(400)
          .json({ message: "User with this mail not exist" });
      }
      const token = jwt.sign(
        { id: existingUser.id, email },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
      );
      let template = HTMLTemplate.replace("", token);

      const mailOptions = {
        from: process.env.EMAIL,
        to: email,
        subject: "OfferGali - Reset Your Password",
        html: template,
      };

      transport.sendMail(mailOptions, (error, info) => {
        if (error) {
          console.log(error);
          res.status(500).send("Fialed to send mail");
        } else {
          console.log("Email Sent: " + info.response);
          res.status(200).json({ message: "Email sent successfully!" });
        }
      });
    } catch (error) {
      console.log(error);
      res.status(500).json({ error: error.message });
    }
  },

  // reset password
  async resetPassword(req, res) {
    const { newpassword } = req.body;
    let password = await hashPassword(newpassword);

    try {
      const { data, error } = await supabase
        .from("users")
        .update({ password })
        .eq("id", req.user.id);

      if (error) throw error;

      res.json({ message: "Password reset successfully" });
    } catch (error) {
      res.status(401).json({ error: error.message });
    }
  },

  // Update Profile Preferences
  async updateUserData(req, res) {
      try {
          
          const { data, error } = await supabase
            .from("users")
            .update(req.body)
            .eq("id", req.user.id)
            .select();
    
          if (error) {
            console.log(error);
            throw error;
          }
          res.status(200).json(data);
        } catch (error) {
          res.status(400).json({ error: error.message });
        }
      }
};
