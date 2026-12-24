import type {HeldControls} from "../project/heldControls";
import type {ChoiceOptions} from "./editorPrompts";
import {listedNames} from "./listedNames";

export const CONTROLS_QUESTION_TITLE = "Load changed inspector controls?";
export const LOAD_CONTROLS_ANSWER = "Load Controls";
export const KEEP_CONTROLS_OFF_ANSWER = "No";
export const CHANGED_FILES_HEADING = "Changed files:";
export const CONTROLS_HAVE_YOUR_RIGHTS = "These controls run in your editor with your rights on this computer, so load them only if you trust the changes.";
export const MAX_LISTED_CHANGES = 10;

export function changedControlsQuestion({changes}: HeldControls): ChoiceOptions<true> {
    const names = [...new Set(changes.map(({who}) => who))];
    const listed = changes.slice(0, MAX_LISTED_CHANGES).map(({who, path}) => `${who}: ${path}`), more = changes.length - listed.length;
    return {
        title: CONTROLS_QUESTION_TITLE,
        message: `${listedNames(names)} changed files of this project's own inspector controls. ${CONTROLS_HAVE_YOUR_RIGHTS}`,
        list: {heading: CHANGED_FILES_HEADING, lines: more === 0 ? listed : [...listed, `${more} more`]},
        choices: [{label: LOAD_CONTROLS_ANSWER, value: true}],
        dismissText: KEEP_CONTROLS_OFF_ANSWER,
    };
}
