/**
 * Production-Ready 2-Bot Telegram Study & Uploader System
 * Unified Entry Point for Beacon Host / Pterodactyl Panel / Linux / Termux
 * 
 * Features:
 * - Admin Uploader Bot (@UploadVideo82o8_bot): Instant Auto-Categorization (Short <=60s, Long >60s, Images/Photos)
 *   with batch-forward queuing, automatic channel storage copy, and live stock confirmations.
 * - Main Ticket Study Bot (@EducatePeoples767_bot): Random content selection (repeats allowed, immediate back-to-back
 *   duplicate prevention via last_sent_message_id), flexible regex button matching, cached force-join gate,
 *   diagnostic protect_content copyMessage delivery, welcome bonus, daily free tickets, and referral tracking.
 * - Dual Database Engine: Built-in node:sqlite (WAL mode) with seamless pure-JS JSON fallback.
 * - HTTP Health-Check Server: Binds to process.env.PORT || 3000 (with auto-fallback).
 * - Crash-proof webhook cleanup and 409 conflict resilience.
 */

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Telegraf, Markup } = require('telegraf');

// ============================================================================
// 1. HARDCODED SYSTEM CONFIGURATION
// ============================================================================
const config = {
  MAIN_BOT_TOKEN: process.env.MAIN_BOT_TOKEN || "9086192394:AAF2c1imsOoE8mnjNodwaOb2nB4QboK_T8k",
  UPLOADER_BOT_TOKEN: process.env.UPLOADER_BOT_TOKEN || "9128031733:AAFMm_Fe2J_Rzwom62gkQS1z6NY1p0zYQzY",
  ADMIN_IDS: [2025106353],
  STORAGE_CHANNEL_ID: process.env.STORAGE_CHANNEL_ID || "-1005809703056",
  REFERRAL_GROUP_ID: process.env.REFERRAL_GROUP_ID || "-1003974731830",
  DATABASE_PATH: process.env.DATABASE_PATH || path.join(__dirname, 'data', 'study_system.sqlite'),

  // Permanent Static Force-Join Groups with Supergroup Migration IDs
  FORCE_JOIN_GROUPS: [
    {
      id: "-5433637284",
      migratedId: "-1006033731486",
      name: "TimePass",
      buttonText: "📢 Join Group 1 (TimePass)",
      inviteLink: "https://t.me/+CgnwS3PshlczODVl"
    },
    {
      id: "-5372169182",
      migratedId: "-1005724429292",
      name: "Your Ex",
      buttonText: "📢 Join Group 2 (Your Ex)",
      inviteLink: "https://t.me/+isBWOZ9qQqNlMjM1"
    }
  ],

  TICKET_COSTS: {
    long: 3,     // 🎬 Long Lectures [3 🎫]
    short: 2,    // ⚡ Short Classes [2 🎫]
    images: 1    // 🖼️ Image Diagrams [1 🎫]
  },
  WELCOME_TICKETS: 3,
  DAILY_FREE_TICKETS: 1,
  DAILY_COOLDOWN_MS: 24 * 60 * 60 * 1000 // 24 hours
};

// ============================================================================
// 2. HELPER UTILITIES
// ============================================================================
function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCooldown(remainingMs) {
  if (remainingMs <= 0) return '0m left';
  const totalMinutes = Math.ceil(remainingMs / (60 * 1000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours > 0 ? `${hours}h ${minutes}m left` : `${minutes}m left`;
}

function formatCategory(category) {
  switch (category) {
    case 'long': return '🎬 Long Lectures';
    case 'short': return '⚡ Short Classes';
    case 'images': return '🖼️ Image Diagrams';
    default: return category;
  }
}

function padDigits(num, size = 2) {
  return String(num ?? 0).padStart(size, '0');
}

// ============================================================================
// 3. PERSISTENT DUAL DATABASE ENGINE (SQLite + Pure-JS JSON Fallback)
// ============================================================================
const dbDir = path.dirname(config.DATABASE_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

let sqliteDb = null;
let useSqlite = false;

try {
  const { DatabaseSync } = require('node:sqlite');
  sqliteDb = new DatabaseSync(config.DATABASE_PATH);
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec('PRAGMA synchronous = NORMAL;');

  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY,
      username TEXT,
      first_name TEXT,
      tickets INTEGER DEFAULT ${config.WELCOME_TICKETS},
      last_daily_claim INTEGER DEFAULT 0,
      referral_link TEXT,
      long_watched INTEGER DEFAULT 0,
      short_watched INTEGER DEFAULT 0,
      images_watched INTEGER DEFAULT 0,
      last_long_id INTEGER DEFAULT NULL,
      last_short_id INTEGER DEFAULT NULL,
      last_images_id INTEGER DEFAULT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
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

    CREATE INDEX IF NOT EXISTS idx_materials_cat ON materials(category);
    CREATE INDEX IF NOT EXISTS idx_delivery_user ON delivery_history(user_id, category);
  `);

  // Ensure last_sent columns exist in older SQLite database tables
  try { sqliteDb.exec("ALTER TABLE users ADD COLUMN last_long_id INTEGER DEFAULT NULL;"); } catch (_) {}
  try { sqliteDb.exec("ALTER TABLE users ADD COLUMN last_short_id INTEGER DEFAULT NULL;"); } catch (_) {}
  try { sqliteDb.exec("ALTER TABLE users ADD COLUMN last_images_id INTEGER DEFAULT NULL;"); } catch (_) {}

  useSqlite = true;
} catch (_) {
  useSqlite = false;
}

// JSON Fallback Storage
const jsonFilePath = path.join(dbDir, 'study_system.json');
let jsonData = {
  users: {},
  materials: [],
  referral_history: {},
  delivery_history: [],
  next_material_id: 1,
  next_delivery_id: 1
};

if (!useSqlite && fs.existsSync(jsonFilePath)) {
  try {
    jsonData = Object.assign(jsonData, JSON.parse(fs.readFileSync(jsonFilePath, 'utf8')));
  } catch (_) {}
}

function saveJsonSync() {
  if (useSqlite) return;
  const tempPath = `${jsonFilePath}.${Date.now()}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(jsonData, null, 2), 'utf8');
  fs.renameSync(tempPath, jsonFilePath);
}

const db = {
  ensureUser(userId, username = '', firstName = '') {
    const now = Date.now();
    if (useSqlite) {
      const existing = sqliteDb.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
      if (existing) {
        sqliteDb.prepare('UPDATE users SET username = ?, first_name = ?, updated_at = ? WHERE user_id = ?')
          .run(username || existing.username, firstName || existing.first_name, now, userId);
        return { ...existing, username: username || existing.username, first_name: firstName || existing.first_name };
      }
      sqliteDb.prepare(`
        INSERT INTO users (user_id, username, first_name, tickets, last_daily_claim, referral_link, long_watched, short_watched, images_watched, last_long_id, last_short_id, last_images_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, 0, NULL, 0, 0, 0, NULL, NULL, NULL, ?, ?)
      `).run(userId, username, firstName, config.WELCOME_TICKETS, now, now);
      return sqliteDb.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
    } else {
      const key = String(userId);
      if (jsonData.users[key]) {
        if (username) jsonData.users[key].username = username;
        if (firstName) jsonData.users[key].first_name = firstName;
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
        long_watched: 0,
        short_watched: 0,
        images_watched: 0,
        last_long_id: null,
        last_short_id: null,
        last_images_id: null,
        created_at: now,
        updated_at: now
      };
      saveJsonSync();
      return jsonData.users[key];
    }
  },

  getUser(userId) {
    if (useSqlite) {
      return sqliteDb.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
    }
    return jsonData.users[String(userId)] || null;
  },

  addTickets(userId, count = 1) {
    const now = Date.now();
    if (useSqlite) {
      sqliteDb.prepare('UPDATE users SET tickets = tickets + ?, updated_at = ? WHERE user_id = ?').run(count, now, userId);
      return this.getUser(userId);
    }
    const user = this.ensureUser(userId);
    user.tickets = (user.tickets || 0) + count;
    user.updated_at = now;
    saveJsonSync();
    return user;
  },

  deductTickets(userId, count = 1) {
    const now = Date.now();
    if (useSqlite) {
      sqliteDb.prepare('UPDATE users SET tickets = MAX(0, tickets - ?), updated_at = ? WHERE user_id = ?').run(count, now, userId);
      return this.getUser(userId);
    }
    const user = this.ensureUser(userId);
    user.tickets = Math.max(0, (user.tickets || 0) - count);
    user.updated_at = now;
    saveJsonSync();
    return user;
  },

  canClaimDaily(userId) {
    const user = this.getUser(userId);
    if (!user) return { canClaim: false, remainingMs: 0 };
    const lastClaim = user.last_daily_claim || 0;
    const elapsed = Date.now() - lastClaim;
    if (elapsed >= config.DAILY_COOLDOWN_MS) {
      return { canClaim: true, remainingMs: 0 };
    }
    return { canClaim: false, remainingMs: config.DAILY_COOLDOWN_MS - elapsed };
  },

  claimDaily(userId) {
    const status = this.canClaimDaily(userId);
    if (!status.canClaim) {
      return { success: false, remainingMs: status.remainingMs, user: this.getUser(userId) };
    }
    const now = Date.now();
    if (useSqlite) {
      sqliteDb.prepare(`
        UPDATE users 
        SET tickets = tickets + ?, last_daily_claim = ?, updated_at = ?
        WHERE user_id = ?
      `).run(config.DAILY_FREE_TICKETS, now, now, userId);
      return { success: true, remainingMs: 0, user: this.getUser(userId) };
    }
    const user = this.getUser(userId);
    user.tickets = (user.tickets || 0) + config.DAILY_FREE_TICKETS;
    user.last_daily_claim = now;
    user.updated_at = now;
    saveJsonSync();
    return { success: true, remainingMs: 0, user };
  },

  setReferralLink(userId, link) {
    const now = Date.now();
    if (useSqlite) {
      sqliteDb.prepare('UPDATE users SET referral_link = ?, updated_at = ? WHERE user_id = ?').run(link, now, userId);
      return this.getUser(userId);
    }
    const user = this.ensureUser(userId);
    user.referral_link = link;
    user.updated_at = now;
    saveJsonSync();
    return user;
  },

  getUserByReferralLink(link) {
    if (!link) return null;
    if (useSqlite) {
      return sqliteDb.prepare('SELECT * FROM users WHERE referral_link = ?').get(link);
    }
    for (const uid in jsonData.users) {
      if (jsonData.users[uid].referral_link === link) {
        return jsonData.users[uid];
      }
    }
    return null;
  },

  getUserProfile(userId) {
    const user = this.getUser(userId);
    if (!user) return null;
    const total_watched = (user.long_watched || 0) + (user.short_watched || 0) + (user.images_watched || 0);
    return {
      ...user,
      total_watched,
      tickets_padded_2_digits: padDigits(user.tickets, 2)
    };
  },

  incrementWatched(userId, category) {
    const now = Date.now();
    if (useSqlite) {
      if (category === 'long') {
        sqliteDb.prepare('UPDATE users SET long_watched = long_watched + 1, updated_at = ? WHERE user_id = ?').run(now, userId);
      } else if (category === 'short') {
        sqliteDb.prepare('UPDATE users SET short_watched = short_watched + 1, updated_at = ? WHERE user_id = ?').run(now, userId);
      } else if (category === 'images') {
        sqliteDb.prepare('UPDATE users SET images_watched = images_watched + 1, updated_at = ? WHERE user_id = ?').run(now, userId);
      }
      return this.getUser(userId);
    }
    const user = this.ensureUser(userId);
    if (category === 'long') user.long_watched = (user.long_watched || 0) + 1;
    else if (category === 'short') user.short_watched = (user.short_watched || 0) + 1;
    else if (category === 'images') user.images_watched = (user.images_watched || 0) + 1;
    user.updated_at = now;
    saveJsonSync();
    return user;
  },

  addMaterial(category, storageChannelId, storageMessageId, mediaType, caption = '', uploadedBy) {
    const now = Date.now();
    if (useSqlite) {
      const info = sqliteDb.prepare(`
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
  },

  getMaterialStock() {
    if (useSqlite) {
      const longRow = sqliteDb.prepare("SELECT COUNT(*) as cnt FROM materials WHERE category = 'long'").get();
      const shortRow = sqliteDb.prepare("SELECT COUNT(*) as cnt FROM materials WHERE category = 'short'").get();
      const imagesRow = sqliteDb.prepare("SELECT COUNT(*) as cnt FROM materials WHERE category = 'images'").get();
      const totalRow = sqliteDb.prepare("SELECT COUNT(*) as cnt FROM materials").get();
      return {
        long: Number(longRow.cnt || 0),
        short: Number(shortRow.cnt || 0),
        images: Number(imagesRow.cnt || 0),
        total: Number(totalRow.cnt || 0)
      };
    }
    let long = 0, short = 0, images = 0;
    for (const m of jsonData.materials) {
      if (m.category === 'long') long++;
      else if (m.category === 'short') short++;
      else if (m.category === 'images') images++;
    }
    return { long, short, images, total: jsonData.materials.length };
  },

  /**
   * Random Content Selector (Allows Repeats, Blocks Immediate Back-to-Back Duplicates)
   * - If category has only 1 item, allows sending that single item.
   * - If category has >1 items, filters out the last sent item for this user so they never get the same item twice in a row.
   */
  getRandomMaterialForUser(userId, category) {
    let items = [];
    if (useSqlite) {
      items = sqliteDb.prepare("SELECT * FROM materials WHERE category = ?").all(category);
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
    const user = this.getUser(userId);
    let lastId = null;
    if (category === 'long') lastId = user?.last_long_id;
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
  },

  /**
   * Track the last delivered material ID for this user in this category
   */
  updateLastSentMaterial(userId, category, materialId) {
    const now = Date.now();
    if (useSqlite) {
      if (category === 'long') {
        sqliteDb.prepare("UPDATE users SET last_long_id = ?, updated_at = ? WHERE user_id = ?").run(materialId, now, userId);
      } else if (category === 'short') {
        sqliteDb.prepare("UPDATE users SET last_short_id = ?, updated_at = ? WHERE user_id = ?").run(materialId, now, userId);
      } else if (category === 'images') {
        sqliteDb.prepare("UPDATE users SET last_images_id = ?, updated_at = ? WHERE user_id = ?").run(materialId, now, userId);
      }
    } else {
      const user = this.ensureUser(userId);
      if (category === 'long') user.last_long_id = materialId;
      else if (category === 'short') user.last_short_id = materialId;
      else if (category === 'images') user.last_images_id = materialId;
      user.updated_at = now;
      saveJsonSync();
    }
  },

  recordDelivery(userId, materialId, category, cost) {
    const now = Date.now();
    if (useSqlite) {
      sqliteDb.prepare(`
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
  },

  recordReferral(joinedUserId, referrerId, method) {
    const now = Date.now();
    if (useSqlite) {
      try {
        const info = sqliteDb.prepare(`
          INSERT INTO referral_history (joined_user_id, referrer_id, method, created_at)
          VALUES (?, ?, ?, ?)
        `).run(joinedUserId, referrerId, method, now);
        return info.changes > 0;
      } catch (_) {
        return false;
      }
    }
    const key = String(joinedUserId);
    if (jsonData.referral_history[key]) return false;
    jsonData.referral_history[key] = {
      joined_user_id: Number(joinedUserId),
      referrer_id: Number(referrerId),
      method,
      created_at: now
    };
    saveJsonSync();
    return true;
  },

  getSystemStats() {
    const stock = this.getMaterialStock();
    if (useSqlite) {
      const userCount = sqliteDb.prepare('SELECT COUNT(*) as cnt FROM users').get().cnt || 0;
      const ticketsSum = sqliteDb.prepare('SELECT SUM(tickets) as cnt FROM users').get().cnt || 0;
      const deliveryCount = sqliteDb.prepare('SELECT COUNT(*) as cnt FROM delivery_history').get().cnt || 0;
      const referralCount = sqliteDb.prepare('SELECT COUNT(*) as cnt FROM referral_history').get().cnt || 0;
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
};

// ============================================================================
// 4. BOT 1: ADMIN UPLOADER BOT (Auto-Categorization & Batch Queuing)
// ============================================================================
const uploaderBot = new Telegraf(config.UPLOADER_BOT_TOKEN);

// Global Error Handler
uploaderBot.catch((err, ctx) => {
  console.error(`❌ UploaderBot error on update [${ctx?.updateType}]:`, err.message);
});

// Admin Access Control Middleware
uploaderBot.use(async (ctx, next) => {
  const userId = ctx.from?.id;
  if (!userId || !config.ADMIN_IDS.includes(Number(userId))) {
    if (ctx.callbackQuery) {
      return ctx.answerCbQuery("⛔ Access Denied: Admin authorization required.", { show_alert: true });
    }
    return ctx.reply("⛔ Access Denied: You are not authorized to use this Admin Uploader Bot.");
  }
  return next();
});

uploaderBot.command('start', async (ctx) => {
  const adminName = escapeHtml(ctx.from.first_name || 'Admin');
  await ctx.reply(
    `👋 <b>Welcome, ${adminName}!</b>\n\n` +
    `⚡ <b>Auto-Categorization is ACTIVE!</b>\n` +
    `Simply send or forward any media files (individual or in bulk):\n\n` +
    `• <b>Video &lt;= 60s:</b> Auto-saved to ⚡ <b>Short Classes [2 🎫]</b>\n` +
    `• <b>Video &gt; 60s:</b> Auto-saved to 🎬 <b>Long Lectures [3 🎫]</b>\n` +
    `• <b>Photos & Images:</b> Auto-saved to 🖼️ <b>Image Diagrams [1 🎫]</b>\n\n` +
    `Media is immediately copied to the Storage Channel (stripping forward tags) without needing manual button clicks.\n\n` +
    `📊 Type /stats at any time to view current inventory.`,
    { parse_mode: 'HTML' }
  );
});

uploaderBot.command('stats', async (ctx) => {
  const stats = db.getSystemStats();
  const stock = stats.stock;

  await ctx.reply(
    `📊 <b>STUDY SYSTEM DASHBOARD</b> 📊\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📁 <b>Uploaded Materials Inventory:</b>\n` +
    `🎬 Long Lectures [3 🎫]: <b>${stock.long}</b> files\n` +
    `⚡ Short Classes [2 🎫]: <b>${stock.short}</b> files\n` +
    `🖼️ Image Diagrams [1 🎫]: <b>${stock.images}</b> files\n` +
    `📦 Total Stock: <b>${stock.total}</b> materials\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👥 <b>Student & Bot Metrics:</b>\n` +
    `👤 Registered Students: <b>${stats.totalUsers}</b>\n` +
    `🎫 Active Tickets in Circulation: <b>${stats.totalTicketsInCirculation}</b>\n` +
    `🎓 Total Deliveries Completed: <b>${stats.totalDeliveries}</b>\n` +
    `🤝 Successful Referrals: <b>${stats.totalReferrals}</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━`,
    { parse_mode: 'HTML' }
  );
});

// Serial Execution Queue for safe batch uploads
let uploadQueue = Promise.resolve();
function enqueueUpload(task) {
  uploadQueue = uploadQueue.then(task).catch(err => {
    console.error('Upload queue error:', err);
  });
  return uploadQueue;
}

// Media Auto-Categorization Listener
uploaderBot.on(['video', 'photo', 'document', 'animation', 'video_note'], async (ctx) => {
  enqueueUpload(async () => {
    let category = '';
    let categoryName = '';
    let mediaType = 'unknown';
    let durationText = '';

    const msg = ctx.message;

    if (msg.video) {
      mediaType = 'video';
      const duration = msg.video.duration || 0;
      if (duration <= 60) {
        category = 'short';
        categoryName = '⚡ Short Classes [2 🎫]';
        durationText = `${duration}s`;
      } else {
        category = 'long';
        categoryName = '🎬 Long Lectures [3 🎫]';
        durationText = `${Math.floor(duration / 60)}m ${duration % 60}s`;
      }
    } else if (msg.video_note) {
      mediaType = 'video_note';
      const duration = msg.video_note.duration || 0;
      category = 'short';
      categoryName = '⚡ Short Classes [2 🎫]';
      durationText = `${duration}s (Video Note)`;
    } else if (msg.animation) {
      mediaType = 'animation';
      const duration = msg.animation.duration || 0;
      category = 'short';
      categoryName = '⚡ Short Classes [2 🎫]';
      durationText = `${duration}s (GIF/Animation)`;
    } else if (msg.photo) {
      mediaType = 'photo';
      category = 'images';
      categoryName = '🖼️ Image Diagrams [1 🎫]';
      durationText = 'High-Res Photo';
    } else if (msg.document) {
      mediaType = 'document';
      const mime = (msg.document.mime_type || '').toLowerCase();
      if (mime.startsWith('image/')) {
        category = 'images';
        categoryName = '🖼️ Image Diagrams [1 🎫]';
        durationText = `Image Doc (${mime})`;
      } else if (mime.startsWith('video/')) {
        category = 'long';
        categoryName = '🎬 Long Lectures [3 🎫]';
        durationText = `Video Doc (${mime})`;
      } else {
        category = 'images';
        categoryName = '🖼️ Image Diagrams [1 🎫]';
        durationText = `Document (${mime || 'file'})`;
      }
    }

    try {
      // 1. Copy message directly to Storage Channel (strips forward tags)
      const copied = await ctx.telegram.copyMessage(
        config.STORAGE_CHANNEL_ID,
        ctx.chat.id,
        ctx.message.message_id
      );

      // 2. Persist to shared database
      db.addMaterial(
        category,
        config.STORAGE_CHANNEL_ID,
        copied.message_id,
        mediaType,
        ctx.message.caption || '',
        ctx.from.id
      );

      const stock = db.getMaterialStock();

      await ctx.reply(
        `✅ <b>Media Auto-Categorized & Stored!</b>\n\n` +
        `📂 <b>Category:</b> ${categoryName}\n` +
        `🆔 <b>Storage Message ID:</b> <code>#${copied.message_id}</code>\n` +
        `⏱️ <b>Media Info:</b> <code>${durationText}</code>\n\n` +
        `📊 <b>Stock in this Category:</b> <b>${stock[category]}</b> files\n` +
        `📁 <b>Total Materials in System:</b> <b>${stock.total}</b> files`,
        {
          parse_mode: 'HTML',
          reply_to_message_id: ctx.message.message_id
        }
      );
    } catch (err) {
      console.error(`❌ UploaderBot error copying to storage channel:`, err);
      await ctx.reply(
        `❌ <b>Upload Error:</b>\n<code>${escapeHtml(err.message)}</code>\n\n` +
        `💡 <i>Make sure the Uploader Bot (<code>@UploadVideo82o8_bot</code>) is an Administrator in Channel <code>${config.STORAGE_CHANNEL_ID}</code> with permission to post messages!</i>`,
        {
          parse_mode: 'HTML',
          reply_to_message_id: ctx.message.message_id
        }
      );
    }
  });
});

// ============================================================================
// 5. BOT 2: MAIN TICKET STUDY BOT (Optimized Delivery & Gate Verification)
// ============================================================================
const mainBot = new Telegraf(config.MAIN_BOT_TOKEN);

// Global Error Handler
mainBot.catch((err, ctx) => {
  console.error(`❌ MainBot error on update [${ctx?.updateType}]:`, err.message);
});

// Bottom Persistent Reply Keyboard
const mainReplyKeyboard = Markup.keyboard([
  ['Long Lectures [ 3 🎫 ]'],
  ['Short Classes [ 2 🎫 ]'],
  ['Image diagrams [ 1 🎫 ]'],
  ['Student Profile']
]).resize().persistent();

// In-Memory Fast Verification Cache (5-minute TTL to avoid slow Telegram API calls on every button tap)
const verifiedUsersCache = new Map();
const VERIFIED_TTL_MS = 5 * 60 * 1000;

function isCachedMember(userId) {
  const ts = verifiedUsersCache.get(userId);
  if (ts && (Date.now() - ts < VERIFIED_TTL_MS)) {
    return true;
  }
  return false;
}

function setCachedMember(userId) {
  verifiedUsersCache.set(userId, Date.now());
}

/**
 * Fast Force-Join Membership Checker with 3.5s timeout
 */
async function checkForceJoin(telegram, userId) {
  if (isCachedMember(userId)) {
    return { isMember: true, missingGroups: [] };
  }

  const missingGroups = [];

  for (const group of config.FORCE_JOIN_GROUPS) {
    const targetChatId = group.migratedId || group.id;
    try {
      const member = await Promise.race([
        telegram.getChatMember(targetChatId, userId),
        new Promise((_, reject) => setTimeout(() => reject(new Error('TIMEOUT')), 3500))
      ]);
      const isAllowed = ['creator', 'administrator', 'member'].includes(member.status);
      if (!isAllowed) {
        missingGroups.push(group);
      }
    } catch (err) {
      const newChatId = err.response?.parameters?.migrate_to_chat_id || err.parameters?.migrate_to_chat_id;
      if (newChatId) {
        group.migratedId = String(newChatId);
        try {
          const member = await telegram.getChatMember(newChatId, userId);
          const isAllowed = ['creator', 'administrator', 'member'].includes(member.status);
          if (!isAllowed) missingGroups.push(group);
          continue;
        } catch (_) {}
      }
      missingGroups.push(group);
    }
  }

  const isMember = missingGroups.length === 0;
  if (isMember) {
    setCachedMember(userId);
  }
  return { isMember, missingGroups };
}

function createForceJoinUI(missingGroups) {
  const inlineRows = [];
  for (const group of missingGroups) {
    inlineRows.push([Markup.button.url(group.buttonText, group.inviteLink)]);
  }
  inlineRows.push([Markup.button.callback('✅ Verify / Joined', 'verify_force_join')]);

  const messageText =
    `<blockquote>🔒  <b>ACCESS RESTRICTED</b>  🔒\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `⚠️ <b>Membership Verification Required</b>\n` +
    `To unlock study materials, video lectures & free tickets, you must join our official groups first:\n\n` +
    `1️⃣ <b>TimePass</b>\n` +
    `2️⃣ <b>Your Ex</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👇 <i>Tap the buttons below to join both groups, then click <b>Verify / Joined</b> to continue.</i></blockquote>`;

  return { text: messageText, keyboard: Markup.inlineKeyboard(inlineRows) };
}

async function ensureUserReferralLink(telegram, user) {
  if (user.referral_link) return user.referral_link;
  try {
    const invite = await telegram.createChatInviteLink(config.REFERRAL_GROUP_ID, {
      name: `student_${user.user_id}`,
      creates_join_request: false
    });
    db.setReferralLink(user.user_id, invite.invite_link);
    return invite.invite_link;
  } catch (err) {
    console.warn(`Could not create personal invite link for user ${user.user_id}:`, err.message);
    return null;
  }
}

function renderProfileMessage(profile) {
  return (
    `<blockquote>🟢  <b>STUDENT PROFILE</b>  🟢\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📈 <b>Student Progress</b> ............ ${profile.total_watched}\n` +
    `🥀 LONG LECTURES : ${profile.long_watched}\n` +
    `🍸 SHORT CLASSES : ${profile.short_watched}\n` +
    `🍷 IMAGE DIAGRAMS : ${profile.images_watched}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `🎫 TOTAL LECTURE TICKETS\n` +
    `—————— <b>[ ${profile.tickets_padded_2_digits} ]</b> ——————\n` +
    `GET YOUR LECTURE TICKET NOW.\n` +
    `ADD 1 MEMBER & GET 1 TICKET......\n` +
    `ENJOY YOUR EDUCATION LIFE......</blockquote>`
  );
}

function createProfileInlineKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🎁 Daily Free Ticket [1 🎫]', 'claim_daily_ticket')],
    [Markup.button.callback('🔗 Get My Referral Link', 'get_referral_link')],
    [Markup.button.callback('🔄 Refresh Profile', 'refresh_profile')]
  ]);
}

// Group & Mention Filter Middleware (Strict Group vs Private DM Isolation)
mainBot.use(async (ctx, next) => {
  const chatType = ctx.chat?.type;
  if (chatType === 'group' || chatType === 'supergroup') {
    const msg = ctx.message;
    if (!msg) return; // Non-message updates like new_chat_members are handled separately

    const text = msg.text || msg.caption || '';
    const entities = msg.entities || msg.caption_entities || [];

    let isMentioned = /@educatepeoples767_bot\b/i.test(text);
    if (!isMentioned && Array.isArray(entities)) {
      for (const ent of entities) {
        if (ent.type === 'mention') {
          const mentionText = text.substring(ent.offset, ent.offset + ent.length);
          if (/@educatepeoples767_bot\b/i.test(mentionText)) {
            isMentioned = true;
            break;
          }
        }
      }
    }

    if (isMentioned) {
      try {
        await ctx.reply(
          `👋 <b>Tap below to open my private chat for study videos, lectures & tickets!</b>`,
          {
            parse_mode: 'HTML',
            reply_to_message_id: msg.message_id,
            ...Markup.inlineKeyboard([
              [Markup.button.url('🚀 Open Private Chat', 'https://t.me/EducatePeoples767_bot?start=group')]
            ])
          }
        );
      } catch (_) {}
    }

    // Completely silence all other group chatter, buttons, and commands
    return;
  }

  if (chatType && chatType !== 'private') {
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery('⚠️ Please open bot private chat: @EducatePeoples767_bot', { show_alert: true });
    }
    return;
  }

  return next();
});

// Gate Check Middleware
mainBot.use(async (ctx, next) => {
  if (ctx.chat?.type !== 'private') return;
  const userId = ctx.from?.id;
  if (!userId) return next();

  if (ctx.callbackQuery && ctx.callbackQuery.data === 'verify_force_join') return next();

  const gate = await checkForceJoin(ctx.telegram, userId);
  if (!gate.isMember) {
    const ui = createForceJoinUI(gate.missingGroups);
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery('⚠️ Please join both groups first!', { show_alert: true });
    }
    return ctx.reply(ui.text, {
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...ui.keyboard
    });
  }
  return next();
});

// /start Command
mainBot.command('start', async (ctx) => {
  const userId = ctx.from.id;
  const username = ctx.from.username || '';
  const firstName = ctx.from.first_name || '';

  const user = db.ensureUser(userId, username, firstName);
  await ensureUserReferralLink(ctx.telegram, user);
  setCachedMember(userId);

  await ctx.reply(
    `🎓 <b>Welcome to the Study Lecture Portal, ${escapeHtml(firstName)}!</b>\n\n` +
    `🎁 <b>Welcome Bonus:</b> <b>3 Tickets [ 3 🎫 ]</b> credited to your account!\n\n` +
    `📚 <b>Lecture Pricing:</b>\n` +
    `• 🎬 <b>Long Lectures:</b> 3 🎫\n` +
    `• ⚡ <b>Short Classes:</b> 2 🎫\n` +
    `• 🖼️ <b>Image Diagrams:</b> 1 🎫\n\n` +
    `💡 <b>Earn More Tickets:</b>\n` +
    `• Claim your <b>Daily Free Ticket</b> every 24 hours (+1 🎫)\n` +
    `• Add friends to our study group (+1 🎫 per student added)\n` +
    `• Share your unique invite link with other students!\n\n` +
    `<i>Tap the buttons below to begin:</i>`,
    {
      parse_mode: 'HTML',
      ...mainReplyKeyboard
    }
  );

  const profile = db.getUserProfile(userId);
  await ctx.reply(renderProfileMessage(profile), {
    parse_mode: 'HTML',
    ...createProfileInlineKeyboard()
  });
});

// Force-Join Verification Callback
mainBot.action('verify_force_join', async (ctx) => {
  const userId = ctx.from.id;
  verifiedUsersCache.delete(userId); // Force fresh check

  const gate = await checkForceJoin(ctx.telegram, userId);

  if (!gate.isMember) {
    await ctx.answerCbQuery('❌ You have not joined both groups yet. Please join and try again!', { show_alert: true });
    const ui = createForceJoinUI(gate.missingGroups);
    try {
      await ctx.editMessageText(ui.text, {
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        ...ui.keyboard
      });
    } catch (_) {}
    return;
  }

  setCachedMember(userId);
  await ctx.answerCbQuery('✅ Verification Successful! Welcome to the bot.');

  const user = db.ensureUser(userId, ctx.from.username || '', ctx.from.first_name || '');
  await ensureUserReferralLink(ctx.telegram, user);

  try { await ctx.deleteMessage(); } catch (_) {}

  await ctx.reply(
    `🎉 <b>Verification Confirmed!</b>\n\n` +
    `You are now a verified member of all required study groups.\n` +
    `Your account is fully activated with <b>${user.tickets} 🎫</b> tickets!`,
    { parse_mode: 'HTML', ...mainReplyKeyboard }
  );

  const profile = db.getUserProfile(userId);
  await ctx.reply(renderProfileMessage(profile), {
    parse_mode: 'HTML',
    ...createProfileInlineKeyboard()
  });
});

// Student Profile Handler (Flexible Regex Matching)
async function handleStudentProfile(ctx) {
  const userId = ctx.from.id;
  const user = db.ensureUser(userId, ctx.from.username || '', ctx.from.first_name || '');
  const profile = db.getUserProfile(user.user_id);
  await ctx.reply(renderProfileMessage(profile), {
    parse_mode: 'HTML',
    ...createProfileInlineKeyboard()
  });
}

mainBot.hears(/student\s*profile/i, handleStudentProfile);
mainBot.command('profile', handleStudentProfile);

mainBot.action('refresh_profile', async (ctx) => {
  const profile = db.getUserProfile(ctx.from.id);
  await ctx.answerCbQuery('🔄 Profile updated');
  try {
    await ctx.editMessageText(renderProfileMessage(profile), {
      parse_mode: 'HTML',
      ...createProfileInlineKeyboard()
    });
  } catch (_) {}
});

// Daily Free Ticket Handler
async function handleDailyClaim(ctx) {
  const userId = ctx.from.id;
  const result = db.claimDaily(userId);

  if (!result.success) {
    const formatted = formatCooldown(result.remainingMs);
    if (ctx.callbackQuery) {
      await ctx.answerCbQuery(`⏳ Already claimed! ${formatted}`, { show_alert: true });
    }
    await ctx.reply(
      `⏳ <b>Daily Free Ticket Cooldown Active</b>\n\n` +
      `You have already claimed your free ticket for today.\n` +
      `⏱️ <b>Next available in:</b> <code>${formatted}</code>\n\n` +
      `💡 <i>Tip: You can earn tickets right now by adding new members to our group (+1 🎫 per member)!</i>`,
      { parse_mode: 'HTML' }
    );
    return;
  }

  if (ctx.callbackQuery) {
    await ctx.answerCbQuery('🎉 +1 Free Ticket Claimed!');
  }
  await ctx.reply(
    `🎁 <b>Daily Free Ticket Claimed Successfully!</b>\n\n` +
    `+1 🎫 has been added to your lecture balance.\n` +
    `Current Ticket Balance: <b>${result.user.tickets} 🎫</b>\n\n` +
    `Come back in 24 hours for your next free ticket! 🎓`,
    { parse_mode: 'HTML' }
  );

  const profile = db.getUserProfile(userId);
  try {
    if (ctx.callbackQuery) {
      await ctx.editMessageText(renderProfileMessage(profile), {
        parse_mode: 'HTML',
        ...createProfileInlineKeyboard()
      });
    }
  } catch (_) {}
}

mainBot.action('claim_daily_ticket', handleDailyClaim);
mainBot.hears(/daily\s*free\s*ticket/i, handleDailyClaim);
mainBot.command('daily', handleDailyClaim);

// Referral Link Handler
async function sendReferralLinkInfo(ctx) {
  const userId = ctx.from.id;
  let user = db.getUser(userId) || db.ensureUser(userId, ctx.from.username || '', ctx.from.first_name || '');
  let referralLink = user?.referral_link || await ensureUserReferralLink(ctx.telegram, user);

  const shareText =
    `🔗 <b>YOUR PERSONAL REFERRAL LINK:</b>\n\n` +
    `<code>${referralLink || 'Unavailable'}</code>\n\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `🎟️ <b>1 MEMBER ADD = 1 TICKET [ +1 🎫 ]</b>\n\n` +
    `<b>Ways to earn tickets:</b>\n` +
    `1. <b>Direct Add:</b> Add friends directly into the study group.\n` +
    `2. <b>Invite Link:</b> Share your link above; when a student joins, you instantly receive +1 🎫!\n\n` +
    `⚡ <i>Every member you add is permanently tracked to your account.</i>`;

  const inlineKeyboard = referralLink
    ? Markup.inlineKeyboard([
        [Markup.button.url('↗️ Open Study Group', referralLink)],
        [Markup.button.url('📲 Share With Friends', `https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent('Join our study group to access free lectures and diagrams!')}`)]
      ])
    : undefined;

  await ctx.reply(shareText, { parse_mode: 'HTML', disable_web_page_preview: true, ...inlineKeyboard });
}

mainBot.action('get_referral_link', async (ctx) => {
  await ctx.answerCbQuery();
  await sendReferralLinkInfo(ctx);
});

mainBot.command('referral', sendReferralLinkInfo);

// ============================================================================
// RANDOM MATERIAL DELIVERY HANDLER (Repeats Allowed, No Back-to-Back Duplicates)
// ============================================================================
async function handleMaterialDelivery(ctx, category) {
  const userId = ctx.from.id;
  const cost = config.TICKET_COSTS[category];
  const user = db.getUser(userId) || db.ensureUser(userId, ctx.from.username || '', ctx.from.first_name || '');

  // 1. Check ticket balance
  if ((user?.tickets || 0) < cost) {
    await ctx.reply(
      `<blockquote>❌  <b>INSUFFICIENT TICKETS</b>  ❌\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Required for ${formatCategory(category)}: <b>${cost} 🎫</b>\n` +
      `Your Current Balance: <b>${user?.tickets || 0} 🎫</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💡 <b>How to earn more tickets:</b>\n` +
      `• Claim your <b>Daily Free Ticket</b> (+1 🎫)\n` +
      `• Add members to the study group (+1 🎫 per student)\n` +
      `• Share your personal invite link!</blockquote>`,
      {
        parse_mode: 'HTML',
        ...Markup.inlineKeyboard([
          [Markup.button.callback('🎁 Claim Daily Free Ticket', 'claim_daily_ticket')],
          [Markup.button.callback('🔗 Get My Referral Link', 'get_referral_link')]
        ])
      }
    );
    return;
  }

  // 2. Select random material (allows repeats, prevents immediate back-to-back duplicate)
  const material = db.getRandomMaterialForUser(userId, category);
  if (!material) {
    await ctx.reply(
      `⚠️ <b>No Materials Available Yet</b>\n\n` +
      `There are currently no uploaded materials in <b>${formatCategory(category)}</b>.\n\n` +
      `🛡️ <i>Your tickets have <b>NOT</b> been deducted. Please check back soon as our educators upload more content!</i>`,
      { parse_mode: 'HTML' }
    );
    return;
  }

  // 3. Attempt copyMessage with protect_content: true BEFORE deducting tickets
  try {
    await ctx.telegram.copyMessage(
      ctx.chat.id,
      material.storage_channel_id,
      material.storage_message_id,
      { protect_content: true }
    );

    // 4. Only deduct tickets AFTER verified delivery
    db.deductTickets(userId, cost);
    db.incrementWatched(userId, category);
    db.recordDelivery(userId, material.id, category, cost);
    db.updateLastSentMaterial(userId, category, material.id);

    const updated = db.getUser(userId);
    await ctx.reply(
      `<blockquote>✅  <b>LECTURE DELIVERED</b>  ✅\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📂 Category: <b>${formatCategory(category)}</b>\n` +
      `🎫 Tickets Deducted: <b>${cost} 🎫</b>\n` +
      `🎟️ Remaining Balance: <b>${updated.tickets} 🎫</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `ENJOY YOUR EDUCATION LIFE! 🎓</blockquote>`,
      { parse_mode: 'HTML', ...mainReplyKeyboard }
    );
  } catch (err) {
    console.error(`❌ [Delivery Failed] User: ${userId}, Material: #${material.id}, StorageMsg: #${material.storage_message_id}:`, err);

    let diagnosticNote = '';
    if (err.message?.includes('chat not found') || err.message?.includes('bot is not a member')) {
      diagnosticNote = `\n💡 <i>Diagnostic: The Main Bot is missing Administrator rights in Storage Channel (<code>${material.storage_channel_id}</code>).</i>`;
    } else if (err.message?.includes('message to copy not found') || err.message?.includes('message to forward not found')) {
      diagnosticNote = `\n💡 <i>Diagnostic: Message #${material.storage_message_id} was deleted in the storage channel.</i>`;
    }

    await ctx.reply(
      `<blockquote>❌  <b>DELIVERY ERROR</b>  ❌\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Unable to deliver media from Storage Channel.\n` +
      `<b>Reason:</b> <code>${escapeHtml(err.message || 'Telegram API Error')}</code>\n` +
      `🛡️ <b>Refund Status:</b> 0 tickets deducted.\n` +
      `🎟️ <b>Balance Intact:</b> <b>${user.tickets} 🎫</b>\n` +
      `━━━━━━━━━━━━━━━━━━━━${diagnosticNote}</blockquote>`,
      { parse_mode: 'HTML', ...mainReplyKeyboard }
    );
  }
}

// Flexible Regex Button Listeners
mainBot.hears(/long\s*lectures/i, (ctx) => handleMaterialDelivery(ctx, 'long'));
mainBot.hears(/short\s*classes/i, (ctx) => handleMaterialDelivery(ctx, 'short'));
mainBot.hears(/image\s*diagrams?/i, (ctx) => handleMaterialDelivery(ctx, 'images'));

mainBot.command('long', (ctx) => handleMaterialDelivery(ctx, 'long'));
mainBot.command('short', (ctx) => handleMaterialDelivery(ctx, 'short'));
mainBot.command('images', (ctx) => handleMaterialDelivery(ctx, 'images'));

// ============================================================================
// 6. REFERRAL TRACKING (REFERRAL_GROUP_ID)
// ============================================================================
// Direct Adds (new_chat_members)
mainBot.on('new_chat_members', async (ctx) => {
  if (String(ctx.chat.id) !== String(config.REFERRAL_GROUP_ID)) return;
  const adder = ctx.message?.from;
  if (!adder) return;

  for (const member of ctx.message.new_chat_members) {
    if (member.is_bot || member.id === adder.id) continue;
    const isNew = db.recordReferral(member.id, adder.id, 'direct_add');
    if (isNew) {
      db.ensureUser(adder.id, adder.username || '', adder.first_name || '');
      db.addTickets(adder.id, 1);
      const updatedUser = db.getUser(adder.id);
      try {
        await ctx.telegram.sendMessage(
          adder.id,
          `🎉 <b>Member Added — Ticket Awarded!</b>\n\n` +
          `You successfully added <b>${escapeHtml(member.first_name)}</b> to the study group.\n` +
          `🎫 <b>+1 Ticket [ +1 🎫 ]</b> has been added to your balance!\n\n` +
          `🎟️ <b>Total Balance:</b> <b>${updatedUser?.tickets || 0} 🎫</b>\n` +
          `Keep adding members to earn unlimited lecture tickets!`,
          { parse_mode: 'HTML' }
        );
      } catch (_) {}
    }
  }
});

// Invite Link Joins (chat_member)
mainBot.on('chat_member', async (ctx) => {
  if (String(ctx.chat?.id) !== String(config.REFERRAL_GROUP_ID)) return;
  const { old_chat_member, new_chat_member, invite_link } = ctx.chatMember;
  if (!new_chat_member || !old_chat_member) return;

  const wasOut = ['left', 'kicked'].includes(old_chat_member.status);
  const isNowIn = ['member', 'administrator'].includes(new_chat_member.status);

  if (wasOut && isNowIn && !new_chat_member.user.is_bot && invite_link?.invite_link) {
    const joinedUser = new_chat_member.user;
    const referrer = db.getUserByReferralLink(invite_link.invite_link);
    if (referrer && referrer.user_id !== joinedUser.id) {
      const isNew = db.recordReferral(joinedUser.id, referrer.user_id, 'invite_link');
      if (isNew) {
        db.addTickets(referrer.user_id, 1);
        const updatedUser = db.getUser(referrer.user_id);
        try {
          await ctx.telegram.sendMessage(
            referrer.user_id,
            `🎉 <b>New Referral Joined — Ticket Awarded!</b>\n\n` +
            `Student <b>${escapeHtml(joinedUser.first_name)}</b> joined the study group using your personal invite link.\n` +
            `🎫 <b>+1 Ticket [ +1 🎫 ]</b> has been added to your balance!\n\n` +
            `🎟️ <b>Total Balance:</b> <b>${updatedUser?.tickets || 0} 🎫</b>`,
            { parse_mode: 'HTML' }
          );
        } catch (_) {}
      }
    }
  }
});

// ============================================================================
// 7. HTTP HEALTH-CHECK SERVER (Keep-Alive for Beacon Host & Pterodactyl)
// ============================================================================
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
let isReady = false;

const server = http.createServer((req, res) => {
  if (req.url === '/' || req.url === '/health' || req.url === '/ping') {
    const stats = db.getSystemStats();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      status: isReady ? 'online' : 'initializing',
      system: 'Telegram 2-Bot Educational Study & Uploader System',
      uptime_seconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      bots: {
        admin_uploader: `@${uploaderBot.botInfo?.username || 'UploadVideo82o8_bot'}`,
        main_study_bot: `@${mainBot.botInfo?.username || 'EducatePeoples767_bot'}`
      },
      stats
    }, null, 2));
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found');
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    const nextPort = PORT + 1;
    console.warn(`⚠️ Port ${PORT} in use. Binding health check to fallback port ${nextPort}...`);
    server.listen(nextPort, HOST);
  } else {
    console.error('Health check server error:', err.message);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`🌐 Health check HTTP server listening on http://${HOST}:${PORT}`);
});

// ============================================================================
// 8. SYSTEM LIFECYCLE & STARTUP
// ============================================================================
async function startSystem() {
  console.log('====================================================');
  console.log('  🚀 Starting 2-Bot Telegram Study & Uploader System');
  console.log('====================================================');

  try {
    // 1. Verify Bot Tokens
    console.log('📡 Verifying Telegram bot tokens...');
    const [uploaderInfo, mainInfo] = await Promise.all([
      uploaderBot.telegram.getMe(),
      mainBot.telegram.getMe()
    ]);

    uploaderBot.botInfo = uploaderInfo;
    mainBot.botInfo = mainInfo;

    console.log(`✅ Admin Uploader Bot verified: @${uploaderInfo.username} (ID: ${uploaderInfo.id})`);
    console.log(`✅ Main Ticket Study Bot verified: @${mainInfo.username} (ID: ${mainInfo.id})`);

    // 2. Clear stale webhooks and pending updates to prevent 409 conflicts
    console.log('🧹 Flushing stale webhooks & pending updates...');
    await Promise.all([
      uploaderBot.telegram.deleteWebhook({ drop_pending_updates: true }).catch(e => console.warn('Uploader webhook clean notice:', e.message)),
      mainBot.telegram.deleteWebhook({ drop_pending_updates: true }).catch(e => console.warn('Main Bot webhook clean notice:', e.message))
    ]);

    // 3. Launch polling engines with 409 conflict resilience
    console.log('📡 Launching Bot Polling Engines...');
    uploaderBot.launch({
      allowedUpdates: ['message', 'callback_query']
    }).catch(err => {
      if (err.message?.includes('409') || err.response?.error_code === 409) {
        console.warn('⚠️ [409 Conflict] Uploader Bot instance conflict detected. Retrying in 5s...');
        setTimeout(() => uploaderBot.launch().catch(() => {}), 5000);
      } else {
        console.error('Uploader Bot polling error:', err);
      }
    });

    mainBot.launch({
      allowedUpdates: ['message', 'callback_query', 'chat_member', 'my_chat_member']
    }).catch(err => {
      if (err.message?.includes('409') || err.response?.error_code === 409) {
        console.warn('⚠️ [409 Conflict] Main Study Bot instance conflict detected. Retrying in 5s...');
        setTimeout(() => mainBot.launch().catch(() => {}), 5000);
      } else {
        console.error('Main Study Bot polling error:', err);
      }
    });

    isReady = true;

    const stats = db.getSystemStats();
    console.log('----------------------------------------------------');
    console.log(`📦 Database Engine: ${stats.engine.toUpperCase()}`);
    console.log(`🎬 Long Lectures Stock: ${stats.stock.long}`);
    console.log(`⚡ Short Classes Stock: ${stats.stock.short}`);
    console.log(`🖼️ Image Diagrams Stock: ${stats.stock.images}`);
    console.log(`👥 Registered Students: ${stats.totalUsers}`);
    console.log(`🎫 Active Tickets: ${stats.totalTicketsInCirculation}`);
    console.log('----------------------------------------------------');
    console.log('🎉 2-Bot Telegram System is fully operational and listening 24/7!');
  } catch (err) {
    console.error('❌ Failed to start bot system:', err);
    process.exit(1);
  }

  // Graceful shutdown
  const handleShutdown = (signal) => {
    console.log(`\n🛑 Received ${signal}. Stopping bots and HTTP server cleanly...`);
    try {
      uploaderBot.stop(signal);
      mainBot.stop(signal);
    } catch (_) {}

    server.close(() => {
      console.log('👋 HTTP server and bot polling terminated cleanly.');
      process.exit(0);
    });

    setTimeout(() => process.exit(0), 3000);
  };

  process.once('SIGINT', () => handleShutdown('SIGINT'));
  process.once('SIGTERM', () => handleShutdown('SIGTERM'));
}

if (require.main === module) {
  startSystem();
}

module.exports = { startSystem, server, db, uploaderBot, mainBot };
