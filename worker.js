/**
 * Telegram Study & Uploader 2-Bot System - Cloudflare Worker
 * 
 * Production-Ready Serverless Deployment:
 * - 100% Free, 24/7 Uptime, Never Sleeps, Zero Cold Starts
 * - Handles both Main Bot (@EducatePeoples767_bot) & Uploader Bot (@UploadVideo82o8_bot)
 * - Persistent KV Storage (with auto-memory fallback)
 * - Auto-Categorization (Short <=60s, Long >60s, Images/Photos)
 * - Random Content Selection with Immediate Back-to-Back Duplicate Prevention
 * - Force Join Gate with Permanent Group Links & HTML Blockquote UI
 * - Welcome 3 Tickets, Daily 1 Free Ticket, 1 Member Add = 1 Ticket Referral Tracking
 * - Webhook Setup API & CORS-Enabled Live Status API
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

// Persistent Reply Keyboard
const MAIN_KEYBOARD = {
  keyboard: [
    [{ text: 'Long Lectures [ 3 🎫 ]' }],
    [{ text: 'Short Classes [ 2 🎫 ]' }],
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
  materials: [...INITIAL_MATERIALS],
  referrals: {},
  deliveries: []
};

function getStorage(env) {
  const kv = env?.STUDY_KV || env?.KV;

  return {
    async loadState() {
      if (!kv) return memoryStore;
      try {
        const [users, materials, referrals, deliveries] = await Promise.all([
          kv.get('study_users', 'json'),
          kv.get('study_materials', 'json'),
          kv.get('study_referrals', 'json'),
          kv.get('study_deliveries', 'json')
        ]);
        if (users) memoryStore.users = users;
        if (materials && materials.length > 0) memoryStore.materials = materials;
        if (referrals) memoryStore.referrals = referrals;
        if (deliveries) memoryStore.deliveries = deliveries;
      } catch (err) {
        console.warn('KV read notice:', err.message);
      }
      return memoryStore;
    },

    async saveUsers() {
      if (!kv) return;
      try { await kv.put('study_users', JSON.stringify(memoryStore.users)); } catch (_) {}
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

    async ensureUser(userId, username = '', firstName = '') {
      await this.loadState();
      const key = String(userId);
      const now = Date.now();
      if (memoryStore.users[key]) {
        if (username) memoryStore.users[key].username = username;
        if (firstName) memoryStore.users[key].first_name = firstName;
        memoryStore.users[key].updated_at = now;
        await this.saveUsers();
        return memoryStore.users[key];
      }
      memoryStore.users[key] = {
        user_id: Number(userId),
        username: username || '',
        first_name: firstName || '',
        tickets: CONFIG.WELCOME_TICKETS,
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
      await this.saveUsers();
      return memoryStore.users[key];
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
      const total_watched = (user.long_watched || 0) + (user.short_watched || 0) + (user.images_watched || 0);
      return {
        ...user,
        total_watched,
        tickets_padded_2_digits: padDigits(user.tickets, 2)
      };
    },

    async incrementWatched(userId, category) {
      const user = await this.ensureUser(userId);
      if (category === 'long') user.long_watched = (user.long_watched || 0) + 1;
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

    async getMaterialStock() {
      await this.loadState();
      let long = 0, short = 0, images = 0;
      for (const m of memoryStore.materials) {
        if (m.category === 'long') long++;
        else if (m.category === 'short') short++;
        else if (m.category === 'images') images++;
      }
      return { long, short, images, total: memoryStore.materials.length };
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

    async updateLastSentMaterial(userId, category, materialId) {
      const user = await this.ensureUser(userId);
      if (category === 'long') user.last_long_id = materialId;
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

    async getSystemStats() {
      await this.loadState();
      const stock = await this.getMaterialStock();
      const userKeys = Object.keys(memoryStore.users);
      let totalTickets = 0;
      for (const k of userKeys) totalTickets += (memoryStore.users[k].tickets || 0);

      return {
        stock,
        totalUsers: userKeys.length,
        totalTicketsInCirculation: totalTickets,
        totalDeliveries: memoryStore.deliveries.length,
        totalReferrals: Object.keys(memoryStore.referrals).length,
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

// Random Material Delivery Execution
async function deliverMaterial(storage, targetChatId, userId, category, username, firstName) {
  // CRITICAL: Ensure destination is strictly the user's private DM (userId), NEVER a group or channel!
  const chatId = (typeof targetChatId === 'string' && targetChatId.startsWith('-')) || (typeof targetChatId === 'number' && targetChatId < 0)
    ? userId
    : (targetChatId || userId);
  const cost = CONFIG.TICKET_COSTS[category];
  const user = await storage.ensureUser(userId, username, firstName);

  // 1. Balance check
  if ((user?.tickets || 0) < cost) {
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: chatId,
      text:
        `<blockquote>❌  <b>INSUFFICIENT TICKETS</b>  ❌\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Required for ${formatCategory(category)}: <b>${cost} 🎫</b>\n` +
        `Your Current Balance: <b>${user?.tickets || 0} 🎫</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `💡 <b>How to earn more tickets:</b>\n` +
        `• Claim your <b>Daily Free Ticket</b> (+1 🎫)\n` +
        `• Add members to the study group (+1 🎫 per student)\n` +
        `• Share your personal invite link!</blockquote>`,
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '🎁 Claim Daily Free Ticket', callback_data: 'claim_daily_ticket' }],
          [{ text: '🔗 Get My Referral Link', callback_data: 'get_referral_link' }]
        ]
      }
    });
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

// ============================================================================
// 6. MAIN BOT UPDATE HANDLER (@EducatePeoples767_bot)
// ============================================================================
async function handleMainBotUpdate(update, storage) {
  // 1. Group Events: Member Referral Tracking
  if (update.message?.new_chat_members && String(update.message.chat?.id) === String(CONFIG.REFERRAL_GROUP_ID)) {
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

  if (update.chat_member && String(update.chat_member.chat?.id) === String(CONFIG.REFERRAL_GROUP_ID)) {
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
    const text = (message.text || message.caption || '').trim();
    const entities = message.entities || message.caption_entities || [];

    // Rule 1: Stuck Reply Keyboard Button Pressed in Group
    // If a member clicks one of the old stuck keyboard buttons or lecture commands in a group:
    // Do NOT send any video/profile in the group—instead send a single reply with:
    // reply_markup: { remove_keyboard: true } and an inline URL button to open private chat.
    const isStuckButton =
      /^(?:🎬\s*)?long\s*lectures/i.test(text) ||
      /^(?:⚡\s*)?short\s*classes/i.test(text) ||
      /^(?:🖼️\s*)?image\s*diagrams?/i.test(text) ||
      /^(?:🟢\s*)?student\s*profile/i.test(text) ||
      /^(?:🎁\s*)?daily\s*free\s*ticket/i.test(text) ||
      /^\/(?:long|short|images|profile|daily|referral)\b/i.test(text);

    if (isStuckButton) {
      try {
        await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
          chat_id: message.chat.id,
          reply_to_message_id: message.message_id,
          text:
            `👋 Hi! Tap the button below to open my private chat for lectures, videos & your student profile:\n\n` +
            `👉 <a href="https://t.me/EducatePeoples767_bot?start=group"><b>🎓 Open Educate Bot (Private Chat)</b></a>`,
          parse_mode: 'HTML',
          reply_markup: {
            remove_keyboard: true,
            inline_keyboard: [
              [{ text: '🎓 Open Educate Bot (Private Chat)', url: 'https://t.me/EducatePeoples767_bot?start=group' }]
            ]
          }
        });
      } catch (err) {
        console.error('Error replying to stuck button in group:', err.message);
      }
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
      try {
        await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
          chat_id: message.chat.id,
          reply_to_message_id: message.message_id,
          text: '👋 Hi! Tap the button below to open my private chat for lectures, videos & your student profile:',
          reply_markup: {
            inline_keyboard: [
              [{ text: '🎓 Open Educate Bot (Private Chat)', url: 'https://t.me/EducatePeoples767_bot?start=group' }]
            ]
          }
        });
      } catch (err) {
        console.error('Group mention reply notice:', err.message);
      }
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

  // Rule 3: Callback Queries clicked from groups must NEVER send messages/keyboards to the group.
  // Everything must be routed strictly to the user's private DM (userId)!
  const targetChatId = userId;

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

      const shareText =
        `🔗 <b>YOUR PERSONAL REFERRAL LINK:</b>\n\n` +
        `<code>${referralLink || 'Unavailable'}</code>\n\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🎟️ <b>1 MEMBER ADD = 1 TICKET [ +1 🎫 ]</b>\n\n` +
        `<b>Ways to earn tickets:</b>\n` +
        `1. <b>Direct Add:</b> Add friends directly into the study group.\n` +
        `2. <b>Invite Link:</b> Share your link above; when a student joins, you instantly receive +1 🎫!\n\n` +
        `⚡ <i>Every member you add is permanently tracked to your account.</i>`;

      const inline_keyboard = referralLink
        ? [
            [{ text: '↗️ Open Study Group', url: referralLink }],
            [{ text: '📲 Share With Friends', url: `https://t.me/share/url?url=${encodeURIComponent(referralLink)}&text=${encodeURIComponent('Join our study group to access free lectures and diagrams!')}` }]
          ]
        : undefined;

      await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
        chat_id: targetChatId,
        text: shareText,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: inline_keyboard ? { inline_keyboard } : undefined
      });
      return;
    }
  }

  // Handle Text Commands & Keyboard Buttons (Strictly in Private DM)
  const text = (message?.text || '').trim();

  if (text.startsWith('/start')) {
    const user = await storage.ensureUser(userId, from.username || '', from.first_name || '');
    await ensureUserReferralLink(storage, user);

    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text:
        `🎓 <b>Welcome to the Study Lecture Portal, ${escapeHtml(from.first_name)}!</b>\n\n` +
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
    await tgCall(CONFIG.MAIN_BOT_TOKEN, 'sendMessage', {
      chat_id: targetChatId,
      text:
        `🔗 <b>YOUR PERSONAL REFERRAL LINK:</b>\n\n` +
        `<code>${referralLink || 'Unavailable'}</code>\n\n` +
        `🎟️ <b>1 MEMBER ADD = 1 TICKET [ +1 🎫 ]</b>`,
      parse_mode: 'HTML',
      reply_markup: MAIN_KEYBOARD
    });
    return;
  }
}

// ============================================================================
// 7. UPLOADER BOT UPDATE HANDLER (@UploadVideo82o8_bot)
// ============================================================================
async function handleUploaderBotUpdate(update, storage) {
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
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      text:
        `👋 <b>Welcome, ${adminName}!</b>\n\n` +
        `⚡ <b>Auto-Categorization is ACTIVE on Cloudflare Worker!</b>\n` +
        `Simply send or forward any media files (individual or bulk):\n\n` +
        `• <b>Video &lt;= 60s:</b> Auto-saved to ⚡ <b>Short Classes [2 🎫]</b>\n` +
        `• <b>Video &gt; 60s:</b> Auto-saved to 🎬 <b>Long Lectures [3 🎫]</b>\n` +
        `• <b>Photos & Images:</b> Auto-saved to 🖼️ <b>Image Diagrams [1 🎫]</b>\n\n` +
        `Media is copied to the Storage Channel without needing manual category buttons.\n\n` +
        `📊 Type /stats at any time to view current inventory.`,
      parse_mode: 'HTML'
    });
    return;
  }

  if (text.startsWith('/stats')) {
    const stats = await storage.getSystemStats();
    const stock = stats.stock;
    await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'sendMessage', {
      chat_id: message.chat.id,
      text:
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
        `📦 Engine: <b>${stats.storageEngine}</b>\n` +
        `━━━━━━━━━━━━━━━━━━━━`,
      parse_mode: 'HTML'
    });
    return;
  }

  // Media Detection & Auto-Categorization
  let category = '';
  let categoryName = '';
  let mediaType = 'unknown';
  let durationText = '';

  if (message.video) {
    mediaType = 'video';
    const duration = message.video.duration || 0;
    if (duration <= 60) {
      category = 'short';
      categoryName = '⚡ Short Classes [2 🎫]';
      durationText = `${duration}s`;
    } else {
      category = 'long';
      categoryName = '🎬 Long Lectures [3 🎫]';
      durationText = `${Math.floor(duration / 60)}m ${duration % 60}s`;
    }
  } else if (message.video_note) {
    mediaType = 'video_note';
    category = 'short';
    categoryName = '⚡ Short Classes [2 🎫]';
    durationText = `${message.video_note.duration || 0}s (Video Note)`;
  } else if (message.animation) {
    mediaType = 'animation';
    category = 'short';
    categoryName = '⚡ Short Classes [2 🎫]';
    durationText = `${message.animation.duration || 0}s (GIF/Animation)`;
  } else if (message.photo) {
    mediaType = 'photo';
    category = 'images';
    categoryName = '🖼️ Image Diagrams [1 🎫]';
    durationText = 'High-Res Photo';
  } else if (message.document) {
    mediaType = 'document';
    const mime = (message.document.mime_type || '').toLowerCase();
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

  if (!category) return; // Non-media message

  try {
    // 1. Copy message directly to Storage Channel (strips forward headers)
    const copied = await tgCall(CONFIG.UPLOADER_BOT_TOKEN, 'copyMessage', {
      chat_id: CONFIG.STORAGE_CHANNEL_ID,
      from_chat_id: message.chat.id,
      message_id: message.message_id
    });

    // 2. Persist to storage
    await storage.addMaterial(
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
        `✅ <b>Media Auto-Categorized & Stored!</b>\n\n` +
        `📂 <b>Category:</b> ${categoryName}\n` +
        `🆔 <b>Storage Message ID:</b> <code>#${copied.message_id}</code>\n` +
        `⏱️ <b>Media Info:</b> <code>${durationText}</code>\n\n` +
        `📊 <b>Stock in this Category:</b> <b>${stock[category]}</b> files\n` +
        `📁 <b>Total Materials in System:</b> <b>${stock.total}</b> files`,
      parse_mode: 'HTML'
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
// 8. CLOUDFLARE WORKER ROUTER & HTTP API
// ============================================================================
export default {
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
  <p style="color: #94a3b8;">High-availability serverless backend hosted on Cloudflare Workers.</p>
  
  <div class="card">
    <h3 style="margin-top:0;">📦 Inventory Stock</h3>
    <div class="grid">
      <div class="stat-box"><div>🎬 Long Lectures</div><div class="stat-num">${stats.stock.long}</div></div>
      <div class="stat-box"><div>⚡ Short Classes</div><div class="stat-num">${stats.stock.short}</div></div>
      <div class="stat-box"><div>🖼️ Image Diagrams</div><div class="stat-num">${stats.stock.images}</div></div>
      <div class="stat-box"><div>📦 Total Materials</div><div class="stat-num">${stats.stock.total}</div></div>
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
    <p>📊 <b>Live API:</b> <code>/api/stats</code></p>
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
