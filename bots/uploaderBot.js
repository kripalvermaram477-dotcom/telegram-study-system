/**
 * Bot 1: Admin Uploader Bot
 * Auto-categorizes incoming media with manual 1-tap category override:
 * - Videos >= 30m -> Full Movie [1 🎫]
 * - Videos > 60s & < 30m -> Long Lectures [1 🎫]
 * - Videos <= 60s -> Short Classes [1 🎫]
 * - Photos / Images -> Image Diagrams [1 🎫]
 */

const { Telegraf, Markup } = require('telegraf');
const config = require('../config');
const db = require('../database/db');
const { VALID_CATEGORIES, escapeHtml, formatCategory, formatCategoryBadge } = require('../utils/helpers');

const uploaderBot = new Telegraf(config.UPLOADER_BOT_TOKEN);

function buildUploaderCategoryKeyboard(materialId, activeCategory) {
  const btn = (cat, label) => Markup.button.callback(
    `${activeCategory === cat ? '✅ ' : ''}${label}`,
    `setcat:${materialId}:${cat}`
  );
  return Markup.inlineKeyboard([
    [btn('full_movie', '🎥 Full Movie'), btn('long', '🎬 Long Lectures')],
    [btn('short', '⚡ Short Classes'), btn('images', '🖼️ Image Diagrams')]
  ]);
}

function buildUploadModeKeyboard(activeMode) {
  const btn = (mode, label) => Markup.button.callback(
    `${activeMode === mode ? '✅ ' : ''}${label}`,
    `uploadmode:${mode}`
  );
  return Markup.inlineKeyboard([
    [btn('auto', '🤖 Auto-Detect (Default)')],
    [btn('full_movie', '🎥 Full Movie'), btn('long', '🎬 Long Lectures')],
    [btn('short', '⚡ Short Classes'), btn('images', '🖼️ Image Diagrams')]
  ]);
}

uploaderBot.catch((err, ctx) => {
  console.error(`❌ UploaderBot error on update [${ctx?.updateType}]:`, err.message);
});

// Access Control Middleware: Only ADMIN_IDS allowed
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
  const activeMode = db.getSetting('upload_mode', 'auto') || 'auto';
  await ctx.reply(
    `👋 <b>Welcome, ${adminName}!</b>\n\n` +
    `⚡ <b>Auto-Categorization &amp; Manual Category Mode ACTIVE!</b>\n` +
    `Simply send or forward any media files (individual or bulk):\n\n` +
    `• <b>Video &gt;= 30 min:</b> Auto-saved to 🎥 <b>Full Movie [1 🎫]</b>\n` +
    `• <b>Video &gt; 60s &amp; &lt; 30 min:</b> Auto-saved to 🎬 <b>Long Lectures [1 🎫]</b>\n` +
    `• <b>Video &lt;= 60s:</b> Auto-saved to ⚡ <b>Short Classes [1 🎫]</b>\n` +
    `• <b>Photos &amp; Images:</b> Auto-saved to 🖼️ <b>Image Diagrams [1 🎫]</b>\n\n` +
    `Every upload also includes <b>1-tap category buttons</b> so you can move any file into <b>Full Movie</b> anytime.\n\n` +
    `📊 Type /stats for inventory or /mode to switch upload category mode.`,
    { parse_mode: 'HTML', ...buildUploadModeKeyboard(activeMode) }
  );
});

uploaderBot.command('mode', async (ctx) => {
  const arg = (ctx.message?.text || '').replace(/^\/mode(?:@\w+)?/i, '').trim().toLowerCase();
  if (arg && ['auto', ...VALID_CATEGORIES].includes(arg)) {
    db.setSetting('upload_mode', arg);
    return ctx.reply(
      `✅ Upload mode updated to: <b>${arg === 'auto' ? '🤖 Auto-Detect' : formatCategoryBadge(arg)}</b>`,
      { parse_mode: 'HTML', ...buildUploadModeKeyboard(arg) }
    );
  }
  const activeMode = db.getSetting('upload_mode', 'auto') || 'auto';
  return ctx.reply(
    `🎛️ <b>UPLOAD CATEGORY MODE</b>\n\nCurrent Mode: <b>${activeMode === 'auto' ? '🤖 Auto-Detect' : formatCategoryBadge(activeMode)}</b>`,
    { parse_mode: 'HTML', ...buildUploadModeKeyboard(activeMode) }
  );
});

uploaderBot.command('setgroup', async (ctx) => {
  const newUrl = (ctx.message?.text || '').replace(/^\/setgroup(?:@\w+)?\s*/i, '').trim();
  if (!/^https?:\/\/t\.me\//i.test(newUrl)) {
    return ctx.reply('⚠️ Invalid group URL. Example: <code>/setgroup https://t.me/gfopiu</code>', { parse_mode: 'HTML' });
  }
  db.setSetting('target_group_url', newUrl);
  return ctx.reply(`✅ <b>Target Group URL Updated!</b>\n\n<code>${escapeHtml(newUrl)}</code>`, { parse_mode: 'HTML' });
});

uploaderBot.command('stats', async (ctx) => {
  const stats = db.getSystemStats();
  const stock = stats.stock;

  await ctx.reply(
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
    `👤 Registered Students: <b>${stats.totalUsers}</b>\n` +
    `🎫 Active Tickets in Circulation: <b>${stats.totalTicketsInCirculation}</b>\n` +
    `🎓 Total Deliveries Completed: <b>${stats.totalDeliveries}</b>\n` +
    `🤝 Successful Referrals: <b>${stats.totalReferrals}</b>\n` +
    `🔗 Group Button URL: <code>${escapeHtml(db.getTargetGroupUrl())}</code>\n` +
    `━━━━━━━━━━━━━━━━━━━━`,
    { parse_mode: 'HTML' }
  );
});

uploaderBot.action(/^uploadmode:(.+)$/, async (ctx) => {
  const newMode = ctx.match[1];
  if (!['auto', ...VALID_CATEGORIES].includes(newMode)) return ctx.answerCbQuery('Invalid mode');
  db.setSetting('upload_mode', newMode);
  await ctx.answerCbQuery(`Mode: ${newMode === 'auto' ? 'Auto-Detect' : formatCategory(newMode)}`);
  try {
    await ctx.editMessageText(
      `🎛️ <b>UPLOAD CATEGORY MODE</b>\n\nCurrent Mode: <b>${newMode === 'auto' ? '🤖 Auto-Detect' : formatCategoryBadge(newMode)}</b>`,
      { parse_mode: 'HTML', ...buildUploadModeKeyboard(newMode) }
    );
  } catch (_) {}
});

uploaderBot.action(/^setcat:(\d+):(.+)$/, async (ctx) => {
  const materialId = Number(ctx.match[1]);
  const newCategory = ctx.match[2];
  const updated = db.updateMaterialCategory(materialId, newCategory);
  if (!updated) {
    return ctx.answerCbQuery('⚠️ Material not found or invalid category.', { show_alert: true });
  }
  const stock = db.getMaterialStock();
  await ctx.answerCbQuery(`✅ Moved to ${formatCategory(newCategory)}`);
  try {
    await ctx.editMessageText(
      `✅ <b>Media Stored &amp; Categorized!</b>\n\n` +
      `📂 <b>Category:</b> ${formatCategoryBadge(newCategory)}\n` +
      `🆔 <b>Material ID:</b> <code>#${updated.id}</code> | <b>Storage Msg:</b> <code>#${updated.storage_message_id}</code>\n\n` +
      `📊 <b>Stock in this Category:</b> <b>${stock[newCategory]}</b> files\n` +
      `📁 <b>Total Materials in System:</b> <b>${stock.total}</b> files`,
      { parse_mode: 'HTML', ...buildUploaderCategoryKeyboard(updated.id, newCategory) }
    );
  } catch (_) {}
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
    const modeSetting = db.getSetting('upload_mode', 'auto');
    const forcedMode = VALID_CATEGORIES.includes(modeSetting) ? modeSetting : null;

    let category = '';
    let categoryName = '';
    let mediaType = 'unknown';
    let durationText = '';

    const msg = ctx.message;

    if (msg.video) {
      mediaType = 'video';
      const duration = msg.video.duration || 0;
      durationText = duration >= 60 ? `${Math.floor(duration / 60)}m ${duration % 60}s` : `${duration}s`;
      if (forcedMode) category = forcedMode;
      else if (duration >= config.FULL_MOVIE_MIN_SECONDS) category = 'full_movie';
      else if (duration > 60) category = 'long';
      else category = 'short';
      categoryName = formatCategoryBadge(category);
    } else if (msg.video_note) {
      mediaType = 'video_note';
      const duration = msg.video_note.duration || 0;
      category = forcedMode || 'short';
      categoryName = formatCategoryBadge(category);
      durationText = `${duration}s (Video Note)`;
    } else if (msg.animation) {
      mediaType = 'animation';
      const duration = msg.animation.duration || 0;
      category = forcedMode || 'short';
      categoryName = formatCategoryBadge(category);
      durationText = `${duration}s (GIF/Animation)`;
    } else if (msg.photo) {
      mediaType = 'photo';
      category = forcedMode || 'images';
      categoryName = formatCategoryBadge(category);
      durationText = 'High-Res Photo';
    } else if (msg.document) {
      mediaType = 'document';
      const mime = (msg.document.mime_type || '').toLowerCase();
      const fileName = (msg.document.file_name || '').toLowerCase();
      if (forcedMode) {
        category = forcedMode;
        durationText = `Document (${mime || 'file'})`;
      } else if (mime.startsWith('image/')) {
        category = 'images';
        durationText = `Image Doc (${mime})`;
      } else if (mime.startsWith('video/')) {
        const isMovieHint = /movie|full|30m|1080p|720p/i.test(fileName + ' ' + (msg.caption || ''));
        category = isMovieHint ? 'full_movie' : 'long';
        durationText = `Video Doc (${mime})`;
      } else {
        category = 'images';
        durationText = `Document (${mime || 'file'})`;
      }
      categoryName = formatCategoryBadge(category);
    }

    try {
      const copied = await ctx.telegram.copyMessage(
        config.STORAGE_CHANNEL_ID,
        ctx.chat.id,
        ctx.message.message_id
      );

      const materialId = db.addMaterial(
        category,
        config.STORAGE_CHANNEL_ID,
        copied.message_id,
        mediaType,
        ctx.message.caption || '',
        ctx.from.id
      );

      const stock = db.getMaterialStock();

      await ctx.reply(
        `✅ <b>Media Auto-Categorized &amp; Stored!</b>\n\n` +
        `📂 <b>Category:</b> ${categoryName}\n` +
        `🆔 <b>Material ID:</b> <code>#${materialId}</code> | <b>Storage Msg:</b> <code>#${copied.message_id}</code>\n` +
        `⏱️ <b>Media Info:</b> <code>${escapeHtml(durationText)}</code>\n\n` +
        `📊 <b>Stock in this Category:</b> <b>${stock[category]}</b> files\n` +
        `📁 <b>Total Materials in System:</b> <b>${stock.total}</b> files\n\n` +
        `👇 <i>Tap below to change category if needed:</i>`,
        {
          parse_mode: 'HTML',
          reply_to_message_id: ctx.message.message_id,
          ...buildUploaderCategoryKeyboard(materialId, category)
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

module.exports = uploaderBot;
