/*
# Live Chat with Telegram Integration

## Purpose
Adds a live chat widget to the website. Visitors send messages through a
floating chat button; messages are forwarded to a configured Telegram group.
When staff reply in Telegram (via a bot command), the reply is routed back to
the specific visitor's chat window in real time.

## 1. New Tables
- `chat_threads` — id, visitor_id (uuid, per-browser), visitor_name, visitor_phone,
  status (open|closed), telegram_message_id (the message ID in the Telegram group
  for this thread), created_at, last_message_at
- `chat_messages` — id, thread_id (FK), sender (visitor|staff|bot), text,
  telegram_message_id, created_at
- `telegram_settings` — singleton with bot_token, group_chat_id, webhook_secret

## 2. Security
- chat_threads: public INSERT/SELECT (anon visitors need to read their own thread
  by visitor_id and insert new threads). UPDATE is admin-only (to close threads).
- chat_messages: public INSERT/SELECT (anon visitors insert their messages and
  read replies). No DELETE.
- telegram_settings: admin-only (TO authenticated, is_platform_admin()).
- Realtime publication on chat_messages so visitors get live replies.
*/

-- chat_threads
CREATE TABLE IF NOT EXISTS chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id uuid NOT NULL,
  visitor_name text,
  visitor_phone text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  telegram_message_id bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_message_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE chat_threads ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_own_threads" ON chat_threads;
CREATE POLICY "anon_select_own_threads" ON chat_threads FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_threads" ON chat_threads;
CREATE POLICY "anon_insert_threads" ON chat_threads FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "auth_update_threads" ON chat_threads;
CREATE POLICY "auth_update_threads" ON chat_threads FOR UPDATE
  TO authenticated USING (is_platform_admin()) WITH CHECK (is_platform_admin());

-- chat_messages
CREATE TABLE IF NOT EXISTS chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES chat_threads(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('visitor', 'staff', 'bot')),
  text text NOT NULL,
  telegram_message_id bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "anon_select_messages" ON chat_messages;
CREATE POLICY "anon_select_messages" ON chat_messages FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "anon_insert_messages" ON chat_messages;
CREATE POLICY "anon_insert_messages" ON chat_messages FOR INSERT
  TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "auth_update_messages" ON chat_messages;
CREATE POLICY "auth_update_messages" ON chat_messages FOR UPDATE
  TO authenticated USING (is_platform_admin()) WITH CHECK (is_platform_admin());

-- telegram_settings (singleton)
CREATE TABLE IF NOT EXISTS telegram_settings (
  id int PRIMARY KEY DEFAULT 1,
  bot_token text,
  group_chat_id text,
  webhook_secret text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT singleton_check CHECK (id = 1)
);

ALTER TABLE telegram_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_all_telegram_settings" ON telegram_settings;
CREATE POLICY "admin_all_telegram_settings" ON telegram_settings FOR ALL
  TO authenticated USING (is_platform_admin()) WITH CHECK (is_platform_admin());

-- Insert default singleton row
INSERT INTO telegram_settings (id, bot_token, group_chat_id, webhook_secret)
VALUES (1, NULL, NULL, NULL)
ON CONFLICT (id) DO NOTHING;

-- Add realtime publication for chat_messages
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE chat_messages;
  END IF;
END $$;

-- Also add chat_threads to realtime so status changes propagate
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'chat_threads'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE chat_threads;
  END IF;
END $$;

-- Index for fast lookups
CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_id ON chat_messages(thread_id);
CREATE INDEX IF NOT EXISTS idx_chat_threads_visitor_id ON chat_threads(visitor_id);
CREATE INDEX IF NOT EXISTS idx_chat_threads_status ON chat_threads(status);
