ALTER TABLE notifications
  DROP COLUMN is_read;

-- Notification Read table
CREATE TABLE notification_read (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id bigint REFERENCES users(id),
  notification_id bigint REFERENCES notifications(id),
  read boolean DEFAULT false,
  read_at timestamptz,
  created_at timestamptz DEFAULT now()
);

ALTER TABLE notification_read ENABLE ROW LEVEL SECURITY;

