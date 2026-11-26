# JAH

JAH turns course PDFs into exam-style practice. It generates a mixed question set, marks each student answer with AI feedback, shows a model answer, and can create a harder follow-up round. Uploaded files are parsed in memory and are not saved by the app.

## Getting started

1. Install packages with `npm install`.
2. Copy `.env.example` to `.env.local` and set `AI_API_KEY` to your Inception Labs API key. `AI_BASE_URL` and `AI_MODEL` default to the values in the example file.
3. Start the development server with `npm run dev` and open [http://localhost:3000](http://localhost:3000).

The study endpoint accepts PDFs up to 20 MB. Scanned image PDFs need OCR and are not supported. Extracted text is capped before it is sent to the configured OpenAI-compatible chat completions endpoint. Study sets are kept in the browser for the active session; refresh the page to start over.

## Production build

Run `npm run build` to create the optimized production build, then `npm start` to serve it.
