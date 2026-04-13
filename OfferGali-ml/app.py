"""
Flask API service for LightFM recommendations
Serves recommendations to the Node.js backend
"""
import os
import sys
from flask import Flask, request, jsonify
from flask_cors import CORS
import joblib
import numpy as np
from lightfm import LightFM
from dotenv import load_dotenv

load_dotenv()

app = Flask(__name__)
CORS(app)

# Global variables for model
model_data = None
model = None
dataset = None
user_ids = None
item_ids = None

def load_model():
    """Load the trained LightFM model"""
    global model_data, model, dataset, user_ids, item_ids
    
    model_path = os.getenv('MODEL_PATH', './models/lightfm_model.pkl')
    
    if not os.path.exists(model_path):
        print(f"⚠️  Model not found at {model_path}")
        print("   Run train_model.py first to train the model")
        return False
    
    try:
        print(f"Loading model from {model_path}...")
        model_data = joblib.load(model_path)
        model = model_data['model']
        dataset = model_data['dataset']
        user_ids = model_data['user_ids']
        item_ids = model_data['item_ids']
        
        print(f"✅ Model loaded successfully!")
        print(f"   Users: {len(user_ids)}, Items: {len(item_ids)}")
        print(f"   Trained at: {model_data.get('trained_at', 'unknown')}")
        return True
    except Exception as e:
        print(f"❌ Error loading model: {e}")
        return False

@app.route('/health', methods=['GET'])
def health():
    """Health check endpoint"""
    return jsonify({
        'status': 'healthy',
        'model_loaded': model is not None
    })

@app.route('/recommend', methods=['POST'])
def recommend():
    """Get recommendations for a user"""
    if model is None:
        return jsonify({
            'error': 'Model not loaded. Please train the model first.'
        }), 503
    
    try:
        data = request.json
        user_id = str(data.get('user_id'))
        num_recommendations = int(data.get('num_recommendations', 20))
        
        if not user_id:
            return jsonify({'error': 'user_id is required'}), 400
        
        # Check if user exists in training data
        if user_id not in user_ids:
            # Return empty recommendations for new users
            return jsonify({
                'deal_ids': [],
                'scores': [],
                'message': 'User not found in training data (cold start)'
            })
        
        # Get user index
        user_index = user_ids.index(user_id)
        
        # Get all item indices
        item_indices = np.arange(len(item_ids))
        
        # Predict scores for all items
        scores = model.predict(
            user_index,
            item_indices,
            num_threads=4
        )
        
        # Get top N recommendations
        top_indices = np.argsort(-scores)[:num_recommendations]
        top_scores = scores[top_indices]
        
        # Convert back to deal IDs
        recommended_deal_ids = [int(item_ids[idx]) for idx in top_indices]
        
        return jsonify({
            'deal_ids': recommended_deal_ids,
            'scores': top_scores.tolist(),
            'user_id': user_id
        })
    
    except Exception as e:
        print(f"Error in /recommend: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500

@app.route('/recommend_batch', methods=['POST'])
def recommend_batch():
    """Get recommendations for multiple users"""
    if model is None:
        return jsonify({
            'error': 'Model not loaded. Please train the model first.'
        }), 503
    
    try:
        data = request.json
        user_ids_list = [str(uid) for uid in data.get('user_ids', [])]
        num_recommendations = int(data.get('num_recommendations', 20))
        
        if not user_ids_list:
            return jsonify({'error': 'user_ids array is required'}), 400
        
        results = {}
        
        for user_id in user_ids_list:
            if user_id not in user_ids:
                results[user_id] = {'deal_ids': [], 'scores': []}
                continue
            
            user_index = user_ids.index(user_id)
            item_indices = np.arange(len(item_ids))
            scores = model.predict(user_index, item_indices, num_threads=4)
            top_indices = np.argsort(-scores)[:num_recommendations]
            top_scores = scores[top_indices]
            
            recommended_deal_ids = [int(item_ids[idx]) for idx in top_indices]
            results[user_id] = {
                'deal_ids': recommended_deal_ids,
                'scores': top_scores.tolist()
            }
        
        return jsonify({'results': results})
    
    except Exception as e:
        print(f"Error in /recommend_batch: {e}")
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    # Load model on startup
    if not load_model():
        print("\n⚠️  Starting server without model. Train the model first!")
    
    port = int(os.getenv('ML_SERVICE_PORT', 5000))
    print(f"\n🚀 Starting ML recommendation service on port {port}")
    print(f"   Health check: http://localhost:{port}/health")
    print(f"   Recommend endpoint: http://localhost:{port}/recommend")
    
    app.run(host='0.0.0.0', port=port, debug=True)

