-- جدول سلسلة الإعلانات المتسلسلة للاعب (20 إعلان يومياً، يتصفر الساعة 00:00)
CREATE TABLE IF NOT EXISTS player_ad_chain (
  player_actor_key TEXT NOT NULL,
  ad_index INTEGER NOT NULL CHECK (ad_index BETWEEN 1 AND 20),
  status TEXT NOT NULL CHECK (status IN ('LOCKED', 'OPEN', 'WATCHED', 'CLAIMED')),
  distribution_date TEXT NOT NULL,
  watched_at INTEGER,
  claimed_at INTEGER,
  adsgram_proof TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (player_actor_key, distribution_date, ad_index)
);

CREATE INDEX IF NOT EXISTS idx_player_ad_chain_lookup
  ON player_ad_chain (player_actor_key, distribution_date, ad_index);

-- جدول سجل المعاملات المالية والمكافآت
CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_actor_key TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('REWARD')),
  source TEXT NOT NULL,
  ad_index INTEGER NOT NULL CHECK (ad_index BETWEEN 1 AND 20),
  distribution_date TEXT NOT NULL,
  food_amount INTEGER NOT NULL DEFAULT 0,
  eggs_amount INTEGER NOT NULL DEFAULT 0,
  speedup_tier TEXT CHECK (speedup_tier IS NULL OR speedup_tier IN ('6H', '12H', '24H')),
  metadata_json TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_actor_date
  ON transactions (player_actor_key, distribution_date, ad_index);

-- جدول التوزيعات اليومية لمنع تكرار استلام نفس الإعلان في نفس اليوم
CREATE TABLE IF NOT EXISTS daily_distributions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_actor_key TEXT NOT NULL,
  distribution_date TEXT NOT NULL,
  source TEXT NOT NULL,
  ad_index INTEGER NOT NULL CHECK (ad_index BETWEEN 1 AND 20),
  transaction_id INTEGER NOT NULL,
  reward_summary TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (player_actor_key, distribution_date, source, ad_index)
);

CREATE INDEX IF NOT EXISTS idx_daily_distributions_lookup
  ON daily_distributions (player_actor_key, distribution_date, source);
