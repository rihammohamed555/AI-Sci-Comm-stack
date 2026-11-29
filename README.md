# AI-Sci-Comm-stack

A science communication production assistant by **sci comm brand**. It has three tools that work as one connected workflow or on their own:

1. **Research & Script Preparation** (`#/research`): add sources, choose a focus, set audience and format, and write the initial script.
2. **Fact-Checking & Script Refinement** (`#/factcheck`): check claims, record evidence, accept or reject corrections, and compare the original and refined scripts.
3. **Editing Companion** (`#/editing`): use a script and/or video to build a scene-by-scene editing plan and record visual resources with their licence details.

AI features are **not connected yet**. Their interfaces, data structures and request formats are ready, and they show empty states until connected. The site never generates findings, citations, verification results or editing advice.

## Running

It is a static site with no build step and no dependencies. Open `index.html` directly, or serve the folder:

```sh
python3 -m http.server 8000
```

Deployed as-is by GitHub Pages and Vercel.

## Structure

| File | Role |
| --- | --- |
| `index.html` | Page shell, navigation, script loading order |
| `style.css` | Dark/yellow theme |
| `js/util.js` | DOM helper, URL/time helpers, in-browser `.docx`/`.txt` reading |
| `js/schema.js` | Project data model, option lists, factories, licence checks, migration |
| `js/store.js` | Projects in `localStorage`, change events, export/import |
| `js/services.js` | Placeholders for future AI calls; builds the request each tool will send |
| `js/ui.js` | Shared components (panels, source editor, script input, project bar) |
| `js/views/*.js` | One file per page: `projects`, `research`, `factcheck`, `editing` |
| `js/app.js` | Hash router |

All three tools read and write one shared project object (see `js/schema.js`). That is how sources, preferences, scripts, claims and evidence carry over between them.

### Connecting AI later

Implement the `run*` functions in `js/services.js`, for example by calling a backend that holds API keys (never put keys in this front end). Write the results into the documented fields: resources with `origin: 'ai'`, `research.output`, `factcheck.claims`, `editing.segments` and `editing.visualResources`. The interface already renders these fields.

## Current limitations

- Projects live in one browser's `localStorage` (about 5 MB). Use Export/Import to back up or move them.
- Video files are previewed locally and are never stored or uploaded. After a reload, choose the file again.
- Script upload reads `.docx`, `.txt`, `.md`, `.html`, `.srt` and `.vtt`. It does not read `.pdf`, `.doc`, `.pages` or `.odt`.
- There is no user accounts or sharing yet.
