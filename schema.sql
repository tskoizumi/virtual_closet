-- クラウド同期用 D1 スキーマ（lib/store.js が初回アクセス時に自動で作成するので、手動実行は任意）
CREATE TABLE IF NOT EXISTS records (
  closet TEXT NOT NULL,       -- 同期キーの SHA-256
  collection TEXT NOT NULL,   -- items / outfits / kv
  id TEXT NOT NULL,
  data TEXT,                  -- JSON（画像は {"$blob": sha256} の参照）
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL,       -- 変更順の通し番号（差分取得用）
  PRIMARY KEY (closet, collection, id)
);
CREATE INDEX IF NOT EXISTS records_seq ON records (closet, seq);
CREATE TABLE IF NOT EXISTS blobs (
  closet TEXT NOT NULL,
  key TEXT NOT NULL,          -- 画像内容の SHA-256
  part INTEGER NOT NULL,
  parts INTEGER NOT NULL,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (closet, key, part)
);
-- アカウント（lib/auth.js も初回アクセス時に自動作成）
CREATE TABLE IF NOT EXISTS users (
  email TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  salt TEXT NOT NULL,         -- PBKDF2 のソルト
  pw_hash TEXT NOT NULL,      -- パスワード照合用ハッシュ
  key_iv TEXT NOT NULL,
  key_enc TEXT NOT NULL,      -- パスワード由来の鍵で暗号化した同期キー
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS login_fails (
  email TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  until INTEGER NOT NULL
);
