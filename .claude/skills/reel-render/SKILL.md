---
name: reel-render
description: Use when rendering a reel to MP4, or when a render fails, hangs, looks wrong, or shows black or missing squares.
---

# Rendering

`npm run render` starts the local server, renders, prints the MP4's path (in `<workspace>/out/`) and stops. The picker's Render button does the same through the running picker. Output: 1080x1920, 30 fps, H.264, with the opening's and dives' own sound (AAC; silent with `"sound": false` in the config). Instagram's own music is added in the app. Chrome draws on the graphics card and clips decode on four threads (`src/server/speed.ts`): about twice as fast as the processor. Their full-size copies carry the sound: copies made before the reel had sound are silent and are made again, named `hq-...-a`.

Check a render with `ffprobe -v error -show_entries stream=width,height,r_frame_rate:format=duration -of compact <file>`.

## When it goes wrong

| Symptom | Cause and fix |
|---|---|
| `Could not load reel data ... Is the picker server running?` | Studio or a render was started without the server. Use `npm run studio` / `npm run render`, which start it. |
| `Port 5170 is in use` | A picker is already running. Use its Render button, close it, or set `REEL_PORT`. |
| A square is plain colour where footage was expected | The event has no picked or matched footage, or its media was hidden or deleted (the picker lists warnings at the top). Run `npm run ingest` if files were added. |
| `status code of 404` for `/media/...` | Proxies are missing: a workspace was moved or `proxies/` deleted. Delete `media.json` and run ingest again. |
| The opening looks soft | The full-size copy could not be made (ffmpeg error on the original). Check the original plays; the reel falls back to the 720 px copy. |
| `Only ... GB free on C:\`, or mid-render: a `delayRender()` timeout fetching `localhost:3001/proxy`, `ENOSPC`, `ERR_INSUFFICIENT_RESOURCES`, `Compositor error: No such file or directory`, `Compositor exited with signal SIGKILL` | The drive with the system's temporary folder is full. Free space there. Renders that crashed or were stopped can leave `remotion-*` and `puppeteer_dev_chrome_profile-*` folders in the temporary folder; when no render is running they can all be deleted. |
| `No frame found at position ... (original source = .../backdrop/...)` | The background video was decoded by Remotion's frame extractor, which now and then fails on it. Renders show the background from pictures made before the render (`backdrops/<name>.frames/`); if that folder is missing, render from the picker or `npm run render`, which make it first. Later "Request closed" and "No such file or directory" lines are the render shutting down after the first error. |
| A render that looks wrong only since it moved to the graphics card, or a graphics card that fails after the first frames | `"gpu": false` in the config draws on the processor (a GPU that fails at once is already retried there). |
| Out of memory or crashes on big years | Lower Remotion's concurrency: set `concurrency: 2` in `renderMedia` in `src/server/render.ts`. |

Before posting, watch the whole render once (see `reel-privacy`).
