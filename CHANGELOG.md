## [0.4.1]

- Fixed: a file that cannot be read is refused with its path (`cannot read <path>: …`), not a `name is not defined` error.
- Fixed: a rule file whose name has spaces (or another character `FileName` allows) now reads, writes and evaluates; the `path` check refused what the listing showed.
- Evaluating a file that matches no rule is refused with `no rule matched` (the engine answers an empty `{}`, which said nothing about why).

## [0.4.0]

- Renamed: the plugin is **Decision Tables** (`hongb.decisiontables`; a plugin name reads one-word in tool names), once Zen Rules (`hongb.zenrules`). The kind is now `hongb.decisiontables.rules` and the agent tools `hongb__decisiontables__rules__*`; a thing of the old kind has to be made anew (its folders are the only state).

## [0.3.0]

- A rules thing holds folders (as many as you like, wherever they are), not one: `folders` replaces `folder`; the view shows each folder with a pick of its files; Settings lists the folders with Remove and a field to add one. A file is named by its path (`path`) in the methods and the agent tools; `setFolders` replaces `setFolder`.
- The folders are managed on the page itself: each with Remove, and a **Pick a folder…** button that opens the Windows folder dialog on the machine Pi runs on (`pick` method; Windows only; owned by a topmost form so it opens in front); Settings keeps the list and the path field.
- The file picker is Elanor's `SearchableDropdown`: the chosen file's name on its trigger, typing filters the names.
- The page no longer edits a rule's text nor makes a new file (`create` is gone): people read and evaluate there; a text is edited in the file (any editor, git) or by the agents' `write`.

## [0.1.0]

### Added

- First version.

## [0.2.0]

- Rules live on disk: one thing kind (`hongb.decisiontables.rules`) points at a folder of `*.json` JDM files; Pi stores the path alone. The view lists the folder's files in a picker at the top, shows the chosen file's tables, evaluates it, and edits/saves its text (zen-engine checked, atomic write). The folder is watched, so edits elsewhere show at once. Agent tools: `make`, `list`, `read`, `write`, `evaluate` (by file name).
- Removed the per-rule thing kind `hongb.decisiontables.rule` (0.1.0).
