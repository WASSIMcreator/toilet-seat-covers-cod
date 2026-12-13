# أغطية مقاعد المراحيض المعقمة والمقاومة للماء — COD Landing Page

Fast, zero-bloat, mobile-first RTL Arabic Cash-on-Delivery (COD) landing page built with **Vite + React + TypeScript + Vercel Serverless Function (`api/order.ts`)** designed for Facebook/Instagram in-app browsers on iOS & Android.

## Quick Start

1. Copy `.env.example` to `.env.local` and fill in your Telegram credentials:
   ```bash
   cp .env.example .env.local
   ```
   - `TELEGRAM_BOT_TOKEN`: Token from `@BotFather` (server-side only — never bundled into client JS)
   - `TELEGRAM_CHAT_ID`: Target chat, group, or channel ID
   - `GOOGLE_SHEET_WEBHOOK_URL` *(optional)*: Webhook URL called **before** Telegram with a 5-second timeout (failures are logged and never block Telegram)
   - `NEXT_PUBLIC_META_PIXEL_ID` *(optional)*: Numeric Meta Pixel ID; `Purchase` fires strictly after HTTP `200` from `/api/order` wrapped in `try/catch`
   - `NEXT_PUBLIC_WHATSAPP_NUMBER` *(optional)*: Renders an optional manual WhatsApp button on the Thank You screen (never auto-redirects)

2. Replace product creatives anytime in `public/images/`:
   - `public/images/hero.jpg`
   - `public/images/lifestyle.jpg`
   - `public/images/waterproof.jpg`

3. Run locally (serves both the landing page and `/api/order`):
   ```bash
   npm install
   npm run dev
   ```

4. Production build & local preview:
   ```bash
   npm run build
   npm run preview
   ```

## Deploy to Vercel

Import the `toilet-seat-covers-cod` folder into Vercel (`api/order.ts` deploys automatically as `/api/order`) and add the environment variables from `.env.example` in **Project Settings → Environment Variables**.
