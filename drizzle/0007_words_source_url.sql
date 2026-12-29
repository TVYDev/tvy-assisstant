-- The dictionary page for each word, linked from the lesson message.
-- Nullable because words saved earlier have no link.

ALTER TABLE words
  ADD COLUMN IF NOT EXISTS source_url TEXT;
