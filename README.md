# EliteMed

EliteMed is a web-based educational platform for medical students. It gives students a single academic space to access their modules, past exam papers (annales d'épreuves) and validated pedagogical resources.

The project is built with **React + TypeScript + Vite** on the frontend and **Supabase** as the backend (authentication and database).

## Current Features

[![Architecture diagram](https://gitdiagram.com/diagram-badge.svg)](https://gitdiagram.com/bendjemaaiman/elitemed?utm_source=readme&utm_medium=badge)

[![Architecture diagram of bendjemaaiman/elitemed](https://gitdiagram.com/bendjemaaiman/elitemed/diagram.png)](https://gitdiagram.com/bendjemaaiman/elitemed?utm_source=readme&utm_medium=picture)

- Email / password and Google sign-in, signup with email confirmation, password reset, "stay signed in"
- Public catalogue by faculty (Médecine, Pharmacie, Médecine dentaire) and course detail pages
- Orders with manual payment (CCP, BaridiMob, cash) and receipt upload or WhatsApp/Telegram declaration
- Admin studio (TOTP required): payment review, access grants/revocations, catalogue, audit log, sharing signals
- Paid files served through a ticketed Edge Function that re-checks access and watermarks every PDF page
- Concurrent-session limit, opening rate limit and short-lived document links (see `docs/SECURITY-ALTERNATIVES.md`)

## Tech Stack

| Layer          | Technology                       |
| -------------- | -------------------------------- |
| UI             | React 19                         |
| Language       | TypeScript 5.9                   |
| Build tool     | Vite 8                           |
| Routing        | React Router 7 (installed)       |
| Backend / Auth | Supabase (`@supabase/supabase-js`) |
| Linting        | ESLint 10 + typescript-eslint    |



## Project Structure

```
elitemed/
├── public/                 # Static files, _headers and _redirects for static hosts
├── src/
│   ├── assets/             # Logo and illustrations (SVG)
│   ├── components/         # Layout, auth (admin MFA, Turnstile), admin and catalogue components
│   ├── context/, hooks/    # Auth provider and data hooks
│   ├── data/               # Editorial catalogue data, contact and payment details
│   ├── lib/                # Supabase client, API calls, validation
│   ├── pages/              # One file per route (admin pages are loaded on demand)
│   ├── styles/             # Shared styles and design tokens
│   ├── App.tsx             # Routes
│   └── main.tsx            # Application entry point
├── supabase/
│   ├── migrations/         # Database schema, policies and functions (apply in order)
│   ├── functions/          # Edge Functions: get-asset (file delivery), notify (emails)
│   └── tests/database/     # SQL test suites
├── docs/                   # SRS, design, hosting and security notes
├── archive/                # Earlier device-lock prototype, kept for reference (not built)
├── vercel.json, netlify.toml
└── .env.example
```


