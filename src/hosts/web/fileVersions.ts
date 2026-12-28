export type FileVersions = Readonly<Record<string, string>>;

export interface VersionedPage {
    getElementById(id: string): {readonly textContent: string | null} | null;
}

export const FILE_VERSION_PARAMETER = "v";
export const FILE_VERSIONS_ELEMENT_ID = "file-versions";
export const OUTDATED_FILE_STATUS = 410;
export const OUTDATED_PAGE_TEXT = "The game was updated after this page was opened. Reload the page.";
export const GAME_NOT_LOADED_TEXT = "The game could not be loaded. Reload the page.";
export const NO_FILE_VERSIONS: FileVersions = {};

export function versionedUrl(url: string, versionOrNone: string | undefined): string {
    return versionOrNone === undefined ? url : `${url}?${FILE_VERSION_PARAMETER}=${versionOrNone}`;
}

export function pageFileVersions(page: VersionedPage): FileVersions {
    const listed = page.getElementById(FILE_VERSIONS_ELEMENT_ID)?.textContent;
    return typeof listed === "string" ? JSON.parse(listed) as FileVersions : NO_FILE_VERSIONS;
}
