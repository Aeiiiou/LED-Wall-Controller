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

1. Add a file (video, image or PDF), a website, or the test pattern. It opens in **PREVIEW**, which only you see.
2. Click **Show** to put it on the wall. It replaces whatever was live.
3. **Black Screen** and **Hide** keep the content loaded, and **Restore** brings it back. Hide uncovers the Windows desktop. **Stop** unloads the content.

Video plays if Chromium supports the format. MP4 with H.264 is the safest choice.

## Layout

- `src/main`: owns the app state and both windows.
  - `state.ts` holds the rules, with no Electron code in it. `validate.ts` checks everything that arrives over IPC.
  - `output.ts` and `sites.ts` make the output window and website views match the state.
  - `media.ts` serves the app's pages and the files you pick over a private `wallcontrol://` scheme.
- `src/preload`: one typed bridge per window.
- `src/renderer`: `control` and `output` are the two pages. `content` draws items the same way in both.
- `src/shared`: types and IPC channel names.

## Rules the output follows

- Nothing reaches the wall until **Show** is clicked, except a black screen when you ask for one.
- One item is live at a time. Preparing another never changes it.
- If the wall is unplugged, the output hides. It never moves to another display or comes back by itself.
- The laptop's primary display can't be used as the wall.
- Websites run in a separate session with no access to the app, and can't download files or use the camera, microphone or location.
