# WallControl

Windows desktop app that controls an HDMI-connected LED wall from a laptop. Built with Electron, React, TypeScript and Tailwind CSS.

## Run it

Needs Node.js 24 and the .NET 10 SDK (`winget install Microsoft.DotNet.SDK.10`), which builds the part that controls PowerPoint and other apps' windows. PowerPoint decks need the PowerPoint desktop app.

```
npm install
npm run dev
```

Connect the LED wall and set Windows to **Extend** (Win+P) before showing anything.

Other commands: `npm test`, `npm run typecheck`, `npm run build`, and `npm start` to run the built app.

## Use it

1. Use the tabs at the bottom to add open apps, files (videos, images, PDFs, PowerPoint decks) or websites. They join the **queue**, which is saved between launches.
2. Click a queued item to prepare it in **PREVIEW**, which only you see. Its fit, volume, loop, page and zoom are remembered.
3. Click **Show** to put PREVIEW on the wall, or **Show Next** for the item tagged NEXT. Either one replaces whatever was live, and the following item is loaded into PREVIEW if that is empty.
4. **Black Screen** and **Hide** keep the content loaded, and **Restore** brings it back. Hide uncovers the Windows desktop. **Stop** unloads the content.

### PowerPoint

Add a `.pptx`, `.ppsx` or `.ppt` file like any other. WallControl opens a copy in PowerPoint, out of sight, and puts only the slides on the wall. The slide buttons, your notes and a picture of the next slide stay on the laptop.

- Animations and transitions play as in PowerPoint. Slides that advance by themselves wait until they are live.
- The show stops on the last slide instead of ending on a black screen.
- Changes you make to the file appear the next time you prepare it.
- Macros don't run, and password-protected files can't be opened.
- Sound in slides plays through the laptop's default sound output, also while the deck is in PREVIEW.

### Canva

1. In your browser, open the design and choose **Present**, then **Presenter view**. Canva opens a second window.
2. Move the windows so that part of the audience window always shows. Browsers stop drawing a window that others completely cover, and WallControl warns you if that happens. WallControl itself may cover it.
3. In **Open apps**, add the audience window. Both windows can have the same name, so check PREVIEW before you click Show.
4. Control the slides from Canva's presenter window.

Tabs and the address bar are cropped off. This works for any page in Chrome or Edge.

### Other apps

**Open apps** shows a picture of each open window, refreshed every few seconds. Point at one to see it live, and click it to add it to the queue. Then choose how to show it:

- **Mirroring** puts a live copy on the wall while the app stays on the laptop. It freezes if the app is minimized. Browsers and similar apps also freeze while another window completely covers them.
- **Moving** puts the app itself on the wall, maximized. It goes back to where it was on Hide, Stop, or when something else is shown, and also if WallControl closes or crashes.

Apps running as administrator can only be mirrored.

The queue stores where files are, not copies. If one is moved or deleted, it is marked as missing. Apps are remembered by program and window title, and must be open again to be shown.

Video plays if Chromium supports the format. MP4 with H.264 is the safest choice.

## Layout

- `src/main`: owns the app state and both windows.
  - `state.ts` holds the rules, with no Electron code in it. `validate.ts` checks everything that arrives over IPC.
  - `output.ts` and `sites.ts` make the output window and website views match the state.
  - `queue.ts` loads queued items, and `queue-db.ts` saves them with Node's built-in SQLite, in `wallcontrol.db` in the app's data folder.
  - `media.ts` serves the app's pages and the files you pick over a private `wallcontrol://` scheme.
  - `thumbnails.ts` takes the pictures for **Open apps**, only while that tab is open. They are never saved.
  - `window-helper.ts` runs the C# helper. `window-mover.ts` moves windows, and `slides.ts` opens and closes PowerPoint decks, to match the state.
- `native/WallControl.Helper`: the C# program that lists, moves and returns other apps' windows, and runs PowerPoint shows (`SlideShows.cs`).
- `src/preload`: one typed bridge per window.
- `src/renderer`: `control` and `output` are the two pages. `content` draws items the same way in both.
- `src/shared`: types and IPC channel names.

## Rules the output follows

- Nothing reaches the wall until **Show** or **Show Next** is clicked, except a black screen when you ask for one.
- One item is live at a time. Preparing another never changes it.
- If the wall is unplugged, the output hides. It never moves to another display or comes back by itself.
- The laptop's primary display can't be used as the wall.
- Websites run in a separate session with no access to the app, and can't download files or use the camera, microphone or location.
