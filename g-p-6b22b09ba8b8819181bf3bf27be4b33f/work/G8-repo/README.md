# G8 — GATE PYQ practice

Mobile-first installable practice app for Computer Science and Mechanical Engineering.

## Included

- Dark G8 interface, filters, question practice, and progress tracking
- Supabase email/password authentication with an approved Gmail allowlist
- Supabase schema migrations and the `check-answer` Edge Function source
- Supabase browser configuration containing only the publishable client key
- `data/question-bank.json` in the full bundle: extracted question text, options, year, discipline, source file, and page metadata

## Backend

The app reads questions and progress from the G8 Supabase project (`jomydrthwbfbqqsnogig`). The imported bank contains 4,128 questions from 50 source PDFs. Some OCR text and subject/topic classifications need review. Question answer keys were not included in the PDFs, so `private.question_answers` must be populated before answer checking can return a verified result.

The Edge Function can request a Gemini explanation when `GEMINI_API_KEY` is configured as a Supabase function secret. Do not put that key in browser code.

## Run locally

Serve this directory over HTTPS or localhost. The app is static; `index.html` is the entry point. To deploy, configure the Vercel project to use the repository root as a static site.

## Security

`supabase-config.js` contains a publishable browser key, protected by Supabase row-level security. Never add a service-role key, database password, or Gemini API key to this project.
