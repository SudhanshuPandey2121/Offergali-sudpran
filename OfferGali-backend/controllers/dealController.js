import { supabase } from "../config/supabase.js";
import jwt from "jsonwebtoken";
import { notificationController } from "./notificationController.js";
import fetch from "node-fetch";

function getDistanceFromLatLonInKm(lat1, lon1, lat2, lon2) {
  const R = 6371; // Radius of the Earth in km
  const dLat = (lat2 - lat1) * (Math.PI / 180);
  const dLon = (lon2 - lon1) * (Math.PI / 180);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * (Math.PI / 180)) *
      Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c; // Distance in km
}

function normalizePreferences(preferences) {
  if (!preferences) return [];
  try {
    if (typeof preferences === "string") {
      const parsed = JSON.parse(preferences);
      if (Array.isArray(parsed)) return parsed.map((p) => String(p).toLowerCase());
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.categories)) {
        return parsed.categories.map((p) => String(p).toLowerCase());
      }
      if (parsed && typeof parsed === "object" && Array.isArray(parsed.interests)) {
        return parsed.interests.map((p) => String(p).toLowerCase());
      }
    }

    if (Array.isArray(preferences)) {
      return preferences.map((p) => String(p).toLowerCase());
    }

    if (typeof preferences === "object" && Array.isArray(preferences.categories)) {
      return preferences.categories.map((p) => String(p).toLowerCase());
    }
    if (typeof preferences === "object" && Array.isArray(preferences.interests)) {
      return preferences.interests.map((p) => String(p).toLowerCase());
    }
  } catch {
    // Fallback to empty preferences on parse error
    return [];
  }
  return [];
}

function clamp(value, min = 0, max = 1) {
  return Math.max(min, Math.min(max, value));
}

function normalizeCategory(category) {
  return String(category || "").trim().toLowerCase();
}

function parseDateSafe(value) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

export const dealController = {
  // Add New Deal
  async addRetailerDeal(req, res) {
    let {
      title,
      description,
      category,
      expiration_date,
      redemption_instructions,
      price,
      original_price,
      engagements,
      views,
    } = req.body;

    if (
      !title ||
      !description ||
      !category ||
      !expiration_date ||
      !redemption_instructions ||
      !price ||
      !original_price
    ) {
      return res.status(400).json({ error: "Please fill all fields" });
    }

    const fileBuffer = req.file ? req.file.buffer : null;
    if (!fileBuffer) {
      return res.status(400).json({ message: "No file uploaded" });
    }

    const extension = req.file.originalname.split(".").pop();
    const allowedExtensions = ["jpg", "jpeg", "png", "webp"];
    if (!allowedExtensions.includes(extension.toLowerCase())) {
      return res.status(400).json({ message: "Invalid file type" });
    }

    try {
      const { data: existingDeal, error: dealCheckError } = await supabase
        .from("deals")
        .select("*")
        .eq("title", title)
        .eq("retailer_id", req.user.id)

        .single();
      if (existingDeal) {
        return res
          .status(400)
          .json({ error: "Deal with this title already exists" });
      }
      let { data: newDeal, error } = await supabase
        .from("deals")
        .insert([
          {
            title,
            description,
            category,
            expiration_date,
            redemption_instructions,
            engagements,
            price,
            original_price,
            views,
            retailer_id: req.user.id,
          },
        ])
        .select();

      if (error) throw error;
      newDeal = newDeal[0];

      // Upload image to Supabase storage
      const filePath = `retailer${req.user.id}deals${
        newDeal.id
      }date${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("dealsimage")
        .upload(filePath, fileBuffer, {
          contentType: req.file.mimetype,
          cacheControl: 0,
          upsert: true,
        });

      if (uploadError) {
        console.error("Error uploading file:", uploadError);
        return res.status(500).json({ error: "Failed to upload file" });
      }

      const { data: publicUrlData, error: urlError } = supabase.storage
        .from("dealsimage")
        .getPublicUrl(filePath);

      if (urlError) {
        console.error("Error getting public URL:", urlError);
        return res.status(500).json({ error: "Failed to get public URL" });
      }

      const imageUrl = publicUrlData.publicUrl;

      await supabase
        .from("deals")
        .update({ image: imageUrl, image_path: filePath })
        .eq("id", newDeal.id);

      const token = jwt.sign(
        { id: newDeal.id, title },
        process.env.JWT_SECRET,
        { expiresIn: "1d" }
      );

      const { data: retailer, error: retailerError } = await supabase
        .from("retailers")
        .select("*")
        .eq("id", req.user.id)
        .single();

      if (retailerError || !retailer) {
        console.error("Error getting retailer data:", retailerError);
        return res.status(500).json({ error: "Failed to get public URL" });
      }

      const { latitude, longitude } = retailer;

      const { data: usersNearby } = await supabase
        .from("users")
        .select("id, push_token, latitude, longitude")
        .neq("push_token", null);

      usersNearby.forEach((user) => {
        console.log("Sending notification")
        const distance = getDistanceFromLatLonInKm(
          user.latitude,
          user.longitude,
          latitude,
          longitude
        );

        if (distance < 5) {
          // e.g., within 2km
          notificationController.sendPushNotification(
            user.push_token,
            "New Deal!",
            `Check out the latest deal near you: ${newDeal.title}`,
            { dealId: newDeal.id }
          );
          console.log("Sent")
        }
      });

      res
        .status(201)
        .json({ message: "Deal added successfully", deal: newDeal, token });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },

  // Get personalized recommended deals for the authenticated user
  // Optionally uses LightFM ML service if available, otherwise falls back to rule-based scoring
  async getRecommendedDeals(req, res) {
    try {
      if (!req.user?.id) {
        return res.status(401).json({ error: "Unauthorized" });
      }

      const userId = req.user.id;
      const useML = req.query.ml === "true" || req.query.ml === "1"; // Optional: ?ml=true to force ML
      const ML_SERVICE_URL = process.env.ML_SERVICE_URL || "http://localhost:5000";

      // Try ML service first if enabled
      if (useML) {
        try {
          const mlResponse = await fetch(`${ML_SERVICE_URL}/recommend`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              user_id: userId,
              num_recommendations: parseInt(req.query.limit, 10) || 20,
            }),
            signal: AbortSignal.timeout(3000), // 3 second timeout
          });

          if (mlResponse.ok) {
            const mlData = await mlResponse.json();
            const mlDealIds = mlData.deal_ids || [];

            if (mlDealIds.length > 0) {
              // Fetch full deal details for ML-recommended IDs
              const { data: mlDeals, error: mlDealsError } = await supabase
                .from("deals")
                .select("*")
                .in("id", mlDealIds);

              if (!mlDealsError && mlDeals && mlDeals.length > 0) {
                // Sort deals to match ML order
                const dealMap = new Map(mlDeals.map(d => [d.id, d]));
                const orderedDeals = mlDealIds
                  .map(id => dealMap.get(id))
                  .filter(Boolean);

                return res.status(200).json({
                  data: orderedDeals,
                  source: "ml",
                  scores: mlData.scores || [],
                });
              }
            }
          }
        } catch (mlError) {
          console.log(
            "ML service unavailable, falling back to rule-based:",
            mlError.message
          );
          // Fall through to rule-based system
        }
      }

      // 1) Load user profile (preferences + location)
      const { data: user, error: userError } = await supabase
        .from("users")
        .select("id, preferences, latitude, longitude")
        .eq("id", userId)
        .single();

      if (userError || !user) {
        return res.status(404).json({ error: "User not found" });
      }

      const preferredCategories = normalizePreferences(user.preferences);
      const preferredCategorySet = new Set(preferredCategories);
      const userLat = user.latitude;
      const userLng = user.longitude;

      // Optional override from query string (e.g. current GPS location)
      const { lat: queryLat, lng: queryLng } = req.query;
      const currentLat = queryLat ? parseFloat(queryLat) : userLat;
      const currentLng = queryLng ? parseFloat(queryLng) : userLng;

      // 2) Get active deals (not expired)
      const nowIso = new Date().toISOString();
      const { data: deals, error: dealsError } = await supabase
        .from("deals")
        .select("*")
        .or(`expiration_date.is.null,expiration_date.gt.${nowIso}`);

      if (dealsError) {
        console.error("Error fetching deals", dealsError);
        throw dealsError;
      }

      if (!deals || deals.length === 0) {
        return res.status(200).json({ data: [] });
      }

      // 3) Load retailers for distance calculation
      const retailerIds = Array.from(
        new Set(
          deals
            .map((d) => d.retailer_id)
            .filter((id) => id !== null && id !== undefined)
        )
      );

      const { data: retailers, error: retailersError } = await supabase
        .from("retailers")
        .select("id, latitude, longitude, category")
        .in("id", retailerIds);

      if (retailersError) {
        console.error("Error fetching retailers", retailersError);
        throw retailersError;
      }

      const retailerMap = new Map();
      (retailers || []).forEach((r) => {
        retailerMap.set(r.id, r);
      });

      // 4) Load analytics for popularity
      const dealIds = deals.map((d) => d.id);
      const { data: analyticsRows, error: analyticsError } = await supabase
        .from("analytics")
        .select("deal_id, views, clicks, engagements")
        .in("deal_id", dealIds);

      if (analyticsError) {
        console.error("Error fetching analytics", analyticsError);
        throw analyticsError;
      }

      const analyticsMap = new Map();
      (analyticsRows || []).forEach((row) => {
        analyticsMap.set(row.deal_id, row);
      });

      // 5) Learn dynamic category affinity from user behavior (incremental, no retraining)
      const { data: userInteractions, error: interactionsError } = await supabase
        .from("user_interactions")
        .select("interaction_type, deals!inner(category)")
        .eq("user_id", userId)
        .in("deal_id", dealIds);

      if (interactionsError) {
        console.error("Error fetching user interactions", interactionsError);
        throw interactionsError;
      }

      const interactionWeights = {
        view: 0.2,
        click: 0.6,
        save: 0.9,
        redemption: 1.4,
      };

      const categoryBehaviorScores = new Map();
      let totalBehaviorWeight = 0;

      (userInteractions || []).forEach((entry) => {
        const category = normalizeCategory(entry.deals?.category);
        if (!category) return;

        const behaviorWeight = interactionWeights[entry.interaction_type] || 0.1;
        totalBehaviorWeight += behaviorWeight;
        categoryBehaviorScores.set(
          category,
          (categoryBehaviorScores.get(category) || 0) + behaviorWeight
        );
      });

      const categoryClickFrequency = new Map();
      if (totalBehaviorWeight > 0) {
        for (const [category, weightedCount] of categoryBehaviorScores.entries()) {
          categoryClickFrequency.set(category, weightedCount / totalBehaviorWeight);
        }
      }

      // 6) Calculate global popularity normalization baseline
      const popularityScores = [];
      deals.forEach((deal) => {
        const stats = analyticsMap.get(deal.id) || {};
        const views = Number(stats.views || 0);
        const clicks = Number(stats.clicks || 0);
        const engagements = Number(stats.engagements || 0);
        popularityScores.push(views * 0.2 + clicks * 0.6 + engagements * 1.0);
      });
      const maxPopularity = Math.max(...popularityScores, 1);

      const now = new Date();

      // 7) Score each deal (hybrid content + behavior + exploration boost)
      const scoredDeals = deals.map((deal) => {
        const retailer = retailerMap.get(deal.retailer_id);
        const stats = analyticsMap.get(deal.id) || {};
        const category = normalizeCategory(deal.category);

        // Content: user selected preferences + category match
        const S_pref = preferredCategorySet.has(category) ? 1 : 0;

        // Content: distance
        let S_dist = 0;
        if (
          retailer &&
          retailer.latitude != null &&
          retailer.longitude != null &&
          currentLat != null &&
          currentLng != null
        ) {
          const distanceKm = getDistanceFromLatLonInKm(
            Number(currentLat),
            Number(currentLng),
            Number(retailer.latitude),
            Number(retailer.longitude)
          );

          if (distanceKm <= 1) S_dist = 1;
          else if (distanceKm <= 3) S_dist = 0.7;
          else if (distanceKm <= 5) S_dist = 0.4;
          else S_dist = 0.1;
        }

        // Behavioral: offer popularity
        const views = Number(stats.views || 0);
        const clicks = Number(stats.clicks || 0);
        const engagements = Number(stats.engagements || 0);
        const rawPop = views * 0.2 + clicks * 0.6 + engagements * 1.0;
        const S_pop = clamp(rawPop / maxPopularity);

        // Behavioral: user category click frequency
        const S_behavior = categoryClickFrequency.get(category) || 0;

        // Content: freshness
        let S_time = 0.5;
        if (deal.created_at) {
          const created = new Date(deal.created_at);
          const diffDays = (now.getTime() - created.getTime()) /
            (1000 * 60 * 60 * 24);

          if (diffDays <= 1) S_time = 1;
          else if (diffDays <= 3) S_time = 0.7;
          else if (diffDays <= 7) S_time = 0.4;
          else S_time = 0.2;
        }

        // Cold-start exploration boost for newly added deals.
        // Boost decays with age and accumulated engagement.
        const createdAt = parseDateSafe(deal.created_at);
        const ageHours = createdAt
          ? Math.max(0, (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60))
          : 999;
        const engagementLevel = views + clicks * 2 + engagements * 3;
        const isNewDeal = ageHours <= 72;
        const timeDecay = Math.exp(-ageHours / 24);
        const engagementDecay = Math.exp(-engagementLevel / 12);
        const S_explore = isNewDeal ? 0.6 * timeDecay * engagementDecay : 0;

        const score =
          1.2 * S_pref +
          1.0 * S_dist +
          0.8 * S_time +
          1.0 * S_behavior +
          0.8 * S_pop +
          S_explore;

        return {
          ...deal,
          score,
          model_features: {
            preference: S_pref,
            distance: S_dist,
            freshness: S_time,
            behavior: S_behavior,
            popularity: S_pop,
            exploration_boost: S_explore,
          },
        };
      });

      scoredDeals.sort((a, b) => b.score - a.score);

      // Return top N
      const limit = parseInt(req.query.limit, 10) || 20;
      const topDeals = scoredDeals.slice(0, limit);

      res.status(200).json({
        data: topDeals,
        source: "hybrid_incremental",
      });
    } catch (error) {
      console.error("Error getting recommended deals", error);
      res.status(400).json({ error: error.message });
    }
  },

  async editRetailerDeal(req, res) {
    const { deal_id } = req.params;
    const {
      title,
      description,
      category,
      expiration_date,
      redemption_instructions,
      engagements,
      price,
      original_price,
      views,
    } = req.body;

    if (!deal_id) {
      return res.status(400).json({ error: "Deal ID is required" });
    }

    try {
      // Check if the deal exists
      const { data: existingDeal, error: fetchError } = await supabase
        .from("deals")
        .select("*")
        .eq("id", deal_id)
        .single();

      if (fetchError || !existingDeal) {
        return res.status(404).json({ error: "Deal not found" });
      }

      // Ensure the retailer is the owner of the deal
      if (existingDeal.retailer_id !== req.user.id) {
        return res
          .status(403)
          .json({ error: "Unauthorized to edit this deal" });
      }

      // Update the deal
      const { data, error } = await supabase
        .from("deals")
        .update({
          title,
          description,
          category,
          expiration_date,
          redemption_instructions,
          engagements,
          views,
        })
        .eq("id", deal_id)
        .select();

      let editedDeal = data[0];
      const fileBuffer = req.file ? req.file.buffer : null;

      if (!fileBuffer) {
        return res.status(400).json({ message: "No file uploaded" });
      }

      const extension = req.file.originalname.split(".").pop();
      const allowedExtensions = ["jpg", "jpeg", "png", "webp"];
      if (!allowedExtensions.includes(extension.toLowerCase())) {
        return res.status(400).json({ message: "Invalid file type" });
      }

      const filePath = `retailer${req.user.id}deals${
        editedDeal.id
      }date${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("dealsimage")
        .upload(filePath, fileBuffer, {
          contentType: req.file.mimetype,
          cacheControl: 0,
          upsert: true,
        });

      if (uploadError) {
        console.error("Error uploading file:", uploadError);
        return res.status(500).json({ error: "Failed to upload file" });
      }

      const { data: publicUrlData, error: urlError } = supabase.storage
        .from("dealsimage")
        .getPublicUrl(filePath);

      if (urlError) {
        console.error("Error getting public URL:", urlError);
        return res.status(500).json({ error: "Failed to get public URL" });
      }

      const imageUrl = publicUrlData.publicUrl;

      if (editedDeal && editedDeal.image_path) {
        await supabase.storage
          .from("dealsimage")
          .remove([editedDeal.image_path]);
      }

      await supabase
        .from("deals")
        .update({ image: imageUrl, image_path: filePath })
        .eq("id", deal_id);

      if (error) throw error;
      res
        .status(200)
        .json({ message: "Deal updated successfully", deal: data[0] });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
  // Get All Deals by Retailer
  async getAllSelDeals(req, res) {
    try {
      const { data, error } = await supabase
        .from("deals")
        .select("*")
        .eq("retailer_id", req.user.id);

      if (error) throw error;

      res
        .status(200)
        .json({ message: "Deals fetched successfully", deals: data });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },


  // Get Analytics Data
  async getAnalyticsData(req, res) {
    try {
      const { data, error } = await supabase
        .from("analytics")
        .select("*")
        .eq("deal_id", req.user.id);

      if (error) throw error;

      res.status(200).json({
        message: "Analytics data retrieved successfully",
        analytics: data,
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },

  // Get deals By Id
  async getDealsByID(req, res) {
    const { id } = req.params;
    if (!id) {
      return res.status(400).json({ error: "Deal ID is required" });
    }

    try {
      const { data, error } = await supabase
        .from("deals")
        .select("*")
        .eq("id", id)
        .single();

      if (error) {
        console.log(error);
        return res
          .status(404)
          .json({ success: false, error: "Deal not found" });
      }
      if (!data) {
        return res
          .status(404)
          .json({ success: false, error: "Deal not found" });
      }
      res
        .status(200)
        .json({
          success: true,
          message: "Deal fetched successfully",
          deal: data,
        });
    } catch (error) {
      console.error("Error fetching deal:", error);
      return res
        .status(500)
        .json({ success: false, error: "Internal server error" });
    }
  },

  // TODO: use postgis function of postgres to fetch nearby deals
  // TODO: add expiration date to the deals
  async getLocationData(req, res) {
    try {
      const { latitude, longitude } = req.query;
      const userLat = parseFloat(latitude);
      const userLon = parseFloat(longitude);

      console.log("=== DEBUG: getLocationData ===");
      console.log("User coordinates:", { userLat, userLon });

      // First, let's check if we have any retailers at all
      const { data: allRetailers, error: allRetailersError } = await supabase
        .from("retailers")
        .select("*");

      if (allRetailersError) {
        console.log("Error fetching all retailers:", allRetailersError);
        return res.status(400).json({ error: "Error fetching retailers" });
      }

      console.log("Total retailers in database:", allRetailers?.length || 0);

      // Now check for nearby retailers with a wider range first
      const { data: retailers, error: retailersError } = await supabase
        .from("retailers")
        .select(`*`)
        .gte("latitude", parseFloat(latitude) - 0.1) // Increased range for testing
        .lte("latitude", parseFloat(latitude) + 0.1)
        .gte("longitude", parseFloat(longitude) - 0.1)
        .lte("longitude", parseFloat(longitude) + 0.1);

      if (retailersError) {
        console.log("Error fetching nearby retailers:", retailersError);
        return res.status(400).json({ error: "Error fetching retailers" });
      }

      console.log("Retailers found nearby:", retailers?.length || 0);
      if (retailers && retailers.length > 0) {
        console.log("First few retailers:", retailers.slice(0, 3));
      }

      // Fallback: if no nearby retailers are found, return all deals.
      if (!retailers || retailers.length === 0) {
        console.log("No nearby retailers found, returning all available deals.");
        const { data: allDeals, error: allDealsError } = await supabase
          .from("deals")
          .select("*");

        if (allDealsError) {
          console.log("Error fetching all deals:", allDealsError);
          return res.status(400).json({ error: "Error fetching deals" });
        }

        console.log("Total deals in database:", allDeals?.length || 0);
        return res.status(200).json({
          message: "Location data retrieved successfully",
          deals: allDeals || [],
        });
      }

      const { data: deals, error: dealsError } = await supabase
        .from("deals")
        .select("*, retailer:retailers(*)")
        .in(
          "retailer_id",
          retailers.map((retailer) => retailer.id)
        );
      // .gte('expiration_date', new Date().toISOString());

      if (dealsError) {
        console.log("Error fetching deals:", dealsError);
        return res.status(400).json({ error: "Error fetching deals" });
      }

      console.log("Deals found:", deals?.length || 0);

      const userId = req.user.id;
      const { data: user, error: userError } = await supabase
        .from("users")
        .select("*")
        .eq("id", userId)
        .single();
      if (userError) {
        console.log(userError);
        return res.status(400).json({ error: "Error fetching user" });
      }
      console.log(deals);

      const dealsWithDistance = deals.map((deal) => {
        const retailer = deal.retailer;
        let distance = null;
        if (retailer && retailer.latitude && retailer.longitude) {
          distance = getDistanceFromLatLonInKm(
            userLat,
            userLon,
            parseFloat(retailer.latitude),
            parseFloat(retailer.longitude)
          );
        }
        let retailer_name = retailer
          ? retailer.business_name
          : "Unknown Retailer";
        delete deal.retailer;
        return { ...deal, distance, retailer_name: retailer_name };
      });

      const interests = user.preferences.interests;

      const priorityDeals = deals.filter((deal) =>
        interests.some((interest) => deal.category.includes(interest))
      );

      const generalDeals = deals.filter((deal) =>
        deal.category.includes("General")
      );

      const remainingDeals = deals.filter(
        (deal) => !priorityDeals.includes(deal) && !generalDeals.includes(deal)
      );

      const sortedDeals = [
        ...priorityDeals,
        ...generalDeals,
        ...remainingDeals,
      ];
      res.status(200).json({
        message: "Location data retrieved successfully",
        deals: sortedDeals,
      });
    } catch (error) {
      console.log(error)
      res.status(400).json({ error: "Some error occured" });
    }
  },

  // Simple test endpoint to check if deals are accessible
  async getAllDeals(req, res) {
    try {
      const { data: deals, error } = await supabase
        .from("deals")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.log("Error fetching all deals:", error);
        return res.status(400).json({ error: "Error fetching deals" });
      }

      res.status(200).json({
        message: "All deals fetched successfully",
        count: deals?.length || 0,
        deals: deals || []
      });
    } catch (error) {
      console.log("Error in getAllDeals:", error);
      res.status(400).json({ error: "Some error occurred" });
    }
  },
};
