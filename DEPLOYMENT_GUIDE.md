# 🚀 Complete Deployment Guide: 2-Bot Telegram Study System

## 1. Why Beacon Host Dashboard Failed (The Root Cause)
When you tried deploying on **Beacon Host (`beacon.host/dashboard`)**:
1. **Static-Only Web Platform:** Beacon Host's web dashboard is built for static files (HTML, CSS, JavaScript, PDFs, images). It does not provide a Linux terminal, container console, or Node.js runtime to execute `node index.js`.
2. **CORS / Upload Size Error on `.zip`:** Uploading large zip archives containing thousands of files (or node_modules) fails through the web dashboard due to browser storage policy limits.

---

## 2. The Solution: Cloudflare Worker + Beacon Host Dashboard
We converted the entire system into a **100% Mobile-Friendly, 24/7 Serverless Architecture**:

| Component | Role | Hosting | Cost |
| :--- | :--- | :--- | :--- |
| **`worker.js`** | 24/7 Bot Backend (Main Bot + Uploader Bot Webhooks + Logic) | **Cloudflare Workers** | 100% Free Forever (100k requests/day) |
| **`index.html`** | Live Status & 1-Tap Webhook Control Dashboard | **Beacon Host** (`beacon.host`) | 100% Free Forever |
| **Storage Channel** | Media Storage (`-1005809703056`) | **Telegram** | 100% Free Forever |

---

## 3. Step-by-Step Setup (Do Everything from Your Phone Browser)

### Step 1: Deploy `worker.js` on Cloudflare Workers (3 Minutes)
1. Open [dash.cloudflare.com](https://dash.cloudflare.com) on your phone or PC (create a free account if you don't have one).
2. Tap the menu (**☰**) → **Compute (Workers & Pages)** → **Create application** → **Create Worker**.
3. Give your worker a name (e.g. `telegram-study-system`) and tap **Deploy**.
4. On the success screen, tap **Edit code** (or **Quick Edit**).
5. Delete the default sample code completely.
6. Open [`worker.js`](file:///data/user/0/ai.antigem/files/home/projects/telegram-study-system/worker.js), copy the entire code, and paste it into the Cloudflare editor.
7. Tap **Deploy** (top right).
8. Copy your Worker URL from the top bar (e.g., `https://telegram-study-system.<your-subdomain>.workers.dev`).

*(Optional but Recommended for Permanent Database)*:
- In Cloudflare Dashboard, go to **Storage & Databases** → **KV** → **Create a namespace** named `STUDY_KV`.
- Go back to your Worker → **Settings** → **Variables and Secrets** → **KV Namespace Bindings** → **Add Binding**:
  - Variable name: `STUDY_KV`
  - KV namespace: `STUDY_KV`
  - Tap **Save and Deploy**.

---

### Step 2: Open Your Beacon Host Control Dashboard
Your control dashboard is already built as a single file [`index.html`](file:///data/user/0/ai.antigem/files/home/projects/telegram-study-system/index.html).

You have two easy ways to access it:
- **Instant Live Link:** Open the pre-published live dashboard at:  
  👉 **`https://turned-helix-42.beacon.host`**
- **Or Host on Your Own Beacon Host Account:**
  1. Open [beacon.host/dashboard](https://beacon.host/dashboard).
  2. Drag and drop the single file [`index.html`](file:///data/user/0/ai.antigem/files/home/projects/telegram-study-system/index.html) (uploading a single `.html` file will never trigger CORS errors!).
  3. You will receive your own permanent live link (e.g. `https://my-study-dash.beacon.host`).

---

### Step 3: 1-Tap Activate Telegram Webhooks
1. Open your Beacon Host dashboard in your browser.
2. In the **24/7 Bot Backend URL** box, paste your Cloudflare Worker URL from Step 1 (e.g. `https://telegram-study-system.<your-subdomain>.workers.dev`) and tap **Save**.
3. Tap the green button:  
   👉 **🚀 Register Telegram Webhooks (Activate 24/7)**
4. You will see an instant success banner:  
   `"Both Telegram Webhooks registered successfully! Bots are now live 24/7."`

---

## 4. Test Everything Live on Telegram

1. **Test Main Bot (@EducatePeoples767_bot):**
   - Send `/start`
   - You will receive the Welcome 3 Tickets and the HTML Student Profile blockquote.
   - If you haven't joined TimePass & Your Ex groups, the gate will request verification with permanent invite links.
   - Tap **🎬 Long Lectures [ 3 🎫 ]**, **⚡ Short Classes [ 2 🎫 ]**, or **🖼️ Image Diagrams [ 1 🎫 ]** — it will randomly pick and deliver content without immediate back-to-back repeats.
   - Tap **🎁 Daily Free Ticket [1 🎫]** to claim your daily ticket or see cooldown timer.

2. **Test Uploader Bot (@UploadVideo82o8_bot):**
   - As Admin (`2025106353`), send any video <= 60s -> automatically stored under Short Classes.
   - Send any video > 60s -> automatically stored under Long Lectures.
   - Send photos -> automatically stored under Image Diagrams.
   - The bot replies instantly with the storage message ID and updated stock inventory.
