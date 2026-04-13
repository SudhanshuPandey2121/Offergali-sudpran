import { supabase } from "../config/supabase.js";
import fetch from "node-fetch";

export const notificationController = {
  async getUserNotifications(req, res) {
    try {
      // Update the select query to match the actual structure of the deals table
      let { data: notif, error } = await supabase
        .from("notifications")
        .select(
          `
        *,
        deals (
          id,
          title,
          description,
          image,
          category,
          expiration_date,
          redemption_instructions,
          retailer_id,
          engagements,
          price,
          original_price,
          views
        )
      `
        )
        .eq("user_id", req.user.id)
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Error fetching notifications:", error);
        return res.status(500).json({
          success: false,
          error: error.message,
          message: "Failed to fetch notifications",
        });
      }

      const {data: readStatus, error: readError} = await supabase
        .from("notification_read")
        .select("notification_id, read")
        .eq("user_id", req.user.id);  

      if (readError) {
        console.error("Error fetching notification read status:", error);
        return res.status(500).json({
          success: false,
          error: error.message,
          message: "Failed to fetch notification read status",
        });
      }

      const readMap ={}
      readStatus.forEach((item) => {
        readMap[item.notification_id] = item.read;
      });

      notif = notif.map((notification) => {
        return {
          ...notification,
          read: readMap[notification.id] || false, // Default to false if not found
        };
      });
      console.log("Fetched notifications:", notif);


      // Now you get notifications WITH related deal data
      res.json({
        success: true,
        data: { notifications: notif || [] },
        message: "Notifications fetched successfully",
      });
    } catch (error) {
      console.error("Error in getUserNotifications:", error);
      res.status(500).json({
        success: false,
        error: error.message,
        message: "Failed to fetch notifications",
      });
    }
  },
  async markAsRead(req, res) {
    try {
      console.log(
        "Marking notification as read:",
        req.params.id,
        "for user:",
        req.user.id
      );

      const { data, error } = await supabase
        .from("notification_read")
        .update({ read: true, read_at: new Date().toISOString() })
        .eq("notification_id", req.params.id)
        .eq("user_id", req.user.id)
        .select()
        .single();

      if (error) {
        console.error("Supabase error:", error);
        throw error;
      }

      console.log("Notification marked as read:", data);

      res.json({
        success: true,
        data: data,
        message: "Notification marked as read successfully",
      });
    } catch (error) {
      console.error("Error marking notification as read:", error);
      res.status(500).json({
        success: false,
        error: error.message,
        message: "Failed to mark notification as read",
      });
    }
  },

  async getNearbyDealsForUser(req, res) {
    try {
      const { latitude, longitude } = req.query;
      const userId = req.user.id;

      console.log("=== getNearbyDealsForUser Debug ===");
      console.log("User coordinates:", { latitude, longitude });
      console.log("User ID:", userId);

      // Fetch user interests
      const { data: user, error: userError } = await supabase
        .from("users")
        .select("*")
        .eq("id", userId)
        .single();
      if (userError) {
        console.error("User error:", userError);
        return res.status(400).json({ error: "Error fetching user" });
      }

      const interests = user.preferences?.interests || [];
      console.log("User interests:", interests);

      // Use a larger range for Mumbai (±0.1 degrees ≈ 11km)
      const range = 0.1;
      const { data: retailers, error: retailersError } = await supabase
        .from("retailers")
        .select("*")
        .gte("latitude", parseFloat(latitude) - range)
        .lte("latitude", parseFloat(latitude) + range)
        .gte("longitude", parseFloat(longitude) - range)
        .lte("longitude", parseFloat(longitude) + range);

      if (retailersError) {
        console.error("Retailers error:", retailersError);
        return res.status(400).json({ error: "Error fetching retailers" });
      }

      console.log(`Found ${retailers?.length || 0} retailers within ${range} degrees`);

      if (!retailers || retailers.length === 0) {
        return res.status(200).json({ 
          deals: [],
          debug: {
            message: "No retailers found",
            coordinates: { latitude, longitude },
            range: range
          }
        });
      }

      // Fetch active deals from those retailers, sorted by recency
      const now = new Date().toISOString();
      const { data: deals, error: dealsError } = await supabase
        .from("deals")
        .select("*")
        .in(
          "retailer_id",
          retailers.map((r) => r.id)
        )
        .gte("expiration_date", now) // Only get deals that haven't expired
        .order("created_at", { ascending: false });

      if (dealsError) {
        console.error("Deals error:", dealsError);
        return res.status(400).json({ error: "Error fetching deals" });
      }

      console.log(`Found ${deals?.length || 0} active deals`);

      if (!deals || deals.length === 0) {
        return res.status(200).json({ 
          deals: [],
          debug: {
            message: "No active deals found",
            retailersCount: retailers.length,
            currentDate: now
          }
        });
      }

      // Prioritize deals by user interests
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

      res
        .status(200)
        .json({ message: "Nearby deals fetched for user", deals: sortedDeals });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },
  async notifyNearbyDealsOnLocationEntry(req, res) {
    try {
      const { latitude, longitude, location_name } = req.body; // location_name: e.g., 'Andheri'
      const userId = req.user.id;

      console.log(
        "Processing notification request for location:",
        location_name
      );
      console.log("User ID:", userId);
      console.log("Coordinates:", { latitude, longitude });

      // First, let's check all retailers to see if we have any in Mumbai
      const { data: allRetailers, error: allRetailersError } = await supabase
        .from("retailers")
        .select("*");

      if (allRetailersError) {
        console.error("Error fetching all retailers:", allRetailersError);
        return res.status(400).json({ error: "Error fetching retailers" });
      }

      console.log("Total retailers in database:", allRetailers?.length || 0);

      // Use a larger range for Mumbai (±0.1 degrees ≈ 11km)
      const range = 0.1; // Increased from 0.045 to 0.1 for Mumbai area
      const { data: retailers, error: retailersError } = await supabase
        .from("retailers")
        .select("*")
        .gte("latitude", parseFloat(latitude) - range)
        .lte("latitude", parseFloat(latitude) + range)
        .gte("longitude", parseFloat(longitude) - range)
        .lte("longitude", parseFloat(longitude) + range);

      if (retailersError) {
        console.error("Retailer error:", retailersError);
        return res.status(400).json({ error: "Error fetching retailers" });
      }

      console.log(`Found ${retailers?.length || 0} retailers within ${range} degrees of ${location_name}`);

      if (!retailers || retailers.length === 0) {
        console.log("No retailers found near", location_name);
        console.log("Search range:", {
          lat_min: parseFloat(latitude) - range,
          lat_max: parseFloat(latitude) + range,
          lon_min: parseFloat(longitude) - range,
          lon_max: parseFloat(longitude) + range
        });
        
        // Let's also check if we have retailers in a much larger area (for debugging)
        const { data: widerRetailers, error: widerError } = await supabase
          .from("retailers")
          .select("*")
          .gte("latitude", parseFloat(latitude) - 0.5)
          .lte("latitude", parseFloat(latitude) + 0.5)
          .gte("longitude", parseFloat(longitude) - 0.5)
          .lte("longitude", parseFloat(longitude) + 0.5);

        return res.status(200).json({ 
          message: `No retailers found near ${location_name}`,
          debug: {
            totalRetailers: allRetailers?.length || 0,
            retailersInWiderArea: widerRetailers?.length || 0,
            searchCoordinates: { latitude, longitude },
            searchRange: range
          }
        });
      }

      console.log(`Found ${retailers.length} retailers near ${location_name}`);

      // Fetch deals from those retailers - include only active deals
      const now = new Date().toISOString();
      const { data: deals, error: dealsError } = await supabase
        .from("deals")
        .select("*")
        .in(
          "retailer_id",
          retailers.map((r) => r.id)
        )
        .gte("expiration_date", now) // Only get deals that haven't expired
        .order("created_at", { ascending: false });

      if (dealsError) {
        console.error("Deals error:", dealsError);
        return res.status(400).json({ error: "Error fetching deals" });
      }

      console.log(`Found ${deals?.length || 0} active deals near ${location_name}`);

      if (!deals || deals.length === 0) {
        console.log(`No active deals found near ${location_name}`);
        
        // Check if there are any deals at all from these retailers (including expired ones)
        const { data: allDeals, error: allDealsError } = await supabase
          .from("deals")
          .select("*")
          .in(
            "retailer_id",
            retailers.map((r) => r.id)
          );

        return res.status(200).json({ 
          message: `No active deals found near ${location_name}`,
          debug: {
            retailersFound: retailers.length,
            totalDealsFromRetailers: allDeals?.length || 0,
            activeDealsFromRetailers: deals?.length || 0,
            currentDate: now
          }
        });
      }
      console.log(`Found ${deals.length} deals near ${location_name}`);

      // Now we know the notifications table requires a 'message' field
      // Create notifications for each deal with the required fields
      const notifications = deals.map((deal) => ({
        user_id: userId,
        deal_id: deal.id,
        message: `New deal available near ${location_name}: ${deal.title}`,
      }));

      console.log(`Creating ${notifications.length} notifications`);

      // Insert notifications in bulk
      const { data: notifData, error: notifError } = await supabase
        .from("notifications")
        .insert(notifications)
        .select();

      if (notifError) {
        console.error("Notification error:", notifError);
        return res.status(400).json({
          error: "Error creating notifications",
          details: notifError.message,
        });
      }

      if (notifData) {
        const readnotifData = notifData.map((notif) => ({
          user_id: userId,
          notification_id: notif.id,
        }));

        const {data: notifRead, error: notifReadError} = await supabase
          .from("notification_read")
          .insert(readnotifData).select();    
      }


      res.status(200).json({
        message: `${notifications.length} notifications created for deals near ${location_name}`,
        dealsCount: deals.length,
      });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  },

  async savePushToken(req, res) {
    try {
      const { push_token } = req.body;
      const userId = req.user.id;

      if (!push_token) {
        return res.status(400).json({ error: "Push token is required" });
      }

      // Check if the token already exists for the user
      const { data: existingToken, error: existingError } = await supabase
        .from("users")
        .select("*")
        .eq("id", userId)
        .eq("push_token", push_token);

      if (existingError) {
        console.error("Error checking existing token:", existingError);
        return res
          .status(500)
          .json({ error: "Failed to check existing token" });
      }

      if (existingToken && existingToken.length > 0) {
        return res.status(200).json({ message: "Push token already exists" });
      }

      // Insert the new push token
      const { data, error } = await supabase
        .from("users")
        .update({ push_token: push_token })
        .eq("id", userId)
        .select();

      if (error) {
        console.error("Error saving push token:", error);
        return res.status(500).json({ error: "Failed to save push token" });
      }
      console.log("saved");
      res.status(201).json({ message: "Push token saved successfully", data });
    } catch (error) {
      console.error("Error in savePushToken:", error);
      res.status(500).json({ error: error.message });
    }
  },

  async sendPushNotification(expoPushToken, title, body, data = {}) {
    try {
      const response = await fetch("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          to: expoPushToken,
          sound: "default",
          title,
          body,
          data,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        console.error("Expo push notification error:", result);
        throw new Error(result.error || "Failed to send push notification");
      }
      return result;
    } catch (error) {
      console.error("Error sending push notification:", error);
      throw error;
    }
  },
};
