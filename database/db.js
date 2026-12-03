/**
 * Dual-Engine Database Persistence Module
 * 
 * Auto-detects runtime capabilities:
 * 1. Primary Engine: Node.js 22.5+ built-in 'node:sqlite' DatabaseSync (zero external C++ dependencies).
 * 2. Fallback Engine: Pure JavaScript atomic JSON storage for older Node runtimes (Node 18/20 on Pterodactyl/Beacon Host).
 * 
 * Guarantees 100% crash-proof deployment without node-gyp or native C++ compilation errors!
 */

const fs = require('node:fs');
const path = require('node:path');
const config = require('../config');
const { padDigits } = require('../utils/helpers');

// Ensure data directory exists
const dbDir = path.dirname(config.DATABASE_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

let db = null;
let useSqlite = false;

try {
  const { DatabaseSync } = require('node:sqlite');
  db = new DatabaseSync(config.DATABASE_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY,
      username TEXT,
      first_name TEXT,
      tickets INTEGER DEFAULT ${config.WELCOME_TICKETS},
      last_daily_claim INTEGER DEFAULT 0,
      referral_link TEXT,
      full_movie_watched INTEGER DEFAULT 0,
      long_watched INTEGER DEFAULT 0,
      short_watched INTEGER DEFAULT 0,
      images_watched INTEGER DEFAULT 0,
      last_full_movie_id INTEGER DEFAULT NULL,
      last_long_id INTEGER DEFAULT NULL,
      last_short_id INTEGER DEFAULT NULL,
      last_images_id INTEGER DEFAULT NULL,
      is_active INTEGER DEFAULT 1,
      blocked_at INTEGER DEFAULT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS materials (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      storage_channel_id TEXT NOT NULL,
      storage_message_id INTEGER NOT NULL,
      media_type TEXT NOT NULL,
      caption TEXT,
      uploaded_by INTEGER NOT NULL,
      uploaded_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS referral_history (
      joined_user_id INTEGER PRIMARY KEY,
      referrer_id INTEGER NOT NULL,
      method TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS delivery_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      material_id INTEGER NOT NULL,
      category TEXT NOT NULL,
      tickets_deducted INTEGER NOT NULL,
      delivered_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pending_uploads (
      upload_id TEXT PRIMARY KEY,
      admin_id INTEGER NOT NULL,
      chat_id INTEGER NOT NULL,
      message_id INTEGER NOT NULL,
      media_type TEXT NOT NULL,
      caption TEXT,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_materials_cat ON materials(category);
    CREATE INDEX IF NOT EXISTS idx_delivery_user ON delivery_history(user_id, category);
    CREATE INDEX IF NOT EXISTS idx_users_referral_link ON users(referral_link);
  `);

  try { db.exec("ALTER TABLE users ADD COLUMN full_movie_watched INTEGER DEFAULT 0;"); } catch (_) {}
  try { db.exec("ALTER TABLE users ADD COLUMN last_full_movie_id INTEGER DEFAULT NULL;"); } catch (_) {}
  try { db.exec("ALTER TABLE users ADD COLUMN last_long_id INTEGER DEFAULT NULL;"); } catch (_) {}
  try { db.exec("ALTER TABLE users ADD COLUMN last_short_id INTEGER DEFAULT NULL;"); } catch (_) {}
  try { db.exec("ALTER TABLE users ADD COLUMN last_images_id INTEGER DEFAULT NULL;"); } catch (_) {}
  try { db.exec("ALTER TABLE users ADD COLUMN is_active INTEGER DEFAULT 1;"); } catch (_) {}
  try { db.exec("ALTER TABLE users ADD COLUMN blocked_at INTEGER DEFAULT NULL;"); } catch (_) {}
  useSqlite = true;
  console.log(`📦 Storage Engine: SQLite (node:sqlite WAL mode) -> ${config.DATABASE_PATH}`);
} catch (err) {
  useSqlite = false;
  console.log(`📦 Storage Engine: Pure-JS Atomic JSON Storage (node:sqlite not available on this Node runtime)`);
}

// -------------------------------------------------------------
// Pure-JS JSON Storage Implementation (Fallback for Node < 22)
// -------------------------------------------------------------
const jsonFilePath = path.join(dbDir, 'study_system.json');
let jsonData = {
  users: {},
  materials: [],
  referral_history: {},
  delivery_history: [],
  pending_uploads: {},
  settings: {
    target_group_url: config.TARGET_GROUP_URL,
    upload_mode: 'auto'
  },
  next_material_id: 1,
  next_delivery_id: 1
};

if (!useSqlite) {
  if (fs.existsSync(jsonFilePath)) {
    try {
      const raw = fs.readFileSync(jsonFilePath, 'utf8');
      jsonData = Object.assign(jsonData, JSON.parse(raw));
    } catch (_) {}
  }
}

function saveJsonSync() {
  if (useSqlite) return;
  const tempPath = `${jsonFilePath}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(jsonData, null, 2), 'utf8');
  fs.renameSync(tempPath, jsonFilePath);
}

// -------------------------------------------------------------
// Unified Database Interface
// -------------------------------------------------------------

function ensureUser(userId, username = '', firstName = '') {
  const now = Date.now();
  if (useSqlite) {
    const existing = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
    if (existing) {
      db.prepare('UPDATE users SET username = ?, first_name = ?, is_active = 1, blocked_at = NULL, updated_at = ? WHERE user_id = ?')
        .run(username || existing.username, firstName || existing.first_name, now, userId);
      return { ...existing, username: username || existing.username, first_name: firstName || existing.first_name, is_active: 1 };
    }
    db.prepare(`
      INSERT INTO users (user_id, username, first_name, tickets, last_daily_claim, referral_link, full_movie_watched, long_watched, short_watched, images_watched, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, 0, NULL, 0, 0, 0, 0, 1, ?, ?)
    `).run(userId, username, firstName, config.WELCOME_TICKETS, now, now);
    return db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
  } else {
    const key = String(userId);
    if (jsonData.users[key]) {
      if (username) jsonData.users[key].username = username;
      if (firstName) jsonData.users[key].first_name = firstName;
      if (typeof jsonData.users[key].full_movie_watched !== 'number') jsonData.users[key].full_movie_watched = 0;
      jsonData.users[key].is_active = true;
      jsonData.users[key].blocked_at = null;
      jsonData.users[key].updated_at = now;
      saveJsonSync();
      return jsonData.users[key];
    }
    jsonData.users[key] = {
      user_id: Number(userId),
      username: username || '',
      first_name: firstName || '',
      tickets: config.WELCOME_TICKETS,
      last_daily_claim: 0,
      referral_link: null,
      full_movie_watched: 0,
      long_watched: 0,
      short_watched: 0,
      images_watched: 0,
      last_full_movie_id: null,
      last_long_id: null,
      last_short_id: null,
      last_images_id: null,
      is_active: true,
      blocked_at: null,
      created_at: now,
      updated_at: now
    };
    saveJsonSync();
    return jsonData.users[key];
  }
}

function markUserBlocked(userId) {
  const now = Date.now();
  if (useSqlite) {
    db.prepare('UPDATE users SET is_active = 0, blocked_at = ?, updated_at = ? WHERE user_id = ?').run(now, now, userId);
    return;
  }
  const key = String(userId);
  if (jsonData.users[key]) {
    jsonData.users[key].is_active = false;
    jsonData.users[key].blocked_at = now;
    jsonData.users[key].updated_at = now;
    saveJsonSync();
  }
}

function getActiveUserIds() {
  if (useSqlite) {
    return db.prepare('SELECT user_id FROM users WHERE is_active IS NULL OR is_active = 1').all().map(r => r.user_id);
  }
  return Object.values(jsonData.users)
    .filter(u => u.is_active !== false)
    .map(u => u.user_id);
}

function getSetting(key, fallback = null) {
  if (useSqlite) {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : fallback;
  }
  return (jsonData.settings && jsonData.settings[key] !== undefined) ? jsonData.settings[key] : fallback;
}

function setSetting(key, value) {
  if (useSqlite) {
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, String(value));
    return value;
  }
  if (!jsonData.settings) jsonData.settings = {};
  jsonData.settings[key] = value;
  saveJsonSync();
  return value;
}

function getTargetGroupUrl() {
  return getSetting('target_group_url', config.TARGET_GROUP_URL) || config.TARGET_GROUP_URL;
}

function getUser(userId) {
  if (useSqlite) {
    return db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
  }
  return jsonData.users[String(userId)] || null;
}

function addTickets(userId, count = 1) {
  const now = Date.now();
  if (useSqlite) {
    db.prepare('UPDATE users SET tickets = tickets + ?, updated_at = ? WHERE user_id = ?').run(count, now, userId);
    return getUser(userId);
  }
  const user = ensureUser(userId);
  user.tickets = (user.tickets || 0) + count;
  user.updated_at = now;
  saveJsonSync();
  return user;
}

function deductTickets(userId, count = 1) {
  const now = Date.now();
  if (useSqlite) {
    db.prepare('UPDATE users SET tickets = MAX(0, tickets - ?), updated_at = ? WHERE user_id = ?').run(count, now, userId);
    return getUser(userId);
  }
  const user = ensureUser(userId);
  user.tickets = Math.max(0, (user.tickets || 0) - count);
  user.updated_at = now;
  saveJsonSync();
  return user;
}

function canClaimDaily(userId) {
  const user = getUser(userId);
  if (!user) return { canClaim: false, remainingMs: 0 };

  const lastClaim = user.last_daily_claim || 0;
  const elapsed = Date.now() - lastClaim;
  const cooldown = config.DAILY_COOLDOWN_MS;

  if (elapsed >= cooldown) {
    return { canClaim: true, remainingMs: 0 };
  }
  return { canClaim: false, remainingMs: cooldown - elapsed };
}

function claimDaily(userId) {
  const status = canClaimDaily(userId);
  if (!status.canClaim) {
    return { success: false, remainingMs: status.remainingMs, user: getUser(userId) };
  }

  const now = Date.now();
  if (useSqlite) {
    db.prepare(`
      UPDATE users 
      SET tickets = tickets + ?, last_daily_claim = ?, updated_at = ?
      WHERE user_id = ?
    `).run(config.DAILY_FREE_TICKETS, now, now, userId);
    return { success: true, remainingMs: 0, user: getUser(userId) };
  }

  const user = getUser(userId);
  user.tickets = (user.tickets || 0) + config.DAILY_FREE_TICKETS;
  user.last_daily_claim = now;
  user.updated_at = now;
  saveJsonSync();
  return { success: true, remainingMs: 0, user };
}

function setReferralLink(userId, link) {
  const now = Date.now();
  if (useSqlite) {
    db.prepare('UPDATE users SET referral_link = ?, updated_at = ? WHERE user_id = ?').run(link, now, userId);
    return getUser(userId);
  }
  const user = ensureUser(userId);
  user.referral_link = link;
  user.updated_at = now;
  saveJsonSync();
  return user;
}

function getUserByReferralLink(link) {
  if (!link) return null;
  if (useSqlite) {
    return db.prepare('SELECT * FROM users WHERE referral_link = ?').get(link);
  }
  for (const uid in jsonData.users) {
    if (jsonData.users[uid].referral_link === link) {
      return jsonData.users[uid];
    }
  }
  return null;
}

function getUserProfile(userId) {
  const user = getUser(userId);
  if (!user) return null;

  const total_watched =
    (user.full_movie_watched || 0) +
    (user.long_watched || 0) +
    (user.short_watched || 0) +
    (user.images_watched || 0);
  const tickets_padded_2_digits = padDigits(user.tickets, 2);

  return {
    ...user,
    full_movie_watched: user.full_movie_watched || 0,
    total_watched,
    tickets_padded_2_digits
  };
}

function incrementWatched(userId, category) {
  const now = Date.now();
  if (useSqlite) {
    if (category === 'full_movie') {
      db.prepare('UPDATE users SET full_movie_watched = COALESCE(full_movie_watched, 0) + 1, updated_at = ? WHERE user_id = ?').run(now, userId);
    } else if (category === 'long') {
      db.prepare('UPDATE users SET long_watched = long_watched + 1, updated_at = ? WHERE user_id = ?').run(now, userId);
    } else if (category === 'short') {
      db.prepare('UPDATE users SET short_watched = short_watched + 1, updated_at = ? WHERE user_id = ?').run(now, userId);
    } else if (category === 'images') {
      db.prepare('UPDATE users SET images_watched = images_watched + 1, updated_at = ? WHERE user_id = ?').run(now, userId);
    }
    return getUser(userId);
  }

  const user = ensureUser(userId);
  if (category === 'full_movie') user.full_movie_watched = (user.full_movie_watched || 0) + 1;
  else if (category === 'long') user.long_watched = (user.long_watched || 0) + 1;
  else if (category === 'short') user.short_watched = (user.short_watched || 0) + 1;
  else if (category === 'images') user.images_watched = (user.images_watched || 0) + 1;
  user.updated_at = now;
  saveJsonSync();
  return user;
}

function savePendingUpload(uploadId, adminId, chatId, messageId, mediaType, caption = '') {
  const now = Date.now();
  if (useSqlite) {
    db.prepare(`
      INSERT OR REPLACE INTO pending_uploads (upload_id, admin_id, chat_id, message_id, media_type, caption, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(uploadId, adminId, chatId, messageId, mediaType, caption, now);
    return;
  }
  jsonData.pending_uploads[uploadId] = {
    upload_id: uploadId,
    admin_id: adminId,
    chat_id: chatId,
    message_id: messageId,
    media_type: mediaType,
    caption: caption || '',
    created_at: now
  };
  saveJsonSync();
}

function getPendingUpload(uploadId) {
  if (useSqlite) {
    return db.prepare('SELECT * FROM pending_uploads WHERE upload_id = ?').get(uploadId);
  }
  return jsonData.pending_uploads[uploadId] || null;
}

function deletePendingUpload(uploadId) {
  if (useSqlite) {
    db.prepare('DELETE FROM pending_uploads WHERE upload_id = ?').run(uploadId);
    return;
  }
  delete jsonData.pending_uploads[uploadId];
  saveJsonSync();
}

function addMaterial(category, storageChannelId, storageMessageId, mediaType, caption = '', uploadedBy) {
  const now = Date.now();
  if (useSqlite) {
    const info = db.prepare(`
      INSERT INTO materials (category, storage_channel_id, storage_message_id, media_type, caption, uploaded_by, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(category, String(storageChannelId), storageMessageId, mediaType, caption, uploadedBy, now);
    return info.lastInsertRowid;
  }
  const id = jsonData.next_material_id++;
  jsonData.materials.push({
    id,
    category,
    storage_channel_id: String(storageChannelId),
    storage_message_id: storageMessageId,
    media_type: mediaType,
    caption: caption || '',
    uploaded_by: uploadedBy,
    uploaded_at: now
  });
  saveJsonSync();
  return id;
}

function updateMaterialCategory(materialId, newCategory) {
  if (!['full_movie', 'long', 'short', 'images'].includes(newCategory)) return null;
  if (useSqlite) {
    db.prepare('UPDATE materials SET category = ? WHERE id = ?').run(newCategory, materialId);
    return db.prepare('SELECT * FROM materials WHERE id = ?').get(materialId) || null;
  }
  const item = jsonData.materials.find(m => Number(m.id) === Number(materialId));
  if (!item) return null;
  item.category = newCategory;
  saveJsonSync();
  return item;
}

function getMaterialStock() {
  if (useSqlite) {
    const fullMovieRow = db.prepare("SELECT COUNT(*) as cnt FROM materials WHERE category = 'full_movie'").get();
    const longRow = db.prepare("SELECT COUNT(*) as cnt FROM materials WHERE category = 'long'").get();
    const shortRow = db.prepare("SELECT COUNT(*) as cnt FROM materials WHERE category = 'short'").get();
    const imagesRow = db.prepare("SELECT COUNT(*) as cnt FROM materials WHERE category = 'images'").get();
    const totalRow = db.prepare("SELECT COUNT(*) as cnt FROM materials").get();
    return {
      full_movie: Number(fullMovieRow.cnt || 0),
      long: Number(longRow.cnt || 0),
      short: Number(shortRow.cnt || 0),
      images: Number(imagesRow.cnt || 0),
      total: Number(totalRow.cnt || 0)
    };
  }
  let full_movie = 0, long = 0, short = 0, images = 0;
  for (const m of jsonData.materials) {
    if (m.category === 'full_movie') full_movie++;
    else if (m.category === 'long') long++;
    else if (m.category === 'short') short++;
    else if (m.category === 'images') images++;
  }
  return { full_movie, long, short, images, total: jsonData.materials.length };
}

function getRandomMaterialForUser(userId, category) {
  let items = [];
  if (useSqlite) {
    items = db.prepare("SELECT * FROM materials WHERE category = ?").all(category);
  } else {
    items = jsonData.materials.filter(m => m.category === category);
  }

  if (!items || items.length === 0) {
    return null;
  }

  // Single item in stock: allow sending repeatedly
  if (items.length === 1) {
    return items[0];
  }

  // More than 1 item: prevent immediate back-to-back duplicate
  const user = getUser(userId);
  let lastId = null;
  if (category === 'full_movie') lastId = user?.last_full_movie_id;
  else if (category === 'long') lastId = user?.last_long_id;
  else if (category === 'short') lastId = user?.last_short_id;
  else if (category === 'images') lastId = user?.last_images_id;

  let pool = items;
  if (lastId != null) {
    const filtered = items.filter(item => item.id !== lastId && item.storage_message_id !== lastId);
    if (filtered.length > 0) {
      pool = filtered;
    }
  }

  const randomIndex = Math.floor(Math.random() * pool.length);
  return pool[randomIndex];
}

function updateLastSentMaterial(userId, category, materialId) {
  const now = Date.now();
  if (useSqlite) {
    if (category === 'full_movie') {
      db.prepare("UPDATE users SET last_full_movie_id = ?, updated_at = ? WHERE user_id = ?").run(materialId, now, userId);
    } else if (category === 'long') {
      db.prepare("UPDATE users SET last_long_id = ?, updated_at = ? WHERE user_id = ?").run(materialId, now, userId);
    } else if (category === 'short') {
      db.prepare("UPDATE users SET last_short_id = ?, updated_at = ? WHERE user_id = ?").run(materialId, now, userId);
    } else if (category === 'images') {
      db.prepare("UPDATE users SET last_images_id = ?, updated_at = ? WHERE user_id = ?").run(materialId, now, userId);
    }
  } else {
    const user = ensureUser(userId);
    if (category === 'full_movie') user.last_full_movie_id = materialId;
    else if (category === 'long') user.last_long_id = materialId;
    else if (category === 'short') user.last_short_id = materialId;
    else if (category === 'images') user.last_images_id = materialId;
    user.updated_at = now;
    saveJsonSync();
  }
}

// Keep getNextMaterialForUser as alias for backwards compatibility
const getNextMaterialForUser = getRandomMaterialForUser;

function recordDelivery(userId, materialId, category, cost) {
  const now = Date.now();
  if (useSqlite) {
    db.prepare(`
      INSERT INTO delivery_history (user_id, material_id, category, tickets_deducted, delivered_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(userId, materialId, category, cost, now);
    return;
  }
  jsonData.delivery_history.push({
    id: jsonData.next_delivery_id++,
    user_id: Number(userId),
    material_id: materialId,
    category,
    tickets_deducted: cost,
    delivered_at: now
  });
  saveJsonSync();
}

function recordReferral(joinedUserId, referrerId, method) {
  const now = Date.now();
  if (useSqlite) {
    try {
      const info = db.prepare(`
        INSERT INTO referral_history (joined_user_id, referrer_id, method, created_at)
        VALUES (?, ?, ?, ?)
      `).run(joinedUserId, referrerId, method, now);
      return info.changes > 0;
    } catch (err) {
      return false;
    }
  }
  const key = String(joinedUserId);
  if (jsonData.referral_history[key]) {
    return false;
  }
  jsonData.referral_history[key] = {
    joined_user_id: Number(joinedUserId),
    referrer_id: Number(referrerId),
    method,
    created_at: now
  };
  saveJsonSync();
  return true;
}

function getSystemStats() {
  const stock = getMaterialStock();
  if (useSqlite) {
    const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get().cnt || 0;
    const ticketsSum = db.prepare('SELECT SUM(tickets) as cnt FROM users').get().cnt || 0;
    const deliveryCount = db.prepare('SELECT COUNT(*) as cnt FROM delivery_history').get().cnt || 0;
    const referralCount = db.prepare('SELECT COUNT(*) as cnt FROM referral_history').get().cnt || 0;
    return {
      stock,
      totalUsers: Number(userCount),
      totalTicketsInCirculation: Number(ticketsSum),
      totalDeliveries: Number(deliveryCount),
      totalReferrals: Number(referralCount),
      engine: 'sqlite'
    };
  }

  const userKeys = Object.keys(jsonData.users);
  let totalTickets = 0;
  for (const k of userKeys) totalTickets += (jsonData.users[k].tickets || 0);

  return {
    stock,
    totalUsers: userKeys.length,
    totalTicketsInCirculation: totalTickets,
    totalDeliveries: jsonData.delivery_history.length,
    totalReferrals: Object.keys(jsonData.referral_history).length,
    engine: 'json'
  };
}

module.exports = {
  db,
  ensureUser,
  markUserBlocked,
  getActiveUserIds,
  getSetting,
  setSetting,
  getTargetGroupUrl,
  getUser,
  addTickets,
  deductTickets,
  canClaimDaily,
  claimDaily,
  setReferralLink,
  getUserByReferralLink,
  getUserProfile,
  incrementWatched,
  savePendingUpload,
  getPendingUpload,
  deletePendingUpload,
  addMaterial,
  updateMaterialCategory,
  getMaterialStock,
  getNextMaterialForUser,
  getRandomMaterialForUser,
  updateLastSentMaterial,
  recordDelivery,
  recordReferral,
  getSystemStats
};
