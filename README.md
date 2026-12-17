# G8 — GATE PYQ practice

Mobile-first installable practice app for Computer Science and Mechanical Engineering.

## Included

- Dark G8 interface, filters, question practice, and progress tracking
- Animated sign-in and account creation flow; approved Gmail addresses are verified, and accounts use an exact 6-digit numeric password
- Verified users stay signed in on their device; sign-in is needed again after signing out or switching devices
- Supabase database trigger enforces the three approved email accounts at account creation
- Supabase schema migrations and the `check-answer` Edge Function source
- Supabase browser configuration containing only the publishable client key
- `data/question-bank.json` in the full bundle: extracted question text, options, year, discipline, source file, and page metadata

## Backend

The app reads questions and progress from the G8 Supabase project (`jomydrthwbfbqqsnogig`). The imported bank contains 4,128 questions from 50 source PDFs. Some OCR text and subject/topic classifications need review. Question answer keys were not included in the PDFs, so `private.question_answers` must be populated before answer checking can return a verified result.

For email verification links to return to the app, allow the production app URL in Supabase Authentication → URL Configuration. The app sends the active page's origin as the signup redirect URL. Supabase Auth handles 6-digit account passwords; the app requires exactly six numeric digits at signup and sign-in.

The Edge Function can request a Gemini explanation when `GEMINI_API_KEY` is configured as a Supabase function secret. Do not put that key in browser code.

## Run locally

Serve this directory over HTTPS or localhost. The app is static; `index.html` is the entry point. To deploy, configure the Vercel project to use the repository root as a static site.

## Security

`supabase-config.js` contains a publishable browser key, protected by Supabase row-level security. Never add a service-role key, database credentials, or Gemini API key to this project.
