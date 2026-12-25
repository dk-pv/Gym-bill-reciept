# BAR N BOX receipt maker: web app (Next.js)

One page for the front desk: **fill in the receipt → live preview → save (with confirmation) → download PDF → print → share on WhatsApp.** There is one receipt design, BAR N BOX's. Its business details, layout and fonts are fixed; only the receipt's own fields are editable.

All data comes from the NestJS API in `../backend`. This app has no database access, no server-side secrets, and requires authenticated **Admin** or **Staff** login (`Email + Password` via HttpOnly JWT session cookies).

See `../backend/docs/DEPLOYMENT.md` for production Vercel proxy, Render, Neon, backup/PITR, and monitoring configuration.

## Setup

```bash
npm install
cp .env.example .env.local     # NEXT_PUBLIC_API_URL=http://127.0.0.1:4000/api/v1
npm run dev                    # http://localhost:3000 (start the API first)
```

`NEXT_PUBLIC_API_URL` is compiled into the browser bundle **at build time**. Rebuild after changing it, and never put a credential in it. The API's `CORS_ORIGINS` must contain the exact address typed in the browser (`http://localhost:3000` and `http://127.0.0.1:3000` are different origins).

For the front-desk PC: `npm run build`, then `npm run start -- -H 127.0.0.1` (reachable from that PC only).

| Script | What it does |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run start` | Serve the production build |
| `npm run lint` | ESLint |
| `npm test` | Checks the WhatsApp number rules and the receipt's printed formats (`lib/*.test.mjs`) |
| `npx tsc --noEmit` | Type check (run `npx next typegen` first on a fresh checkout) |

## Application Routes

- **`/login`** — Mandatory Email + Password sign-in (`ADMIN` redirects to `/dashboard`; `STAFF` redirects directly to `/`).
- **`/`** — Receipt Maker (mandatory registered member, plans/products/custom items, sequential membership scheduling, Personal Training section billing, server-verified save, thermal/A4 PDF download, Print, and WhatsApp sharing).
- **`/dashboard`** — Admin summary cards (`Total Receipts`, `Active Staff`, `Active Members`, `Expiring Soon`).
- **`/admin/receipts`**, **`/members`**, **`/members/[id]`**, **`/plans`**, **`/products`**, **`/admin/staff`**, **`/admin/staff/[id]`**, **`/admin/audit`**, **`/admin/settings`** — Admin management pages.

In production on Vercel, set `BACKEND_API_URL=https://<render-host>` and `NEXT_PUBLIC_API_URL=/api/v1` together to enable the same-origin `/api/v1/*` rewrite proxy so session cookies stay strictly first-party.

Note: `@capacitor/cli@9.x` requires Node.js `>=24.0.0` when running `npx cap` CLI commands locally. On Android Capacitor APKs, PDF downloads, WhatsApp PDF sharing, and printing use the local `ReceiptNative` plugin (`MediaStore`, `FileProvider`, `PrintManager`) with automatic web fallback if unavailable (such as older installed APKs or browsers).

## The receipt maker (`app/(app)/receipt-maker.tsx`)

**Left: the editor**, in collapsible sections (`<details>`: click or Enter/Space on a heading opens or closes it; values are kept while closed). Each closed heading shows a one-line summary. Member details and Receipt items start open.

| Section | Editable |
|---|---|
| Member details | Member name (required), member ID, membership type |
| Receipt items | Items from the catalogue, quantities (1–1000), remove. Names and prices come from the database. |
| Discount | A flat amount in ₹; refused if more than the subtotal |
| Payment | Method; for cash, the cash received (blank = exact). The change is shown, calculated by the server. |
| Membership validity | Membership valid thru (date picker; prints as DD/MM/YYYY) |
| Receipt information | Nothing: number, date and time are set by the server on save |
| Business details | Nothing: name, address, phone, footer, website, GST |
| Receipt design | Nothing: the one BAR N BOX template, paper, font |
| Recent receipts | Nothing: the latest saved receipts (see above) |

Each item line has a remove (×) button. The client marked a circled X on their copy of the receipt; what it means is **not yet confirmed**, so nothing on the printed receipt has been changed because of it.

If a required field is in a closed section, Save opens that section and moves to the field.

**Desktop (1024 px and wider):** the editor takes about 55% of the width and the preview about 45%. The page itself scrolls; nothing scrolls inside the preview. The preview column stays in view as you scroll the editor, and the toolbar card stays pinned at its top.

**Right: the toolbar and the live preview.** The toolbar has one row of buttons, **Reset · PDF · Print · WhatsApp**, with **Save receipt** on the right. It wraps to a second row on narrow screens. Until a receipt is saved, a short line below reminds that PDF, Print and WhatsApp work once it is. There is no paper-size choice: every receipt is the 80 mm BAR N BOX receipt. Below the toolbar, the receipt sits at its real 80 mm width on a light paper-coloured background. On tall screens (900 px or more) with room to spare, it is shown up to 1.2× larger. On narrow ones it is shown slightly smaller (0.85× or 0.95×), never wider than its column. This changes only the screen; the PDF and the printout stay 80 mm. `components/bnb-receipt.tsx` draws the receipt in HTML with the same lines, order, sizes and fonts as the server PDF (`../backend/src/receipts/receipt-pdf.ts`; change both together). Typed fields show at once. Totals come from the API's quote about 0.2 s after each change, and the preview dims until they arrive. The app never calculates money itself.

**Phones and tablets (below 1024 px):** one column at a time. The bar at the bottom switches between **Edit** and **Preview & save**, and shows the total under the button's name. In the preview, the same button becomes **Save receipt** (with the same confirmation). Download PDF, Print and WhatsApp appear once the receipt is saved.

**The receipt** follows the client's 80 mm BAR N BOX receipt: beige paper, `— BAR N BOX —`, `DATE: 05/12/2026` and `TIME: 07:56:02 AM`, dashed dividers between blocks, a solid line above TOTAL, and no thousands separators.

- Item prices in whole rupees, as on the original (`₹20000`, `2 x PERSONAL TRAINING @ ₹10000`); paise only when there are some (`₹1499.50`).
- Subtotal, discount, total, cash and change with paise, as on the original (`₹40350.00`, `-₹3000.00`).
- The receipt number is **not printed**, as on the original. It stays in the database, the PDF file name and the Google Sheet. Printing it needs the client's approval.
- A corrected receipt prints `Replaces <number of the voided receipt>`, and a voided one `*** VOID ***`. The original shows neither case.
- A long item line wraps under itself instead of ending in "..." as on the original, so nothing is cut off.
- Bold is drawn with a thin outline, because the fonts in use have no bold weight.

**Buttons**

- **Reset** asks first if anything has been entered. It never touches saved receipts. After saving it reads **New receipt**.
- **Save receipt** first fetches the latest server quote. It then shows a confirmation with the member, items, totals, payment and validity, and warns that the receipt is permanent. Nothing is saved and no number is used until **Confirm and save**.
  - If prices changed since the preview, or while confirming (the API answers 409), the dialog shows the old and the new total and asks again.
  - One `Idempotency-Key` per receipt makes double clicks and retries save it once.
- **Download PDF**, **Print** and **WhatsApp** work on the saved receipt, always the 80 mm receipt.

## Printing

- Only the receipt prints, on white paper (the beige is for the screen and PDF), at its real size.
- The page margin is zero, so the browser has no room for its own header and footer.
- **80 mm:** in the print dialog, choose the receipt printer and its 80 mm roll. If the printer cuts off the left edge, the printout can be moved right by a few mm. The app has no control for this; on the counter computer, open the browser's console (F12) on the receipt maker and run `localStorage.setItem('bnb.thermalOffsetMm', '2')` (mm; `-4` to `10`). The setting is kept in that browser.
- **Not verified on a real printer yet.** How long the printout is depends on the driver's paper setting. The *80 mm PDF* is always cut to the content.

## WhatsApp

The dialog asks for the member's number, starting with `+91`. Numbers without `+` are treated as Indian; a leading 0 is dropped. Other countries need their code. The PDF is fetched as the dialog opens, so the share can start straight from the tap (iPhone requirement).

- **Devices whose share sheet takes files** (phones, Windows): the share sheet opens with the PDF. Choose WhatsApp, then the chat.
- **Others:** the PDF is downloaded and a WhatsApp chat with that number opens (`wa.me`). **Attach the PDF by hand**, because WhatsApp links cannot carry files.
- The app never claims the PDF was sent; only WhatsApp shows that. No public receipt link is ever created.

## Supabase removal

This app was previously set up for Supabase. The following were removed; none of them contained data, schema or business logic:

- `@supabase/ssr`
- `@supabase/supabase-js`
- the `supabase` CLI
- `lib/supabase/`
- `app/api/health/supabase/`
- the `supabase/` CLI folder, which held the default `config.jsonc` only

They remain in this repository's git history (commit `ca2b5f5`). No Supabase project or cloud data was touched.
