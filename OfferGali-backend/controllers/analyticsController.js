import { supabase } from '../config/supabase.js';

export const analyticsController = {
  // Record a user interaction (view, click, save)
  async recordInteraction(req, res) {
    const { user_id, deal_id, interaction_type } = req.body;
  
    const authenticatedUserId = req.user?.id;
    const effectiveUserId = authenticatedUserId || user_id;

    if (!effectiveUserId || !deal_id || !interaction_type) {
      return res.status(400).json({ error: "User ID, Deal ID, and interaction type are required" });
    }

    if (!["view", "click", "save", "redemption"].includes(interaction_type)) {
      return res.status(400).json({
        error: "Interaction type must be 'view', 'click', 'save', or 'redemption'",
      });
    }
  
    try {
      // Insert into user_interactions table
      const { error: interactionError } = await supabase
        .from('user_interactions')
        .insert({
          user_id: effectiveUserId,
          deal_id,
          interaction_type
        });
      
      if (interactionError) throw interactionError;
      
      // Update aggregated analytics in the analytics table
      const { data: existingRecord, error: fetchError } = await supabase
        .from('analytics')
        .select('*')
        .eq('deal_id', deal_id)
        .single();
      
      if (fetchError && fetchError.code !== 'PGRST116') throw fetchError;
      
      if (existingRecord) {
        // Update existing analytics record
        const updateData = {};
        
        if (interaction_type === 'view') updateData.views = existingRecord.views + 1;
        if (interaction_type === 'click') updateData.clicks = existingRecord.clicks + 1;
        if (interaction_type === "save" || interaction_type === "redemption") {
          updateData.engagements = (existingRecord.engagements || 0) + 1;
        }
        
        const { error: updateError } = await supabase
          .from('analytics')
          .update(updateData)
          .eq('deal_id', deal_id);
          
        if (updateError) throw updateError;
      } else {
        // Create new analytics record
        const newRecord = {
          deal_id,
          views: interaction_type === 'view' ? 1 : 0,
          clicks: interaction_type === 'click' ? 1 : 0,
          engagements:
            interaction_type === "save" || interaction_type === "redemption" ? 1 : 0
        };
        
        const { error: insertError } = await supabase
          .from('analytics')
          .insert(newRecord);
          
        if (insertError) throw insertError;
      }
      
      res.status(200).json({ message: "Interaction recorded successfully" });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },

  // Get analytics for a specific deal
  
// Get analytics for a specific deal
async getDealAnalytics(req, res) {
  try {
    const dealId = req.params.deal_id;
    
    // Direct query without using listAllTables
    const { data, error } = await supabase
      .from('interactions') // Make sure this table exists
      .select('interaction_type')
      .eq('deal_id', dealId);
    
    if (error) throw error;
    
    // Group and count results manually
    const counts = data.reduce((acc, item) => {
      const type = item.interaction_type;
      acc[type] = (acc[type] || 0) + 1;
      return acc;
    }, {});
    
    // Format result for response
    const result = Object.entries(counts).map(([type, count]) => ({
      interaction_type: type,
      count
    }));
    
    res.status(200).json(result);
  } catch (error) {
    console.error('Error getting deal analytics:', error);
    res.status(500).json({ error: error.message });
  }
},
  
  
  
  
  // Get analytics for all deals by a retailer
  async getRetailerAnalytics(req, res) {
    try {
      // First check for retailer authorization
      if (!req.user || !req.user.id) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      
      // Get all deals by the retailer
      const { data: deals, error: dealsError } = await supabase
        .from('deals')
        .select('id, title')
        .eq('retailer_id', req.user.id);
      
      if (dealsError) throw dealsError;
      
      if (!deals || deals.length === 0) {
        return res.status(200).json({ 
          message: "No deals found for this retailer", 
          analytics: [] 
        });
      }
      
      // Get analytics for all retailer's deals
      const dealIds = deals.map(deal => deal.id);
      
      const { data: analyticsData, error: analyticsError } = await supabase
        .from('analytics')
        .select('*')
        .in('deal_id', dealIds);
      
      if (analyticsError) throw analyticsError;
      
      // Merge deal info with analytics
      const enrichedAnalytics = deals.map(deal => {
        const dealAnalytics = analyticsData.find(a => a.deal_id === deal.id) || {
          views: 0,
          clicks: 0,
          engagements: 0
        };
        
        return {
          deal_id: deal.id,
          title: deal.title,
          views: dealAnalytics.views || 0,
          clicks: dealAnalytics.clicks || 0,
          engagements: dealAnalytics.engagements || 0
        };
      });
      
      res.status(200).json({ 
        message: "Retailer analytics retrieved successfully", 
        analytics: enrichedAnalytics 
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
  
  // Get user-specific analytics
  

async getUserAnalytics(req, res) {
  try {
    if (!req.user?.id) return res.status(401).json({ error: 'Unauthorized' });

    const userId = req.user.id;

    // 1) fetch grouped counts from the view
    const { data: interactionCounts, error: cntErr } = await supabase
      .from('user_interaction_counts')
      .select('interaction_type,count')
      .eq('user_id', userId);
    if (cntErr) throw cntErr;

    // 2) fetch category-wise raw interactions
    const { data: categoryInteractions, error: catErr } = await supabase
      .from('user_interactions')
      .select(`
        interaction_type,
        deals!inner(category)
      `)
      .eq('user_id', userId);
    if (catErr) throw catErr;

    // aggregate in JS
    const categoryAnalytics = {};
    categoryInteractions.forEach(item => {
      const c = item.deals.category;
      categoryAnalytics[c] ??= { total: 0, views: 0, clicks: 0, saves: 0 };
      categoryAnalytics[c].total++;
      categoryAnalytics[c][item.interaction_type + 's']++;
    });

    // 3) recent activity
    const { data: recentActivity, error: recErr } = await supabase
      .from('user_interactions')
      .select(`created_at, interaction_type, deals!inner(id,title,category)`)
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(10);
    if (recErr) throw recErr;

    res.json({ interactionCounts, categoryAnalytics, recentActivity });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
},

  
  // Get trending deals based on analytics
  async getTrendingDeals(req, res) {
    try {
      // Get deals sorted by most interactions in the last 7 days
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      
      const { data: trendingDeals, error: trendingError } = await supabase
        .from('analytics')
        .select(`
          deal_id,
          views,
          clicks,
          engagements,
          deals!inner(
            id,
            title,
            description,
            image,
            price,
            original_price,
            category,
            expiration_date,
            retailer_id
          )
        `)
        .gt('updated_at', sevenDaysAgo.toISOString())
        .order('views', { ascending: false })
        .limit(10);
      
      if (trendingError) throw trendingError;
      
      res.status(200).json({
        message: "Trending deals retrieved successfully",
        trendingDeals: trendingDeals || []
      });
    } catch (error) {
      res.status(400).json({ error: error.message });
    }
  },
  
  // Get summary of all analytics 
  async getAnalyticsSummary(req, res) {
    try {
      // First check for admin authorization (if needed)
      if (!req.user || !req.user.id) {
        return res.status(401).json({ error: "Unauthorized" });
      }
      
      // Get total counts
      const { data: totalCounts, error: countsError } = await supabase
        .from('analytics')
        .select('*')
        .limit(1)
        .single();
      
      if (countsError) throw countsError;
      
      // Call our stored procedure to get daily interactions
      const { data: dailyInteractions, error: dailyError } = await supabase
        .rpc('get_daily_analytics', { days_ago: 30 });
      
      if (dailyError) throw dailyError;
      
      // Process daily data
      const dailyData = {};
      dailyInteractions.forEach(item => {
        const date = new Date(item.date).toLocaleDateString();
        if (!dailyData[date]) {
          dailyData[date] = {
            views: 0,
            clicks: 0,
            saves: 0
          };
        }
        
        if (item.interaction_type === 'view') dailyData[date].views = parseInt(item.count);
        if (item.interaction_type === 'click') dailyData[date].clicks = parseInt(item.count);
        if (item.interaction_type === 'save') dailyData[date].saves = parseInt(item.count);
      });
      
      res.status(200).json({
        message: "Analytics summary retrieved successfully",
        summary: {
          totals: totalCounts || { views: 0, clicks: 0, engagements: 0 },
          dailyData
        }
      });
    } catch (error) {
      console.error("Analytics error:", error);
      res.status(400).json({ error: error.message });
    }
  }
};
