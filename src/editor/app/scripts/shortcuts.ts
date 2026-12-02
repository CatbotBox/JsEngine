import {UiTextField} from "@jsengine/engine/ui";
import type {UiEvents} from "@jsengine/engine/ui";
import {SHORTCUT_SEPARATOR, shortcutRows, shortcutRowsMatching} from "../../model/shortcutRows";
import type {ShortcutRow} from "../../model/shortcutRows";
import {NO_TEXT, showEnabled, showText} from "./dialogTree";
import {EditorAppDialogSystem} from "./dialogSystem";
import type {EditorAppDialogKind} from "./editorAppDialogs";
import type {EditorAppProject} from "./editorAppProject";
import {spawnShortcutsModal} from "./shortcutsModal";
import type {ShortcutsModal} from "./shortcutsModal";

export const NO_MATCHING_SHORTCUTS = "No command with a shortcut matches the search";

const LINE_BREAK = "\n";
const NOT_SEARCHED = undefined;

export class EditorAppShortcutsSystem extends EditorAppDialogSystem<ShortcutsModal> {
    protected readonly kind: EditorAppDialogKind = "shortcuts";
    private _rows: readonly ShortcutRow[] = [];
    private _shownQuery: string | undefined = NOT_SEARCHED;

    protected spawn(project: EditorAppProject): ShortcutsModal {
        this._rows = shortcutRows(project.commands.registry.all());
        this._shownQuery = NOT_SEARCHED;
        return spawnShortcutsModal(this.world);
    }

    protected follow(shown: ShortcutsModal, events: UiEvents): void {
        if (events.clicked(shown.close)) {
            this.close();
            return;
        }
        const query = this.entityManager.getComponent<UiTextField>(shown.search, UiTextField)?.text ?? NO_TEXT;
        if (query === this._shownQuery) return;
        this._shownQuery = query;
        const rows = shortcutRowsMatching(this._rows, query);
        showText(this.world, shown.categories, rows.map(row => row.category).join(LINE_BREAK));
        showText(this.world, shown.labels, rows.map(row => row.label).join(LINE_BREAK));
        showText(this.world, shown.keys, rows.map(row => row.shortcuts.join(SHORTCUT_SEPARATOR)).join(LINE_BREAK));
        showText(this.world, shown.empty, NO_MATCHING_SHORTCUTS);
        showEnabled(this.world, shown.empty, rows.length === 0);
    }
}
