


/*
  # Initial Schema Setup for OfferGali

  1. New Tables
    - retailers
      - id (uuid, primary key)
      - name (text)
      - website (text)
      - location (geography)
      - created_at (timestamp)
    - deals
      - id (uuid, primary key)
      - retailer_id (uuid, foreign key)
      - title (text)
      - description (text)
      - price (numeric)
      - original_price (numeric)
      - url (text)
      - category (text)
      - expires_at (timestamp)
      - created_at (timestamp)
    - notifications
      - id (uuid, primary key)
      - user_id (uuid, foreign key)
      - deal_id (uuid, foreign key)
      - type (text)
      - read (boolean)
      - created_at (timestamp)
    - users
      - id (uuid, primary key)
      - name (text)
      - email (text)
      - password (text)
      - phone_number (text)
      - preferences (json)
      - lattitude (numeric)
      - longitude (numeric)
      - profil_completed  (boolean)
      - created_at  (timestamp)
      - updated_at   (timestamp)
*/

-- Users table
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE NOT NULL,
  name text NOT NULL,
  password text,
  phone_number text NOT NULL,
  preferences JSON,
  image text,
  latitude NUMERIC,
  longitude NUMERIC,
  profile_completed BOOLEAN DEFAULT FALSE,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT NOW()
);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own profile"
  ON users
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "users can update own profile"
  ON profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- Retailers table
CREATE TABLE retailers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  website text,
  location geography,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE retailers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Retailers are readable by everyone"
  ON retailers
  FOR SELECT
  TO authenticated
  USING (true);

-- Deals table
CREATE TABLE deals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  retailer_id uuid REFERENCES retailers(id),
  title text NOT NULL,
  description text,
  price numeric NOT NULL,
  original_price numeric,
  url text,
  category text NOT NULL,
  expires_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE deals ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Deals are readable by everyone"
  ON deals
  FOR SELECT
  TO authenticated
  USING (true);

-- Notifications table
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES profiles(id),
  deal_id uuid REFERENCES deals(id),
  type text NOT NULL,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own notifications"
  ON notifications
  FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Users can update own notifications"
  ON notifications
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id);

