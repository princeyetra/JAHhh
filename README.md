# JAH

JAH turns course material into exam-style practice. It accepts PDFs, DOCX, PPTX, TXT, Markdown, and pasted notes, creates a mixed question set, marks answers with feedback and model answers, and supports follow-up practice. Files are parsed in memory; the app does not retain uploaded files.

## Getting started

1. Install packages with `npm install`.
2. Copy `.env.example` to `.env.local` and set `AI_API_KEY` to your Inception Labs API key. `AI_BASE_URL` and `AI_MODEL` default to the values in the example file.
3. Start the development server with `npm run dev` and open [http://localhost:3000](http://localhost:3000).

The study endpoint accepts supported files up to 20 MB. PDF pages with fewer than 80 selectable text characters and embedded images are rendered temporarily at 250 DPI, preprocessed in memory, and read with local Tesseract OCR. Low-quality OCR results fall back from page segmentation mode 6 to mode 11. Pages detected as diagrams skip text OCR. With `VISION_MODE=on` (default), unreadable and diagram pages can be sent to the configured AI provider, up to `VISION_MAX_PAGES` (default 6) per upload; each vision request counts against the daily AI call cap. Set `VISION_MODE=off` to disable vision, or `OCR_MODE=vision` to use vision directly. Adjust `OCR_MIN_WORD_RATIO`, `OCR_MIN_CONFIDENCE`, and `OCR_MAX_UNUSUAL_SYMBOL_RATIO` to tune local OCR quality checks. OCR output is cached by the rendered page image's SHA-256 hash; page images are not stored. If pages remain unreadable, JAH lists them and offers a vision retry when enabled and within limits. When vision is enabled, selected page images are sent to the configured provider for transcription and diagram descriptions. OCR may miss handwriting, complex equations, or poor scans. Extracted content is capped at 65,000 characters before it is sent to the configured OpenAI-compatible chat completions endpoint. Study progress, streaks, and best scores are saved in the current browser; uploaded documents stay there. Practice can be generated from notes or from a past-question paper, and sets can contain up to 15 questions.

JAH includes an installable PWA shell. After visiting the site online once, the app shell and static assets can open offline. AI generation, marking, and challenge links still need a connection; document uploads and API responses are never cached by the service worker.

## AI usage limits

Defaults allow 15 study-set builds and 30 marked rounds per browser, up to 60 AI-backed requests per IP, and 2,000 estimated AI calls globally per UTC day. Configure these with `JAH_DAILY_BUILDS_PER_BROWSER`, `JAH_DAILY_GRADES_PER_BROWSER`, `JAH_DAILY_AI_REQUESTS_PER_IP`, and `JAH_DAILY_AI_CALLS_GLOBAL`.

For limits shared across Render restarts and instances, configure an Upstash Redis REST database and set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in the Render service environment. The application hashes client IDs and IP addresses before using them as Redis keys; it does not store documents or raw IP addresses there. Without Redis, limits use per-process memory and reset when the server restarts. Set `JAH_REQUIRE_SHARED_LIMITS=true` on Render after configuring Redis to reject AI requests if the shared limiter is unavailable.

Challenge links are also stored in the app's local `.data` directory. Render's free instance has ephemeral local storage, so links may not survive a service restart; durable cross-restart challenge links need shared storage.

## Production build

Run `npm run build` to create the optimized production build, then `npm start` to serve it.

Run `npm run test:pdf-ocr` to exercise scanned-page reading against the included `Networking1_Image_Test.pdf` regression fixture.
