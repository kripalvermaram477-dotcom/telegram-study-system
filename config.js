/**
 * Telegram Study & Uploader 2-Bot System Configuration
 * All credentials are hardcoded as specified, with optional process.env fallbacks.
 */

const path = require('node:path');

module.exports = {
  // 1. Bot Tokens
  MAIN_BOT_TOKEN: process.env.MAIN_BOT_TOKEN || "9086192394:AAF2c1imsOoE8mnjNodwaOb2nB4QboK_T8k",
  UPLOADER_BOT_TOKEN: process.env.UPLOADER_BOT_TOKEN || "9128031733:AAFMm_Fe2J_Rzwom62gkQS1z6NY1p0zYQzY",

  // 2. Admin & Channel Access
  ADMIN_IDS: [2025106353],
  STORAGE_CHANNEL_ID: process.env.STORAGE_CHANNEL_ID || "-1005809703056",

  // 3. Force Join Groups with permanent static invite links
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
  REFERRAL_GROUP_ID: process.env.REFERRAL_GROUP_ID || "-1003974731830",

  // 4. Database Storage Path
  DATABASE_PATH: process.env.DATABASE_PATH || path.join(__dirname, 'data', 'study_system.sqlite'),

  // 5. Economy & Ticket Rules
  TICKET_COSTS: {
    long: 3,     // 🎬 Long Lectures [3 🎫]
    short: 2,    // ⚡ Short Classes [2 🎫]
    images: 1    // 🖼️ Image Diagrams [1 🎫]
  },
  WELCOME_TICKETS: 3,         // 3 Tickets upon first registration
  DAILY_FREE_TICKETS: 1,      // +1 Ticket every 24 hours
  DAILY_COOLDOWN_MS: 24 * 60 * 60 * 1000 // 24 hours
};
