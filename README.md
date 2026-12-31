# ShiftPro

**A desktop rota planner for small teams that builds a week of shifts and flags problems before they reach the floor.**

![Weekly rota with coverage alerts](docs/images/weekly-matrix.png)

*The store and staff shown are fictional demo data.*

## Features

- **Weekly matrix and daily timeline:** drag shifts to move them, or hold Alt to duplicate.
- **Auto-generate:** builds shifts from roles, opening hours, availability and contracted hours, by filling gaps or replacing the week.
- **Coverage rules:** shows days without enough people in a required role.
- **Conflict checks:** catches overlaps, unavailable staff and shifts outside opening hours.
- **Who's available?** finds people for a time slot.
- **Export and backup:** share the rota, and save or restore the workspace as JSON.
- **Local data:** no account or server; schedules stay on the device.

## Built with

React 19, TypeScript, Zustand, dnd-kit, Tailwind CSS 4, Vite, Electron and Vitest.

| Folder | Contents |
|---|---|
| `src/engine` | Pure scheduling logic: generator, conflicts, coverage and hours |
| `src/components` | Schedule views, drawers and dialogs |
| `src/store` | Application state and persistence |
| `electron` | Desktop shell |

The scheduling engine has no UI dependencies, so its rules are tested on their own.

## Run it

Requires Node.js 22.

```bash
npm ci
npm run dev
```

```bash
npm test
npm run dist:win
```

`npm run dist:mac` builds the macOS version on a Mac.

---

Designed and directed by [Malik Dökmeci](https://github.com/ThePredator007), built with AI coding agents.
