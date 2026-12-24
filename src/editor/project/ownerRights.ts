import {OWNER_KEY_HEADER} from "./sharingApi";

export type OwnerRights =
    | {readonly kind: "owner"; readonly ownerKey: string}
    | {readonly kind: "refused"; readonly sharingProblem: string; readonly openingProblem: string};

const OWNER_PAGE = "Open the localhost address that jsengine edit printed, in a tab of its own";

export const SHARE_FROM_OUTER_EDITOR = "This editor runs inside another editor's Play. Share the project from the outer editor.";
export const NESTED_PROJECT_NEEDED = "This editor runs inside another editor's Play and opens only the project that was named when the outer editor was started: jsengine edit --nested-project <folder>";
export const SHARE_FROM_LOCALHOST_PAGE = `This page was not opened as the owner's editor, so it cannot share the project. ${OWNER_PAGE}, and share from there.`;
export const OPEN_FROM_LOCALHOST_PAGE = `This page was not opened as the owner's editor, so it cannot reach the folders of this computer. ${OWNER_PAGE}.`;

export const NO_OWNER_RIGHTS: OwnerRights = {kind: "refused", sharingProblem: SHARE_FROM_LOCALHOST_PAGE, openingProblem: OPEN_FROM_LOCALHOST_PAGE};
export const NESTED_EDITOR_RIGHTS: OwnerRights = {kind: "refused", sharingProblem: SHARE_FROM_OUTER_EDITOR, openingProblem: NESTED_PROJECT_NEEDED};

const NO_HEADERS: Readonly<Record<string, string>> = {};

export function ownerRightsOf(ownerKeyOrNone: string | undefined): OwnerRights {
    return ownerKeyOrNone === undefined ? NO_OWNER_RIGHTS : {kind: "owner", ownerKey: ownerKeyOrNone};
}

export function ownerHeaders(rights: OwnerRights): Readonly<Record<string, string>> {
    return rights.kind === "owner" ? {[OWNER_KEY_HEADER]: rights.ownerKey} : NO_HEADERS;
}
