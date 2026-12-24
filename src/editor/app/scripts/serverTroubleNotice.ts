import {UiText} from "@jsengine/engine/ui";
import {endsWithCode, serverTroubleText} from "../../model/serverTrouble";
import {EditorAppServerTroubleNotice, EditorAppServerTroublePairing, EditorAppServerTroubleText} from "./components";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {writeNoticeText} from "./noticeRowText";
import {entitiesIncludingDisabled, showIf} from "./shownEntities";

export class EditorAppServerTroubleNoticeSystem extends EditorAppSystem {
    private readonly _notices = this.createEntityQuery([EditorAppServerTroubleNotice]);
    private readonly _pairings = this.createEntityQuery([EditorAppServerTroublePairing]);
    private readonly _texts = this.createEntityQuery([EditorAppServerTroubleText, UiText]);

    onUpdate(): void {
        const trouble = this.world.resources.getOrCreate(EditorAppProject).session?.serverTrouble;
        for (const notice of entitiesIncludingDisabled(this._notices)) showIf(this.world, notice, trouble !== undefined);
        for (const pairing of entitiesIncludingDisabled(this._pairings)) showIf(this.world, pairing, endsWithCode(trouble));
        if (trouble !== undefined) writeNoticeText(this._texts, serverTroubleText(trouble), editorAppLookOf(this.world).consoleLevels.warn);
    }
}
