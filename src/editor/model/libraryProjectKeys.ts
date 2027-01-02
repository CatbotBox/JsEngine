const LIBRARY_KEY_START = "library/";

export function libraryProjectKey(projectId: string): string {
    return LIBRARY_KEY_START + projectId;
}

export function isLibraryProjectKey(projectKey: string): boolean {
    return projectKey.startsWith(LIBRARY_KEY_START);
}
