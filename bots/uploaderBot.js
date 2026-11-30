/**
 * Bot 1: Admin Uploader Bot
 * Auto-categorizes incoming media without manual inline buttons:
 * - Videos <= 60s -> Short Classes [2 🎫]
 * - Videos > 60s  -> Long Lectures [3 🎫]
 * - Photos / Images -> Image Diagrams [1 🎫]
 * Batch-queues forwards to eliminate race conditions, immediately copies to Storage Channel,
 * and replies with instant stock confirmations.
 */

const { Telegraf } = require('telegraf');
const config = require('../config');
const db = require('../database/db');
const { escapeHtml, formatCategory } = require('../utils/helpers');

const uploaderBot = new Telegraf(config.UPLOADER_BOT_TOKEN);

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
      const copied = await ctx.telegram.copyMessage(
        config.STORAGE_CHANNEL_ID,
        ctx.chat.id,
        ctx.message.message_id
      );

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

module.exports = uploaderBot;
