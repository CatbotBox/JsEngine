import {Unchanged} from "@jsengine/engine/core";
import {UiText} from "@jsengine/engine/ui";
import {worldTroubleText} from "../../model/worldTrouble";
import {EditorAppWorldTroubleNotice, EditorAppWorldTroubleText} from "./components";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";

const TEXTS = {write: {text: UiText}};
const ALSO_HIDDEN = {includeDisabled: true};

export class EditorAppWorldTroubleNoticeSystem extends EditorAppSystem {
    private readonly _notices = this.createEntityQuery([EditorAppWorldTroubleNotice]);
    private readonly _texts = this.createEntityQuery([EditorAppWorldTroubleText, UiText]);

    onUpdate(): void {
        const trouble = this.world.resources.getOrCreate(EditorAppProject).session?.trouble;
        for (const notice of entitiesIncludingDisabled(this._notices)) showIf(this.world, notice, trouble !== undefined);
        if (trouble === undefined) return;
        const shown = worldTroubleText(trouble), foreground = editorAppLookOf(this.world).consoleLevels.warn;
        this._texts.stream(TEXTS, ALSO_HIDDEN).consume(({text}) => {
            if (text.text === shown && text.foreground === foreground) return Unchanged;
            text.text = shown;
            text.foreground = foreground;
            return undefined;
        });
    }
}
