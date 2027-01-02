import {TAB_DIRTY_MARKER} from "../../model/sceneTabs";

export interface DocumentTabs {
    readonly key: string;
    readonly paths: readonly string[];
    readonly titles: readonly string[];
    readonly active: number;
}

export interface TabbedDocuments {
    readonly paths: readonly string[];
    readonly unsavedPaths: readonly string[];
    readonly active: {readonly path: string} | undefined;
}

const PATH_SEPARATOR = "/";
const KEY_SEPARATOR = "|";
const NO_PATHS: readonly string[] = [];
const NO_ACTIVE_TAB = -1;

export const NO_DOCUMENT_TABS: DocumentTabs = {key: "", paths: NO_PATHS, titles: NO_PATHS, active: NO_ACTIVE_TAB};

export function documentTabLabel(path: string, dirty: boolean): string {
    const name = path.slice(path.lastIndexOf(PATH_SEPARATOR) + PATH_SEPARATOR.length);
    return dirty ? name + TAB_DIRTY_MARKER : name;
}

export function documentTabsOf({paths, unsavedPaths, active: shown}: TabbedDocuments): DocumentTabs {
    const titles = paths.map(path => documentTabLabel(path, unsavedPaths.includes(path))), active = shown === undefined ? NO_ACTIVE_TAB : paths.indexOf(shown.path);
    return {key: [String(active), ...titles, ...paths].join(KEY_SEPARATOR), paths, titles, active};
}
