# 🎓 2-Bot Telegram Educational Study & Admin Uploader System

A complete, production-ready, high-performance 2-Bot Telegram system built with **Node.js** and **Telegraf**, backed by **SQLite** (`node:sqlite` WAL mode) and a private Telegram storage channel.

---

## 📌 Architecture Overview

```mermaid
flowchart TD
    subgraph Telegram Infrastructure
        SC["🔒 Private Storage Channel (-1005809703056)"]
        FJ1["👥 Force Join Group 1 (-5433637284)"]
        FJ2["👥 Force Join Group 2 (-5372169182)"]
        RG["👥 Referral Study Group (-1003974731830)"]
    end

    subgraph Bot 1: Admin Uploader
        Admin["👑 Admin (2025106353)"] -->|Send Video / Photo / Doc| UB["@UploadVideo82o8_bot"]
        UB -->|Select Category| UB
        UB -->|copyMessage| SC
        UB -->|/stats| DB[(Shared SQLite Database)]
    end

    subgraph Bot 2: Main Study Bot
        Student["🎓 Students / Users"] -->|/start & UI| MB["@EducatePeoples767_bot"]
        MB -->|Check Membership| FJ1
        MB -->|Check Membership| FJ2
        MB -->|Track Member Adds & Invites| RG
        MB -->|Read / Update Tickets & Profile| DB
        MB -->|copyMessage Delivery| SC
        SC -->|Deliver Media| Student
    end
```

---

## 🔑 Hardcoded Configuration (`config.js`)

| Key | Value | Description |
|---|---|---|
| `MAIN_BOT_TOKEN` | `9086192394:AAF2c1imsOoE8mnjNodwaOb2nB4QboK_T8k` | Main Student Study Bot (`@EducatePeoples767_bot`) |
| `UPLOADER_BOT_TOKEN` | `9128031733:AAFMm_Fe2J_Rzwom62gkQS1z6NY1p0zYQzY` | Admin Uploader Bot (`@UploadVideo82o8_bot`) |
| `ADMIN_IDS` | `[2025106353]` | Allowed Telegram Admin ID(s) |
| `STORAGE_CHANNEL_ID` | `-1005809703056` | Private channel for storing categorized media |
| `FORCE_JOIN_GROUPS` | `["-5433637284", "-5372169182"]` | Both groups required before accessing bot |
| `REFERRAL_GROUP_ID` | `-1003974731830` | Group for 1-Member-Add = 1-Ticket rewards |

---

## 🛠️ Bot Features & Workflow

### 1. Bot 1: Admin Uploader Bot (`@UploadVideo82o8_bot`)
- **Strict Access Control:** Only user ID `2025106353` can interact. All other users receive an unauthorized denial.
- **Media Ingestion:** Forward or send any Video, Document, or Photo.
- **Categorization Inline Buttons:**
  - `🎬 Long Lectures [3 🎫]`
  - `⚡ Short Classes [2 🎫]`
  - `🖼️ Image Diagrams [1 🎫]`
- **Storage Channel Transfer:** Uses `copyMessage` to strip forward tags and store cleanly into `STORAGE_CHANNEL_ID`.
- **Persistent Tracking:** Saves `message_id`, category, type, and uploader into SQLite.
- **Instant Stock Confirmation:** Displays updated counts for Long Lectures, Short Classes, Image Diagrams, and Total Stock.
- **`/stats` Command:** Comprehensive dashboard displaying inventory counts, total students, active tickets, and deliveries.

### 2. Bot 2: Main Ticket Study Bot (`@EducatePeoples767_bot`)
- **Mandatory Force Join Gate:**
  - Verified on `/start` and every button interaction via `getChatMember`.
  - If missing either group, dynamically exports invite links and locks features behind `Join Group 1`, `Join Group 2`, and `✅ Verify / Joined` buttons.
- **Ticket Economy:**
  - **3 Welcome Tickets (`3 🎫`):** Automatically awarded to new users upon first registration.
  - **Daily Free Ticket (`+1 🎫`):** Claimable once every 24 hours. Displays exact remaining cooldown (e.g. `14h 25m left`) if already claimed.
  - **1 Member Add = 1 Ticket (`+1 🎫`):**
    - Unique personal invite link generated via `createChatInviteLink`.
    - Automatically rewards `+1 Ticket` when adding a member directly (`new_chat_members`) or when a member joins via personal invite link (`chat_member`).
    - Duplicate & self-referral protection prevents multiple rewards for the same user ID.
    - Sends a private DM to the referrer notifying them of their reward.
- **Exact UI & Formatting:**
  - **Persistent 4-Row Bottom Reply Keyboard:**
    - `Long Lectures [ 3 🎫 ]`
    - `Short Classes [ 2 🎫 ]`
    - `Image diagrams [ 1 🎫 ]`
    - `Student Profile`
  - **Student Profile HTML Blockquote Format:**
    ```html
    <blockquote>🟢  <b>STUDENT PROFILE</b>  🟢
    ━━━━━━━━━━━━━━━━━━━━
    📈 <b>Student Progress</b> ............ {total_watched}
    🥀 LONG LECTURES : {long_watched}
    🍸 SHORT CLASSES : {short_watched}
    🍷 IMAGE DIAGRAMS : {images_watched}
    ━━━━━━━━━━━━━━━━━━━━
    🎫 TOTAL LECTURE TICKETS
    —————— <b>[ {tickets_padded_2_digits} ]</b> ——————
    GET YOUR LECTURE TICKET NOW.
    ADD 1 MEMBER & GET 1 TICKET......
    ENJOY YOUR EDUCATION LIFE......</blockquote>
    ```
- **Automated Content Delivery:**
  - Checks ticket balance and deducts appropriate tickets (`3`, `2`, or `1`).
  - Cycles through unviewed content first; notifies user if category stock is currently empty without deducting tickets.
  - Delivers content cleanly via `copyMessage` from the private storage channel.

---

## 🚀 Setup & Execution

### Prerequisites
- Node.js v20+ (Termux currently has Node.js v26.13.1 with built-in `node:sqlite`)
- `pnpm` package manager

### 1. Install Dependencies
```bash
cd /data/user/0/ai.antigem/files/home/projects/telegram-study-system
pnpm install
```

### 2. Start Both Bots Concurrently
```bash
pnpm start
# or: node index.js
```

### 3. Running in Background (24/7)
```bash
nohup node index.js > bot.log 2>&1 &
```
