import type {ListEntitiesResult, ListEntityChangesResult} from "../editorProtocol";

const FAKE_LISTING = 1;

export function asCompleteList({entities, ...state}: ListEntitiesResult): ListEntityChangesResult {
    return {...state, listing: FAKE_LISTING, complete: true, changed: entities, removed: []};
}
