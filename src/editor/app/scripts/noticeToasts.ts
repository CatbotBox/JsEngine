import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiToast} from "@jsengine/engine/ui/notice";
import type {UiToastLook} from "@jsengine/engine/ui/notice";
import type {EditorNoticeLevel} from "../../model/editorSession";
import {EditorAppProject} from "./editorAppProject";

export const INFO_TOAST_MS = 4000;
export const WARNING_TOAST_MS = 6000;
export const ERROR_TOAST_MS = 10000;

export const NOTICE_TOAST_LOOKS: Readonly<Record<EditorNoticeLevel, UiToastLook>> = {
    info: {durationMs: INFO_TOAST_MS},
    warn: {durationMs: WARNING_TOAST_MS, foreground: TextColor.BRIGHT_YELLOW, borderColor: TextColor.YELLOW},
    error: {durationMs: ERROR_TOAST_MS, foreground: TextColor.BRIGHT_RED, borderColor: TextColor.RED},
};

export class EditorAppNoticeToastSystem extends System {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        for (const notice of this.world.resources.getOrCreate(EditorAppProject).notices.drain()) UiToast.show(this.world, notice.text, NOTICE_TOAST_LOOKS[notice.level]);
    }
}
