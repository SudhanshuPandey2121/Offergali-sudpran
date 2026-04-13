# OfferGali ML Recommendation Service

Python microservice using LightFM for hybrid collaborative + content-based recommendations.

## Setup

1. **Install Python dependencies:**
   ```bash
   cd OfferGali-ml
   pip install -r requirements.txt
   ```

2. **Configure environment:**
   ```bash
   cp .env.example .env
   # Edit .env with your Supabase credentials
   ```

3. **Train the model:**
   ```bash
   python train_model.py
   ```
   This will:
   - Fetch user interactions, deals, and user preferences from Supabase
   - Train a LightFM hybrid model
   - Save the model to `./models/lightfm_model.pkl`

4. **Start the recommendation service:**
   ```bash
   python app.py
   ```
   Service runs on `http://localhost:5000`

## API Endpoints

### Health Check
```
GET /health
```
Returns service status and whether model is loaded.

### Get Recommendations
```
POST /recommend
Content-Type: application/json

{
  "user_id": 123,
  "num_recommendations": 20
}
```

Response:
```json
{
  "deal_ids": [1, 5, 12, ...],
  "scores": [0.95, 0.87, 0.82, ...],
  "user_id": "123"
}
```

### Batch Recommendations
```
POST /recommend_batch
Content-Type: application/json

{
  "user_ids": [123, 456, 789],
  "num_recommendations": 20
}
```

## Integration with Node.js Backend

The Node.js backend can call this service for ML-based recommendations. See `OfferGali-backend/controllers/dealController.js` for integration example.

## Model Retraining

Retrain the model periodically (e.g., daily) to incorporate new interactions:
```bash
python train_model.py
```

The Flask service will need to be restarted to load the new model, or implement hot-reloading.

## Features Used

**Item (Deal) Features:**
- Category
- Discount percentage (binned: high/medium/low/none)
- Retailer category
- Freshness (new/recent/old)

**User Features:**
- Preferences/interests from user profile

**Interactions:**
- Views (weight: 1)
- Clicks (weight: 2)
- Saves (weight: 3)

