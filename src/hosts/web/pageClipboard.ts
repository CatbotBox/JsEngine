export interface CopyingDocument {
    readonly defaultView: {readonly navigator: {readonly clipboard?: Pick<Clipboard, "writeText">}} | null;
    execCommand(command: string): boolean;
}

export type SuppliedCopy = (copy: () => boolean) => boolean;

const COPY_COMMAND = "copy";
const WRITTEN = true;
const REFUSED = false;

function writtenByEvent(page: CopyingDocument, whileSupplyingText: SuppliedCopy): boolean {
    try {
        return whileSupplyingText(() => page.execCommand(COPY_COMMAND));
    } catch {
        return REFUSED;
    }
}

export async function writeToPageClipboard(page: CopyingDocument, text: string, whileSupplyingText: SuppliedCopy): Promise<boolean> {
    const clipboard = page.defaultView?.navigator.clipboard;
    if (clipboard === undefined) return writtenByEvent(page, whileSupplyingText);
    try {
        await clipboard.writeText(text);
        return WRITTEN;
    } catch {
        return writtenByEvent(page, whileSupplyingText);
    }
}
