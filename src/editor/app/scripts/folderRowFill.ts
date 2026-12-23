import {Unchanged} from "@jsengine/engine/core";
import {UiListRow, UiText} from "@jsengine/engine/ui";
import {NO_TEXT} from "./dialogTree";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppFolderList} from "./folderBrowserComponents";
import {EditorAppListRowSystem} from "./listRowSystem";

const INCLUDE_DISABLED = true;
const ROW_TEXTS = {write: {text: UiText}};
const EVERY_ROW = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class EditorAppFolderRowFillSystem extends EditorAppListRowSystem {
    private readonly _lists = this.createEntityQuery([EditorAppFolderList]);
    private readonly _texts = this.createEntityQuery([UiListRow, UiText]);

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate(): void {
        const folders = this.world.resources.tryGet(EditorAppProject)?.start?.folders;
        if (folders === undefined || !this.beginFillIfNeeded(this._texts.entityCountIncludingDisabled(), folders.version)) return;
        this._texts.stream(ROW_TEXTS, EVERY_ROW).consume(({entity, text}) => {
            const index = this.rowIndexIn(EditorAppFolderList, entity);
            const label = index === undefined ? text.text : folders.rows[index]?.label ?? NO_TEXT;
            if (text.text === label) return Unchanged;
            text.text = label;
            return undefined;
        });
    }
}
