"""
LightFM Model Training Script
Trains a hybrid recommendation model using user interactions and deal features
"""
import os
import sys
import json
import pickle
from datetime import datetime, timedelta
from pathlib import Path
import numpy as np
import pandas as pd
from lightfm import LightFM
from lightfm.data import Dataset
from lightfm.evaluation import precision_at_k, auc_score
from supabase import create_client, Client
from dotenv import load_dotenv
import joblib

load_dotenv()

# Supabase connection
supabase_url = os.getenv("VITE_SUPABASE_URL")
supabase_key = os.getenv("VITE_SUPABASE_SERVICE_ROLE_KEY")

if not supabase_url or not supabase_key:
    raise ValueError("Missing Supabase configuration in .env file")

supabase: Client = create_client(supabase_url, supabase_key)

def fetch_training_data():
    """Fetch user interactions, deals, and user preferences from Supabase"""
    print("Fetching training data from Supabase...")
    
    # 1. Fetch user interactions (implicit feedback)
    print("  - Fetching user interactions...")
    interactions_response = supabase.table('user_interactions').select('user_id, deal_id, interaction_type, created_at').execute()
    interactions = interactions_response.data if interactions_response.data else []
    print(f"    Found {len(interactions)} interactions")
    
    # 2. Fetch deals with features
    print("  - Fetching deals...")
    deals_response = supabase.table('deals').select('id, category, price, original_price, retailer_id, created_at').execute()
    deals = deals_response.data if deals_response.data else []
    print(f"    Found {len(deals)} deals")
    
    # 3. Fetch users with preferences
    print("  - Fetching users...")
    users_response = supabase.table('users').select('id, preferences').execute()
    users = users_response.data if users_response.data else []
    print(f"    Found {len(users)} users")
    
    # 4. Fetch retailers for additional features
    print("  - Fetching retailers...")
    retailers_response = supabase.table('retailers').select('id, category').execute()
    retailers = retailers_response.data if retailers_response.data else []
    retailer_map = {r['id']: r for r in retailers}
    print(f"    Found {len(retailers)} retailers")
    
    return interactions, deals, users, retailer_map

def prepare_interactions(interactions):
    """Convert interactions to weighted interactions matrix"""
    # Weight interactions: view=1, click=2, save=3
    weights = {'view': 1, 'click': 2, 'save': 3}
    
    interaction_dict = {}
    for interaction in interactions:
        user_id = str(interaction['user_id'])
        deal_id = str(interaction['deal_id'])
        interaction_type = interaction.get('interaction_type', 'view')
        weight = weights.get(interaction_type, 1)
        
        key = (user_id, deal_id)
        # Take maximum weight if multiple interactions exist
        if key not in interaction_dict or weight > interaction_dict[key]:
            interaction_dict[key] = weight
    
    return interaction_dict

def prepare_item_features(deals, retailer_map):
    """Prepare item (deal) features for LightFM"""
    item_features = {}
    
    for deal in deals:
        deal_id = str(deal['id'])
        features = []
        
        # Category feature
        category = deal.get('category', 'unknown')
        if category:
            features.append(f'category:{category.lower()}')
        
        # Discount percentage feature (binned)
        if deal.get('original_price') and deal.get('price'):
            discount = (deal['original_price'] - deal['price']) / deal['original_price']
            if discount >= 0.5:
                features.append('discount:high')
            elif discount >= 0.25:
                features.append('discount:medium')
            elif discount > 0:
                features.append('discount:low')
            else:
                features.append('discount:none')
        
        # Retailer category feature
        retailer_id = deal.get('retailer_id')
        if retailer_id and retailer_id in retailer_map:
            retailer_cat = retailer_map[retailer_id].get('category', 'unknown')
            if retailer_cat:
                features.append(f'retailer_category:{retailer_cat.lower()}')
        
        # Freshness feature
        created_at = deal.get('created_at')
        if created_at:
            try:
                created_date = datetime.fromisoformat(created_at.replace('Z', '+00:00'))
                days_old = (datetime.now(created_date.tzinfo) - created_date).days
                if days_old <= 1:
                    features.append('freshness:new')
                elif days_old <= 7:
                    features.append('freshness:recent')
                else:
                    features.append('freshness:old')
            except:
                pass
        
        item_features[deal_id] = features
    
    return item_features

def prepare_user_features(users):
    """Prepare user features from preferences"""
    user_features = {}
    
    for user in users:
        user_id = str(user['id'])
        features = []
        
        preferences = user.get('preferences')
        if preferences:
            try:
                if isinstance(preferences, str):
                    prefs = json.loads(preferences)
                else:
                    prefs = preferences
                
                # Extract interests/categories from preferences
                if isinstance(prefs, dict):
                    interests = prefs.get('interests', []) or prefs.get('categories', [])
                    if isinstance(interests, list):
                        for interest in interests:
                            if interest:
                                features.append(f'interest:{str(interest).lower()}')
                elif isinstance(prefs, list):
                    for pref in prefs:
                        if pref:
                            features.append(f'interest:{str(pref).lower()}')
            except Exception as e:
                print(f"    Warning: Could not parse preferences for user {user_id}: {e}")
        
        user_features[user_id] = features
    
    return user_features

def train_lightfm_model(interactions_dict, item_features, user_features):
    """Train LightFM hybrid model"""
    print("\nPreparing dataset...")
    
    # Create dataset
    dataset = Dataset()
    
    # Get all user and item IDs
    all_user_ids = set()
    all_item_ids = set()
    
    for (user_id, item_id), weight in interactions_dict.items():
        all_user_ids.add(user_id)
        all_item_ids.add(item_id)
    
    # Add items from features (in case some deals have no interactions)
    all_item_ids.update(item_features.keys())
    all_user_ids.update(user_features.keys())
    
    all_user_ids = sorted(list(all_user_ids))
    all_item_ids = sorted(list(all_item_ids))
    
    print(f"  Users: {len(all_user_ids)}, Items: {len(all_item_ids)}")
    
    # Fit dataset
    dataset.fit(
        users=all_user_ids,
        items=all_item_ids,
        item_features=set([f for features in item_features.values() for f in features]),
        user_features=set([f for features in user_features.values() for f in features])
    )
    
    # Build interaction matrix
    print("Building interaction matrix...")
    interactions_list = [
        (user_id, item_id, weight)
        for (user_id, item_id), weight in interactions_dict.items()
    ]
    
    (interactions, weights) = dataset.build_interactions(interactions_list)
    print(f"  Interactions: {interactions.shape}")
    
    # Build item features
    print("Building item features matrix...")
    item_features_list = [
        (item_id, features)
        for item_id, features in item_features.items()
        if item_id in all_item_ids
    ]
    item_features_matrix = dataset.build_item_features(item_features_list)
    print(f"  Item features: {item_features_matrix.shape}")
    
    # Build user features
    print("Building user features matrix...")
    user_features_list = [
        (user_id, features)
        for user_id, features in user_features.items()
        if user_id in all_user_ids
    ]
    user_features_matrix = dataset.build_user_features(user_features_list)
    print(f"  User features: {user_features_matrix.shape}")
    
    # Train model
    print("\nTraining LightFM model...")
    model = LightFM(
        loss='warp',  # Weighted Approximate-Rank Pairwise loss
        learning_rate=0.05,
        no_components=30,
        item_alpha=1e-6,
        user_alpha=1e-6,
        random_state=42
    )
    
    model.fit(
        interactions,
        item_features=item_features_matrix,
        user_features=user_features_matrix,
        sample_weight=weights,
        epochs=20,
        num_threads=4,
        verbose=True
    )
    
    return model, dataset, all_user_ids, all_item_ids

def save_model(model, dataset, user_ids, item_ids, model_path):
    """Save trained model and metadata"""
    Path(model_path).parent.mkdir(parents=True, exist_ok=True)
    
    model_data = {
        'model': model,
        'dataset': dataset,
        'user_ids': user_ids,
        'item_ids': item_ids,
        'trained_at': datetime.now().isoformat()
    }
    
    joblib.dump(model_data, model_path)
    print(f"\nModel saved to {model_path}")

def main():
    print("=" * 60)
    print("LightFM Model Training")
    print("=" * 60)
    
    try:
        # Fetch data
        interactions, deals, users, retailer_map = fetch_training_data()
        
        if len(interactions) < 10:
            print("\n⚠️  Warning: Very few interactions found. Model may not perform well.")
            print("   Consider using the rule-based recommendation system until more data is available.")
        
        # Prepare data
        print("\nPreparing features...")
        interactions_dict = prepare_interactions(interactions)
        item_features = prepare_item_features(deals, retailer_map)
        user_features = prepare_user_features(users)
        
        # Train model
        model, dataset, user_ids, item_ids = train_lightfm_model(
            interactions_dict, item_features, user_features
        )
        
        # Save model
        model_path = os.getenv('MODEL_PATH', './models/lightfm_model.pkl')
        save_model(model, dataset, user_ids, item_ids, model_path)
        
        print("\n✅ Model training completed successfully!")
        print(f"   Model saved to: {model_path}")
        print(f"   Users: {len(user_ids)}, Items: {len(item_ids)}")
        print(f"   Interactions: {len(interactions_dict)}")
        
    except Exception as e:
        print(f"\n❌ Error during training: {e}")
        import traceback
        traceback.print_exc()
        sys.exit(1)

if __name__ == '__main__':
    main()

