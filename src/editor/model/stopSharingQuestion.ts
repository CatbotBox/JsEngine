import {CollabRole} from "../project/collabProtocol";
import type {SharingVisitor} from "../project/sharingApi";
import type {ChoiceOptions} from "./editorPrompts";

export const STOP_QUESTION_TITLE = "Stop sharing?";
export const STOP_ANSWER = "Stop Sharing";
export const UNSAVED_HEADING = "Not saved yet:";
export const UNSAVED_CHANGES_STAY = "Changes that somebody has not saved stay in their own window, but they can no longer save them into this project.";
export const MAX_LISTED_FILES = 10;

const NAME_SEPARATOR = ", ";
const LAST_NAME_SEPARATOR = " and ";
const SENTENCE_SEPARATOR = " ";
const GUEST_MARK = " (guest)";

function nameOf({name, role}: SharingVisitor): string {
    return role === CollabRole.Guest ? `${name}${GUEST_MARK}` : name;
}

function listedNames(names: readonly string[]): string {
    const last = names[names.length - 1];
    return names.length === 1 ? last : `${names.slice(0, -1).join(NAME_SEPARATOR)}${LAST_NAME_SEPARATOR}${last}`;
}

function unsavedLines({name, unsavedFiles}: SharingVisitor): readonly string[] {
    const listed = unsavedFiles.slice(0, MAX_LISTED_FILES).map(path => `${name}: ${path}`), more = unsavedFiles.length - listed.length;
    return more === 0 ? listed : [...listed, `${name}: ${more} more`];
}

export function stopSharingQuestion(visitors: readonly SharingVisitor[]): ChoiceOptions<true> {
    const editors = visitors.filter(({role}) => role === CollabRole.Editor), lines = editors.flatMap(unsavedLines);
    const whoIsIn = `${listedNames(visitors.map(nameOf))} ${visitors.length === 1 ? "is" : "are"} in, and their session ends at once.`;
    return {
        title: STOP_QUESTION_TITLE,
        message: [whoIsIn, ...editors.length === 0 ? [] : [UNSAVED_CHANGES_STAY]].join(SENTENCE_SEPARATOR),
        ...(lines.length === 0 ? {} : {list: {heading: UNSAVED_HEADING, lines}}),
        choices: [{label: STOP_ANSWER, value: true, primary: lines.length === 0}],
    };
}
