# LightFM ML Service Setup Guide

## Quick Start

### 1. Install Python Dependencies

```bash
cd OfferGali-ml
pip install -r requirements.txt
```

**Note:** If you get errors, you may need Python 3.8+ and pip. On Windows:
```bash
python --version  # Should be 3.8+
pip install -r requirements.txt
```

### 2. Configure Environment

Create `.env` file in `OfferGali-ml/` directory:

```bash
# Copy from backend .env or create new
VITE_SUPABASE_URL=https://joftusaizyfyilcippjn.supabase.co
VITE_SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here

# ML Service Configuration
ML_SERVICE_PORT=5000
MODEL_PATH=./models/lightfm_model.pkl
```

### 3. Train the Model

```bash
python train_model.py
```

This will:
- Connect to Supabase
- Fetch user interactions, deals, and preferences
- Train a LightFM hybrid recommendation model
- Save model to `./models/lightfm_model.pkl`

**First run may take a few minutes.** Subsequent runs are faster.

### 4. Start the ML Service

```bash
python app.py
```

Service runs on `http://localhost:5000`

### 5. Update Backend .env (Optional)

Add to `OfferGali-backend/.env`:

```bash
ML_SERVICE_URL=http://localhost:5000
```

## Usage

### In Node.js Backend

The recommendation endpoint automatically tries ML service if available:

```bash
# Use ML recommendations (if service is running)
GET /api/deals/recommended?ml=true

# Use rule-based recommendations (default)
GET /api/deals/recommended
```

### Direct API Calls

```bash
# Health check
curl http://localhost:5000/health

# Get recommendations
curl -X POST http://localhost:5000/recommend \
  -H "Content-Type: application/json" \
  -d '{"user_id": 123, "num_recommendations": 20}'
```

## Model Retraining

Retrain periodically (daily/weekly) to incorporate new user interactions:

```bash
python train_model.py
# Restart app.py to load new model
```

## Troubleshooting

### "Model not found"
- Run `train_model.py` first to create the model

### "ML service unavailable"
- Check if `app.py` is running on port 5000
- Check firewall settings
- Verify `ML_SERVICE_URL` in backend `.env`

### "Very few interactions"
- Model needs at least 10+ interactions to be useful
- Use rule-based system until you have more data
- The system automatically falls back if ML fails

### Import errors
- Make sure all dependencies are installed: `pip install -r requirements.txt`
- Check Python version: `python --version` (needs 3.8+)

## Architecture

```
┌─────────────┐
│   Frontend  │
└──────┬──────┘
       │
       ▼
┌─────────────────┐
│  Node.js Backend │
│  (Express API)   │
└──────┬───────────┘
       │
       ├──────────────┐
       │              │
       ▼              ▼
┌──────────┐   ┌──────────────┐
│ Rule-based│   │ Python ML    │
│ Scoring   │   │ Service      │
│ (Fallback)│   │ (LightFM)    │
└──────────┘   └──────────────┘
                      │
                      ▼
                ┌──────────┐
                │ Supabase │
                │ Database │
                └──────────┘
```

## Features Used by LightFM

**Item Features:**
- Deal category
- Discount percentage (binned)
- Retailer category  
- Deal freshness

**User Features:**
- User preferences/interests

**Interactions:**
- Views (weight: 1)
- Clicks (weight: 2)
- Saves (weight: 3)

