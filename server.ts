// The rules kind on the server: the folders' paths (a value per thing, that the base stores), the listing of
// their `*.json` files (followed live: each folder is watched, so an edit elsewhere shows here), the zen-engine
// that compiles and evaluates a file on demand, and the methods the ticks give. A rule is never stored in Pi.

import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import type { Stats } from "node:fs";
import { type Dirent, type FSWatcher, watch } from "node:fs";
import { open, readdir, readFile, rename, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { arr, defineFacet, invalid } from "@earendil-works/pi-roam/v1";
import { thingServer } from "@earendil-works/pi-roam/v1/server";
import { type ZenDecision, ZenEngine, type ZenEngineResponse } from "@gorules/zen-engine";
import { type FileRow, FolderPath, RulesKind, splitPath } from "./contract.ts";
import { decisionTablesPlugin } from "./plugin.ts";

/** The folders' paths: none until set (a new thing, before its first setting). */
const Folders = decisionTablesPlugin.thingValue(RulesKind, "folders", {
	version: 1,
	schema: arr(FolderPath),
	empty: [],
});

/** The one engine per server: decisions compile per call, so an edit takes effect at once. */
const engine = new ZenEngine();

/** The smallest rule that compiles: a new file's first text (a write of an empty file's first text uses it). */
export const TEMPLATE = {
	nodes: [
		{ id: "input", type: "inputNode", name: "Input" },
		{
			id: "table",
			type: "decisionTableNode",
			name: "Table",
			content: {
				field: "result",
				hitPolicy: "first",
				inputs: [{ id: "value", field: "value", type: "number" }],
				outputs: [{ id: "result", field: "result", type: "string" }],
				rules: [{ _id: "else", result: '"ok"' }],
			},
		},
		{ id: "output", type: "outputNode", name: "Output" },
	],
	edges: [
		{ id: "e1", sourceId: "input", targetId: "table" },
		{ id: "e2", sourceId: "table", targetId: "output" },
	],
};

/** What the listing holds, as one value the page follows. */
type Listing = { rows: FileRow[]; problem: string };
/** The listing as held: as last read, and whether it was read at all (a holder that comes at once waits for that). */
type Held = Listing & { listed: boolean };

/** Parses and compiles a JDM text, or refuses it with the engine's words: what a write checks first. */
function checked(text: string): Record<string, unknown> {
	const model = parse(text);
	try {
		engine.createDecision(model);
	} catch (error) {
		throw invalid("args", `the zen-engine refuses this rule: ${(error as Error).message}`);
	}
	return model;
}

/** Parses the text as a JDM object, or says what is wrong with it (the caller's words to fix). */
function parse(text: string): Record<string, unknown> {
	let model: unknown;
	try {
		model = JSON.parse(text);
	} catch (error) {
		throw invalid("args", `not JSON: ${(error as Error).message}`);
	}
	if (typeof model !== "object" || model === null || Array.isArray(model)) {
		throw invalid("args", "a rule is a JSON object");
	}
	const record = model as Record<string, unknown>;
	if (!Array.isArray(record.nodes) || !Array.isArray(record.edges)) {
		throw invalid("args", "a rule needs `nodes` and `edges` arrays");
	}
	return record;
}

/** Lists every folder's rule files (`*.json` leaves, by folder then name); `problem` says why a folder lists none. */
async function listFolders(folders: string[]): Promise<Listing> {
	const rows: FileRow[] = [];
	const problems: string[] = [];
	for (const folder of folders) {
		let entries: Dirent[];
		try {
			entries = await readdir(folder, { withFileTypes: true });
		} catch (error) {
			problems.push(`cannot read ${folder}: ${(error as Error).message}`);
			continue;
		}
		for (const entry of entries) {
			if (!entry.isFile() || !entry.name.endsWith(".json") || entry.name.startsWith(".")) continue;
			const path = join(folder, entry.name);
			try {
				const info = await stat(path);
				rows.push({ path, folder, name: entry.name, mtime: info.mtimeMs, size: info.size });
			} catch {
				// Gone between the listing and the stat: not listed this time.
			}
		}
	}
	rows.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
	return { rows, problem: problems.join("; ") };
}

export default defineFacet((host) => {
	thingServer(host, RulesKind, {
		values: [Folders],
		// A make with folders starts the thing on them (none: empty, set later in its Settings); one that is not a
		// folder refuses the make, as `setFolders` refuses it.
		making: async (made, ctx) => {
			if (made.input.folders === undefined) return;
			for (const path of made.input.folders) {
				const info = await stat(path).catch(() => undefined);
				if (info === undefined || !info.isDirectory())
					throw invalid("args", `not a folder on this machine: ${path}`);
			}
			await Folders.start(made.thing, [...new Set(made.input.folders)], ctx);
		},
		implement: ({ thing, self }) => {
			const folders = Folders.at(self, thing);
			const listing = self.writable<Held>({ rows: [], problem: "", listed: false });
			// The paths as this object holds them now: the followed value (a setting shows at once, and `on` lists again).
			const held = () => folders.value.value;
			// The folders watched while the object lives: a change elsewhere lists again. The watchers live in a native,
			// so the object's end closes them (an open watcher would keep the process alive past its last test).
			let watchers: FSWatcher[] = [];
			const closeWatchers = () => {
				for (const watcher of watchers) watcher.close();
				watchers = [];
			};
			self.open(async () => "watching", closeWatchers);
			// A change in a folder: list again, keeping the watchers. Past the object's end a `set` refuses (`ended`):
			// expected there, swallowed; every other word is listFolders' own, already said in `problem`.
			const refreshSoft = async () => {
				if (held().length > 0) listing.set({ ...(await listFolders(held())), listed: true });
			};
			const refresh = async () => {
				const paths = held();
				closeWatchers();
				if (paths.length === 0) {
					listing.set({ rows: [], problem: "", listed: true });
					return;
				}
				listing.set({ ...(await listFolders(paths)), listed: true });
				for (const path of paths) {
					try {
						watchers.push(
							watch(path, () => {
								refreshSoft().catch(() => undefined);
							}),
						);
					} catch {
						// Unwatchable (gone, or a platform that refuses): the listing stays as read.
					}
				}
			};
			self.on(folders.value, () => {
				refresh().catch(() => undefined);
			});

			/** A file's path as the person named it: in a listed folder (so a write cannot go anywhere else). */
			const pathOf = (path: string) => {
				const { folder } = splitPath(path);
				if (!held().includes(folder))
					throw invalid("args", `${path} is not in a folder of this thing: add the folder in Settings first`);
				return path;
			};

			return {
				folders: folders.value,
				files: self.derive([listing], ([value]) => value.rows),
				problem: self.derive([listing], ([value]) => value.problem),
				listed: self.derive([listing], ([value]) => value.listed),
				setFolders: async ({ folders: paths }, ctx) => {
					const kept = [...new Set(paths)];
					for (const path of kept) {
						let info: Stats;
						try {
							info = await stat(path);
						} catch (error) {
							throw invalid("args", `not a folder on this machine: ${path} (${(error as Error).message})`);
						}
						if (!info.isDirectory()) throw invalid("args", `not a folder: ${path}`);
					}
					await folders.update(() => kept, ctx);
					await refresh();
					return null;
				},
				pick: async () => {
					if (process.platform !== "win32") throw invalid("args", "the folder dialog is Windows only");
					// The dialog opens on the desktop of the account the server runs under: the person's own machine.
					// Owned by an invisible topmost form: without an owner the dialog opens behind the page's window.
					const script =
						"Add-Type -AssemblyName System.Windows.Forms; " +
						"$d = New-Object System.Windows.Forms.FolderBrowserDialog; " +
						"$d.Description = 'Decision Tables: choose a folder of rule files'; " +
						"$f = New-Object System.Windows.Forms.Form; " +
						"$f.TopMost = $true; $f.TopLevel = $true; $f.ShowInTaskbar = $false; $f.Opacity = 0; " +
						"$f.StartPosition = 'CenterScreen'; $f.Show(); $f.Activate(); " +
						"[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; " +
						"if ($d.ShowDialog($f) -eq 'OK') { Write-Output $d.SelectedPath } else { Write-Output '' }; $f.Close()";
					const chosen = await new Promise<string>((resolve, reject) => {
						execFile(
							"powershell.exe",
							["-NoProfile", "-STA", "-Command", script],
							{ windowsHide: true, timeout: 10 * 60 * 1000, encoding: "utf8" },
							(error, stdout) => (error ? reject(error) : resolve(stdout.trim())),
						);
					}).catch((error: Error) => {
						throw invalid("args", `the folder dialog failed: ${error.message}`);
					});
					return { folder: chosen };
				},
				readText: async ({ path }) => {
					pathOf(path);
					let text: string;
					let info: Stats;
					try {
						text = await readFile(path, "utf8");
						info = await stat(path);
					} catch (error) {
						throw invalid("args", `cannot read ${path}: ${(error as Error).message}`);
					}
					return { jdm: text, mtime: info.mtimeMs };
				},
				writeText: async ({ path, jdm: text }) => {
					checked(text);
					const file = pathOf(path);
					// Atomic: the new text lands whole under a temp name, then takes the file's place.
					const temp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
					try {
						await open(temp, "w").then(async (handle) => {
							await handle.writeFile(text, "utf8");
							await handle.close();
						});
						await rename(temp, file);
					} catch (error) {
						await unlink(temp).catch(() => undefined);
						throw invalid("args", `cannot write ${path}: ${(error as Error).message}`);
					}
					return null;
				},
				evaluate: async ({ path, input: inputJson }) => {
					const file = pathOf(path);
					let model: Record<string, unknown>;
					try {
						model = parse(await readFile(file, "utf8"));
					} catch (error) {
						throw invalid("args", `cannot read ${path}: ${(error as Error).message}`);
					}
					let decision: ZenDecision;
					try {
						decision = engine.createDecision(model);
					} catch (error) {
						throw invalid("args", `the rule does not compile: ${(error as Error).message}`);
					}
					// The words name the fix: a person types the input by hand, and a `=` for a `:` is the common slip.
					const fix = '`input` is a JSON object\'s text, e.g. {"amount": 300}: colons, not `=`';
					let input: unknown;
					try {
						input = JSON.parse(inputJson);
					} catch (error) {
						throw invalid("args", `not JSON, ${fix} (${(error as Error).message})`);
					}
					if (typeof input !== "object" || input === null || Array.isArray(input)) {
						throw invalid("args", fix);
					}
					let answer: ZenEngineResponse;
					try {
						answer = await decision.evaluate(input, { trace: true });
					} catch (error) {
						throw invalid("args", `the rule fails on this input: ${(error as Error).message}`);
					}
					// No rule firing answers an empty `{}` — the trace alone says so (every node's `traceData` is null).
					if (!Object.values(answer.trace ?? {}).some((node) => node.traceData !== null)) {
						throw invalid("args", "no rule matched: the tables fire no rule on this input");
					}
					return { result: JSON.stringify(answer.result) };
				},
			};
		},
	});
});
