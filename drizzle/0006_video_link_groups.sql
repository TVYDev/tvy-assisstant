-- Groups where the owner turned on video links: when someone posts a TikTok
-- or Facebook reel link, Dino downloads the video and posts it in the group.
-- A row means on; turning it off deletes the row.

CREATE TABLE IF NOT EXISTS video_link_groups (
  chat_id BIGINT PRIMARY KEY,
  title TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
