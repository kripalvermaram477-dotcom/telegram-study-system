/**
 * Bot 2: Main Ticket Study Bot
 * Handles student registration, force join verification gate, persistent reply keyboard,
 * student profile, ticket economy, daily free ticket claims, referral tracking, and lecture delivery.
 */

const { Telegraf, Markup } = require('telegraf');
const config = require('../config');
const db = require('../database/db');
const { escapeHtml, formatCooldown, formatCategory, extractTelegramUsername, padDigits } = require('../utils/helpers');

const mainBot = new Telegraf(config.MAIN_BOT_TOKEN);

mainBot.catch((err, ctx) => {
  console.error(`❌ MainBot error on update [${ctx?.updateType}]:`, err.message);
});

// Bottom Persistent Reply Keyboard (Strictly 1-on-1 private chats only)
const mainReplyKeyboard = Markup.keyboard([
  ['Full Movie [ 1 🎫 ]'],
  ['Long Lectures [ 1 🎫 ]'],
  ['Short Classes [ 1 🎫 ]'],
  ['Image diagrams [ 1 🎫 ]'],
  ['Student Profile']
]).resize().persistent();

const HOURLY_BROADCAST_MESSAGES = [
  `🌙 <b>Ready for your next session?</b>\n\nFresh full-length videos and exclusive lectures are waiting inside—tap below to start watching anytime.`,
  `✨ <b>Your hourly watchlist is refreshed</b>\n\nNew 30+ minute Full Movies, Long Lectures, and Short Classes are ready—all unlocked for just <b>1 🎫</b> each.`,
  `🎬 <b>Time to unwind &amp; explore</b>\n\nStep back into your private archive for curated full-length features and top-rated classes waiting for you right now.`,
  `🕯️ <b>Exclusive picks are live</b>\n\nWhether you're in the mood for a 30+ min Full Movie or a quick session, everything is just one tap away for <b>1 🎫</b>.`,
  `🥂 <b>Fresh drops in your private library</b>\n\nDon't let your tokens sit idle—open a category below and enjoy uninterrupted private viewing anytime.`,
  `🌹 <b>Your next feature is waiting</b>\n\nFull Movies, Long Lectures, Short Classes &amp; Image Diagrams are freshly stocked. Tap below to begin watching.`
];
let broadcastIndex = 0;

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function sendZeroTokenPrompt(telegram, chatId, remainingTickets = 0) {
  const targetGroupUrl = db.getTargetGroupUrl();
  await telegram.sendMessage(
    chatId,
    `<blockquote>🎫 <b>YOUR TOKENS HAVE RUN OUT!</b> 🎫\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `🎟️ Current Balance: <b>${remainingTickets} 🎫</b>\n\n` +
    `🎫 Your tokens have run out! Add just <b>1 new member</b> to our official group to unlock more free tokens instantly.\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👇 <i>Tap the button below to open the group and add 1 member, or claim your daily bonus:</i></blockquote>`,
    {
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...Markup.inlineKeyboard([
        [Markup.button.url('➕ Open Group & Add 1 Member', targetGroupUrl)],
        [Markup.button.callback('🎁 Claim Daily Free Ticket', 'claim_daily_ticket')],
        [Markup.button.callback('🔗 Get My Referral Link', 'get_referral_link')]
      ])
    }
  );
}

async function runHourlyBroadcast() {
  const idx = broadcastIndex % HOURLY_BROADCAST_MESSAGES.length;
  broadcastIndex = (idx + 1) % HOURLY_BROADCAST_MESSAGES.length;
  const text = HOURLY_BROADCAST_MESSAGES[idx];
  const userIds = db.getActiveUserIds();
  const extra = {
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    ...Markup.inlineKeyboard([
      [
        Markup.button.callback('🎥 Full Movie [1 🎫]', 'watch_full_movie'),
        Markup.button.callback('🎬 Long Lectures [1 🎫]', 'watch_long')
      ],
      [
        Markup.button.callback('⚡ Short Classes [1 🎫]', 'watch_short'),
        Markup.button.callback('🖼️ Diagrams [1 🎫]', 'watch_images')
      ],
      [Markup.button.url('🎓 Open Bot Menu', 'https://t.me/EducatePeoples767_bot?start=reminder')]
    ])
  };

  let sent = 0, blocked = 0, failed = 0;
  for (const uid of userIds) {
    try {
      await mainBot.telegram.sendMessage(uid, text, extra);
      sent++;
    } catch (err) {
      const code = err.response?.error_code;
      const desc = (err.message || '').toLowerCase();
      if (code === 429 || err.response?.parameters?.retry_after) {
        const waitSec = Math.min(Number(err.response?.parameters?.retry_after || 3) + 1, 15);
        await sleep(waitSec * 1000);
        try {
          await mainBot.telegram.sendMessage(uid, text, extra);
          sent++;
        } catch (retryErr) {
          const rCode = retryErr.response?.error_code;
          const rDesc = (retryErr.message || '').toLowerCase();
          if (rCode === 403 || rDesc.includes('blocked') || rDesc.includes('deactivated')) {
            db.markUserBlocked(uid);
            blocked++;
          } else {
            failed++;
          }
        }
      } else if (code === 403 || desc.includes('blocked') || desc.includes('deactivated') || desc.includes('chat not found')) {
        db.markUserBlocked(uid);
        blocked++;
      } else {
        failed++;
      }
    }
    await sleep(40);
  }
  return { totalTargeted: userIds.length, sent, blocked, failed, messageIndex: idx + 1, totalTemplates: HOURLY_BROADCAST_MESSAGES.length };
}

function isReferralGroupChat(chat) {
  if (!chat) return false;
  if (String(chat.id) === String(config.REFERRAL_GROUP_ID)) return true;
  const targetUname = extractTelegramUsername(db.getTargetGroupUrl());
  const chatUname = (chat.username || '').toLowerCase();
  return Boolean(targetUname && chatUname && targetUname === chatUname);
}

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

function createProfileInlineKeyboard() {
  return Markup.inlineKeyboard([
    [Markup.button.callback('🎁 Daily Free Ticket [1 🎫]', 'claim_daily_ticket')],
    [Markup.button.callback('🔗 Get My Referral Link', 'get_referral_link')],
    [Markup.button.callback('🔄 Refresh Profile', 'refresh_profile')]
  ]);
}

// Track private users & Gate Check Middleware
mainBot.use(async (ctx, next) => {
  if (ctx.chat?.type !== 'private') return next();
  const userId = ctx.from?.id;
  if (!userId) return next();

  db.ensureUser(userId, ctx.from.username || '', ctx.from.first_name || '');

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

// Admin Broadcast Test & Group URL Commands
mainBot.command('testbroadcast', async (ctx) => {
  if (ctx.chat?.type !== 'private') return;
  if (!config.ADMIN_IDS.includes(Number(ctx.from?.id))) return;
  await ctx.reply('📡 <b>Running Hourly Reminder Broadcast Test...</b>', { parse_mode: 'HTML' });
  const result = await runHourlyBroadcast();
  await ctx.reply(
    `✅ <b>Broadcast Test Complete</b>\n\n` +
    `👥 <b>Targeted Active Users:</b> ${result.totalTargeted}\n` +
    `📨 <b>Delivered:</b> ${result.sent}\n` +
    `🚫 <b>Blocked/Deactivated:</b> ${result.blocked}\n` +
    `⚠️ <b>Failed:</b> ${result.failed}\n` +
    `📝 <b>Template:</b> #${result.messageIndex}/${result.totalTemplates}`,
    { parse_mode: 'HTML' }
  );
});

mainBot.command('setgroup', async (ctx) => {
  if (ctx.chat?.type !== 'private') return;
  if (!config.ADMIN_IDS.includes(Number(ctx.from?.id))) return;
  const newUrl = (ctx.message?.text || '').replace(/^\/setgroup(?:@\w+)?\s*/i, '').trim();
  if (!/^https?:\/\/t\.me\//i.test(newUrl)) {
    return ctx.reply('⚠️ Invalid group URL. Example: <code>/setgroup https://t.me/gfopiu</code>', { parse_mode: 'HTML' });
  }
  db.setSetting('target_group_url', newUrl);
  return ctx.reply(`✅ <b>Target Group URL Updated!</b>\n\n<code>${escapeHtml(newUrl)}</code>`, { parse_mode: 'HTML' });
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

// Student Profile Handler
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

// Material Delivery Handler
async function handleMaterialDelivery(ctx, category) {
  if (ctx.chat?.type !== 'private') return;
  const userId = ctx.from.id;
  const cost = config.TICKET_COSTS[category] ?? 1;
  const user = db.getUser(userId) || db.ensureUser(userId, ctx.from.username || '', ctx.from.first_name || '');

  // 1. Check ticket balance
  if ((user?.tickets || 0) < cost) {
    await sendZeroTokenPrompt(ctx.telegram, ctx.chat.id, user?.tickets || 0);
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

    if ((updated?.tickets || 0) <= 0) {
      await sendZeroTokenPrompt(ctx.telegram, ctx.chat.id, 0);
    }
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

// Inline Quick-Watch Listeners (from Hourly Reminder Broadcast)
mainBot.action('watch_full_movie', async (ctx) => { await ctx.answerCbQuery(); return handleMaterialDelivery(ctx, 'full_movie'); });
mainBot.action('watch_long', async (ctx) => { await ctx.answerCbQuery(); return handleMaterialDelivery(ctx, 'long'); });
mainBot.action('watch_short', async (ctx) => { await ctx.answerCbQuery(); return handleMaterialDelivery(ctx, 'short'); });
mainBot.action('watch_images', async (ctx) => { await ctx.answerCbQuery(); return handleMaterialDelivery(ctx, 'images'); });

// Flexible Regex Button Listeners (Strictly Private Chats)
mainBot.hears(/full\s*movies?/i, (ctx) => handleMaterialDelivery(ctx, 'full_movie'));
mainBot.hears(/long\s*lectures/i, (ctx) => handleMaterialDelivery(ctx, 'long'));
mainBot.hears(/short\s*classes/i, (ctx) => handleMaterialDelivery(ctx, 'short'));
mainBot.hears(/image\s*diagrams?/i, (ctx) => handleMaterialDelivery(ctx, 'images'));

mainBot.command('fullmovie', (ctx) => handleMaterialDelivery(ctx, 'full_movie'));
mainBot.command('movie', (ctx) => handleMaterialDelivery(ctx, 'full_movie'));
mainBot.command('long', (ctx) => handleMaterialDelivery(ctx, 'long'));
mainBot.command('short', (ctx) => handleMaterialDelivery(ctx, 'short'));
mainBot.command('images', (ctx) => handleMaterialDelivery(ctx, 'images'));

// Referral Event Listeners
mainBot.on('new_chat_members', async (ctx) => {
  if (!isReferralGroupChat(ctx.chat)) return;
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

mainBot.on('chat_member', async (ctx) => {
  if (!isReferralGroupChat(ctx.chat)) return;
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

mainBot.runHourlyBroadcast = runHourlyBroadcast;

module.exports = mainBot;
