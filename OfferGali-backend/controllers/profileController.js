import { supabase } from "../config/supabase.js";

export const profileController = {
  // Get Users profile
  async getProfile(req, res) {
    const table = req.query.table
    try {
      const { data, error } = await supabase
        .from(table)
        .select("*")
        .eq("id", req.user.id)
        .single();

      if (error) throw error;

      res.status(200).json(data);
    } catch (error) {
      console.log(error)
      res.status(400).json({ error: error.message });
    }
  },

  // Update user profile
  async updateProfile(req, res) {
    try {
      const nameKey = req.body.table === "users" ? "name" : "business_name";
      const updatedData = {
        [nameKey]: req.body.fullName,
        email: req.body.email,
      };
      const { data, error } = await supabase
        .from(req.body.table)
        .update({ ...updatedData })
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
  },

  // Update profile image
 async updateProfileImage(req, res) {
  try {
    const fileBuffer = req.file ? req.file.buffer : null;

    if (!fileBuffer) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    const extension = req.file.originalname.split(".").pop();
    const allowedExtensions = ["jpg", "jpeg", "png", "webp"];
    if (!allowedExtensions.includes(extension.toLowerCase())) {
      return res.status(400).json({ message: "Invalid file type" });
    }

    const { data: userData, error: userError } = await supabase
      .from(req.body.table)
      .select("image, image_path")
      .eq("id", req.user.id)
      .single();

    if (userError) {
      console.log(userError);
      return res.status(500).json({ error: "Failed to fetch user data" });
    }

    const filePath = `${req.user.id}profile${Date.now()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from("profileimages")
      .upload(filePath, fileBuffer, {
        contentType: req.file.mimetype,
        cacheControl: 0,
        upsert: true,
      });

    if (uploadError) {
      console.error("Error uploading file:", uploadError);
      return res.status(500).json({ error: "Failed to upload file" });
    }

    const { data: publicUrlData, error: urlError } =  supabase.storage
      .from("profileimages")
      .getPublicUrl(filePath);

    if (urlError) {
      console.error("Error getting public URL:", urlError);
      return res.status(500).json({ error: "Failed to get public URL" });
    }

    const imageUrl = publicUrlData.publicUrl;

    if (userData && userData.image_path) {
      await supabase.storage
        .from("profileimages")
        .remove([userData.image_path]);
    }

    await supabase
      .from(req.body.table)
      .update({ image: imageUrl, image_path: filePath })
      .eq("id", req.user.id);

    res
      .status(200)
      .json({ message: "File uploaded successfully", image: imageUrl });
  } catch (error) {
    console.log(error);
    res.status(400).json({ error: error.message });
  }
},

  // Delete user profile image:
  async deleteProfileImage(req, res) {
  try {
    const { data: userData, error: userError } = await supabase
      .from(req.query.table)
      .select("image_path")
      .eq("id", req.user.id)
      .single();

    if (userError || !userData || !userData.image_path) {
      return res.status(404).json({ message: "No profile image found" });
    }

    const { error: deleteError } = await supabase.storage
      .from("profileimages")
      .remove([userData.image_path]);

    if (deleteError) {
      console.error("Error deleting file:", deleteError);
      return res.status(500).json({ error: "Failed to delete file from bucket" });
    }

    const { error: updateError } = await supabase
      .from(req.query.table)
      .update({ image: null, image_path: null })
      .eq("id", req.user.id);

    if (updateError) {
      return res.status(500).json({ error: "Failed to update user profile" });
    }

    res.status(200).json({ message: "Profile image deleted successfully" });
  } catch (error) {
    console.log(error);
    res.status(400).json({ error: error.message });
  }
},

  // Delete user profile
  async deleteProfile(req, res) {
    try {

      const { data: userData, error: userError } = await supabase
      .from(req.query.table)
      .select("image_path")
      .eq("id", req.user.id)
      .single();

    if (userData || userData.image_path) {
      const { error: deleteError } = await supabase.storage
      .from("profileimages")
      .remove([userData.image_path]);

    if (deleteError) {
      console.error("Error deleting file:", deleteError);
      return res.status(500).json({ error: "Failed to delete file from bucket" });
    }
    }

    
      const { data, error } = await supabase
        .from(req.query.table)
        .delete()
        .eq("id", req.user.id);

      if (error) throw error;

      res.status(200).json({ message: "Account deleted successfully" });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },

  async addFeedback(req, res) {
    try {
      const feedback = req.body;
      feedback.user_id = req.user.id;
      const { data, error } = await supabase
        .from("feedback")
        .insert(feedback)
        .single();

      if (error) {
        throw error;
      }

      res.status(200).json(data);
    } catch (error) {
      console.log(error)
      res.status(400).json({ error: error.message });
    }
  },
};
