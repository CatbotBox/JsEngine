import {UiText} from "@jsengine/engine/ui";
import {troubleIsNoticed, worldTroubleText} from "../../model/worldTrouble";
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
        const noticed = troubleIsNoticed(trouble);
        for (const notice of entitiesIncludingDisabled(this._notices)) showIf(this.world, notice, noticed);
        if (noticed) writeNoticeText(this._texts, worldTroubleText(trouble), editorAppLookOf(this.world).consoleLevels.warn);
    }
}
