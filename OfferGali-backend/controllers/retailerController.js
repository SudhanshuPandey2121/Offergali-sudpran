import { supabase } from '../config/supabase.js';
import { hashPassword, verifyPassword } from '../helper/password.js';
import jwt from "jsonwebtoken";
import { HTMLTemplate, transport } from '../helper/email.js';

export const retailerController = {

  // Retailer Registration (Sign Up)

 async registerWithGoogle(req, res) {
  let { email, password, business_name, phone_number, category, latitude, longitude, address, image } = req.body;
  
  // Validate required fields
  if (!email || !business_name) {
    return res.status(400).json({ success: false, message: 'Email and business name are required' });
  }

  // Provide defaults for missing fields
  phone_number = phone_number || 'Not provided';
  category = category || 'General';
  address = address || 'Not specified';
  password = password || 'google_auth_user';
  latitude = latitude || null;
  longitude = longitude || null;
  image = image || null;

  try {
    const { data: existingRetailer, error: retailerCheckError } = await supabase
      .from('retailers')
      .select("*")
      .eq('email', email)
      .single();

    if (existingRetailer) {
      return res.status(400).json({ success: false, message: "User already Exist! Please Login" });
    }

    const { data, error } = await supabase
      .from('retailers')
      .insert([{ 
        email, 
        business_name, 
        password, 
        phone_number, 
        category, 
        latitude, 
        longitude, 
        address, 
        image 
      }])
      .select();

    if (error) throw error;

    const token = jwt.sign({ id: data[0].id, email }, process.env.JWT_SECRET, { expiresIn: '1d' });

    // Return consistent response structure
    res.status(201).json({ 
      success: true,
      message: 'Retailer registered successfully', 
      retailer: data[0],
      token 
    });

  } catch (error) {
    console.log('Registration error:', error);
    res.status(400).json({ success: false, message: error.message });
  }
},

  async register(req, res) {
    let { email, password, business_name, phone_number, category, latitude, longitude,address } = req.body;
    password = await hashPassword(password);

    if (!email || !password || !business_name || !phone_number || !category || !address) {
      return res.status(400).json({ message: 'Please fill all required fields' });
    }

    try {
      const { data: existingRetailer, error: retailerCheckError } = await supabase.from('retailers')
        .select("*").eq('email', email).single();

      if (existingRetailer) {
        return res.status(400).json({ message: "Retailer already exists" });
      }

      const { data, error } = await supabase.from('retailers').insert([{ email, business_name, password, phone_number, category, latitude, longitude,address }]).select();

      if (error) throw error;
      const token = jwt.sign({ id: data[0].id, email }, process.env.JWT_SECRET, { expiresIn: '1d' });

      res.status(201).json({ message: 'Retailer registered successfully', retailer: data[0], token });

    } catch (error) {
      console.log(error);
      res.status(400).json({ error: error.message });
    }
  },

  // Retailer Login (Sign In)
  async login(req, res) {
    const { email, password } = req.body;
  console.log("step 1");
    try {
      const { data: retailer, error } = await supabase.from("retailers").select("*")
        .eq("email", email).single();

      if (error) throw error;
      if (!retailer) {
        return res.status(404).json({ message: "Retailer not found" });
      }

      const isValidPassword = await verifyPassword(password, retailer.password);

      if (isValidPassword) {
        const token = jwt.sign({ id: retailer.id, email }, process.env.JWT_SECRET, { expiresIn: '1d' });
        res.status(200).json({ retailer, message: "Login Successful!", token });
      } else {
        res.status(400).json({ message: "Authentication failed", error: "Incorrect Email or Password" });
        console.log(error);
      }
      

    } catch (error) {
      if (error.code === 'PGRST116') return res.status(404).json({ message: "Retailer not found" });
      res.status(401).json({ error: error.message });
      console.log(error);
    }
  },

  //login with Google
  async loginWithGoogle(req, res) {
      const { email } = req.body;
      try {
        const { data: retailer, error } = await supabase.from("retailers").select("*")
        .eq("email", email)
        .single();
  
        if (error) throw error;
        if(!retailer){
          return res.status(404).json({message: "Retailer not found"})
        }
       const token = jwt.sign({ id: retailer.id, email }, process.env.JWT_SECRET, { expiresIn: '1d' });
        res.status(200).json({ retailer, message: "Login Successful!", token });
        
      } catch (error) {
        if(error.code == 'PGRST116') return res.status(404).json({message: "Retailer not found"});
        console.log(error);
        res.status(401).json({ error: error.message });
      }
    },



  // Forgot Password (Send Reset Link)
  async forgotPassword(req, res) {
    const { email } = req.body;
    try {
      const { data: existingRetailer, error: retailerCheckError } = await supabase.from("retailers").select("*").eq("email", email).single();

      if (!existingRetailer) {
        return res.status(400).json({ message: "Retailer with this email does not exist" });
      }
      const token = jwt.sign({ id: existingRetailer.id, email }, process.env.JWT_SECRET, { expiresIn: '1d' });
      let template = HTMLTemplate.replace('{{link}}', token);

      const mailOptions = {
        from: process.env.EMAIL,
        to: email,
        subject: "OfferGali - Reset Your Password",
        html: template
      };

      transport.sendMail(mailOptions, (error, info) => {
        if (error) {
          console.log(error);
          res.status(500).send("Failed to send mail");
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

  // Reset Password
  async resetPassword(req, res) {
    const { newpassword } = req.body;
    let password = await hashPassword(newpassword);

    try {
      const { data, error } = await supabase
        .from('retailers')
        .update({ password })
        .eq('id', req.user.id);

      if (error) throw error;

      res.json({ message: "Password reset successfully" });
    } catch (error) {
      res.status(401).json({ error: error.message });
    }
  },

  // Get Retailer Profile
  async getProfile(req, res) {
    try {
      const { data, error } = await supabase
        .from('retailers')
        .select('*')
        .eq('id', req.user.id)
        .single();

      if (error) throw error;

      res.status(200).json(data);
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },

  // Update Retailer Profile
  async updateProfile(req, res) {
    try {
      const updatedData = req.body;
      const { data, error } = await supabase
        .from('retailers')
        .update({ ...updatedData })
        .eq('id', req.user.id).select();

      if (error) throw error;

      res.status(200).json({ message: "Profile updated successfully", retailer: data[0] });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },

  // Delete Retailer Profile
  async deleteProfile(req, res) {
    try {
      const { data, error } = await supabase
        .from('retailers')
        .delete()
        .eq('id', req.user.id);

      if (error) throw error;

      res.status(200).json({ message: "Account deleted successfully" });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },


  
 };
