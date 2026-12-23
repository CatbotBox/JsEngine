const DIRTY_MARK = " *";
const TITLE_SEPARATOR = " - ";

export function documentTitleText(projectName: string, documentName: string, dirty: boolean): string {
    const document = `${documentName}${dirty ? DIRTY_MARK : ""}`;
    return projectName.length === 0 ? document : `${projectName}${TITLE_SEPARATOR}${document}`;
}
