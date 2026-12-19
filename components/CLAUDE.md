# Frontend rules (components/ + app pages)

- You own `app/page.tsx`, `app/layout.tsx`, `app/globals.css` and everything in `components/`. Never edit `app/api/` or `lib/`.
- Talk to the backend only through the endpoints in `spec.md` (`fetch("/api/...")`). Import only **types** from `@/lib/types`.
- `POST /api/find` streams server-sent events. Read them with `fetch` + a stream reader (see `useAgentRun.ts`), not `EventSource` (it can't POST).
- The student never sees tool names on the main view. Tool names appear only in the "Behind the scenes" timeline.
- Interactive components start with `"use client"`. Keep pages as server components.
- Tailwind only, using the theme colours in `app/globals.css` (`ink`, `paper`, `gold`, `leaf`, `rust`, `line`, `muted`). Fonts: `font-serif` (Fraunces) for headings, `font-sans` (Inter) for text.
- Must be readable on a 375 px wide phone.
- Links from the agent are untrusted: only render `http(s)` URLs, with `rel="noopener noreferrer"`. Never use `dangerouslySetInnerHTML`.
- Show a clear state for each case: running, results, nothing matched, student not found, error.
