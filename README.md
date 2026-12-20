# G8 — GATE PYQ practice

G8 is a mobile-first, installable static practice app for Computer Science and Mechanical Engineering. Supabase provides authentication, the question bank, private answer keys and account progress. The frontend remains plain HTML, CSS and JavaScript.

## Practice

The Practice page lists questions with filters, search, status and pagination. Select a question to solve it, use Previous and Next, or return to the overview. Submitted answers and evaluations are saved to the account. The app warns before discarding a draft.

MCQ, MSQ and numeric answers are checked against private keys on the server. Text answers first use normalized exact matching. Other text answers may be evaluated by Gemini, with a Review Required result if evaluation is unavailable or uncertain. Gemini chat opens only when requested after submission. Each question has its own conversation for the current session.

## Setup and deployment

1. In the **G8** Supabase project, run `supabase/updates/question-practice.sql` once in the SQL editor. It adds optional titles and difficulties, enables TEXT questions and creates an atomic progress-writing function. It is safe to rerun. Existing progress remains compatible.
2. Confirm that `private.question_answers` contains verified keys for the questions. The original 4,128-question extraction from 50 PDFs did not include answer keys. Missing keys produce Review Required. Keep keys in the private table.
3. In Supabase Edge Functions secrets, set `GEMINI_API_KEY` to the existing Google Gemini API key. Optionally set `GEMINI_MODEL` to a supported model ID. The default is `gemini-3.5-flash-lite`. Check Google project restrictions and quota if requests fail. Never put this key in frontend files.
4. Deploy the updated `check-answer` Edge Function to the same project, including its `.mjs` files. From the repository root, with the Supabase CLI linked to G8, run `supabase functions deploy check-answer`. Keep JWT verification enabled. The handler also checks the signed-in user and active email approval.
5. Deploy the repository root as a static site on Vercel. Confirm `supabase-config.js` points to the G8 project and contains only its publishable browser key. Allow the production origin in Supabase Auth URL Configuration for email verification redirects.

The function uses Supabase-provided server credentials. Gemini receives question context and the submitted answer when semantic evaluation is needed or the user opens the tutor. Follow-ups include recent conversation history. Gemini calls may incur usage charges.

## Question data

Question types are `MCQ`, `MSQ`, `NAT` and `TEXT`. Private answer keys use zero-based numeric option indices for MCQ, arrays of indices for MSQ, a number for NAT with optional `numeric_tolerance`, and a string or array of accepted strings for TEXT. Store a short `explanation` and `display_answer` when available. Optional `questions.title` and `questions.difficulty` appear in the overview. Without a title, the overview uses the beginning of the question.

The bundled `data/question-bank.json` contains extracted question text and source metadata. Some OCR text and classifications require review.

## Local checks

Use Node.js 24 or newer and run `node --test tests/*.test.mjs` from the repository root. Tests use simulated Supabase and Gemini responses. They cover validation, authentication, idempotency, navigation, draft protection and tutor history. Live end-to-end verification requires the deployed function, SQL update, approved account and configured Gemini key.

Serve the root over HTTPS or localhost for local frontend use. The entry point is `index.html`.

## Security

Never commit service-role keys, database credentials or Gemini keys. Answer keys stay in the private schema. The Edge Function returns a correct answer only after a saved submission. The browser uses the publishable key and existing row-level security policies.
