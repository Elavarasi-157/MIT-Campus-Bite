# MIT Campus Bite — Hackathon project handover

Snapshot: published version 8 (source commit ff12cc9), 18 December 2026.

## Run the full project locally

1. Install Node.js 24 LTS (or a compatible version with built-in node:sqlite).
2. Extract this ZIP and open the MIT-Campus-Bite folder in VS Code or a terminal.
3. Run:

   ```sh
   npm run build
   npm run dev
   ```

4. Open http://localhost:3000/ in your browser. No npm dependencies are needed.
5. Register a fictional student, then log in. In a separate browser profile or private window, use Canteen staff login with username admin and password admin. Use admin settings to ensure the canteen is open during testing or use a valid future pickup slot.
6. To test shared ordering, have two different student accounts book concurrently against the same running server; both will receive consecutive unique tokens and see the same queue. Do not start a separate local process for each user.

The local preview uses a single, shared, in-memory SQLite database. It resets when the server stops. The published version uses persistent Cloudflare D1. Hosted student accounts, live orders, credentials and other operational data are not included in this source ZIP. For deployment on a different host, configure a Worker with a D1 binding named DB and apply the SQL migration; the exported hosting metadata identifies the original Site.

## Completed in this version

- Student registration and login; six-category menu, search, availability and stock, cart, pre-booking and on-spot orders.
- Shared token allocation, queue visibility, wait estimates, in-app reminders, status tracking, history, detailed receipts, reviews.
- Personalized recommendations from completed transactions, Apriori support/confidence/lift, daily specials, combo offers.
- Staff login and dashboard, menu/stock/price management, opening hours, queue and payment status management, collection and sales.
- One shared backend with concurrent booking protection, role-based data access, and automated integration/regression tests.

## Not production-ready / limitations

- Payments are demonstration status flows only; no real payment gateway or funds transfer.
- Admin/admin is a demo credential; production authentication, staff account management and operational security need additional work.
- Initial stock, menu prices, specials and preparation time assumptions are sample data.
- Recommendations and discovered combinations require genuine completed order history.
- Order progress is updated by staff rather than automatically simulated; in-app alerts require the site to be open.
- The local demo resets on server restart; persistent hosted deployment requires D1 configuration.
- Legacy browser-only accounts/orders are not automatically migrated; this export does not contain any live student records.
- The shared JSON state is suitable for the hackathon scale, not a high-volume production service.

## Source layout

- dist/index.html, dist/styles.css, dist/app.js: website UI and student/admin logic.
- dist/assets/: food images.
- worker/api.mjs: shared backend, authentication, token allocation and order operations.
- drizzle/: database migration and migration metadata.
- scripts/: worker build and local preview.
- tests/: regression, API and multi-client integration tests.
- README.md: detailed implementation and testing notes.

Run `npm test` after building to verify the application.

## Optional: use Neon PostgreSQL instead of the local in-memory database

The normal `npm run dev` preview uses isolated in-memory SQLite and resets whenever it stops. To persist preview data in Neon:

1. Create a project and database in Neon.
2. In Neon, open **Connect** and copy the **pooled connection string** (usually a PostgreSQL URL containing `-pooler`).
3. In the project folder, create `.env` and add:

   ```env
   DATABASE_URL=postgresql://USER:PASSWORD@HOST/DBNAME?sslmode=require
   ```

   Replace the example with Neon’s exact connection string. Keep the actual `.env` private; it is ignored by Git.
4. Install and run:

   ```sh
   npm install
   npm run build
   npm run dev
   ```

   On startup, the preview creates `campus_state` and `campus_sessions` automatically from `drizzle/neon_campus_shared.sql`.
5. Open http://localhost:3000/. Data remains in Neon until it is changed or deleted there.

Neon credentials are not Cloudflare D1 credentials and do not need to be placed in the browser or `dist/`. The local Node preview reads `DATABASE_URL` only on the server. Do not commit `.env` or paste your password into source files or chat.

## Public Render deployment with Neon

This repository includes `render.yaml` for a public Node web service using Neon PostgreSQL.

1. Push this project to a GitHub repository.
2. In Render, select **New > Blueprint** and connect the repository.
3. Render creates the `mit-campus-bite` web service and asks for `DATABASE_URL`.
4. Enter the rotated Neon **pooled** connection string as a secret environment variable. Do not commit it.
5. Deploy. Render will run `npm install && npm run build`, then `npm start`.
6. Open the Render-provided `*.onrender.com` URL. `/api/health` should report `ok: true`.

If the Neon string contains `&channel_binding=require`, remove that parameter before adding it to Render. Neon should also allow connections from Render; if IP allowlists are enabled, configure them according to Render/Neon documentation or use Neon’s pooled endpoint. Keep credentials and database access restricted.
