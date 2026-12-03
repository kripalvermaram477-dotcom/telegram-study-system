/**
 * Telegram Study & Uploader 2-Bot System - Cloudflare Worker
 * 
 * Production-Ready Serverless Deployment:
 * - 100% Free, 24/7 Uptime, Never Sleeps, Zero Cold Starts
 * - Handles both Main Bot (@EducatePeoples767_bot) & Uploader Bot (@UploadVideo82o8_bot)
 * - Persistent KV Storage (with auto-memory fallback)
 * - Auto-Categorization (Short <=60s, Long >60s & <30m, Full Movie >=30m, Images/Photos)
 * - Uniform 1 Token (1 🎫) Pricing Across All Sections
 * - Random Content Selection with Immediate Back-to-Back Duplicate Prevention
 * - Force Join Gate with Permanent Group Links & HTML Blockquote UI
 * - Zero-Token Prompt with Direct Group URL Button & 1 Member Add = 1 Ticket Referral Tracking
 * - Hourly Automated Mature Reminder Broadcast (0 * * * *) + /testbroadcast
 * - Webhook Setup API & CORS-Enabled Live Status & Inventory API
 */

// ============================================================================
// 1. HARDCODED SYSTEM CONFIGURATION
// ============================================================================
const CONFIG = {
  MAIN_BOT_TOKEN: "9086192394:AAF2c1imsOoE8mnjNodwaOb2nB4QboK_T8k",
  UPLOADER_BOT_TOKEN: "9128031733:AAFMm_Fe2J_Rzwom62gkQS1z6NY1p0zYQzY",
  ADMIN_IDS: [2025106353],
  STORAGE_CHANNEL_ID: "-1005809703056",
  REFERRAL_GROUP_ID: "-1003974731830",
  TARGET_GROUP_URL: "https://t.me/gfopiu",
  FULL_MOVIE_MIN_SECONDS: 30 * 60, // 30+ minutes = 1800s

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
    full_movie: 1, // 🎥 Full Movie [1 🎫]
    long: 1,       // 🎬 Long Lectures [1 🎫]
    short: 1,      // ⚡ Short Classes [1 🎫]
    images: 1      // 🖼️ Image Diagrams [1 🎫]
  },
  WELCOME_TICKETS: 3,
  DAILY_FREE_TICKETS: 1,
  DAILY_COOLDOWN_MS: 24 * 60 * 60 * 1000 // 24 hours
};

// ============================================================================
// 2. SEED MATERIALS (Pre-loaded from existing Storage Channel catalog)
// ============================================================================
const INITIAL_MATERIALS = [
  { id: 1, category: "short", storage_channel_id: "-1005809703056", storage_message_id: 4, media_type: "video", caption: "", uploaded_by: 2025106353, uploaded_at: 1796042038406 },
  { id: 2, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 5, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043860795 },
  { id: 3, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 6, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043864280 },
  { id: 4, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 7, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043865832 },
  { id: 5, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 8, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043866974 },
  { id: 6, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 9, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043868345 },
  { id: 7, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 10, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043870234 },
  { id: 8, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 11, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043872585 },
  { id: 9, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 12, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043874086 },
  { id: 10, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 13, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043875106 },
  { id: 11, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 14, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043876155 },
  { id: 12, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 15, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043877547 },
  { id: 13, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 16, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043878541 },
  { id: 14, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 17, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043879490 },
  { id: 15, category: "images", storage_channel_id: "-1005809703056", storage_message_id: 18, media_type: "photo", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043880364 },
  { id: 16, category: "long", storage_channel_id: "-1005809703056", storage_message_id: 19, media_type: "video", caption: "", uploaded_by: 2025106353, uploaded_at: 1796043881253 }
];

// ============================================================================
// 3. TELEGRAM BOT API CLIENT
// ============================================================================
async function tgCall(token, method, payload = {}) {
  // Global Safety Guard: NEVER allow reply_markup with custom keyboard in groups or channels
  if (payload && payload.reply_markup && payload.reply_markup.keyboard) {
    const cid = String(payload.chat_id || '');
    if (cid.startsWith('-')) {
      console.warn(`[SAFETY] Prevented sending reply_keyboard to group/channel ${cid}. Stripping keyboard.`);
      payload.reply_markup = { remove_keyboard: true };
    }
  }

  // Global Safety Guard: NEVER allow copyMessage of lectures/materials to groups or channels
  if (method === 'copyMessage') {
    const cid = String(payload.chat_id || '');
    if (cid.startsWith('-') && String(cid) !== String(CONFIG.STORAGE_CHANNEL_ID)) {
      console.warn(`[SAFETY] Prevented sending copyMessage to group/channel ${cid}.`);
      throw new Error('Forbidden: Cannot copy media messages to groups or supergroups.');
    }
  }

  const url = `https://api.telegram.org/bot${token}/${method}`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  if (!data.ok) {
    const error = new Error(data.description || `Telegram API error on ${method}`);
    error.response = data;
    error.parameters = data.parameters;
    throw error;
  }
  return data.result;
}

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

const VALID_CATEGORIES = ['full_movie', 'long', 'short', 'images'];

function formatCategory(category) {
  switch (category) {
    case 'full_movie': return '🎥 Full Movie';
    case 'long': return '🎬 Long Lectures';
    case 'short': return '⚡ Short Classes';
    case 'images': return '🖼️ Image Diagrams';
    default: return category;
  }
}

function formatCategoryBadge(category) {
  switch (category) {
    case 'full_movie': return '🎥 Full Movie [1 🎫]';
    case 'long': return '🎬 Long Lectures [1 🎫]';
    case 'short': return '⚡ Short Classes [1 🎫]';
    case 'images': return '🖼️ Image Diagrams [1 🎫]';
    default: return category;
  }
}

function padDigits(num, size = 2) {
  return String(num ?? 0).padStart(size, '0');
}

function extractTelegramUsername(url) {
  if (!url) return '';
  const match = String(url).trim().match(/t\.me\/([a-zA-Z0-9_]{3,})(?:\/|\?|$)/i);
  if (!match) return '';
  const uname = match[1].toLowerCase();
  if (uname === 'joinchat' || uname.startsWith('+')) return '';
  return uname;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

// Persistent Reply Keyboard (Strictly for 1-on-1 private chats only)
const MAIN_KEYBOARD = {
  keyboard: [
    [{ text: 'Full Movie [ 1 🎫 ]' }],
    [{ text: 'Long Lectures [ 1 🎫 ]' }],
    [{ text: 'Short Classes [ 1 🎫 ]' }],
    [{ text: 'Image diagrams [ 1 🎫 ]' }],
    [{ text: 'Student Profile' }]
  ],
  resize_keyboard: true,
  is_persistent: true
};

// ============================================================================
// 4. STORAGE ADAPTER (Cloudflare KV + Memory Fallback)
// ============================================================================
// Global in-memory cache for ultra-fast access and fallback
const memoryStore = {
  users: {},
  allUsers: [],
  materials: [...INITIAL_MATERIALS],
  referrals: {},
  deliveries: [],
  settings: {
    target_group_url: null,
    upload_mode: 'auto'
  },
  broadcastState: {
    index: 0,
    lastRunAt: 0,
    lastSent: 0,
    lastBlocked: 0,
    lastFailed: 0
  }
};

function getStorage(env) {
  const kv = env?.STUDY_KV || env?.KV;

  return {
    async loadState() {
      if (kv) {
        try {
          const [users, materials, referrals, deliveries, allUsers, settings, broadcastState] = await Promise.all([
            kv.get('study_users', 'json'),
            kv.get('study_materials', 'json'),
            kv.get('study_referrals', 'json'),
            kv.get('study_deliveries', 'json'),
            kv.get('all_users', 'json'),
            kv.get('study_settings', 'json'),
            kv.get('study_broadcast_state', 'json')
          ]);
          if (users) memoryStore.users = users;
          if (materials && materials.length > 0) memoryStore.materials = materials;
          if (referrals) memoryStore.referrals = referrals;
          if (deliveries) memoryStore.deliveries = deliveries;
          if (Array.isArray(allUsers)) memoryStore.allUsers = allUsers;
          if (settings && typeof settings === 'object') {
            memoryStore.settings = { ...memoryStore.settings, ...settings };
          }
          if (broadcastState && typeof broadcastState === 'object') {
            memoryStore.broadcastState = { ...memoryStore.broadcastState, ...broadcastState };
          }
        } catch (err) {
          console.warn('KV read notice:', err.message);
        }
      }

      // Sync allUsers index with users map so no user is ever missed
      const idSet = new Set(memoryStore.allUsers.map(id => Number(id)).filter(Boolean));
      for (const key of Object.keys(memoryStore.users)) {
        const num = Number(key);
        if (num) idSet.add(num);
      }
      memoryStore.allUsers = Array.from(idSet);
      return memoryStore;
    },

    async saveUsers() {
      if (!kv) return;
      try { await kv.put('study_users', JSON.stringify(memoryStore.users)); } catch (_) {}
    },

    async saveAllUsers() {
      if (!kv) return;
      try { await kv.put('all_users', JSON.stringify(memoryStore.allUsers)); } catch (_) {}
    },

    async saveMaterials() {
      if (!kv) return;
      try { await kv.put('study_materials', JSON.stringify(memoryStore.materials)); } catch (_) {}
    },

    async saveReferrals() {
      if (!kv) return;
      try { await kv.put('study_referrals', JSON.stringify(memoryStore.referrals)); } catch (_) {}
    },

    async saveDeliveries() {
      if (!kv) return;
      try { await kv.put('study_deliveries', JSON.stringify(memoryStore.deliveries)); } catch (_) {}
    },

    async saveSettings() {
      if (!kv) return;
      try { await kv.put('study_settings', JSON.stringify(memoryStore.settings)); } catch (_) {}
    },

    async saveBroadcastState() {
      if (!kv) return;
      try { await kv.put('study_broadcast_state', JSON.stringify(memoryStore.broadcastState)); } catch (_) {}
    },

    async getSettings() {
      await this.loadState();
      return memoryStore.settings;
    },

    async updateSettings(partial = {}) {
      await this.loadState();
      memoryStore.settings = { ...memoryStore.settings, ...partial };
      await this.saveSettings();
      return memoryStore.settings;
    },

    async getTargetGroupUrl() {
      await this.loadState();
      return memoryStore.settings?.target_group_url || env?.TARGET_GROUP_URL || CONFIG.TARGET_GROUP_URL;
    },

    async ensureUser(userId, username = '', firstName = '') {
      await this.loadState();
      const numId = Number(userId);
      const key = String(numId);
      const now = Date.now();
      let indexChanged = false;
      if (!memoryStore.allUsers.includes(numId)) {
        memoryStore.allUsers.push(numId);
        indexChanged = true;
      }

      if (memoryStore.users[key]) {
        const u = memoryStore.users[key];
        if (username) u.username = username;
        if (firstName) u.first_name = firstName;
        if (typeof u.full_movie_watched !== 'number') u.full_movie_watched = 0;
        if (u.last_full_movie_id === undefined) u.last_full_movie_id = null;
        u.is_active = true;
        u.blocked_at = null;
        u.updated_at = now;
        await this.saveUsers();
        if (indexChanged) await this.saveAllUsers();
        return u;
      }

      memoryStore.users[key] = {
        user_id: numId,
        username: username || '',
        first_name: firstName || '',
        tickets: CONFIG.WELCOME_TICKETS,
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
      await Promise.all([this.saveUsers(), this.saveAllUsers()]);
      return memoryStore.users[key];
    },

    async markUserBlocked(userId) {
      await this.loadState();
      const key = String(userId);
      if (!memoryStore.users[key]) {
        memoryStore.users[key] = {
          user_id: Number(userId),
          username: '',
          first_name: '',
          tickets: 0,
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
          is_active: false,
          blocked_at: Date.now(),
          created_at: Date.now(),
          updated_at: Date.now()
        };
      } else {
        memoryStore.users[key].is_active = false;
        memoryStore.users[key].blocked_at = Date.now();
        memoryStore.users[key].updated_at = Date.now();
      }
      await this.saveUsers();
    },

    async getActiveUserIds() {
      await this.loadState();
      const idSet = new Set(memoryStore.allUsers.map(id => Number(id)).filter(Boolean));
      for (const k of Object.keys(memoryStore.users)) {
        const num = Number(k);
        if (num) idSet.add(num);
      }
      const activeIds = [];
      for (const uid of idSet) {
        const user = memoryStore.users[String(uid)];
        if (!user || user.is_active !== false) {
          activeIds.push(uid);
        }
      }
      return activeIds;
    },

    async getUser(userId) {
      await this.loadState();
      return memoryStore.users[String(userId)] || null;
    },

    async addTickets(userId, count = 1) {
      const user = await this.ensureUser(userId);
      user.tickets = (user.tickets || 0) + count;
      user.updated_at = Date.now();
      await this.saveUsers();
      return user;
    },

    async deductTickets(userId, count = 1) {
      const user = await this.ensureUser(userId);
      user.tickets = Math.max(0, (user.tickets || 0) - count);
      user.updated_at = Date.now();
      await this.saveUsers();
      return user;
    },

    async canClaimDaily(userId) {
      const user = await this.getUser(userId);
      if (!user) return { canClaim: false, remainingMs: 0 };
      const lastClaim = user.last_daily_claim || 0;
      const elapsed = Date.now() - lastClaim;
      if (elapsed >= CONFIG.DAILY_COOLDOWN_MS) {
        return { canClaim: true, remainingMs: 0 };
      }
      return { canClaim: false, remainingMs: CONFIG.DAILY_COOLDOWN_MS - elapsed };
    },

    async claimDaily(userId) {
      const check = await this.canClaimDaily(userId);
      if (!check.canClaim) {
        return { success: false, remainingMs: check.remainingMs, user: await this.getUser(userId) };
      }
      const user = await this.ensureUser(userId);
      user.tickets = (user.tickets || 0) + CONFIG.DAILY_FREE_TICKETS;
      user.last_daily_claim = Date.now();
      user.updated_at = Date.now();
      await this.saveUsers();
      return { success: true, remainingMs: 0, user };
    },

    async setReferralLink(userId, link) {
      const user = await this.ensureUser(userId);
      user.referral_link = link;
      user.updated_at = Date.now();
      await this.saveUsers();
      return user;
    },

    async getUserByReferralLink(link) {
      if (!link) return null;
      await this.loadState();
      for (const uid in memoryStore.users) {
        if (memoryStore.users[uid].referral_link === link) {
          return memoryStore.users[uid];
        }
      }
      return null;
    },

    async getUserProfile(userId) {
      const user = await this.getUser(userId);
      if (!user) return null;
      const total_watched =
        (user.full_movie_watched || 0) +
        (user.long_watched || 0) +
        (user.short_watched || 0) +
        (user.images_watched || 0);
      return {
        ...user,
        full_movie_watched: user.full_movie_watched || 0,
        total_watched,
        tickets_padded_2_digits: padDigits(user.tickets, 2)
      };
    },

    async incrementWatched(userId, category) {
      const user = await this.ensureUser(userId);
      if (category === 'full_movie') user.full_movie_watched = (user.full_movie_watched || 0) + 1;
      else if (category === 'long') user.long_watched = (user.long_watched || 0) + 1;
      else if (category === 'short') user.short_watched = (user.short_watched || 0) + 1;
      else if (category === 'images') user.images_watched = (user.images_watched || 0) + 1;
      user.updated_at = Date.now();
      await this.saveUsers();
      return user;
    },

    async addMaterial(category, storageChannelId, storageMessageId, mediaType, caption = '', uploadedBy) {
      await this.loadState();
      const nextId = memoryStore.materials.length > 0
        ? Math.max(...memoryStore.materials.map(m => m.id || 0)) + 1
        : 1;

      const item = {
        id: nextId,
        category,
        storage_channel_id: String(storageChannelId),
        storage_message_id: storageMessageId,
        media_type: mediaType,
        caption: caption || '',
        uploaded_by: uploadedBy,
        uploaded_at: Date.now()
      };

      memoryStore.materials.push(item);
      await this.saveMaterials();
      return item.id;
    },

    async updateMaterialCategory(materialId, newCategory) {
      if (!VALID_CATEGORIES.includes(newCategory)) return null;
      await this.loadState();
      const item = memoryStore.materials.find(m => Number(m.id) === Number(materialId));
      if (!item) return null;
      item.category = newCategory;
      await this.saveMaterials();
      return item;
    },

    async getMaterials(categoryFilter = '') {
      await this.loadState();
      const list = categoryFilter && VALID_CATEGORIES.includes(categoryFilter)
        ? memoryStore.materials.filter(m => m.category === categoryFilter)
        : memoryStore.materials;
      return [...list].sort((a, b) => (b.id || 0) - (a.id || 0));
    },

    async getMaterialStock() {
      await this.loadState();
      let full_movie = 0, long = 0, short = 0, images = 0;
      for (const m of memoryStore.materials) {
        if (m.category === 'full_movie') full_movie++;
        else if (m.category === 'long') long++;
        else if (m.category === 'short') short++;
        else if (m.category === 'images') images++;
      }
      return { full_movie, long, short, images, total: memoryStore.materials.length };
    },

    /**
     * Random Content Selector (Allows Repeats, Blocks Immediate Back-to-Back Duplicates)
     */
    async getRandomMaterialForUser(userId, category) {
      await this.loadState();
      const items = memoryStore.materials.filter(m => m.category === category);
      if (!items || items.length === 0) return null;

      if (items.length === 1) return items[0];

      const user = await this.getUser(userId);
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
    },

    async updateLastSentMaterial(userId, category, materialId) {
      const user = await this.ensureUser(userId);
      if (category === 'full_movie') user.last_full_movie_id = materialId;
      else if (category === 'long') user.last_long_id = materialId;
      else if (category === 'short') user.last_short_id = materialId;
      else if (category === 'images') user.last_images_id = materialId;
      user.updated_at = Date.now();
      await this.saveUsers();
    },

    async recordDelivery(userId, materialId, category, cost) {
      await this.loadState();
      memoryStore.deliveries.push({
        id: memoryStore.deliveries.length + 1,
        user_id: Number(userId),
        material_id: materialId,
        category,
        tickets_deducted: cost,
        delivered_at: Date.now()
      });
      await this.saveDeliveries();
    },

    async recordReferral(joinedUserId, referrerId, method) {
      await this.loadState();
      const key = String(joinedUserId);
      if (memoryStore.referrals[key]) return false;
      memoryStore.referrals[key] = {
        joined_user_id: Number(joinedUserId),
        referrer_id: Number(referrerId),
        method,
        created_at: Date.now()
      };
      await this.saveReferrals();
      return true;
    },

    async getBroadcastState() {
      await this.loadState();
      return memoryStore.broadcastState;
    },

    async updateBroadcastState(partial) {
      await this.loadState();
      memoryStore.broadcastState = { ...memoryStore.broadcastState, ...partial };
      await this.saveBroadcastState();
      return memoryStore.broadcastState;
    },

    async getSystemStats() {
      await this.loadState();
      const stock = await this.getMaterialStock();
      const userKeys = Object.keys(memoryStore.users);
      let totalTickets = 0;
      let activeUsers = 0;
      let blockedUsers = 0;
      for (const k of userKeys) {
        const u = memoryStore.users[k];
        totalTickets += (u.tickets || 0);
        if (u.is_active === false) blockedUsers++;
        else activeUsers++;
      }

      const targetGroupUrl = await this.getTargetGroupUrl();

      return {
        stock,
        totalUsers: Math.max(userKeys.length, memoryStore.allUsers.length),
        activeUsers,
        blockedUsers,
        totalTicketsInCirculation: totalTickets,
        totalDeliveries: memoryStore.deliveries.length,
        totalReferrals: Object.keys(memoryStore.referrals).length,
        targetGroupUrl,
        uploadMode: memoryStore.settings?.upload_mode || 'auto',
        broadcastState: memoryStore.broadcastState,
        storageEngine: kv ? 'Cloudflare KV (Persistent)' : 'In-Memory (Ephemeral)'
      };
    }
  };
}

// ============================================================================
// 5. BOT LOGIC & UI HELPERS
// ============================================================================

// Force Join Gate Check
async function checkForceJoin(userId) {
  const missingGroups = [];
  for (const group of CONFIG.FORCE_JOIN_GROUPS) {
    const targetChatId = group.migratedId || group.id;
    try {
      const member = await tgCall(CONFIG.MAIN_BOT_TOKEN, 'getChatMember', {
        chat_id: targetChatId,
        user_id: userId
      });
      const isAllowed = ['creator', 'administrator', 'member'].includes(member.status);
      if (!isAllowed) {
        missingGroups.push(group);
      }
    } catch (err) {
      const newChatId = err.parameters?.migrate_to_chat_id || err.response?.parameters?.migrate_to_chat_id;
      if (newChatId) {
        group.migratedId = String(newChatId);
        try {
          const member = await tgCall(CONFIG.MAIN_BOT_TOKEN, 'getChatMember', {
            chat_id: newChatId,
            user_id: userId
          });
          const isAllowed = ['creator', 'administrator', 'member'].includes(member.status);
          if (!isAllowed) missingGroups.push(group);
          continue;
        } catch (_) {}
      }
      missingGroups.push(group);
    }
  }
  return { isMember: missingGroups.length === 0, missingGroups };
}

function getForceJoinUI(missingGroups) {
  const inline_keyboard = [];
  for (const group of missingGroups) {
    inline_keyboard.push([{ text: group.buttonText, url: group.inviteLink }]);
  }
  inline_keyboard.push([{ text: '✅ Verify / Joined', callback_data: 'verify_force_join' }]);

  const text =
    `<blockquote>🔒  <b>ACCESS RESTRICTED</b>  🔒\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `⚠️ <b>Membership Verification Required</b>\n` +
    `To unlock study materials, video lectures & free tickets, you must join our official groups first:\n\n` +
    `1️⃣ <b>TimePass</b>\n` +
    `2️⃣ <b>Your Ex</b>\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👇 <i>Tap the buttons below to join both groups, then click <b>Verify / Joined</b> to continue.</i></blockquote>`;

  return { text, reply_markup: { inline_keyboard } };
}

function renderProfileMessage(profile) {
  return (
    `<blockquote>🟢  <b>STUDENT PROFILE</b>  🟢\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📈 <b>Student Progress</b> ............ ${profile.total_watched}\n` +
    `🎥 FULL MOVIE : ${profile.full_movie_watched || 0}\n` +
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

const PROFILE_INLINE_KEYBOARD = {
  inline_keyboard: [
    [{ text: '🎁 Daily Free Ticket [1 🎫]', callback_data: 'claim_daily_ticket' }],
    [{ text: '🔗 Get My Referral Link', callback_data: 'get_referral_link' }],
    [{ text: '🔄 Refresh Profile', callback_data: 'refresh_profile' }]
  ]
};

async function ensureUserReferralLink(storage, user) {
  if (user?.referral_link) return user.referral_link;
  try {
    const invite = await tgCall(CONFIG.MAIN_BOT_TOKEN, 'createChatInviteLink', {
      chat_id: CONFIG.REFERRAL_GROUP_ID,
      name: `student_${user.user_id}`,
      creates_join_request: false
    });
    await storage.setReferralLink(user.user_id, invite.invite_link);
    return invite.invite_link;
  } catch (err) {
    console.warn(`Referral link generation notice:`, err.message);
    return null;
  }
}

/**
 * Zero-Token Prompt: Sent whenever balance is 0 before watching or immediately after spending the last token.
 */
async function sendZeroTokenPrompt(storage, chatId, remainingTickets = 0) {
  const targetGroupUrl = await storage.getTargetGroupUrl();
  await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
    chat_id: chatId,
    text:
      `<blockquote>🎫 <b>YOUR TOKENS HAVE RUN OUT!</b> 🎫\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🎟️ Current Balance: <b>${remainingTickets} 🎫</b>\n\n` +
      `🎫 Your tokens have run out! Add just <b>1 new member</b> to our official group to unlock more free tokens instantly.\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👇 <i>Tap the button below to open the group and add 1 member, or claim your daily bonus:</i></blockquote>`,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [{ text: '➕ Open Group & Add 1 Member', url: targetGroupUrl }],
        [{ text: '🎁 Claim Daily Free Ticket', callback_data: 'claim_daily_ticket' }],
        [{ text: '🔗 Get My Referral Link', callback_data: 'get_referral_link' }]
      ]
    }
  });
}

// ============================================================================
// HOURLY AUTOMATED MATURE REMINDER BROADCAST ENGINE (0 * * * *)
// ============================================================================
const HOURLY_BROADCAST_MESSAGES = [
  `🌙 <b>Ready for your next session?</b>\n\nFresh full-length videos and exclusive lectures are waiting inside—tap below to start watching anytime.`,
  `✨ <b>Your hourly watchlist is refreshed</b>\n\nNew 30+ minute Full Movies, Long Lectures, and Short Classes are ready—all unlocked for just <b>1 🎫</b> each.`,
  `🎬 <b>Time to unwind &amp; explore</b>\n\nStep back into your private archive for curated full-length features and top-rated classes waiting for you right now.`,
  `🕯️ <b>Exclusive picks are live</b>\n\nWhether you're in the mood for a 30+ min Full Movie or a quick session, everything is just one tap away for <b>1 🎫</b>.`,
  `🥂 <b>Fresh drops in your private library</b>\n\nDon't let your tokens sit idle—open a category below and enjoy uninterrupted private viewing anytime.`,
  `🌹 <b>Your next feature is waiting</b>\n\nFull Movies, Long Lectures, Short Classes &amp; Image Diagrams are freshly stocked. Tap below to begin watching.`
];

async function sendBroadcastMessageWithRetry(userId, payload) {
  try {
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: userId,
      ...payload
    });
    return { status: 'sent' };
  } catch (err) {
    const code = err.response?.error_code;
    const desc = (err.message || '').toLowerCase();

    // Handle 429 rate limit with retry_after
    if (code === 429 || err.parameters?.retry_after) {
      const waitSec = Math.min(Number(err.parameters?.retry_after || 3) + 1, 15);
      await sleep(waitSec * 1000);
      try {
        await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
          chat_id: userId,
          ...payload
        });
        return { status: 'sent' };
      } catch (retryErr) {
        const rCode = retryErr.response?.error_code;
        const rDesc = (retryErr.message || '').toLowerCase();
        if (rCode === 403 || rDesc.includes('blocked') || rDesc.includes('deactivated') || rDesc.includes('chat not found')) {
          return { status: 'blocked', error: retryErr.message };
        }
        return { status: 'failed', error: retryErr.message };
      }
    }

    // Handle 403 Forbidden / Blocked / Deactivated user
    if (
      code === 403 ||
      desc.includes('blocked by the user') ||
      desc.includes('user is deactivated') ||
      desc.includes('chat not found') ||
      desc.includes('bot was blocked')
    ) {
      return { status: 'blocked', error: err.message };
    }

    return { status: 'failed', error: err.message };
  }
}

async function runHourlyBroadcast(storage, options = {}) {
  await storage.loadState();
  const state = await storage.getBroadcastState();
  const msgIndex = (Number(state?.index || 0)) % HOURLY_BROADCAST_MESSAGES.length;
  const messageText = HOURLY_BROADCAST_MESSAGES[msgIndex];
  const activeUserIds = await storage.getActiveUserIds();

  const payload = {
    text: messageText,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [
          { text: '🎥 Full Movie [1 🎫]', callback_data: 'watch_full_movie' },
          { text: '🎬 Long Lectures [1 🎫]', callback_data: 'watch_long' }
        ],
        [
          { text: '⚡ Short Classes [1 🎫]', callback_data: 'watch_short' },
          { text: '🖼️ Diagrams [1 🎫]', callback_data: 'watch_images' }
        ],
        [
          { text: '🎓 Open Bot Menu', url: 'https://t.me/EducatePeoples767_bot?start=reminder' }
        ]
      ]
    }
  };

  let sent = 0;
  let blocked = 0;
  let failed = 0;

  for (const uid of activeUserIds) {
    const res = await sendBroadcastMessageWithRetry(uid, payload);
    if (res.status === 'sent') {
      sent++;
    } else if (res.status === 'blocked') {
      blocked++;
      await storage.markUserBlocked(uid);
    } else {
      failed++;
    }
    // Gentle throttle (~25 msg/sec) to avoid Telegram flood limits
    await sleep(40);
  }

  const nextIndex = (msgIndex + 1) % HOURLY_BROADCAST_MESSAGES.length;
  await storage.updateBroadcastState({
    index: nextIndex,
    lastRunAt: Date.now(),
    lastSent: sent,
    lastBlocked: blocked,
    lastFailed: failed,
    triggeredBy: options.triggeredBy || 'cron'
  });

  return {
    totalTargeted: activeUserIds.length,
    sent,
    blocked,
    failed,
    messageIndex: msgIndex + 1,
    totalTemplates: HOURLY_BROADCAST_MESSAGES.length
  };
}

// Random Material Delivery Execution
async function deliverMaterial(storage, targetChatId, userId, category, username, firstName) {
  // CRITICAL: Ensure destination is strictly the user's private DM (userId), NEVER a group or channel!
  const chatId = (typeof targetChatId === 'string' && targetChatId.startsWith('-')) || (typeof targetChatId === 'number' && targetChatId < 0)
    ? userId
    : (targetChatId || userId);
  const cost = CONFIG.TICKET_COSTS[category] ?? 1;
  const user = await storage.ensureUser(userId, username, firstName);

  // 1. Balance check
  if ((user?.tickets || 0) < cost) {
    await sendZeroTokenPrompt(storage, chatId, user?.tickets || 0);
    return;
  }

  // 2. Stock pick
  const material = await storage.getRandomMaterialForUser(userId, category);
  if (!material) {
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: chatId,
      text:
        `⚠️ <b>No Materials Available Yet</b>\n\n` +
        `There are currently no uploaded materials in <b>${formatCategory(category)}</b>.\n\n` +
        `🛡️ <i>Your tickets have <b>NOT</b> been deducted. Please check back soon as our educators upload more content!</i>`,
      parse_mode: 'HTML'
    });
    return;
  }

  // 3. Attempt copyMessage with protect_content: true BEFORE deducting tickets
  try {
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'copyMessage', {
      chat_id: chatId,
      from_chat_id: material.storage_channel_id,
      message_id: material.storage_message_id,
      protect_content: true
    });

    // 4. Deduct tickets only upon confirmed delivery
    await storage.deductTickets(userId, cost);
    await storage.incrementWatched(userId, category);
    await storage.recordDelivery(userId, material.id, category, cost);
    await storage.updateLastSentMaterial(userId, category, material.id);

    const updated = await storage.getUser(userId);
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: chatId,
      text:
        `<blockquote>✅  <b>LECTURE DELIVERED</b>  ✅\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📂 Category: <b>${formatCategory(category)}</b>\n` +
        `🎫 Tickets Deducted: <b>${cost} 🎫</b>\n` +
        `🎟️ Remaining Balance: <b>${updated.tickets} 🎫</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `ENJOY YOUR EDUCATION LIFE! 🎓</blockquote>`,
      parse_mode: 'HTML',
      reply_markup: MAIN_KEYBOARD
    });

    // Trigger Zero-Token Prompt immediately if user just spent their last token
    if ((updated?.tickets || 0) <= 0) {
      await sendZeroTokenPrompt(storage, chatId, 0);
    }
  } catch (err) {
    console.error(`Delivery failure:`, err);
    let diagnosticNote = '';
    if (err.message?.includes('chat not found') || err.message?.includes('bot is not a member')) {
      diagnosticNote = `\n💡 <i>Diagnostic: The Main Bot is missing Administrator rights in Storage Channel (<code>${material.storage_channel_id}</code>).</i>`;
    } else if (err.message?.includes('message to copy not found') || err.message?.includes('message to forward not found')) {
      diagnosticNote = `\n💡 <i>Diagnostic: Message #${material.storage_message_id} was deleted in the storage channel.</i>`;
    }

    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: chatId,
      text:
        `<blockquote>❌  <b>DELIVERY ERROR</b>  ❌\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Unable to deliver media from Storage Channel.\n` +
        `<b>Reason:</b> <code>${escapeHtml(err.message || 'Telegram API Error')}</code>\n` +
        `🛡️ <b>Refund Status:</b> 0 tickets deducted.\n` +
        `🎟️ <b>Balance Intact:</b> <b>${user.tickets} 🎫</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━${diagnosticNote}</blockquote>`,
      parse_mode: 'HTML',
      reply_markup: MAIN_KEYBOARD
    });
  }
}

/**
 * Clears any old stuck ReplyKeyboardMarkup in a group/supergroup and redirects to private DM.
 * Telegram Bot API ignores `remove_keyboard` when combined with `inline_keyboard` in the same
 * `reply_markup`, so they are sent as separate messages.
 */
async function sendGroupPrivateChatRedirect(chatId, replyToMessageId) {
  try {
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: chatId,
      disable_notification: true,
      text: '🧹 Removing old keyboard menu from group...',
      reply_markup: { remove_keyboard: true }
    });
  } catch (err) {
    console.error('Error clearing group keyboard:', err.message);
  }

  try {
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: chatId,
      reply_to_message_id: replyToMessageId,
      text:
        `👋 Hi! Tap the button below to open my private chat for lectures, videos & your student profile:\n\n` +
        `👉 <a href="https://t.me/EducatePeoples767_bot?start=group"><b>🎓 Open Educate Bot (Private Chat)</b></a>`,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🎓 Open Educate Bot (Private Chat)', url: 'https://t.me/EducatePeoples767_bot?start=group' }]
        ]
      }
    });
  } catch (err) {
    console.error('Error sending group private-chat redirect:', err.message);
  }
}

async function isReferralGroupChat(storage, chat) {
  if (!chat) return false;
  if (String(chat.id) === String(CONFIG.REFERRAL_GROUP_ID)) return true;
  const targetUrl = await storage.getTargetGroupUrl();
  const targetUname = extractTelegramUsername(targetUrl);
  const chatUname = (chat.username || '').toLowerCase();
  return Boolean(targetUname && chatUname && targetUname === chatUname);
}

// ============================================================================
// 6. MAIN BOT UPDATE HANDLER (@EducatePeoples767_bot)
// ============================================================================
async function handleMainBotUpdate(update, storage) {
  // 1. Group Events: Member Referral Tracking
  if (update.message?.new_chat_members && await isReferralGroupChat(storage, update.message.chat)) {
    const adder = update.message.from;
    if (adder) {
      for (const member of update.message.new_chat_members) {
        if (member.is_bot || member.id === adder.id) continue;
        const isNew = await storage.recordReferral(member.id, adder.id, 'direct_add');
        if (isNew) {
          await storage.ensureUser(adder.id, adder.username || '', adder.first_name || '');
          const updatedAdder = await storage.addTickets(adder.id, 1);
          try {
            await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
              chat_id: adder.id,
              text:
                `🎉 <b>Member Added — Ticket Awarded!</b>\n\n` +
                `You successfully added <b>${escapeHtml(member.first_name)}</b> to the study group.\n` +
                `🎫 <b>+1 Ticket [ +1 🎫 ]</b> has been added to your balance!\n\n` +
                `🎟️ <b>Total Balance:</b> <b>${updatedAdder.tickets} 🎫</b>\n` +
                `Keep adding members to earn unlimited lecture tickets!`,
              parse_mode: 'HTML'
            });
          } catch (_) {}
        }
      }
    }
    return;
  }

  if (update.chat_member && await isReferralGroupChat(storage, update.chat_member.chat)) {
    const { old_chat_member, new_chat_member, invite_link } = update.chat_member;
    const wasOut = ['left', 'kicked'].includes(old_chat_member?.status);
    const isNowIn = ['member', 'administrator'].includes(new_chat_member?.status);
    if (wasOut && isNowIn && !new_chat_member.user?.is_bot && invite_link?.invite_link) {
      const joinedUser = new_chat_member.user;
      const referrer = await storage.getUserByReferralLink(invite_link.invite_link);
      if (referrer && referrer.user_id !== joinedUser.id) {
        const isNew = await storage.recordReferral(joinedUser.id, referrer.user_id, 'invite_link');
        if (isNew) {
          const updated = await storage.addTickets(referrer.user_id, 1);
          try {
            await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
              chat_id: referrer.user_id,
              text:
                `🎉 <b>New Referral Joined — Ticket Awarded!</b>\n\n` +
                `Student <b>${escapeHtml(joinedUser.first_name)}</b> joined the study group using your personal invite link.\n` +
                `🎫 <b>+1 Ticket [ +1 🎫 ]</b> has been added to your balance!\n\n` +
                `🎟️ <b>Total Balance:</b> <b>${updated.tickets} 🎫</b>`,
              parse_mode: 'HTML'
            });
          } catch (_) {}
        }
      }
    }
    return;
  }

  // 2. Strict Group vs. Private DM Gate
  const message = update.message;
  const callbackQuery = update.callback_query;

  // Check if message is inside a group, supergroup, or channel
  const chatType = message?.chat?.type;
  if (chatType === 'group' || chatType === 'supergroup' || chatType === 'channel') {
    if (chatType === 'channel') return;

    const text = (message.text || message.caption || '').trim();
    const entities = message.entities || message.caption_entities || [];

    // Rule 1: Stuck Reply Keyboard Button, /start, or Bot Command Pressed in Group/Supergroup
    // Clear any stuck keyboard via remove_keyboard: true and redirect to private chat.
    const isStuckButtonOrCommand =
      /^(?:🎥\s*|🎬\s*)?full\s*movies?/i.test(text) ||
      /^(?:🎬\s*)?long\s*lectures/i.test(text) ||
      /^(?:⚡\s*)?short\s*classes/i.test(text) ||
      /^(?:🖼️\s*)?image\s*diagrams?/i.test(text) ||
      /^(?:🟢\s*)?student\s*profile/i.test(text) ||
      /^(?:🎁\s*)?daily\s*free\s*ticket/i.test(text) ||
      /^\/(?:start|fullmovie|movie|long|short|images|profile|daily|referral)(?:@educatepeoples767_bot)?(?:\s|$)/i.test(text);

    if (isStuckButtonOrCommand) {
      await sendGroupPrivateChatRedirect(message.chat.id, message.message_id);
      return;
    }

    // Rule 2: Explicit Mention Check
    // ONLY when a group message or caption explicitly mentions @EducatePeoples767_bot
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
      await sendGroupPrivateChatRedirect(message.chat.id, message.message_id);
      return;
    }

    // Completely ignore and silence all other normal messages, joins, or button presses in groups
    return;
  }

  // 3. User Extraction & Private DM Destination
  const from = message?.from || callbackQuery?.from;
  if (!from) return;

  const userId = from.id; // Strictly the user's private ID
  const isPrivateChat = (message?.chat?.type === 'private') || (callbackQuery?.message?.chat?.type === 'private');

  // Track every private user who starts or interacts with the bot in KV (all_users + study_users)
  if (isPrivateChat) {
    await storage.ensureUser(userId, from.username || '', from.first_name || '');
  }

  // Rule 3: Callback Queries clicked from groups must NEVER send messages/keyboards to the group.
  // Everything must be routed strictly to the user's private DM (userId)!
  const targetChatId = userId;

  // Admin-only commands in Main Bot private chat (/testbroadcast, /setgroup)
  if (isPrivateChat && message?.text && CONFIG.ADMIN_IDS.includes(Number(userId))) {
    const adminText = message.text.trim();
    if (/^\/testbroadcast(?:@educatepeoples767_bot)?(?:\s|$)/i.test(adminText)) {
      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
        chat_id: targetChatId,
        text: '📡 <b>Running Hourly Reminder Broadcast Test...</b>',
        parse_mode: 'HTML'
      });
      const result = await runHourlyBroadcast(storage, { triggeredBy: `admin:${userId}` });
      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
        chat_id: targetChatId,
        text:
          `✅ <b>Broadcast Test Complete</b>\n\n` +
          `👥 <b>Targeted Active Users:</b> ${result.totalTargeted}\n` +
          `📨 <b>Delivered:</b> ${result.sent}\n` +
          `🚫 <b>Blocked/Deactivated (marked inactive):</b> ${result.blocked}\n` +
          `⚠️ <b>Other Failures:</b> ${result.failed}\n` +
          `📝 <b>Template Used:</b> #${result.messageIndex}/${result.totalTemplates}`,
        parse_mode: 'HTML'
      });
      return;
    }

    if (/^\/setgroup(?:@educatepeoples767_bot)?\s+/i.test(adminText)) {
      const newUrl = adminText.replace(/^\/setgroup(?:@educatepeoples767_bot)?\s+/i, '').trim();
      if (!/^https?:\/\/t\.me\//i.test(newUrl)) {
        await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
          chat_id: targetChatId,
          text: '⚠️ Invalid group URL. Example: <code>/setgroup https://t.me/gfopiu</code>',
          parse_mode: 'HTML'
        });
        return;
      }
      await storage.updateSettings({ target_group_url: newUrl });
      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
        chat_id: targetChatId,
        text: `✅ <b>Target Group URL Updated!</b>\n\nNew button URL: <code>${escapeHtml(newUrl)}</code>`,
        parse_mode: 'HTML'
      });
      return;
    }
  }

  // Gate Check Bypass for Verification Action
  if (callbackQuery?.data === 'verify_force_join') {
    const gate = await checkForceJoin(userId);
    if (!gate.isMember) {
      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: '❌ You have not joined both groups yet. Please join and try again!',
        show_alert: true
      });
      const ui = getForceJoinUI(gate.missingGroups);
      if (isPrivateChat) {
        try {
          await tgCall(CONFIG.MAIN_BOT_TOKEN, 'editMessageText', {
            chat_id: targetChatId,
            message_id: callbackQuery.message.message_id,
            text: ui.text,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
            reply_markup: ui.reply_markup
          });
        } catch (_) {}
      } else {
        // Callback clicked in a group: send gate UI to user's private DM, never to the group!
        try {
          await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
            chat_id: targetChatId,
            text: ui.text,
            parse_mode: 'HTML',
            disable_web_page_preview: true,
            reply_markup: ui.reply_markup
          });
        } catch (_) {}
      }
      return;
    }

    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'answerCallbackQuery', {
      callback_query_id: callbackQuery.id,
      text: '✅ Verification Successful! Welcome to the bot.'
    });

    const user = await storage.ensureUser(userId, from.username || '', from.first_name || '');
    await ensureUserReferralLink(storage, user);

    if (isPrivateChat) {
      try {
        await tgCall(CONFIG.MAIN_BOT_TOKEN, 'deleteMessage', {
          chat_id: targetChatId,
          message_id: callbackQuery.message.message_id
        });
      } catch (_) {}
    }

    // Strictly send Verification Confirmed! & MAIN_KEYBOARD to user's private DM (userId)
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text:
        `🎉 <b>Verification Confirmed!</b>\n\n` +
        `You are now a verified member of all required study groups.\n` +
        `Your account is fully activated with <b>${user.tickets} 🎫</b> tickets!`,
      parse_mode: 'HTML',
      reply_markup: MAIN_KEYBOARD
    });

    const profile = await storage.getUserProfile(userId);
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text: renderProfileMessage(profile),
      parse_mode: 'HTML',
      reply_markup: PROFILE_INLINE_KEYBOARD
    });
    return;
  }

  // Force Join Gate Enforcement
  const gate = await checkForceJoin(userId);
  if (!gate.isMember) {
    const ui = getForceJoinUI(gate.missingGroups);
    if (callbackQuery) {
      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: '⚠️ Please join both groups first!',
        show_alert: true
      });
    }
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text: ui.text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: ui.reply_markup
    });
    return;
  }

  // Handle Callback Queries
  if (callbackQuery) {
    const data = callbackQuery.data;

    if (data === 'watch_full_movie' || data === 'watch_long' || data === 'watch_short' || data === 'watch_images') {
      const catMap = {
        watch_full_movie: 'full_movie',
        watch_long: 'long',
        watch_short: 'short',
        watch_images: 'images'
      };
      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: `Loading ${formatCategory(catMap[data])}...`
      });
      await deliverMaterial(storage, targetChatId, userId, catMap[data], from.username, from.first_name);
      return;
    }

    if (data === 'refresh_profile') {
      const profile = await storage.getUserProfile(userId);
      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: '🔄 Profile updated'
      });
      if (isPrivateChat) {
        try {
          await tgCall(CONFIG.MAIN_BOT_TOKEN, 'editMessageText', {
            chat_id: targetChatId,
            message_id: callbackQuery.message.message_id,
            text: renderProfileMessage(profile),
            parse_mode: 'HTML',
            reply_markup: PROFILE_INLINE_KEYBOARD
          });
        } catch (_) {}
      } else {
        try {
          await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
            chat_id: targetChatId,
            text: renderProfileMessage(profile),
            parse_mode: 'HTML',
            reply_markup: PROFILE_INLINE_KEYBOARD
          });
        } catch (_) {}
      }
      return;
    }

    if (data === 'claim_daily_ticket') {
      const result = await storage.claimDaily(userId);
      if (!result.success) {
        const formatted = formatCooldown(result.remainingMs);
        await tgCall(CONFIG.MAIN_BOT_TOKEN, 'answerCallbackQuery', {
          callback_query_id: callbackQuery.id,
          text: `⏳ Already claimed! ${formatted}`,
          show_alert: true
        });
        await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
          chat_id: targetChatId,
          text:
            `⏳ <b>Daily Free Ticket Cooldown Active</b>\n\n` +
            `You have already claimed your free ticket for today.\n` +
            `⏱️ <b>Next available in:</b> <code>${formatted}</code>\n\n` +
            `💡 <i>Tip: You can earn tickets right now by adding new members to our group (+1 🎫 per member)!</i>`,
          parse_mode: 'HTML'
        });
        return;
      }

      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'answerCallbackQuery', {
        callback_query_id: callbackQuery.id,
        text: '🎉 +1 Free Ticket Claimed!'
      });

      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
        chat_id: targetChatId,
        text:
          `🎁 <b>Daily Free Ticket Claimed Successfully!</b>\n\n` +
          `+1 🎫 has been added to your lecture balance.\n` +
          `Current Ticket Balance: <b>${result.user.tickets} 🎫</b>\n\n` +
          `Come back in 24 hours for your next free ticket! 🎓`,
        parse_mode: 'HTML'
      });

      const profile = await storage.getUserProfile(userId);
      if (isPrivateChat) {
        try {
          await tgCall(CONFIG.MAIN_BOT_TOKEN, 'editMessageText', {
            chat_id: targetChatId,
            message_id: callbackQuery.message.message_id,
            text: renderProfileMessage(profile),
            parse_mode: 'HTML',
            reply_markup: PROFILE_INLINE_KEYBOARD
          });
        } catch (_) {}
      } else {
        try {
          await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
            chat_id: targetChatId,
            text: renderProfileMessage(profile),
            parse_mode: 'HTML',
            reply_markup: PROFILE_INLINE_KEYBOARD
          });
        } catch (_) {}
      }
      return;
    }

    if (data === 'get_referral_link') {
      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'answerCallbackQuery', { callback_query_id: callbackQuery.id });
      const user = await storage.ensureUser(userId, from.username || '', from.first_name || '');
      const referralLink = await ensureUserReferralLink(storage, user);
      const targetGroupUrl = await storage.getTargetGroupUrl();

      const shareText =
        `🔗 <b>YOUR PERSONAL REFERRAL LINK:</b>\n\n` +
        `<code>${referralLink || targetGroupUrl}</code>\n\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🎟️ <b>1 MEMBER ADD = 1 TICKET [ +1 🎫 ]</b>\n\n` +
        `<b>Ways to earn tickets:</b>\n` +
        `1. <b>Direct Add:</b> Add friends directly into our official group.\n` +
        `2. <b>Invite Link:</b> Share your link above; when a student joins, you instantly receive +1 🎫!\n\n` +
        `⚡ <i>Every member you add is permanently tracked to your account.</i>`;

      const groupLink = referralLink || targetGroupUrl;
      const inline_keyboard = [
        [{ text: '➕ Open Group & Add 1 Member', url: targetGroupUrl }],
        [{ text: '📲 Share With Friends', url: `https://t.me/share/url?url=${encodeURIComponent(groupLink)}&text=${encodeURIComponent('Join our official group to access free lectures, movies and diagrams!')}` }]
      ];

      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
        chat_id: targetChatId,
        text: shareText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: { inline_keyboard }
      });
      return;
    }
  }

  // Handle Text Commands & Keyboard Buttons (Strictly in Private DM)
  if (!message || message.chat?.type !== 'private') return;
  const text = (message.text || '').trim();

  if (text.startsWith('/start')) {
    const user = await storage.ensureUser(userId, from.username || '', from.first_name || '');
    await ensureUserReferralLink(storage, user);

    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text:
        `🎓 <b>Welcome to the Study Lecture Portal, ${escapeHtml(from.first_name)}!</b>\n\n` +
        `🎁 <b>Welcome Bonus:</b> <b>3 Tickets [ 3 🎫 ]</b> credited to your account!\n\n` +
        `📚 <b>Section Pricing (Uniform 1 🎫):</b>\n` +
        `• 🎥 <b>Full Movie (30+ min):</b> 1 🎫\n` +
        `• 🎬 <b>Long Lectures:</b> 1 🎫\n` +
        `• ⚡ <b>Short Classes:</b> 1 🎫\n` +
        `• 🖼️ <b>Image Diagrams:</b> 1 🎫\n\n` +
        `💡 <b>Earn More Tickets:</b>\n` +
        `• Claim your <b>Daily Free Ticket</b> every 24 hours (+1 🎫)\n` +
        `• Add 1 member to our official group (+1 🎫 per member added)\n` +
        `• Share your unique invite link with friends!\n\n` +
        `<i>Tap the buttons below to begin:</i>`,
      parse_mode: 'HTML',
      reply_markup: MAIN_KEYBOARD
    });

    const profile = await storage.getUserProfile(userId);
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text: renderProfileMessage(profile),
      parse_mode: 'HTML',
      reply_markup: PROFILE_INLINE_KEYBOARD
    });
    return;
  }

  // Student Profile
  if (/^(?:🟢\s*)?student\s*profile/i.test(text) || text === '/profile') {
    await storage.ensureUser(userId, from.username || '', from.first_name || '');
    const profile = await storage.getUserProfile(userId);
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text: renderProfileMessage(profile),
      parse_mode: 'HTML',
      reply_markup: PROFILE_INLINE_KEYBOARD
    });
    return;
  }

  // Daily Free Ticket
  if (/^(?:🎁\s*)?daily\s*free\s*ticket/i.test(text) || text === '/daily') {
    const result = await storage.claimDaily(userId);
    if (!result.success) {
      const formatted = formatCooldown(result.remainingMs);
      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
        chat_id: targetChatId,
        text:
          `⏳ <b>Daily Free Ticket Cooldown Active</b>\n\n` +
          `You have already claimed your free ticket for today.\n` +
          `⏱️ <b>Next available in:</b> <code>${formatted}</code>\n\n` +
          `💡 <i>Tip: You can earn tickets right now by adding new members to our group (+1 🎫 per member)!</i>`,
        parse_mode: 'HTML'
      });
      return;
    }
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text:
        `🎁 <b>Daily Free Ticket Claimed Successfully!</b>\n\n` +
        `+1 🎫 has been added to your lecture balance.\n` +
        `Current Ticket Balance: <b>${result.user.tickets} 🎫</b>\n\n` +
        `Come back in 24 hours for your next free ticket! 🎓`,
      parse_mode: 'HTML'
    });
    return;
  }

  // Material Delivery Listeners (Strictly to userId / Private DM)
  if (/^(?:🎥\s*|🎬\s*)?full\s*movies?/i.test(text) || text === '/fullmovie' || text === '/movie') {
    await deliverMaterial(storage, targetChatId, userId, 'full_movie', from.username, from.first_name);
    return;
  }

  if (/^(?:🎬\s*)?long\s*lectures/i.test(text) || text === '/long') {
    await deliverMaterial(storage, targetChatId, userId, 'long', from.username, from.first_name);
    return;
  }

  if (/^(?:⚡\s*)?short\s*classes/i.test(text) || text === '/short') {
    await deliverMaterial(storage, targetChatId, userId, 'short', from.username, from.first_name);
    return;
  }

  if (/^(?:🖼️\s*)?image\s*diagrams?/i.test(text) || text === '/images') {
    await deliverMaterial(storage, targetChatId, userId, 'images', from.username, from.first_name);
    return;
  }

  // Referral Command
  if (text === '/referral') {
    const user = await storage.ensureUser(userId, from.username || '', from.first_name || '');
    const referralLink = await ensureUserReferralLink(storage, user);
    const targetGroupUrl = await storage.getTargetGroupUrl();
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text:
        `🔗 <b>YOUR PERSONAL REFERRAL LINK:</b>\n\n` +
        `<code>${referralLink || targetGroupUrl}</code>\n\n` +
        `🎟️ <b>1 MEMBER ADD = 1 TICKET [ +1 🎫 ]</b>`,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '➕ Open Group & Add 1 Member', url: targetGroupUrl }]
        ]
      }
    });
    return;
  }
}

// ============================================================================
// 7. UPLOADER BOT UPDATE HANDLER (@UploadVideo82o8_bot)
// ============================================================================
function buildUploaderCategoryKeyboard(materialId, activeCategory) {
  const btn = (cat, label) => ({
    text: `${activeCategory === cat ? '✅ ' : ''}${label}`,
    callback_data: `setcat:${materialId}:${cat}`
  });
  return {
    inline_keyboard: [
      [btn('full_movie', '🎥 Full Movie'), btn('long', '🎬 Long Lectures')],
      [btn('short', '⚡ Short Classes'), btn('images', '🖼️ Image Diagrams')]
    ]
  };
}

function buildUploadModeKeyboard(activeMode) {
  const btn = (mode, label) => ({
    text: `${activeMode === mode ? '✅ ' : ''}${label}`,
    callback_data: `uploadmode:${mode}`
  });
  return {
    inline_keyboard: [
      [btn('auto', '🤖 Auto-Detect (Default)')],
      [btn('full_movie', '🎥 Full Movie'), btn('long', '🎬 Long Lectures')],
      [btn('short', '⚡ Short Classes'), btn('images', '🖼️ Image Diagrams')]
    ]
  };
}

async function handleUploaderBotUpdate(update, storage) {
  // Handle inline category switching or upload mode selection
  if (update.callback_query) {
    const cq = update.callback_query;
    const uid = cq.from?.id;
    if (!uid || !CONFIG.ADMIN_IDS.includes(Number(uid))) {
      await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'answerCallbackQuery', {
        callback_query_id: cq.id,
        text: '⛔ Access Denied: Admin authorization required.',
        show_alert: true
      });
      return;
    }

    const data = cq.data || '';
    if (data.startsWith('uploadmode:')) {
      const newMode = data.split(':')[1];
      if (!['auto', ...VALID_CATEGORIES].includes(newMode)) return;
      await storage.updateSettings({ upload_mode: newMode });
      await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'answerCallbackQuery', {
        callback_query_id: cq.id,
        text: `Upload mode set to: ${newMode === 'auto' ? 'Auto-Detect' : formatCategory(newMode)}`
      });
      try {
        await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'editMessageText', {
          chat_id: cq.message.chat.id,
          message_id: cq.message.message_id,
          text:
            `🎛️ <b>UPLOAD CATEGORY MODE</b>\n\n` +
            `Current Mode: <b>${newMode === 'auto' ? '🤖 Auto-Detect (Short <=60s, Long <30m, Full Movie >=30m, Photos)' : formatCategoryBadge(newMode)}</b>\n\n` +
            `Select a category below to force all incoming uploads into that section, or choose Auto-Detect:`,
          parse_mode: 'HTML',
          reply_markup: buildUploadModeKeyboard(newMode)
        });
      } catch (_) {}
      return;
    }

    if (data.startsWith('setcat:')) {
      const parts = data.split(':');
      const materialId = Number(parts[1]);
      const newCategory = parts[2];
      const updatedItem = await storage.updateMaterialCategory(materialId, newCategory);
      if (!updatedItem) {
        await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'answerCallbackQuery', {
          callback_query_id: cq.id,
          text: '⚠️ Material not found or invalid category.',
          show_alert: true
        });
        return;
      }

      const stock = await storage.getMaterialStock();
      await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'answerCallbackQuery', {
        callback_query_id: cq.id,
        text: `✅ Moved to ${formatCategory(newCategory)}`
      });

      try {
        await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'editMessageText', {
          chat_id: cq.message.chat.id,
          message_id: cq.message.message_id,
          text:
            `✅ <b>Media Stored &amp; Categorized!</b>\n\n` +
            `📂 <b>Category:</b> ${formatCategoryBadge(newCategory)}\n` +
            `🆔 <b>Material ID:</b> <code>#${updatedItem.id}</code> | <b>Storage Msg:</b> <code>#${updatedItem.storage_message_id}</code>\n\n` +
            `📊 <b>Stock in this Category:</b> <b>${stock[newCategory]}</b> files\n` +
            `📁 <b>Total Materials in System:</b> <b>${stock.total}</b> files\n\n` +
            `👇 <i>Tap below anytime to switch category:</i>`,
          parse_mode: 'HTML',
          reply_markup: buildUploaderCategoryKeyboard(updatedItem.id, newCategory)
        });
      } catch (_) {}
      return;
    }
    return;
  }

  const message = update.message;
  if (!message) return;

  const userId = message.from?.id;
  if (!userId || !CONFIG.ADMIN_IDS.includes(Number(userId))) {
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      text: '⛔ Access Denied: You are not authorized to use this Admin Uploader Bot.'
    });
    return;
  }

  const text = (message.text || '').trim();

  if (text.startsWith('/start')) {
    const adminName = escapeHtml(message.from.first_name || 'Admin');
    const settings = await storage.getSettings();
    const activeMode = settings.upload_mode || 'auto';
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      text:
        `👋 <b>Welcome, ${adminName}!</b>\n\n` +
        `⚡ <b>Auto-Categorization &amp; Manual Category Mode ACTIVE!</b>\n` +
        `Simply send or forward any media files (individual or bulk):\n\n` +
        `• <b>Video &gt;= 30 min:</b> Auto-saved to 🎥 <b>Full Movie [1 🎫]</b>\n` +
        `• <b>Video &gt; 60s &amp; &lt; 30 min:</b> Auto-saved to 🎬 <b>Long Lectures [1 🎫]</b>\n` +
        `• <b>Video &lt;= 60s:</b> Auto-saved to ⚡ <b>Short Classes [1 🎫]</b>\n` +
        `• <b>Photos &amp; Images:</b> Auto-saved to 🖼️ <b>Image Diagrams [1 🎫]</b>\n\n` +
        `Every upload also includes <b>1-tap category buttons</b> so you can move any file into <b>Full Movie</b> or any other section anytime.\n\n` +
        `🎛️ <b>Commands:</b>\n` +
        `• /mode — Choose upload category mode (Auto / Full Movie / Long / Short / Images)\n` +
        `• /stats — View stock, active users &amp; broadcast metrics\n` +
        `• /testbroadcast — Trigger hourly reminder broadcast now\n` +
        `• /setgroup &lt;url&gt; — Change zero-token group button link`,
      parse_mode: 'HTML',
      reply_markup: buildUploadModeKeyboard(activeMode)
    });
    return;
  }

  if (text.startsWith('/mode')) {
    const arg = text.replace(/^\/mode(?:@\w+)?/i, '').trim().toLowerCase();
    const settings = await storage.getSettings();
    if (arg && ['auto', ...VALID_CATEGORIES].includes(arg)) {
      await storage.updateSettings({ upload_mode: arg });
      await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
        chat_id: message.chat.id,
        text: `✅ Upload mode updated to: <b>${arg === 'auto' ? '🤖 Auto-Detect' : formatCategoryBadge(arg)}</b>`,
        parse_mode: 'HTML',
        reply_markup: buildUploadModeKeyboard(arg)
      });
      return;
    }
    const mode = settings.upload_mode || 'auto';
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      text:
        `🎛️ <b>UPLOAD CATEGORY MODE</b>\n\n` +
        `Current Mode: <b>${mode === 'auto' ? '🤖 Auto-Detect' : formatCategoryBadge(mode)}</b>\n\n` +
        `Select a category below:`,
      parse_mode: 'HTML',
      reply_markup: buildUploadModeKeyboard(mode)
    });
    return;
  }

  if (text.startsWith('/testbroadcast')) {
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      text: '📡 <b>Running Hourly Reminder Broadcast Test...</b>',
      parse_mode: 'HTML'
    });
    const result = await runHourlyBroadcast(storage, { triggeredBy: `uploader_admin:${userId}` });
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      text:
        `✅ <b>Broadcast Test Complete</b>\n\n` +
        `👥 <b>Targeted Active Users:</b> ${result.totalTargeted}\n` +
        `📨 <b>Delivered:</b> ${result.sent}\n` +
        `🚫 <b>Blocked/Deactivated (marked inactive):</b> ${result.blocked}\n` +
        `⚠️ <b>Other Failures:</b> ${result.failed}\n` +
        `📝 <b>Template Used:</b> #${result.messageIndex}/${result.totalTemplates}`,
      parse_mode: 'HTML'
    });
    return;
  }

  if (/^\/setgroup\s+/i.test(text)) {
    const newUrl = text.replace(/^\/setgroup\s+/i, '').trim();
    if (!/^https?:\/\/t\.me\//i.test(newUrl)) {
      await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
        chat_id: message.chat.id,
        text: '⚠️ Invalid group URL. Example: <code>/setgroup https://t.me/gfopiu</code>',
        parse_mode: 'HTML'
      });
      return;
    }
    await storage.updateSettings({ target_group_url: newUrl });
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      text: `✅ <b>Target Group URL Updated!</b>\n\nNew zero-token button link: <code>${escapeHtml(newUrl)}</code>`,
      parse_mode: 'HTML'
    });
    return;
  }

  if (text.startsWith('/stats')) {
    const stats = await storage.getSystemStats();
    const stock = stats.stock;
    const lastBc = stats.broadcastState?.lastRunAt
      ? new Date(stats.broadcastState.lastRunAt).toISOString()
      : 'Not run yet';
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      text:
        `📊 <b>STUDY SYSTEM DASHBOARD</b> 📊\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `📁 <b>Uploaded Materials Inventory (All 1 🎫):</b>\n` +
        `🎥 Full Movie [1 🎫]: <b>${stock.full_movie}</b> files\n` +
        `🎬 Long Lectures [1 🎫]: <b>${stock.long}</b> files\n` +
        `⚡ Short Classes [1 🎫]: <b>${stock.short}</b> files\n` +
        `🖼️ Image Diagrams [1 🎫]: <b>${stock.images}</b> files\n` +
        `📦 Total Stock: <b>${stock.total}</b> materials\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `👥 <b>Student &amp; Bot Metrics:</b>\n` +
        `👤 Registered Students: <b>${stats.totalUsers}</b> (Active: <b>${stats.activeUsers}</b> | Blocked: <b>${stats.blockedUsers}</b>)\n` +
        `🎫 Active Tickets in Circulation: <b>${stats.totalTicketsInCirculation}</b>\n` +
        `🎓 Total Deliveries Completed: <b>${stats.totalDeliveries}</b>\n` +
        `🤝 Successful Referrals: <b>${stats.totalReferrals}</b>\n` +
        `🔗 Group Button URL: <code>${escapeHtml(stats.targetGroupUrl)}</code>\n` +
        `📣 Last Broadcast: <code>${lastBc}</code>\n` +
        `📦 Engine: <b>${stats.storageEngine}</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━`,
      parse_mode: 'HTML'
    });
    return;
  }

  // Media Detection & Auto-Categorization
  const settings = await storage.getSettings();
  const forcedMode = VALID_CATEGORIES.includes(settings.upload_mode) ? settings.upload_mode : null;

  let category = '';
  let categoryName = '';
  let mediaType = 'unknown';
  let durationText = '';

  if (message.video) {
    mediaType = 'video';
    const duration = message.video.duration || 0;
    const mins = Math.floor(duration / 60);
    const secs = duration % 60;
    durationText = duration >= 60 ? `${mins}m ${secs}s` : `${duration}s`;

    if (forcedMode) {
      category = forcedMode;
    } else if (duration >= CONFIG.FULL_MOVIE_MIN_SECONDS) {
      category = 'full_movie';
    } else if (duration > 60) {
      category = 'long';
    } else {
      category = 'short';
    }
    categoryName = formatCategoryBadge(category);
  } else if (message.video_note) {
    mediaType = 'video_note';
    category = forcedMode || 'short';
    categoryName = formatCategoryBadge(category);
    durationText = `${message.video_note.duration || 0}s (Video Note)`;
  } else if (message.animation) {
    mediaType = 'animation';
    category = forcedMode || 'short';
    categoryName = formatCategoryBadge(category);
    durationText = `${message.animation.duration || 0}s (GIF/Animation)`;
  } else if (message.photo) {
    mediaType = 'photo';
    category = forcedMode || 'images';
    categoryName = formatCategoryBadge(category);
    durationText = 'High-Res Photo';
  } else if (message.document) {
    mediaType = 'document';
    const mime = (message.document.mime_type || '').toLowerCase();
    const fileName = (message.document.file_name || '').toLowerCase();
    if (forcedMode) {
      category = forcedMode;
      durationText = `Document (${mime || 'file'})`;
    } else if (mime.startsWith('image/')) {
      category = 'images';
      durationText = `Image Doc (${mime})`;
    } else if (mime.startsWith('video/')) {
      const isMovieHint = /movie|full|30m|1080p|720p/i.test(fileName + ' ' + (message.caption || ''));
      category = isMovieHint ? 'full_movie' : 'long';
      durationText = `Video Doc (${mime})`;
    } else {
      category = 'images';
      durationText = `Document (${mime || 'file'})`;
    }
    categoryName = formatCategoryBadge(category);
  }

  if (!category) return; // Non-media message

  try {
    // 1. Copy message directly to Storage Channel (strips forward headers)
    const copied = await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'copyMessage', {
      chat_id: CONFIG.STORAGE_CHANNEL_ID,
      from_chat_id: message.chat.id,
      message_id: message.message_id
    });

    // 2. Persist to storage
    const materialId = await storage.addMaterial(
      category,
      CONFIG.STORAGE_CHANNEL_ID,
      copied.message_id,
      mediaType,
      message.caption || '',
      userId
    );

    const stock = await storage.getMaterialStock();

    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      reply_to_message_id: message.message_id,
      text:
        `✅ <b>Media Auto-Categorized &amp; Stored!</b>\n\n` +
        `📂 <b>Category:</b> ${categoryName}\n` +
        `🆔 <b>Material ID:</b> <code>#${materialId}</code> | <b>Storage Msg:</b> <code>#${copied.message_id}</code>\n` +
        `⏱️ <b>Media Info:</b> <code>${escapeHtml(durationText)}</code>\n\n` +
        `📊 <b>Stock in this Category:</b> <b>${stock[category]}</b> files\n` +
        `📁 <b>Total Materials in System:</b> <b>${stock.total}</b> files\n\n` +
        `👇 <i>Tap below to change category if needed:</i>`,
      parse_mode: 'HTML',
      reply_markup: buildUploaderCategoryKeyboard(materialId, category)
    });
  } catch (err) {
    console.error(`UploaderBot error copying to storage:`, err);
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      reply_to_message_id: message.message_id,
      text:
        `❌ <b>Upload Error:</b>\n<code>${escapeHtml(err.message)}</code>\n\n` +
        `💡 <i>Make sure the Uploader Bot (<code>@UploadVideo82o8_bot</code>) is an Administrator in Storage Channel <code>${CONFIG.STORAGE_CHANNEL_ID}</code> with permission to post messages!</i>`,
      parse_mode: 'HTML'
    });
  }
}

// ============================================================================
// 8. CLOUDFLARE WORKER ROUTER, HTTP API & HOURLY CRON TRIGGER
// ============================================================================
export default {
  async scheduled(event, env, ctx) {
    const storage = getStorage(env);
    ctx.waitUntil(
      runHourlyBroadcast(storage, { triggeredBy: `cron:${event?.cron || '0 * * * *'}` })
        .catch(err => console.error('Hourly broadcast cron error:', err))
    );
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;
    const storage = getStorage(env);

    // Global CORS headers
    const corsHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization'
    };

    if (method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    // Webhook Endpoint: Main Bot
    if (path === '/webhook/main' && method === 'POST') {
      try {
        const update = await request.json();
        ctx.waitUntil(handleMainBotUpdate(update, storage).catch(e => console.error('Main Bot error:', e)));
      } catch (err) {
        console.error('Invalid JSON on /webhook/main:', err);
      }
      return new Response('OK', { status: 200, headers: corsHeaders });
    }

    // Webhook Endpoint: Uploader Bot
    if (path === '/webhook/uploader' && method === 'POST') {
      try {
        const update = await request.json();
        ctx.waitUntil(handleUploaderBotUpdate(update, storage).catch(e => console.error('Uploader Bot error:', e)));
      } catch (err) {
        console.error('Invalid JSON on /webhook/uploader:', err);
      }
      return new Response('OK', { status: 200, headers: corsHeaders });
    }

    // Live Stats API (for Beacon Host Dashboard)
    if (path === '/api/stats' || path === '/stats') {
      const stats = await storage.getSystemStats();
      return new Response(JSON.stringify({
        status: 'online',
        system: 'Telegram 2-Bot Educational Study & Uploader System',
        workerOrigin: url.origin,
        timestamp: new Date().toISOString(),
        bots: {
          main_bot: '@EducatePeoples767_bot',
          uploader_bot: '@UploadVideo82o8_bot'
        },
        stats
      }, null, 2), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    // Materials Inventory List API
    if (path === '/api/materials' && method === 'GET') {
      const category = url.searchParams.get('category') || '';
      const materials = await storage.getMaterials(category);
      const stock = await storage.getMaterialStock();
      return new Response(JSON.stringify({
        success: true,
        stock,
        materials: materials.slice(0, 100)
      }, null, 2), {
        status: 200,
        headers: { 'Content-Type': 'application/json', ...corsHeaders }
      });
    }

    // Update Material Category API (for Web Dashboard)
    if (path === '/api/materials/category' && method === 'POST') {
      try {
        const body = await request.json();
        const materialId = Number(body.id);
        const category = String(body.category || '');
        if (!materialId || !VALID_CATEGORIES.includes(category)) {
          return new Response(JSON.stringify({ success: false, error: 'Invalid id or category' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', ...corsHeaders }
          });
        }
        const updated = await storage.updateMaterialCategory(materialId, category);
        if (!updated) {
          return new Response(JSON.stringify({ success: false, error: 'Material not found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json', ...corsHeaders }
          });
        }
        const stock = await storage.getMaterialStock();
        return new Response(JSON.stringify({ success: true, material: updated, stock }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, error: err.message }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
    }

    // Add Material Directly from Storage Channel Message ID (Web Dashboard)
    if (path === '/api/materials/add' && method === 'POST') {
      try {
        const body = await request.json();
        const category = String(body.category || '');
        const storageMessageId = Number(body.storage_message_id);
        const mediaType = String(body.media_type || (category === 'images' ? 'photo' : 'video'));
        const caption = String(body.caption || '');
        if (!VALID_CATEGORIES.includes(category) || !storageMessageId) {
          return new Response(JSON.stringify({ success: false, error: 'Valid category and storage_message_id required' }), {
            status: 400,
            headers: { 'Content-Type': 'application/json', ...corsHeaders }
          });
        }
        const id = await storage.addMaterial(
          category,
          CONFIG.STORAGE_CHANNEL_ID,
          storageMessageId,
          mediaType,
          caption,
          CONFIG.ADMIN_IDS[0]
        );
        const stock = await storage.getMaterialStock();
        return new Response(JSON.stringify({ success: true, id, stock }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, error: err.message }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
    }

    // Update Settings API (Target Group URL & Default Upload Mode)
    if (path === '/api/settings' && method === 'POST') {
      try {
        const body = await request.json();
        const patch = {};
        if (typeof body.target_group_url === 'string' && /^https?:\/\/t\.me\//i.test(body.target_group_url.trim())) {
          patch.target_group_url = body.target_group_url.trim();
        }
        if (typeof body.upload_mode === 'string' && ['auto', ...VALID_CATEGORIES].includes(body.upload_mode)) {
          patch.upload_mode = body.upload_mode;
        }
        const updated = await storage.updateSettings(patch);
        return new Response(JSON.stringify({ success: true, settings: updated }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, error: err.message }), {
          status: 400,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
    }

    // Manual Broadcast Trigger API (for Web Dashboard Test)
    if (path === '/api/broadcast' && method === 'POST') {
      try {
        const result = await runHourlyBroadcast(storage, { triggeredBy: 'dashboard' });
        return new Response(JSON.stringify({ success: true, result }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
    }

    // 1-Tap Webhook Setup API
    if (path === '/api/setup-webhooks') {
      const workerUrl = url.searchParams.get('url') || url.origin;
      try {
        const mainWebhookUrl = `${workerUrl}/webhook/main`;
        const uploaderWebhookUrl = `${workerUrl}/webhook/uploader`;

        const [mainResult, uploaderResult] = await Promise.all([
          tgCall(CONFIG.MAIN_BOT_TOKEN, 'setWebhook', {
            url: mainWebhookUrl,
            allowed_updates: ['message', 'callback_query', 'chat_member', 'my_chat_member'],
            drop_pending_updates: true
          }),
          tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'setWebhook', {
            url: uploaderWebhookUrl,
            allowed_updates: ['message', 'callback_query'],
            drop_pending_updates: true
          })
        ]);

        return new Response(JSON.stringify({
          success: true,
          message: 'Both Telegram webhooks registered successfully!',
          workerOrigin: workerUrl,
          endpoints: {
            main_bot_webhook: mainWebhookUrl,
            uploader_bot_webhook: uploaderWebhookUrl
          },
          telegram_responses: {
            main_bot: mainResult,
            uploader_bot: uploaderResult
          }
        }, null, 2), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      } catch (err) {
        return new Response(JSON.stringify({
          success: false,
          error: err.message,
          parameters: err.parameters
        }, null, 2), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
    }

    // Delete Webhooks API (to switch back to local polling or reset)
    if (path === '/api/delete-webhooks') {
      try {
        const [mainResult, uploaderResult] = await Promise.all([
          tgCall(CONFIG.MAIN_BOT_TOKEN, 'deleteWebhook', { drop_pending_updates: true }),
          tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'deleteWebhook', { drop_pending_updates: true })
        ]);
        return new Response(JSON.stringify({
          success: true,
          message: 'Webhooks removed from Telegram. Local polling is now safe to run.',
          main_bot: mainResult,
          uploader_bot: uploaderResult
        }, null, 2), {
          status: 200,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      } catch (err) {
        return new Response(JSON.stringify({ success: false, error: err.message }), {
          status: 500,
          headers: { 'Content-Type': 'application/json', ...corsHeaders }
        });
      }
    }

    // Root / Health Check
    if (path === '/' || path === '/health') {
      const stats = await storage.getSystemStats();
      const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Telegram 2-Bot System - Cloudflare Worker</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #0f172a; color: #f8fafc; padding: 2rem; max-width: 650px; margin: 0 auto; line-height: 1.5; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 9999px; font-size: 0.75rem; font-weight: 700; background: #10b981; color: #022c22; text-transform: uppercase; }
    .card { background: #1e293b; border-radius: 12px; padding: 1.25rem; margin-top: 1.25rem; border: 1px solid #334155; }
    .btn { display: inline-block; background: #3b82f6; color: white; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: 600; margin-top: 10px; }
    .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 10px; }
    .stat-box { background: #0f172a; padding: 10px; border-radius: 8px; border: 1px solid #334155; }
    .stat-num { font-size: 1.5rem; font-weight: bold; color: #38bdf8; }
    code { background: #0f172a; padding: 2px 6px; border-radius: 4px; color: #f43f5e; font-size: 0.85rem; }
  </style>
</head>
<body>
  <span class="badge">● Worker Active 24/7</span>
  <h1 style="margin-top: 0.5rem;">Telegram 2-Bot System</h1>
  <p style="color: #94a3b8;">High-availability serverless backend hosted on Cloudflare Workers (Uniform 1 🎫 Pricing + Hourly Cron).</p>
  
  <div class="card">
    <h3 style="margin-top:0;">📦 Inventory Stock (All 1 🎫)</h3>
    <div class="grid">
      <div class="stat-box"><div>🎥 Full Movie [1 🎫]</div><div class="stat-num">${stats.stock.full_movie}</div></div>
      <div class="stat-box"><div>🎬 Long Lectures [1 🎫]</div><div class="stat-num">${stats.stock.long}</div></div>
      <div class="stat-box"><div>⚡ Short Classes [1 🎫]</div><div class="stat-num">${stats.stock.short}</div></div>
      <div class="stat-box"><div>🖼️ Image Diagrams [1 🎫]</div><div class="stat-num">${stats.stock.images}</div></div>
      <div class="stat-box"><div>📦 Total Materials</div><div class="stat-num">${stats.stock.total}</div></div>
      <div class="stat-box"><div>👥 Active Bot Users</div><div class="stat-num">${stats.activeUsers}</div></div>
    </div>
  </div>

  <div class="card">
    <h3 style="margin-top:0;">⚡ 1-Tap Webhook Setup</h3>
    <p style="font-size: 0.9rem; color: #94a3b8;">Click below to connect both Telegram bots to this worker:</p>
    <a href="/api/setup-webhooks" class="btn">🚀 Register Webhooks Now</a>
  </div>

  <div class="card" style="font-size: 0.85rem; color: #94a3b8;">
    <p>🤖 <b>Main Bot:</b> <a href="https://t.me/EducatePeoples767_bot" style="color: #38bdf8;">@EducatePeoples767_bot</a></p>
    <p>⚡ <b>Uploader Bot:</b> <a href="https://t.me/UploadVideo82o8_bot" style="color: #38bdf8;">@UploadVideo82o8_bot</a></p>
    <p>🔗 <b>Group Button URL:</b> <code>${escapeHtml(stats.targetGroupUrl)}</code></p>
    <p>📊 <b>Live API:</b> <code>/api/stats</code> · <code>/api/materials</code></p>
  </div>
</body>
</html>`;
      return new Response(html, {
        status: 200,
        headers: { 'Content-Type': 'text/html; charset=utf-8', ...corsHeaders }
      });
    }

    return new Response('Not Found', { status: 404, headers: corsHeaders });
  }
};
