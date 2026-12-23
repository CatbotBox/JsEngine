import {UiText} from "@jsengine/engine/ui";
import {worldTroubleText} from "../../model/worldTrouble";
import {EditorAppWorldTroubleNotice, EditorAppWorldTroubleText} from "./components";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {writeNoticeText} from "./noticeRowText";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";

export class EditorAppWorldTroubleNoticeSystem extends EditorAppSystem {
    private readonly _notices = this.createEntityQuery([EditorAppWorldTroubleNotice]);
    private readonly _texts = this.createEntityQuery([EditorAppWorldTroubleText, UiText]);

    onUpdate(): void {
        const trouble = this.world.resources.getOrCreate(EditorAppProject).session?.trouble;
        for (const notice of entitiesIncludingDisabled(this._notices)) showIf(this.world, notice, trouble !== undefined);
        if (trouble !== undefined) writeNoticeText(this._texts, worldTroubleText(trouble), editorAppLookOf(this.world).consoleLevels.warn);
    }
}
