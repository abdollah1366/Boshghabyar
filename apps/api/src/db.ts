import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import bcrypt from 'bcryptjs';

import { DEFAULT_GOAL, effectivePlan, referralCodeFromBytes } from '@boshghabyar/core';
import type { Plan } from '@boshghabyar/core';

import { DEFAULT_ADMIN_PASSWORD, DEFAULT_DEMO_PASSWORD, config } from './config.js';

const here = dirname(fileURLToPath(import.meta.url));
const dbPath = resolve(process.env.DATABASE_PATH ?? resolve(here, '../data/boshghabyar.db'));
mkdirSync(dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA temp_store = MEMORY;');
db.exec('PRAGMA cache_size = -16000;');
db.exec('PRAGMA foreign_keys = ON;');

const USERS_V2 = `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE,
    phone TEXT UNIQUE,
    password_hash TEXT,
    role TEXT NOT NULL DEFAULT 'user',
    plan TEXT NOT NULL DEFAULT 'free',
    pro_until TEXT,
    calorie_target INTEGER NOT NULL DEFAULT 2000,
    protein_target INTEGER NOT NULL DEFAULT 100,
    carbs_target INTEGER NOT NULL DEFAULT 260,
    fat_target INTEGER NOT NULL DEFAULT 65,
    fiber_target INTEGER NOT NULL DEFAULT 25,
    daily_budget_irr INTEGER NOT NULL DEFAULT 250000,
    goal_type TEXT NOT NULL DEFAULT 'balance',
    referral_code TEXT UNIQUE,
    referred_by TEXT,
    token_balance INTEGER NOT NULL DEFAULT 0,
    tokens_earned INTEGER NOT NULL DEFAULT 0,
    streak_count INTEGER NOT NULL DEFAULT 0,
    last_checkin TEXT,
    research_consent INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'active',
    last_login_at TEXT,
    created_at TEXT NOT NULL
  )
`;

function tableColumns(table: string): Array<{ name: string; notnull: number }> {
  return db.prepare(`PRAGMA table_info(${table})`).all() as unknown as Array<{ name: string; notnull: number }>;
}

function migrateUsers(): void {
  const columns = tableColumns('users');
  if (columns.length === 0) {
    db.exec(USERS_V2);
    return;
  }
  if (columns.some((c) => c.name === 'referral_code')) return;

  // نسخهٔ قدیمی: ایمیل و رمز اجباری بودند. جدول را بدون از دست رفتن داده بازسازی می‌کنیم.
  const legacy = [
    'id', 'name', 'email', 'phone', 'password_hash', 'role', 'plan',
    'calorie_target', 'protein_target', 'carbs_target', 'fat_target', 'fiber_target',
    'daily_budget_irr', 'goal_type', 'created_at',
  ].join(', ');
  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec('BEGIN');
    db.exec(USERS_V2.replace('CREATE TABLE users', 'CREATE TABLE users_v2'));
    db.exec(`INSERT INTO users_v2 (${legacy}) SELECT ${legacy} FROM users`);
    db.exec('DROP TABLE users');
    db.exec('ALTER TABLE users_v2 RENAME TO users');
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

migrateUsers();

db.exec(`
  CREATE TABLE IF NOT EXISTS meals (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    food_id TEXT NOT NULL,
    grams INTEGER NOT NULL CHECK (grams > 0),
    meal_type TEXT NOT NULL,
    date TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_meals_user_date ON meals(user_id, date);
  CREATE INDEX IF NOT EXISTS idx_meals_date ON meals(date);

  CREATE TABLE IF NOT EXISTS custom_foods (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name_fa TEXT NOT NULL,
    category TEXT NOT NULL,
    per100g TEXT NOT NULL,
    serving_grams INTEGER NOT NULL,
    serving_label TEXT NOT NULL,
    price_irr INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_custom_foods_user ON custom_foods(user_id);

  CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    type TEXT NOT NULL,
    payload TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_events_type ON events(type, created_at);
  CREATE INDEX IF NOT EXISTS idx_events_user ON events(user_id, created_at);

  CREATE TABLE IF NOT EXISTS subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    plan TEXT NOT NULL,
    provider TEXT NOT NULL,
    reference TEXT NOT NULL,
    amount_irr INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    revoked INTEGER NOT NULL DEFAULT 0,
    user_agent TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS otp_codes (
    id TEXT PRIMARY KEY,
    phone TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    consumed INTEGER NOT NULL DEFAULT 0,
    ip TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_otp_phone ON otp_codes(phone, created_at);

  CREATE TABLE IF NOT EXISTS token_ledger (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    delta INTEGER NOT NULL,
    reason TEXT NOT NULL,
    ref TEXT,
    balance_after INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_ledger_user ON token_ledger(user_id, created_at);
  CREATE UNIQUE INDEX IF NOT EXISTS ux_ledger_ref ON token_ledger(user_id, reason, ref) WHERE ref IS NOT NULL;

  CREATE TABLE IF NOT EXISTS referrals (
    id TEXT PRIMARY KEY,
    referrer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    referred_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    rewarded_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_referrals_referrer ON referrals(referrer_id);

  CREATE TABLE IF NOT EXISTS recognitions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider TEXT NOT NULL,
    food_id TEXT,
    confidence REAL,
    day TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_recognitions_user_day ON recognitions(user_id, day);

  CREATE TABLE IF NOT EXISTS health_measurements (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    value REAL NOT NULL,
    unit TEXT NOT NULL,
    measured_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_health_user_type ON health_measurements(user_id, type, measured_at);

  CREATE TABLE IF NOT EXISTS blog_posts (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    excerpt TEXT NOT NULL DEFAULT '',
    body_md TEXT NOT NULL DEFAULT '',
    cover_emoji TEXT NOT NULL DEFAULT '📝',
    author TEXT NOT NULL DEFAULT 'بشقاب‌یار',
    published_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_blog_published ON blog_posts(published_at DESC);

  CREATE TABLE IF NOT EXISTS quiz_questions (
    id TEXT PRIMARY KEY,
    question TEXT NOT NULL,
    options TEXT NOT NULL,
    correct_index INTEGER NOT NULL,
    explanation TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS quiz_answers (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_id TEXT NOT NULL REFERENCES quiz_questions(id) ON DELETE CASCADE,
    correct INTEGER NOT NULL,
    day TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX IF NOT EXISTS ux_quiz_user_day ON quiz_answers(user_id, day);
  CREATE INDEX IF NOT EXISTS idx_quiz_user_day ON quiz_answers(user_id, day);

  CREATE TABLE IF NOT EXISTS nutritionist_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    bio TEXT NOT NULL DEFAULT '',
    specialties TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    price_irr INTEGER NOT NULL DEFAULT 0,
    avatar_emoji TEXT NOT NULL DEFAULT '👩‍⚕️',
    contact_phone TEXT,
    verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS support_tickets (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    subject TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',
    priority TEXT NOT NULL DEFAULT 'normal',
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_tickets_user ON support_tickets(user_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_tickets_status ON support_tickets(status, updated_at);

  CREATE TABLE IF NOT EXISTS ticket_messages (
    id TEXT PRIMARY KEY,
    ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    sender_type TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    message TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_ticket_msgs ON ticket_messages(ticket_id, created_at);

  CREATE TABLE IF NOT EXISTS admin_audit (
    id TEXT PRIMARY KEY,
    admin_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT,
    detail TEXT NOT NULL,
    ip TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit(created_at);
`);

if (!tableColumns('meals').some((c) => c.name === 'source')) {
  db.exec("ALTER TABLE meals ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'");
}

if (!tableColumns('custom_foods').some((c) => c.name === 'barcode')) {
  db.exec('ALTER TABLE custom_foods ADD COLUMN barcode TEXT');
}
if (!tableColumns('custom_foods').some((c) => c.name === 'shared')) {
  db.exec('ALTER TABLE custom_foods ADD COLUMN shared INTEGER NOT NULL DEFAULT 0');
}
db.exec('CREATE INDEX IF NOT EXISTS idx_custom_foods_barcode ON custom_foods(barcode) WHERE barcode IS NOT NULL');

if (!tableColumns('users').some((c) => c.name === 'nutritionist_id')) {
  db.exec('ALTER TABLE users ADD COLUMN nutritionist_id TEXT');
}
if (!tableColumns('users').some((c) => c.name === 'province')) {
  db.exec('ALTER TABLE users ADD COLUMN province TEXT');
}
if (!tableColumns('users').some((c) => c.name === 'city')) {
  db.exec('ALTER TABLE users ADD COLUMN city TEXT');
}
if (!tableColumns('nutritionist_profiles').some((c) => c.name === 'province')) {
  db.exec("ALTER TABLE nutritionist_profiles ADD COLUMN province TEXT NOT NULL DEFAULT ''");
}
if (!tableColumns('nutritionist_profiles').some((c) => c.name === 'avatar_url')) {
  db.exec('ALTER TABLE nutritionist_profiles ADD COLUMN avatar_url TEXT');
}

for (const [col, ddl] of [
  ['sex', 'ALTER TABLE users ADD COLUMN sex TEXT'],
  ['age', 'ALTER TABLE users ADD COLUMN age INTEGER'],
  ['height_cm', 'ALTER TABLE users ADD COLUMN height_cm INTEGER'],
  ['weight_kg', 'ALTER TABLE users ADD COLUMN weight_kg REAL'],
  ['activity_level', 'ALTER TABLE users ADD COLUMN activity_level TEXT'],
] as const) {
  if (!tableColumns('users').some((c) => c.name === col)) db.exec(ddl);
}
if (!tableColumns('custom_foods').some((c) => c.name === 'contributor_price_irr')) {
  db.exec('ALTER TABLE custom_foods ADD COLUMN contributor_price_irr INTEGER');
}
if (!tableColumns('custom_foods').some((c) => c.name === 'markup')) {
  db.exec('ALTER TABLE custom_foods ADD COLUMN markup INTEGER');
}
if (!tableColumns('quiz_questions').some((c) => c.name === 'article_slug')) {
  db.exec('ALTER TABLE quiz_questions ADD COLUMN article_slug TEXT');
}

db.exec(`
  CREATE TABLE IF NOT EXISTS notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    data TEXT NOT NULL DEFAULT '{}',
    read_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, read_at, created_at);

  CREATE TABLE IF NOT EXISTS direct_messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    read_at TEXT,
    created_at TEXT NOT NULL,
    attachment_path TEXT,
    attachment_name TEXT,
    attachment_mime TEXT,
    attachment_kind TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_dm_pair ON direct_messages(sender_id, recipient_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_dm_recipient ON direct_messages(recipient_id, read_at);

  CREATE TABLE IF NOT EXISTS food_price_reports (
    id TEXT PRIMARY KEY,
    food_key TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    price_irr INTEGER NOT NULL CHECK (price_irr > 0),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (food_key, user_id)
  );
  CREATE INDEX IF NOT EXISTS idx_price_reports_food ON food_price_reports(food_key);

  CREATE TABLE IF NOT EXISTS nutritionist_prescriptions (
    id TEXT PRIMARY KEY,
    nutritionist_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    client_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    calorie_target INTEGER,
    protein_target INTEGER,
    carbs_target INTEGER,
    fat_target INTEGER,
    fiber_target INTEGER,
    daily_budget_irr INTEGER,
    goal_type TEXT,
    note TEXT NOT NULL DEFAULT '',
    duration_days INTEGER,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    responded_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_prescriptions_client ON nutritionist_prescriptions(client_id, status, created_at);

  CREATE TABLE IF NOT EXISTS nutritionist_ratings (
    id TEXT PRIMARY KEY,
    nutritionist_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rater_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    stars INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
    comment TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (nutritionist_id, rater_id)
  );
  CREATE INDEX IF NOT EXISTS idx_ratings_nutritionist ON nutritionist_ratings(nutritionist_id);
`);

// پیام قدیمی → افزودن کالم‌های پیوست (برای دیتابیس‌های موجود)
for (const [col, ddl] of [
  ['attachment_path', 'ALTER TABLE direct_messages ADD COLUMN attachment_path TEXT'],
  ['attachment_name', 'ALTER TABLE direct_messages ADD COLUMN attachment_name TEXT'],
  ['attachment_mime', 'ALTER TABLE direct_messages ADD COLUMN attachment_mime TEXT'],
  ['attachment_kind', 'ALTER TABLE direct_messages ADD COLUMN attachment_kind TEXT'],
] as const) {
  if (!tableColumns('direct_messages').some((c) => c.name === col)) db.exec(ddl);
}

export interface UserRow {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  password_hash: string | null;
  role: string;
  plan: Plan;
  pro_until: string | null;
  calorie_target: number;
  protein_target: number;
  carbs_target: number;
  fat_target: number;
  fiber_target: number;
  daily_budget_irr: number;
  goal_type: string;
  referral_code: string | null;
  referred_by: string | null;
  token_balance: number;
  tokens_earned: number;
  streak_count: number;
  last_checkin: string | null;
  research_consent: number;
  status: 'active' | 'blocked';
  last_login_at: string | null;
  nutritionist_id: string | null;
  province: string | null;
  city: string | null;
  sex: string | null;
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  activity_level: string | null;
  created_at: string;
}

export interface MealRow {
  id: string;
  user_id: string;
  food_id: string;
  grams: number;
  meal_type: string;
  date: string;
  source: string;
  created_at: string;
}

export const now = (): string => new Date().toISOString();

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.timezone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** تاریخ امروز به وقت تهران (YYYY-MM-DD) تا مرز روز با ساعت ۰۰:۰۰ ایران یکی باشد */
export const today = (at = new Date()): string => dateFormatter.format(at);

export function planOf(user: Pick<UserRow, 'plan' | 'pro_until'>): Plan {
  return effectivePlan(user.plan, user.pro_until);
}

let depth = 0;
/** اجرای چند دستور در یک تراکنش؛ فراخوانی تو در تو امن است */
export function tx<T>(fn: () => T): T {
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth += 1;
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  } finally {
    depth -= 1;
  }
}

export function findUserByEmail(email: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email.toLowerCase().trim()) as UserRow | undefined;
}

export function findUserByPhone(phone: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE phone = ?').get(phone) as UserRow | undefined;
}

export function findUserById(id: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined;
}

export function findUserByReferralCode(code: string): UserRow | undefined {
  return db.prepare('SELECT * FROM users WHERE referral_code = ?').get(code) as UserRow | undefined;
}

export function findUserByNutritionistCode(code: string): UserRow | undefined {
  return db.prepare("SELECT * FROM users WHERE role = 'nutritionist' AND referral_code = ?").get(code) as UserRow | undefined;
}

export function trackEvent(type: string, userId: string | null = null, payload: Record<string, unknown> = {}): void {
  db.prepare('INSERT INTO events (id, user_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?)').run(
    randomUUID(),
    userId,
    type,
    JSON.stringify(payload),
    now(),
  );
}

export function newReferralCode(): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = referralCodeFromBytes(randomBytes(8));
    if (!findUserByReferralCode(code)) return code;
  }
  throw new Error('could not allocate referral code');
}

function backfillReferralCodes(): void {
  const rows = db.prepare('SELECT id FROM users WHERE referral_code IS NULL').all() as unknown as Array<{ id: string }>;
  const update = db.prepare('UPDATE users SET referral_code = ? WHERE id = ?');
  for (const row of rows) update.run(newReferralCode(), row.id);
}

function seed(): void {
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
  if (count.n > 0) return;

  const createdAt = now();
  const insert = db.prepare(`
    INSERT INTO users (id, name, email, phone, password_hash, role, plan, referral_code,
      calorie_target, protein_target, carbs_target, fat_target, fiber_target,
      daily_budget_irr, goal_type, research_consent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let adminPassword = config.adminPassword;
  if (!adminPassword) {
    if (config.isProd) {
      adminPassword = randomBytes(12).toString('base64url');
      console.warn(`[security] رمز مدیر تصادفی ساخته شد (فقط یک بار نمایش داده می‌شود): ${adminPassword}`);
    } else {
      adminPassword = DEFAULT_ADMIN_PASSWORD;
    }
  }

  insert.run(
    'admin-boshghabyar', 'مدیر بشقاب‌یار', config.adminEmail, null, bcrypt.hashSync(adminPassword, 10), 'admin', 'pro',
    newReferralCode(),
    DEFAULT_GOAL.calorieTarget, DEFAULT_GOAL.proteinTarget, DEFAULT_GOAL.carbsTarget,
    DEFAULT_GOAL.fatTarget, DEFAULT_GOAL.fiberTarget, DEFAULT_GOAL.dailyBudgetIRR,
    DEFAULT_GOAL.goalType, 0, createdAt,
  );
  insert.run(
    randomUUID(), 'کاربر نمونه', 'demo@boshghabyar.ir', '09140000000', bcrypt.hashSync(DEFAULT_DEMO_PASSWORD, 10), 'user', 'free',
    newReferralCode(),
    DEFAULT_GOAL.calorieTarget, DEFAULT_GOAL.proteinTarget, DEFAULT_GOAL.carbsTarget,
    DEFAULT_GOAL.fatTarget, DEFAULT_GOAL.fiberTarget, DEFAULT_GOAL.dailyBudgetIRR,
    DEFAULT_GOAL.goalType, 1, createdAt,
  );
  trackEvent('system.seeded', null, { users: 2 });
}

/** اگر رمز مدیر هنوز مقدار پیش‌فرض عمومی است، با ADMIN_PASSWORD عوض می‌شود یا هشدار می‌دهد */
function hardenAdmin(): void {
  const admin = findUserById('admin-boshghabyar');
  if (!admin?.password_hash) return;
  const isDefault = bcrypt.compareSync(DEFAULT_ADMIN_PASSWORD, admin.password_hash);
  if (config.adminPassword) {
    if (!bcrypt.compareSync(config.adminPassword, admin.password_hash)) {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(config.adminPassword, 10), admin.id);
      db.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').run(admin.id);
      console.log('[security] رمز مدیر مطابق ADMIN_PASSWORD به‌روز شد.');
    }
    return;
  }
  if (isDefault && config.isProd) {
    console.warn('[security] هشدار: رمز مدیر هنوز مقدار پیش‌فرض عمومی است. ADMIN_PASSWORD را در .env تنظیم کنید.');
  }
}

seed();
backfillReferralCodes();
hardenAdmin();
seedBlog();
seedQuiz();
seedNutritionists();
seedQuizArticles();

/** اگر مطالب وبلاگ خالی بود، چند مطلب آغازین بساز */
function seedBlog(): void {
  const count = db.prepare('SELECT COUNT(*) AS n FROM blog_posts').get() as { n: number };
  if (count.n > 0) return;
  const insert = db.prepare(
    'INSERT INTO blog_posts (id, slug, title, excerpt, body_md, cover_emoji, author, published_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const posts = [
    {
      slug: 'calorie-counting-iranian-food',
      title: 'چرا شمردن کالری غذای ایرانی سخت است و بشقاب‌یار چطور حلش می‌کند',
      excerpt: 'غذای ایرانی واحد مشخصی ندارد؛ بشقاب‌یار با سهم‌گیری آشنا (قاشق، بشقاب، گرم) محاسبه را ساده می‌کند.',
      emoji: '🍲',
      body: [
        '## مشکل از کجاست؟',
        'اپ‌های کالری‌شمار خارجی فهرست غذاهای بین‌المللی دارند. وقتی «قورمه سبزی» یا «چلو کباب» را ثبت می‌کنید، یا پیدایش نمی‌کنید یا عددش را حدس می‌زنید.',
        '',
        '## راه‌حل بشقاب‌یار',
        '- فهرست غذای ایرانی با ارزش تغذیه‌ای هر ۱۰۰ گرم',
        '- سهم‌گیری با واحدهای آشنا: قاشق، بشقاب، کاسه، گرم',
        '- محاسبهٔ آنی کالری، پروتئین، کربوهیدرات، چربی و فیبر',
        '- پیشنهاد جایگزین بر اساس هدف و بودجه',
        '',
        '## نکته',
        'اعداد بشقاب‌یار تخمینی و برای آگاهی است؛ جایگزین مشاورهٔ پزشکی نیست.',
      ].join('\n'),
    },
    {
      slug: 'meal-planning-budget',
      title: 'برنامهٔ غذایی هفتگی با بودجهٔ محدود',
      excerpt: 'چطور با یک بودجهٔ مشخص، برنامهٔ غذایی سالم هفتگی بچینید.',
      emoji: '🗓️',
      body: [
        '## برنامه‌ریزی یعنی صرفه‌جویی',
        'وقتی بدانید هر وعده چقدر انرژی و هزینه دارد، راحت‌تر تصمیم می‌گیرید.',
        '',
        '## چند نکته',
        '- حبوبات (عدس، لوبیا) پروتئین ارزان و سیرکننده دارند',
        '- تخم‌مرغ و پنیر برای صبحانهٔ اقتصادی عالی‌اند',
        '- میوهٔ فصل ارزان‌تر و تازه‌تر است',
        '',
        'در بشقاب‌یار بخش «برنامهٔ غذایی» هر روز را با انرژی و قیمت تقریبی می‌بینید.',
      ].join('\n'),
    },
    {
      slug: 'health-tracking',
      title: 'ردگیری قند، وزن و فشار خون چرا مهم است',
      excerpt: 'ثبت منظم شاخص‌های سلامتی به شما روند واقعی‌تان را نشان می‌دهد.',
      emoji: '❤️',
      body: [
        '## عددها قصه می‌گویند',
        'یک عدد قند خون یا وزن به‌تن‌هایی چیزی نمی‌گوید؛ روند چند هفته‌ای است که مهم است.',
        '',
        '## بشقاب‌یار چه می‌کند',
        '- ثبت قند خون، وزن، قد، فشار خون، HbA1c و …',
        '- نمودار روند هفتگی و ماهانه',
        '- ژتون تشویقی برای ثبت منظم',
      ].join('\n'),
    },
  ];
  for (const p of posts) {
    insert.run(randomUUID(), p.slug, p.title, p.excerpt, p.body, p.emoji, 'بشقاب‌یار', now(), now());
  }
  trackEvent('blog.seeded', null, { posts: posts.length });
}

/** سوال‌های مسابقهٔ روزانه (اگر خالی بود) */
function seedQuiz(): void {
  const count = db.prepare('SELECT COUNT(*) AS n FROM quiz_questions').get() as { n: number };
  if (count.n > 0) return;
  const insert = db.prepare('INSERT INTO quiz_questions (id, question, options, correct_index, explanation, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  const questions = [
    { q: 'کدام غذای ایرانی معمولاً بیشترین پروتئین را دارد؟', opts: ['چلو کباب کوبیده', 'برنج سفید', 'نان لواش', 'کشک بادمجان'], correct: 0, exp: 'گوشت کباب پروتئین بالایی دارد.' },
    { q: 'قند خون را معمولاً با کدام واحد اندازه می‌گیرند؟', opts: ['mg/dL', 'kg', 'mmHg', 'گرم'], correct: 0, exp: 'mg/dL واحد رایج قند خون است.' },
    { q: 'برای کاهش وزن، مهم‌ترین اصل چیست؟', opts: ['کسری کالری', 'ورزش سنگین', 'گرسیدن', 'خوردن آب زیاد'], correct: 0, exp: 'کسری کالری (کالری ورودی کمتر از مصرف) کلید اصلی است.' },
    { q: 'فیبر بیشتر در کدام مورد است؟', opts: ['عدس و لوبیا', 'گوشت قرمز', 'نان سفید', 'روغن'], correct: 0, exp: 'حبوبات فیبر فراوانی دارند.' },
    { q: 'کدام یک میان‌وعدهٔ کم‌کالری‌تری است؟', opts: ['سیب', 'کیک شکلاتی', 'چیپس', 'کلوچه'], correct: 0, exp: 'میوه کالری کمتری دارد.' },
    { q: 'HbA1c نشانگر چیست؟', opts: ['میانگین قند چند ماه اخیر', 'قند خون لحظه‌ای', 'فشار خون', 'وزن'], correct: 0, exp: 'HbA1c میانگین قند خون ۲-۳ ماه اخیر را نشان می‌دهد.' },
    { q: 'پروتئین هر گرم چند کیلوکالری دارد؟', opts: ['۴', '۹', '۲', '۷'], correct: 0, exp: 'پروتئین و کربوهیدرات ۴، چربی ۹ کیلوکالری در هر گرم.' },
    { q: 'کدام یک اقتصادی‌ترین منبع پروتئین است؟', opts: ['تخم مرغ', 'گوشت قرمز', 'مرغ', 'ماهی'], correct: 0, exp: 'تخم‌مرغ از نظر قیمت به پروتئین بسیار به‌صرفه است.' },
  ];
  for (const q of questions) {
    insert.run(randomUUID(), q.q, JSON.stringify(q.opts), q.correct, q.exp, now());
  }
  trackEvent('quiz.seeded', null, { questions: questions.length });
}
/** چند متخصص نمونهٔ تأییدشده تا فهرست متخصصان خالی نباشد و اتصال مراجع قابل امتحان باشد */
function seedNutritionists(): void {
  if (!config.enableDemo) return;
  const count = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'nutritionist'").get() as { n: number };
  if (count.n > 0) return;
  const samples = [
    { phone: '09120000021', name: 'دکتر سارا محمدی', province: 'آذربایجان شرقی', city: 'تبریز', specialties: 'کاهش وزن، دیابت، تغذیهٔ ورزشی', price: 250000, bio: 'متخصص تغذیه با ۱۰ سال سابقه؛ برنامهٔ شخصی‌سازی‌شده برای کاهش وزن و کنترل قند خون.' },
    { phone: '09120000022', name: 'دکتر علی رضایی', province: 'تهران', city: 'تهران', specialties: 'عضله‌سازی، تغذیهٔ ورزشی', price: 300000, bio: 'مشاور تغذیهٔ ورزشکاران؛ تمرکز بر عضله‌سازی و عملکرد ورزشی.' },
    { phone: '09120000023', name: 'دکتر مریم حسینی', province: 'اصفهان', city: 'اصفهان', specialties: 'تغذیهٔ کودکان، ثبات وزن', price: 200000, bio: 'متخصص تغذیهٔ خانواده؛ عادت‌های غذایی پایدار و اقتصادی.' },
  ];
  const insertUser = db.prepare(`INSERT INTO users (id, name, phone, role, plan, referral_code, research_consent, created_at) VALUES (?, ?, ?, 'nutritionist', 'pro', ?, 0, ?)`);
  const insertProfile = db.prepare('INSERT INTO nutritionist_profiles (user_id, bio, specialties, province, city, price_irr, avatar_emoji, contact_phone, verified, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)');
  for (const s of samples) {
    const existing = findUserByPhone(s.phone);
    if (existing) continue;
    const id = randomUUID();
    insertUser.run(id, s.name, s.phone, newReferralCode(), now());
    insertProfile.run(id, s.bio, s.specialties, s.province, s.city, s.price, '👩‍⚕️', s.phone, now());
  }
  trackEvent('nutritionist.seeded', null, { count: samples.length });
}

/** مقالات مرتبط با سوالات مسابقهٔ روزانه (پاسخ قبل از بازی در بلاگ قابل مطالعه است) */
function seedQuizArticles(): void {
  const articles = [
    { slug: 'protein-iranian-foods', title: 'پروتئین در غذاهای ایرانی؛ از کباب تا حبوبات', q: 'پروتئین', body: 'کدام غذای ایرانی پروتئین بیشتری دارد؟\n\nکباب و مرغ و ماهی منابع اصلی پروتئین حیوانی هستند. **چلوکباب کوبیده** در هر پرس حدود ۵۰ گرم پروتئین دارد.\n\nحبوبات (عدس، لوبیا، نخود) منابع گیاهی عالی و ارزان‌تر هستند و فیبر هم دارند.\n\n**قیمه و قورمه سبزی** به‌خاطر لوبیا و گوشت، پروتئین متوسط تا خوبی دارند.\n\nتوصیه: پروتئین را در هر وعده تقسیم کنید تا عضله‌سازی و سیری بهتری داشته باشید.' },
    { slug: 'blood-sugar-units', title: 'واحدهای اندازه‌گیری قند خون (mg/dL و mmol/L)', q: 'قند خون', body: 'قند خون معمولاً با **mg/dL** (میلی‌گرم در دسی‌لیتر) گزارش می‌شود.\n\n- ناشتای نرمال: ۷۰ تا ۹۹\n- پیش‌دیابت: ۱۰۰ تا ۱۲۵\n- دیابت: ۱۲۶ یا بیشتر\n\nواحد دیگر mmol/L است که با تقسیم mg/dL بر ۱۸ به‌دست می‌آید.\n\nHbA1c درصد است و میانگین ۲ تا ۳ ماه اخیر را نشان می‌دهد.' },
    { slug: 'calorie-deficit', title: 'کسری کالری؛ اصل اصلی کاهش وزن', q: 'کاهش وزن', body: 'برای کاهش وزن باید **کالری ورودی کمتر از مصرف** باشد؛ به این می‌گویند کسری کالری.\n\nکسری ۳۰۰ تا ۵۰۰ کیلوکالری در روز معمولاً هفتگی حدود نیم کیلو کاهش وزن می‌دهد.\n\nگرسنگی شدید لازم نیست: پروتئین کافی، فیبر و آب زیاد و خواب منظم مهم‌تر از گرسیدن است.' },
    { slug: 'fiber-foods', title: 'فیبر در غذای ایرانی؛ حبوبات و سبزیجات', q: 'فیبر', body: 'فیبر برای سلامت روده، کنترل قند و سیری مهم است.\n\n**عدس، لوبیا، نخود و باقالی** بیشترین فیبر را دارند. سبزیجات، میوه با پوست و نان‌های سبوس‌دار هم منابع خوبی هستند.\n\nهدف روزانه: زن ۲۵ گرم، مرد ۳۸ گرم. مصرف آب را هم زیاد کنید.' },
    { slug: 'low-calorie-snacks', title: 'میان‌وعده‌های کم‌کالری', q: 'میان‌وعده', body: 'برای میان‌وعدهٔ کم‌کالری، **میوه** (سیب، پرتقال، توت‌فرنگی) انتخاب خوبی است.\n\nکیک، چیپس و کلوچه کالری و قند بیشتری دارند.\n\nماست بدون شکر، خیار و یک مشت آجیل کم هم گزینه‌های مناسبی هستند.' },
    { slug: 'hba1c-guide', title: 'HbA1c چیست و چه عددی نرمال است؟', q: 'HbA1c', body: '**HbA1c** میانگین قند خون ۲ تا ۳ ماه اخیر را نشان می‌دهد، نه قند لحظه‌ای.\n\n- نرمال: کمتر از ۵٫۷٪\n- پیش‌دیابت: ۵٫۷ تا ۶٫۴٪\n- دیابت: ۶٫۵٪ یا بیشتر\n\nقند خون ناشتا لحظه‌ای است و با HbA1c فرق دارد.' },
    { slug: 'macros-kcal-per-gram', title: 'کالری هر گرم پروتئین، کربوهیدرات و چربی', q: 'کیلوکالری', body: 'کالری درشت‌مغذی‌ها:\n\n- **پروتئین: ۴ کیلوکالری در هر گرم**\n- **کربوهیدرات: ۴ کیلوکالری**\n- **چربی: ۹ کیلوکالری**\n- الکل: ۷ کیلوکالری\n\nبه‌همین دلیل غذاهای پرچربی کالری بیشتری در حجم کم دارند.' },
    { slug: 'cheap-protein', title: 'ارزان‌ترین منابع پروتئین', q: 'اقتصادی', body: 'اگر بودجه محدود است، **تخم‌مرغ، حبوبات و ماست** از به‌صرفه‌ترین منابع پروتئین هستند.\n\nعدس و لوبیا علاوه بر پروتئین، فیبر و آهن دارند و بسیار ارزان‌تر از گوشت قرمز هستند.\n\nمرغ و ماهی منجمد هم معمولاً از گوشت قرمز ارزان‌تر است.' },
  ];
  const insert = db.prepare('INSERT INTO blog_posts (id, slug, title, excerpt, body_md, cover_emoji, author, published_at, created_at) VALUES (?,?,?,?,?,?,?,?,?)');
  for (const a of articles) {
    const exists = db.prepare('SELECT 1 AS x FROM blog_posts WHERE slug = ?').get(a.slug);
    if (!exists) {
      insert.run(randomUUID(), a.slug, a.title, a.body.slice(0, 160), a.body, '📚', 'بشقاب‌یار', now(), now());
    }
    // اتصال سوال‌های مرتبط با این مقاله
    db.prepare('UPDATE quiz_questions SET article_slug = ? WHERE article_slug IS NULL AND (question LIKE ? OR explanation LIKE ?)').run(a.slug, `%${a.q}%`, `%${a.q}%`);
  }
  // نگاشت دقیق‌تر برای دو سوال خاص
  db.prepare("UPDATE quiz_questions SET article_slug = 'macros-kcal-per-gram' WHERE question LIKE '%هر گرم%'").run();
  db.prepare("UPDATE quiz_questions SET article_slug = 'cheap-protein' WHERE question LIKE '%اقتصادی‌ترین%'").run();
}

export function cleanupExpired(): void {
  const at = now();
  db.prepare('DELETE FROM otp_codes WHERE expires_at < ?').run(new Date(Date.now() - 86_400_000).toISOString());
  db.prepare('DELETE FROM sessions WHERE expires_at < ? OR revoked = 1').run(at);
}
cleanupExpired();
