// The rules kind (`hongb.decisiontables.rules`): folders of GoRules ZEN decisions (JDM JSON files) on this machine's
// disk, wherever they are. Pi stores the folders' paths alone, never a rule: the files are the rules, editable by
// hand, by git and by the agents, while the server lists, reads, checks and evaluates them with the zen-engine and
// people pick one to view. Data only: every facet imports it.
import {
	arr,
	bool,
	editor,
	type IdOf,
	method,
	nul,
	num,
	obj,
	opt,
	participant,
	type Static,
	str,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { decisionTablesPlugin } from "./plugin.ts";

/** The largest rule, in UTF-16 code units: a JDM file is far smaller, and this stops a runaway write. */
export const RULE_MAX = 2 * 1024 * 1024;

/** A rule's JDM decision model, as JSON text. */
export const RuleJson = str({ max: RULE_MAX });

/** A rule file's name in its folder: a `.json` leaf, no path (one level is listed; subfolders are not rules). */
export const FileName = str({ min: 7, max: 255, pattern: '^[^\\\\/:*?"<>|]+\\.json$' });

/** A folder's path on the machine the server runs on. */
export const FolderPath = str({ min: 1, max: 1024 });

/** A rule file's full path: a folder's path, the separator, a `.json` leaf (its characters as `FileName` allows). */
export const FilePath = str({ min: 1, max: 2048, pattern: '.*[\\\\/][^\\\\/:*?"<>|]+\\.json$' });

/** Splits a file's path into its folder and name (the separator is the platform's). */
export function splitPath(path: string): { folder: string; name: string } {
	const at = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
	return { folder: path.slice(0, at), name: path.slice(at + 1) };
}

/** One file in the listing: its path and name, when it last changed (ms since the epoch) and its size in bytes. */
export const FileRow = obj({ path: FilePath, folder: FolderPath, name: FileName, mtime: num(), size: num() });
export type FileRow = Static<typeof FileRow>;

/** The rules' one view (`hongb.decisiontables.rules`). */
export const RulesView = decisionTablesPlugin.view("rules");

/** A rules folder: its path, the files in it now, and the methods on them. */
export const RulesKind = decisionTablesPlugin.thing("rules", {
	version: 1,
	make: { atLeast: editor },
	// The listing of every folder as last read, by path; `problem` says why a folder lists nothing ("" when
	// nothing is wrong). Empty until a folder is set.
	state: { folders: arr(FolderPath), files: arr(FileRow), problem: str(), listed: bool() },
	methods: {
		/**
		 * Sets the folders: refused, changing nothing, when one is not a folder on this machine. Each is listed
		 * live from then on.
		 */
		setFolders: method(obj({ folders: arr(FolderPath) }), nul()),
		/**
		 * Asks the person at the server's machine for a folder with the system's own dialog (Windows only; on another
		 * system refused). Answers the folder's path, or "" when the person cancelled.
		 */
		pick: method(obj({}), obj({ folder: str() })),
		/** A file's JDM text whole, and when it last changed. */
		readText: method(obj({ path: FilePath }), obj({ jdm: RuleJson, mtime: num() })),
		/**
		 * Writes a file's whole new JDM text (atomically: a temp file, then a rename). Refused, writing nothing, when
		 * the text is not a JSON object with `nodes` and `edges` arrays or the zen-engine refuses to compile it.
		 */
		writeText: method(obj({ path: FilePath, jdm: str({ min: 2, max: RULE_MAX }) }), nul()),
		/** Evaluates a file's rule against `input` (a JSON object's text) and answers the decision's result. */
		evaluate: method(obj({ path: FilePath, input: str() }), obj({ result: str() })),
	},
	/** A make may point the thing at folders already (checked as `setFolders` checks them); none: unset. */
	input: obj({ folders: opt(arr(FolderPath)) }),
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: ["readText", "evaluate"],
			atLeast: viewer,
		},
		write: {
			label: messages.message("tickWrite"),
			gives: ["read", "writeText"],
			atLeast: participant,
		},
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: ["read", "setFolders", "pick"],
			atLeast: editor,
		},
	},
});

/** A rules thing's id, as the tools take it. */
export type RulesId = IdOf<typeof RulesKind>;
export const RulesId = str<RulesId>();
