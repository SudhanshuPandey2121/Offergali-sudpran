/**
 * Helper module for calling Python ML recommendation service
 * Can be used from Node.js backend
 */

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:5000';

/**
 * Get ML-based recommendations for a user
 * @param {number} userId - User ID
 * @param {number} numRecommendations - Number of recommendations to return
 * @returns {Promise<{deal_ids: number[], scores: number[]}>}
 */
async function getMLRecommendations(userId, numRecommendations = 20) {
  try {
    const response = await fetch(`${ML_SERVICE_URL}/recommend`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        user_id: userId,
        num_recommendations: numRecommendations,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || `ML service returned ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    console.error('Error calling ML service:', error.message);
    throw error;
  }
}

/**
 * Check if ML service is available
 * @returns {Promise<boolean>}
 */
async function checkMLServiceHealth() {
  try {
    const response = await fetch(`${ML_SERVICE_URL}/health`, {
      method: 'GET',
      timeout: 2000,
    });
    return response.ok;
  } catch (error) {
    return false;
  }
}

module.exports = {
  getMLRecommendations,
  checkMLServiceHealth,
};

