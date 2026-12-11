'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const config = require('./config');

fs.mkdirSync(config.dataDir, { recursive: true });
const dbPath = path.join(config.dataDir, 'crm.db');
const db = new DatabaseSync(dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = OFF;');
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','cs','worker','finance')),
  wecom_userid TEXT,
  phone TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  company TEXT,
  contact TEXT,
  phone TEXT,
  industry TEXT,
  wecom_external_userid TEXT,
  source TEXT,
  remark TEXT,
  owner_id INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS service_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category_code TEXT NOT NULL DEFAULT 'PL',
  base_price REAL NOT NULL DEFAULT 0,
  default_margin REAL NOT NULL DEFAULT 0,
  demo_required INTEGER NOT NULL DEFAULT 1,
  entries_json TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  price_updated_at TEXT
);

CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  mime TEXT,
  size INTEGER,
  sha256 TEXT,
  path TEXT NOT NULL,
  uploader_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no TEXT UNIQUE NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  item_code TEXT,
  qty INTEGER NOT NULL DEFAULT 1,
  customer_price REAL,
  dispatch_price REAL,
  margin REAL,
  description TEXT,
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','pending_confirm','queued','demo','demo_review','scoping','producing','closed','aftercare','on_hold','cancelled','refunded','disputed')),
  cs_id INTEGER REFERENCES users(id),
  worker_id INTEGER REFERENCES users(id),
  due_at TEXT,
  demo_due_at TEXT,
  hold_from TEXT,
  dispute_from TEXT,
  cancel_from TEXT,
  aftercare_until TEXT,
  created_at TEXT NOT NULL,
  quoted_at TEXT,
  dispatched_at TEXT,
  claimed_at TEXT,
  demo_submitted_at TEXT,
  reviewed_at TEXT,
  scoped_at TEXT,
  producing_at TEXT,
  closed_at TEXT,
  cancelled_at TEXT,
  refunded_at TEXT
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  kind TEXT NOT NULL CHECK (kind IN ('deposit','balance','refund')),
  amount REAL NOT NULL,
  account TEXT,
  file_id INTEGER REFERENCES files(id),
  operator_id INTEGER,
  reason TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS task_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','claimed','released','done')),
  price REAL,
  card_text TEXT,
  demo_due_at TEXT,
  due_at TEXT,
  claimed_by INTEGER,
  claimed_at TEXT,
  released_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  task_post_id INTEGER NOT NULL REFERENCES task_posts(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  won INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  stage TEXT NOT NULL CHECK (stage IN ('demo','final')),
  link TEXT,
  note TEXT,
  user_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cs_checks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  checkpoint TEXT NOT NULL,
  result TEXT,
  user_id INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  key TEXT NOT NULL,
  label TEXT,
  usage TEXT NOT NULL DEFAULT 'requirement',
  text TEXT,
  conf_customer_at TEXT,
  conf_customer_by INTEGER,
  conf_designer_at TEXT,
  conf_designer_by INTEGER,
  updated_by INTEGER,
  updated_at TEXT
);

-- 钱包与提现
CREATE TABLE IF NOT EXISTS wallets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_type TEXT NOT NULL CHECK (owner_type IN ('customer','user')),
  owner_id INTEGER NOT NULL,
  balance REAL NOT NULL DEFAULT 0,
  locked REAL NOT NULL DEFAULT 0,
  updated_at TEXT,
  UNIQUE(owner_type, owner_id)
);

CREATE TABLE IF NOT EXISTS wallet_txns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wallet_id INTEGER NOT NULL,
  type TEXT NOT NULL,
  amount REAL NOT NULL,
  balance_after REAL,
  order_id INTEGER,
  withdrawal_id INTEGER,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS withdrawals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_type TEXT NOT NULL,
  owner_id INTEGER NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','rejected')),
  note TEXT,
  created_at TEXT NOT NULL,
  reviewed_by INTEGER,
  reviewed_at TEXT
);

-- 统一支付：支付单与回调（国内/海外通道统一入口）
CREATE TABLE IF NOT EXISTS payment_intents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  token TEXT UNIQUE NOT NULL,
  order_id INTEGER REFERENCES orders(id),
  customer_id INTEGER,
  kind TEXT NOT NULL,
  change_id INTEGER,
  amount REAL NOT NULL,
  currency TEXT NOT NULL DEFAULT 'CNY',
  provider TEXT NOT NULL DEFAULT 'mock',
  status TEXT NOT NULL DEFAULT 'pending',
  created_by INTEGER,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE TABLE IF NOT EXISTS payment_callbacks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  intent_id INTEGER,
  provider TEXT,
  payload TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 邮箱验证码
CREATE TABLE IF NOT EXISTS email_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL,
  code TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'register',
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 短信验证码
CREATE TABLE IF NOT EXISTS sms_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT NOT NULL,
  code TEXT NOT NULL,
  role TEXT,
  purpose TEXT NOT NULL DEFAULT 'login',
  expires_at TEXT NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

-- 客户自助门户会话
CREATE TABLE IF NOT EXISTS customer_sessions (
  token TEXT PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- 客服内部评价（客户/设计师标签与备注，仅客服与管理员可见）
CREATE TABLE IF NOT EXISTS cs_reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  target_type TEXT NOT NULL CHECK (target_type IN ('customer','worker')),
  target_id INTEGER NOT NULL,
  rating INTEGER,
  tags TEXT,
  note TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT,
  UNIQUE(target_type, target_id)
);

-- 报价前的交付范围清单（SOW）：量化“做什么、做多少”
CREATE TABLE IF NOT EXISTS order_scope_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  name TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  unit TEXT,
  spec TEXT,
  format TEXT,
  revisions INTEGER,
  note TEXT,
  created_at TEXT NOT NULL
);

-- 付款后新增需求：变更单（补差价）
CREATE TABLE IF NOT EXISTS change_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  reason TEXT NOT NULL,
  delta_amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','rejected')),
  note TEXT,
  payment_id INTEGER REFERENCES payments(id),
  created_by INTEGER,
  created_at TEXT NOT NULL,
  paid_at TEXT
);

CREATE TABLE IF NOT EXISTS disputes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  demand TEXT NOT NULL,
  basis TEXT NOT NULL,
  expected TEXT NOT NULL,
  user_id INTEGER,
  resolution TEXT,
  resolved_by INTEGER,
  resolved_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  actor_id INTEGER REFERENCES users(id),
  actor_name TEXT,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS order_followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  content TEXT NOT NULL,
  next_action TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kb_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL DEFAULT '行业资料',
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  tags TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','web','ai')),
  intent TEXT,
  stage TEXT,
  asks TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  hit_count INTEGER NOT NULL DEFAULT 0,
  reviewed_at TEXT,
  created_by INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS kb_chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER REFERENCES kb_items(id),
  category TEXT,
  title TEXT,
  heading TEXT,
  content TEXT NOT NULL,
  intent TEXT,
  stage TEXT,
  audience TEXT,
  priority INTEGER NOT NULL DEFAULT 0,
  hit_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT
);

CREATE TABLE IF NOT EXISTS kb_synonyms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  canonical TEXT NOT NULL,
  aliases TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS kb_ask_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  question TEXT NOT NULL,
  mode TEXT,
  found INTEGER NOT NULL DEFAULT 0,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  helpful INTEGER,
  created_at TEXT NOT NULL
);

-- AI 资料库修改审计
CREATE TABLE IF NOT EXISTS ai_change_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT,
  action TEXT NOT NULL,
  target TEXT,
  before_json TEXT,
  after_json TEXT,
  note TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  category TEXT,
  industry TEXT,
  summary TEXT,
  tags TEXT,
  year TEXT,
  cover_color TEXT,
  image TEXT,
  featured INTEGER NOT NULL DEFAULT 1,
  sort INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inquiries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  service TEXT,
  budget TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','won','lost')),
  handler_id INTEGER,
  handled_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chunks_category ON kb_chunks(category);
CREATE INDEX IF NOT EXISTS idx_chunks_item ON kb_chunks(item_id);
CREATE INDEX IF NOT EXISTS idx_ask_logs_created ON kb_ask_logs(created_at);

CREATE TABLE IF NOT EXISTS notify_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  wecom_userid TEXT,
  user_id INTEGER,
  title TEXT,
  payload TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  sent_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_worker ON orders(worker_id);
CREATE INDEX IF NOT EXISTS idx_orders_cs ON orders(cs_id);
CREATE INDEX IF NOT EXISTS idx_events_order ON order_events(order_id);
CREATE INDEX IF NOT EXISTS idx_followups_order ON order_followups(order_id);
CREATE INDEX IF NOT EXISTS idx_notify_status ON notify_queue(status);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);
CREATE INDEX IF NOT EXISTS idx_taskposts_status ON task_posts(status);
CREATE INDEX IF NOT EXISTS idx_entries_order ON entries(order_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_owner ON customers(owner_id);
CREATE INDEX IF NOT EXISTS idx_users_phone ON users(phone);
CREATE INDEX IF NOT EXISTS idx_wallet_txns_wallet ON wallet_txns(wallet_id);
CREATE INDEX IF NOT EXISTS idx_withdrawals_status ON withdrawals(status);
CREATE INDEX IF NOT EXISTS idx_email_codes_email ON email_codes(email);
`);

// 轻量迁移：老库补列（新库已有，重复执行报错忽略）
for (const sql of [
  'ALTER TABLE kb_items ADD COLUMN intent TEXT',
  'ALTER TABLE kb_items ADD COLUMN stage TEXT',
  'ALTER TABLE kb_items ADD COLUMN asks TEXT',
  'ALTER TABLE kb_items ADD COLUMN priority INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE kb_items ADD COLUMN hit_count INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE kb_items ADD COLUMN reviewed_at TEXT',
  'ALTER TABLE kb_items ADD COLUMN public INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE service_items ADD COLUMN price_updated_at TEXT',
  'ALTER TABLE cases ADD COLUMN image TEXT',
  'ALTER TABLE orders ADD COLUMN scope_locked_at TEXT',
  'ALTER TABLE orders ADD COLUMN scope_snapshot TEXT',
  'ALTER TABLE orders ADD COLUMN scope_file_id INTEGER',
  'ALTER TABLE orders ADD COLUMN urgent INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE orders ADD COLUMN rush_fee REAL',
  'ALTER TABLE change_orders ADD COLUMN kind TEXT',
  'ALTER TABLE change_orders ADD COLUMN due_shift_hours REAL',
  'ALTER TABLE change_orders ADD COLUMN items_json TEXT',
  'ALTER TABLE change_orders ADD COLUMN pass_through_amount REAL',
  'ALTER TABLE change_orders ADD COLUMN evidence_file_id INTEGER',
  'ALTER TABLE orders ADD COLUMN pass_through_total REAL',
  'ALTER TABLE customers ADD COLUMN wechat TEXT',
  'ALTER TABLE customers ADD COLUMN address TEXT',
  'ALTER TABLE customers ADD COLUMN tags TEXT',
  'ALTER TABLE users ADD COLUMN wechat TEXT',
  'ALTER TABLE users ADD COLUMN skills TEXT',
  'ALTER TABLE users ADD COLUMN joined_at TEXT',
  'ALTER TABLE users ADD COLUMN pay_info TEXT',
  'ALTER TABLE customers ADD COLUMN portal_token TEXT',
  'ALTER TABLE customers ADD COLUMN portal_enabled INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE customers ADD COLUMN portal_username TEXT',
  'ALTER TABLE customers ADD COLUMN password_hash TEXT',
  'ALTER TABLE users ADD COLUMN email TEXT',
  'ALTER TABLE customers ADD COLUMN email TEXT',
  'ALTER TABLE wallets ADD COLUMN locked REAL NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN online_start TEXT',
  'ALTER TABLE users ADD COLUMN online_end TEXT',
  'ALTER TABLE users ADD COLUMN work_days TEXT',
  'ALTER TABLE users ADD COLUMN online_note TEXT',
  'ALTER TABLE customers ADD COLUMN budget_range TEXT',
  'ALTER TABLE customers ADD COLUMN company_size TEXT',
  'ALTER TABLE customers ADD COLUMN website TEXT',
  'ALTER TABLE customers ADD COLUMN decision_maker TEXT',
  'ALTER TABLE customers ADD COLUMN contact_time TEXT',
  'ALTER TABLE customers ADD COLUMN preferences TEXT',
  'ALTER TABLE customers ADD COLUMN pain_points TEXT',
  'ALTER TABLE users ADD COLUMN salary REAL NOT NULL DEFAULT 0',
]) {
  try { db.exec(sql); } catch { /* 已存在 */ }
}

try { db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_portal_username ON customers(portal_username)'); } catch { /* ignore */ }

// 用户角色扩充：增加 finance（老库重建，保留全部列）
const userSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'").get();
if (userSql && !String(userSql.sql).includes('finance')) {
  db.exec(`ALTER TABLE users RENAME TO users_old;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin','cs','worker','finance')),
      wecom_userid TEXT,
      phone TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
      created_at TEXT NOT NULL,
      wechat TEXT,
      skills TEXT,
      joined_at TEXT,
      pay_info TEXT,
      email TEXT
    );
    INSERT INTO users (id, username, password_hash, name, role, wecom_userid, phone, status, created_at, wechat, skills, joined_at, pay_info, email)
      SELECT id, username, password_hash, name, role, wecom_userid, phone, status, created_at, wechat, skills, joined_at, pay_info, email FROM users_old;
    DROP TABLE users_old;`);
}

// 提现老表重建（增加 approved 状态：审核通过仍锁定，打款后扣余额）
const wdSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'withdrawals'").get();
if (wdSql && !String(wdSql.sql).includes('approved')) {
  db.exec(`ALTER TABLE withdrawals RENAME TO withdrawals_old;
    CREATE TABLE withdrawals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_type TEXT NOT NULL,
      owner_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','paid','rejected')),
      note TEXT,
      created_at TEXT NOT NULL,
      reviewed_by INTEGER,
      reviewed_at TEXT
    );
    INSERT INTO withdrawals (id, owner_type, owner_id, amount, status, note, created_at, reviewed_by, reviewed_at)
      SELECT id, owner_type, owner_id, amount, status, note, created_at, reviewed_by, reviewed_at FROM withdrawals_old;
    DROP TABLE withdrawals_old;`);
}
const piSql = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'payment_intents'").get();
if (piSql && !String(piSql.sql).includes('customer_id')) {
  db.exec(`ALTER TABLE payment_intents RENAME TO payment_intents_old;
    CREATE TABLE payment_intents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT UNIQUE NOT NULL,
      order_id INTEGER REFERENCES orders(id),
      customer_id INTEGER,
      kind TEXT NOT NULL,
      change_id INTEGER,
      amount REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'CNY',
      provider TEXT NOT NULL DEFAULT 'mock',
      status TEXT NOT NULL DEFAULT 'pending',
      created_by INTEGER,
      created_at TEXT NOT NULL,
      paid_at TEXT
    );
    INSERT INTO payment_intents (id, token, order_id, kind, change_id, amount, currency, provider, status, created_by, created_at, paid_at)
      SELECT id, token, order_id, kind, change_id, amount, currency, provider, status, created_by, created_at, paid_at FROM payment_intents_old;
    DROP TABLE payment_intents_old;`);
}

module.exports = db;
