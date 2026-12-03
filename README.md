# Analyze Any Font

Find the fonts on any website. Paste a link to see each font, where it's used, who serves it, and free fonts on Google Fonts that look alike. Keep the ones you like in a library with your own notes.

## What it does

- **Reads the whole page.** Follows linked stylesheets, `@import` chains, `<style>` blocks and preloaded font files, then groups every `@font-face` rule into families with their weights, styles and formats.
- **Shows where each font is used.** Body text, headings, interface or code, worked out from the CSS selectors that use it. Fonts the page asks for without loading a file are listed separately.
- **Knows who serves it.** Google Fonts, Adobe Fonts, Bunny Fonts, Fontshare, Fontsource, Font Awesome, Monotype, Hoefler&Co., Typotheque, site builders like Webflow, Framer and Shopify, or the site itself.
- **Lets you try it out.** Type your own preview text, change the size, move variable axes, switch OpenType features on and off, browse every glyph and see the vertical metrics drawn to scale.
- **Finds free alternatives.** Measures the letter shapes (width, x-height, weight, contrast, roundness, serifs) and compares them with about 1,600 Google Fonts families. Overlay mode draws the original under the alternative so you can see the difference.
- **Opens font files too.** Pick a font file on your device to inspect it and find free alternatives the same way.
- **Keeps a library.** Save fonts with a note, search and sort them, and export or import the whole library as a JSON file. Everything stays in your browser.

## Built for phones first

The interface starts from a phone screen and grows into a two column layout on larger screens. Font details open in a bottom sheet you can drag between heights or pull down to close, and the Back button closes it. Library cards can be swiped away, with Undo. The app can be installed to the home screen, and on Android a link shared to it from another app opens straight into an analysis.

Browser permissions are optional everywhere. If the browser blocks clipboard access, the app explains how to paste by hand. If sharing isn't available, the link is copied instead. If local storage is blocked, the app still works and says that saved fonts won't last. It tells you when you go offline.

## Font files and licenses

Analyze Any Font shows fonts for reference only. It doesn't offer font files for download.

Font files belong to their owners. Finding a font with this tool doesn't give you a license to use it. Check the license before you use a font in your own work. The app shows the license text and links that a font file includes, when it has them.

## Running it locally

You need Node.js 20.18.1 or newer.

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server |
| `npm run build` | Builds for production |
| `npm start` | Runs the production build |
| `npm test` | Runs the tests |
| `npm run lint` | Checks the code with ESLint |
| `npm run typecheck` | Checks types with TypeScript |
| `npm run build:features` | Rebuilds the Google Fonts measurements in `data/font-features.json` |
| `npm run gen:icons` | Redraws the app icons and the social preview image |
| `npm run gen:squircle` | Regenerates the rounded corner styles in `app/squircle.css` |

### Settings

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://analyze-any-font.vercel.app` | Public address of the site, used for social previews |
| `ALLOW_PRIVATE_NETWORKS` | not set | Set to `true` to analyze sites on your own network during development. Ignored in production. |

### Deploying

Any host that runs Node.js works, including Vercel, or a server running `npm run build` and `npm start`. The API routes need the Node.js runtime because they use Node's DNS and network APIs, so edge runtimes such as Cloudflare Workers won't work. No headless browser is needed, and the font database is bundled into the build.

Caches and rate limits live in memory, so each server instance keeps its own.

## How it works

The browser sends the link to `/api/analyze`, which streams progress back as it goes, so the screen can show each step. The server fetches the page and its stylesheets, parses them with css-tree and htmlparser2, and returns the font families it found.

Every outbound request checks the address it connects to, so links that point to private or local networks are refused, even after redirects or DNS changes. Requests are rate limited per visitor, responses have size and time limits, and results are kept in memory for a few minutes so repeat visits are quick.

Font previews load through `/api/font`, which only passes on real font files, checked by their file signature. `/api/inspect` reads a font's names, license, metrics, axes, features and character set with fontkit. `/api/alternatives` measures the font and ranks the closest Google Fonts families.

| Route | Method | Purpose |
| --- | --- | --- |
| `/api/analyze` | POST | Finds the fonts on a page. Streams newline delimited JSON. |
| `/api/font` | GET | Fetches a font file for previews |
| `/api/inspect` | GET, POST | Reads a font file's details. POST takes the file as the request body. |
| `/api/alternatives` | GET, POST | Ranks similar free fonts. POST takes the file as the request body. |

## Tech

Next.js 16 with the App Router, React 19 with the React Compiler, TypeScript, Tailwind CSS 4, Motion, fontkit and Vitest.
