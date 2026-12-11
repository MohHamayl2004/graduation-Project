# Removed code

| Removed | Reason and verification |
| --- | --- |
| `src/pages/InteractiveLesson/CheckpointCard.jsx` | The active player and avatar use `src/pages/InteractiveLesson/components/CheckpointCard.jsx`. Graphify, import search, a production build and video testing supported removal. |
| Duplicate fullscreen handlers in the native and YouTube hooks | The lesson player now owns the handler and event listeners shared by both players. |
| Old transitive packages from the Vite and MongoDB dependency trees | The upgraded packages replaced them. The production build and installed runtime were verified separately. |
| `nodemon` backend development dependency | The backend `dev` command now uses the supported Node runtime’s built-in file watcher. This also removed the remaining development advisory chain. |

Knip flagged several valid standalone scripts, browser fixtures and modules with nonstandard entry points. The report was used as a list of leads.
