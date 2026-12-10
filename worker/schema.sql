-- One row per browser per hackathon. `voter` is an HMAC of a random ID the browser generates, so people
-- sharing campus Wi-Fi or a mobile carrier's address still count separately. `net` is an HMAC of the IP
-- address, used only to cap how many ratings one network can send for one hackathon in a day.
-- Neither value can be turned back into an IP address or a browser ID without the secret salt.
CREATE TABLE IF NOT EXISTS ratings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hackathon_id TEXT NOT NULL,
  voter TEXT NOT NULL,
  net TEXT NOT NULL DEFAULT '',
  stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  learn INTEGER NOT NULL CHECK (learn BETWEEN 1 AND 5),
  verdict TEXT CHECK (verdict IN ('legit', 'suspicious')),
  took_part INTEGER NOT NULL DEFAULT 0,
  comment TEXT,
  hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  UNIQUE (hackathon_id, voter)
);
CREATE INDEX IF NOT EXISTS ratings_by_hackathon ON ratings (hackathon_id, hidden);
CREATE INDEX IF NOT EXISTS ratings_by_network ON ratings (hackathon_id, net, created_at);
