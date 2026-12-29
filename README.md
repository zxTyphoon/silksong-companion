# Silksong fish tracker

A small local app that shows which of the 60 fish (Reelbugs) you still need in the Sea of Sorrow expansion for **Hollow Knight: Silksong**, and where to catch them. It reads your save file, so there is nothing to tick off by hand.

![The fish tracker with demo data](docs/screenshot.png)

> **Spoilers:** the app lists every fish, and the maps show rooms you may not have found yet.

## What it does

- Shows what you have handed in, what you are carrying, and how many fish are left until the next reward.
- Updates a few seconds after the game saves, for example when you rest at a bench.
- Lists each missing fish at the pool with the best catch chance, grouped by area.
- Marks the pool and a nearby bench on a map.
- Hides fish that need a lure you don't have yet.

## Getting started

You need Windows, the Steam version of the game with the free Sea of Sorrow update, and [Python 3.10 or newer](https://www.python.org/downloads/).

1. Download this repository (**Code > Download ZIP**) and unpack it.
2. Double-click `Start Fish Tracker.bat`.

The first start takes a little longer, because it downloads a few libraries and draws the maps from your own game files. After that, the app opens at `http://127.0.0.1:8765`. Close the console window to stop it.

If the game isn't found, run this once from the folder:

```
.venv\Scripts\python make_maps.py "D:\Games\Hollow Knight Silksong"
```

I have only used it on Windows. On other systems, set `SILKSONG_SAVES` to the folder that contains your numbered Steam ID folder, then run `python server.py`.

## Privacy

Your save stays on your PC. The app only reads it and never writes to the save or game folders. The local server accepts connections from your own computer only.

## Good to know

- **Catch chances** are each fish's share of a pool's catch table, junk included. The game may adjust the odds in other ways.
- **The bench on each map** is close in a straight line, usually in the same area. A locked door or shortcut can make another one quicker.
- **Island pools** have no map, because the water surrounds the whole island. Those cards tell you how far to go from the bench.
- **Game version:** the data comes from version 1.1.33502. A later update can change it.

## How it works

| File | Purpose |
|---|---|
| `server.py` | Serves the page and the newest save slot to your own browser. Standard library only. |
| `index.html` | Decodes the save in the browser and shows the list. Contains the fish and pool data. |
| `make_maps.py` | Draws the maps from the installed game, using [UnityPy](https://github.com/K0lb3/UnityPy). |
| `positions.json` | Coordinates of the pools, benches and area names on the map. |

The maps are not in this repository because the artwork belongs to Team Cherry. Please don't commit your `maps` folder in a fork.

## License and credits

The code is under the [MIT License](LICENSE). It does not cover anything from the game.

This is an unofficial fan project. It is not affiliated with or endorsed by Team Cherry. Hollow Knight: Silksong, its names and its artwork belong to Team Cherry.

Thanks to [game-checklists.com](https://game-checklists.com/silksong/all-fish.html), whose fish list was the starting point.
