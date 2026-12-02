import {describe, expect, test} from "../../engine/testing/harness";
import type {CommandState} from "../model/commandRegistry";
import {PREVIEW_BUTTON_TEXT, STOP_PREVIEW_BUTTON_TEXT, tweenPreviewButtonView} from "./tweenPreviewButton";
import type {TweenPreviewButtonInputs, TweenPreviewButtonView} from "./tweenPreviewButton";

const ENABLED: CommandState = {label: "Preview Tweens", enabled: true, reason: undefined, checked: false, shortcutText: "Ctrl+Alt+P", planned: false};
const DISABLED_REASON = "World stopped";
const DISABLED: CommandState = {...ENABLED, enabled: false, reason: DISABLED_REASON};
const IDLE_WITH_TWEEN: TweenPreviewButtonInputs = {mode: "edit", previewing: false, selectionHasTween: true, command: ENABLED};

function shown(view: TweenPreviewButtonView): [boolean, string, boolean, boolean] {
    return [view.hidden, view.text, view.pressed, view.disabled];
}

describe("tween preview button", () => {
    test("shows Preview while editing a selection with a tween and Stop Preview, pressed, while previewing", () => {
        expect(shown(tweenPreviewButtonView(IDLE_WITH_TWEEN))).toEqual([false, PREVIEW_BUTTON_TEXT, false, false]);
        expect(shown(tweenPreviewButtonView({...IDLE_WITH_TWEEN, previewing: true, command: {...ENABLED, label: "Stop Preview", checked: true}})))
            .toEqual([false, STOP_PREVIEW_BUTTON_TEXT, true, false]);
    });

    test("hides without a tween in the selection unless a preview runs, and always outside edit mode", () => {
        expect(tweenPreviewButtonView({...IDLE_WITH_TWEEN, selectionHasTween: false}).hidden).toBe(true);
        expect(tweenPreviewButtonView({...IDLE_WITH_TWEEN, selectionHasTween: false, previewing: true}).hidden).toBe(false);
        expect(tweenPreviewButtonView({...IDLE_WITH_TWEEN, mode: "play"}).hidden).toBe(true);
        expect(tweenPreviewButtonView({...IDLE_WITH_TWEEN, mode: "paused"}).hidden).toBe(true);
    });

    test("is disabled with the command's reason as its title when the command cannot run", () => {
        const view = tweenPreviewButtonView({...IDLE_WITH_TWEEN, command: DISABLED});
        expect(view.disabled).toBe(true);
        expect(view.title.includes(DISABLED_REASON)).toBe(true);
    });
});
