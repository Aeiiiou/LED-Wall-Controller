# WallControl

Windows desktop app that controls an HDMI-connected LED wall from a laptop. Built with Electron, React, TypeScript and Tailwind CSS.

## Run it

Needs Node.js 24.

```
npm install
npm run dev
```

Connect the LED wall and set Windows to **Extend** (Win+P) before opening the output.

Other commands: `npm test`, `npm run typecheck`, `npm run build`, and `npm start` to run the built app.

## Layout

- `src/main`: owns the app state and both windows. `state.ts` holds the rules with no Electron code in it.
- `src/preload`: one typed bridge per window. The output window can only receive its mode.
- `src/renderer`: the control panel page and the output page.
- `src/shared`: types and IPC channel names.

## Rules the output follows

- Nothing appears on the wall until **Open Output** is clicked.
- If the wall is unplugged, the output closes. It never moves to another display or reopens by itself.
- The laptop's primary display can't be used as the wall.
