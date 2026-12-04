import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiToast} from "@jsengine/engine/ui/notice";
import type {UiToastLook} from "@jsengine/engine/ui/notice";
import type {EditorNoticeLevel} from "../../model/editorSession";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";

export const INFO_TOAST_MS = 4000;
export const WARNING_TOAST_MS = 6000;
export const ERROR_TOAST_MS = 10000;

const NOTICE_TOAST_DURATIONS_MS: Readonly<Record<EditorNoticeLevel, number>> = {
    info: INFO_TOAST_MS,
    warn: WARNING_TOAST_MS,
    error: ERROR_TOAST_MS,
};

export function noticeToastLook(look: EditorAppLook, level: EditorNoticeLevel): UiToastLook {
    return {durationMs: NOTICE_TOAST_DURATIONS_MS[level], ...look.toasts[level]};
}

export class EditorAppNoticeToastSystem extends System {
    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const look = editorAppLookOf(this.world);
        for (const notice of this.world.resources.getOrCreate(EditorAppProject).notices.drain()) UiToast.show(this.world, notice.text, noticeToastLook(look, notice.level));
    }
}
