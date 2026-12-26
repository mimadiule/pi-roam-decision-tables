# Decision Tables

Business rules as GoRules ZEN JDM decisions: `*.json` files in folders of Pi's machine, wherever they are (edited by hand, by git, or by the agents). A rules thing stores the folders' paths alone; the server lists their files live (each folder is watched), validates and evaluates them with the zen-engine, and people pick a file to view as rendered decision tables and evaluate it against an input. The page reads and evaluates only: no edit, no new file there.

Agents (`hongb__decisiontables__rules__*`): `make` (folders), `list` (every file by path), `read`, `write` (a whole JDM text, checked and atomic, in a listed folder), `evaluate`.

## Install

In Pi Roam, **Plugins → Add plugin**, or in a terminal:

```sh
pi-roam plugin install git:github.com/mimadiule/pi-roam-decision-tables
```

Then make a **Decision Tables** thing in a session (or ask the agent to `make` one) and pick a folder of `*.json` JDM files with **Pick a folder…**. Nothing is stored in Pi but the folder paths.

Requires Windows for the folder dialog (other systems: set the path in Settings); the zen-engine ships binaries for macOS, Linux and Windows.

## Develop

```sh
npm install --ignore-scripts
npm run format
npm run check
npm test
npm run test:page
```
