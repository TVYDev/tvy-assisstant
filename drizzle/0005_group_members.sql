-- Members the bot has seen in each group, for /all mentions.
-- The Bot API cannot list a group's members, so the bot remembers
-- everyone who speaks, joins, or is an admin.

CREATE TABLE IF NOT EXISTS group_members (
  chat_id BIGINT NOT NULL,
  telegram_user_id BIGINT NOT NULL,
  telegram_username TEXT,
  first_name TEXT NOT NULL,
  last_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (chat_id, telegram_user_id)
);

-- Owner-defined short codes for groups, so the owner can manage a group's
-- /all list from a private chat with the bot.
CREATE TABLE IF NOT EXISTS group_chats (
  code TEXT PRIMARY KEY,
  chat_id BIGINT NOT NULL UNIQUE,
  title TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT group_chats_code_format CHECK (code ~ '^[a-z0-9][a-z0-9_-]{0,31}$')
);
