# Silksong companion

A small local app that shows what you are still missing in **Hollow Knight: Silksong**, and where to get it. It reads your save file, so there is nothing to tick off by hand.

![The companion with a made-up save](docs/screenshot.png)

> **Spoilers:** the app names everything in the game, including Act 3 and the Sea of Sorrow expansion, and its maps show rooms you may not have found yet.

## What it keeps track of

| Tab | What you see |
|---|---|
| What's left | Everything still missing, grouped by place, so you can clear one area at a time |
| Hunter's Journal | All 258 entries with your kill count, how many you still need, and where each enemy lives |
| Fish | All 60 Reelbugs, with the pools where you can catch several missing ones at once |
| Tools and crests | Tools, silk skills and crests, with their price, seller or hiding place |
| Wishes | Every wish and main story step, with where it starts, what it needs and, for many, the reward |
| Upgrades | Abilities, mask shards, spool fragments, Silk Hearts, needle upgrades, Memory Lockets and more |
| Fleas and travel | The 30 lost fleas, Bellways, Ventrica stations and maps |
| Collections | Relics, mementos and the Materium |

The list updates a few seconds after the game saves, for example when you rest at a bench. Click an entry to see it on the map, together with the nearest bench. Things that don't count towards the game's own completion are listed separately and say why.

## Getting started

You need Windows, the Steam version of the game with the free Sea of Sorrow update, and [Python 3.10 or newer](https://www.python.org/downloads/).

1. Download this repository (**Code > Download ZIP**) and unpack it.
2. Double-click `Start Companion.bat`.

The first start takes a little longer, because it downloads a few libraries and draws the maps and icons from your own game files. After that, the app opens at `http://127.0.0.1:8765`. Close the console window to stop it.

If the game isn't found, run this once from the folder:

```
.venv\Scripts\python make_art.py "D:\Games\Hollow Knight Silksong"
```

I have only used it on Windows. On other systems, set `SILKSONG_SAVES` to the folder that contains your numbered Steam ID folder, then run `python server.py`.

### Coming from the fish tracker?

This is the same project with more tabs. Fish have their own tab now. Download it again and start it as above; the old `maps` folder is no longer needed.

## Privacy

Your save stays on your PC. The app only reads it and never writes to the save or game folders. The local server accepts connections from your own computer only.

## Good to know

- **Several save slots:** the app opens the one you played last. Pick another one below the tabs.
- **Where enemies live** comes from the game's room files. For common enemies the map shows the rooms with the most of them, not every single one.
- **Before and after Act 3:** some enemies and places only exist in one of the two. The app shows the places that fit your save, and says so when they are gone.
- **Catch chances** are for your first cast in a pool, junk included. After every cast the game raises the odds of everything you didn't get by 40% and resets what you did get, so repeats become less likely. Chances for Lifeblood fish assume you use the Lifeblood Lure; all others assume you don't.
- **The bench on the map** is the closest one in a straight line, except at a few fishing pools, where it is the one the directions start from. A locked door or shortcut can make another one quicker. Benches in Shakra's camp and the travelling flea caravan are left out, because they disappear as the story goes on.
- **Game version:** the data comes from version 1.1.33502. A later update can change it.

## How it works

| File | Purpose |
|---|---|
| `server.py` | Serves the page, the pictures and your saves to your own browser. Standard library only. |
| `web/save.js` | Decodes a save in the browser and answers "does the player have this?" |
| `web/app.js`, `web/map.js` | The tabs and the map. Plain JavaScript, no build step. |
| `web/data.json` | Every item with its place, description and the rule that checks it in the save |
| `make_art.py` | Draws the maps and icons from the installed game, using [UnityPy](https://github.com/K0lb3/UnityPy) |
| `test.mjs` | Checks the data and the save reader: `node test.mjs` |

Found a mistake? Each line in `web/data.json` is one item, so a wrong place or description is a one-line fix. Issues and pull requests are welcome.

The pictures are not in this repository, because the artwork belongs to Team Cherry. The app draws them from your own game instead. Please don't commit your `art` folder in a fork.

## License and credits

The code is under the [MIT License](LICENSE). It does not cover anything from the game.

This is an unofficial fan project. It is not affiliated with or endorsed by Team Cherry. Hollow Knight: Silksong, its names and its artwork belong to Team Cherry.
