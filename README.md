# WallControl

Windows desktop app that controls an HDMI-connected LED wall from a laptop. Built with Electron, React, TypeScript and Tailwind CSS.

## Run it

Needs Node.js 24.

```
npm install
npm run dev
```

Connect the LED wall and set Windows to **Extend** (Win+P) before showing anything.

Other commands: `npm test`, `npm run typecheck`, `npm run build`, and `npm start` to run the built app.

## Use it

1. Add files (videos, images, PDFs) or websites. They join the **queue**, which is saved between launches.
2. Click a queued item to prepare it in **PREVIEW**, which only you see. Its fit, volume, loop, page and zoom are remembered.
3. Click **Show** to put PREVIEW on the wall, or **Show Next** for the item tagged NEXT. Either one replaces whatever was live, and the following item is loaded into PREVIEW if that is empty.
4. **Black Screen** and **Hide** keep the content loaded, and **Restore** brings it back. Hide uncovers the Windows desktop. **Stop** unloads the content.

The queue stores where files are, not copies. If one is moved or deleted, it is marked as missing.

Video plays if Chromium supports the format. MP4 with H.264 is the safest choice.

## Layout

- `src/main`: owns the app state and both windows.
  - `state.ts` holds the rules, with no Electron code in it. `validate.ts` checks everything that arrives over IPC.
  - `output.ts` and `sites.ts` make the output window and website views match the state.
  - `queue.ts` loads queued items, and `queue-db.ts` saves them with Node's built-in SQLite, in `wallcontrol.db` in the app's data folder.
  - `media.ts` serves the app's pages and the files you pick over a private `wallcontrol://` scheme.
- `src/preload`: one typed bridge per window.
- `src/renderer`: `control` and `output` are the two pages. `content` draws items the same way in both.
- `src/shared`: types and IPC channel names.

## Rules the output follows

- Nothing reaches the wall until **Show** or **Show Next** is clicked, except a black screen when you ask for one.
- One item is live at a time. Preparing another never changes it.
- If the wall is unplugged, the output hides. It never moves to another display or comes back by itself.
- The laptop's primary display can't be used as the wall.
- Websites run in a separate session with no access to the app, and can't download files or use the camera, microphone or location.
