// The plugin's texts people read: its ticks' labels, its kind's and view's titles, the page's words.

import { decisionTablesPlugin } from "./plugin.ts";

export const messages = decisionTablesPlugin.messages({
	en: {
		kindTitle: "Decision Tables",
		view: "Rules",
		tickRead: "Read",
		tickWrite: "Edit rules",
		tickEdit: "Set folders",
		folders: "Folders",
		newFolder: "New folder",
		add: "Add",
		pick: "Pick a folder…",
		emptyTitle: "No folder yet",
		emptyText: "Rules are .json files (GoRules ZEN) in a folder on this machine. Pick one to see its rules here.",
		chooseFile: "Choose a file…",
		remove: "Remove",
		noFolder: "No folder is set. Pick one.",
		file: "Rule file",
		noFiles: "The folder has no .json files.",
		listing: "Reading the folder…",
		evaluate: "Evaluate",
		input: "Input",
		output: "Output",
		result: "Result",
		nodes: "Nodes",
	},
});
