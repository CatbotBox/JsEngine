export interface CopyingDocument {
    readonly defaultView: {readonly navigator: {readonly clipboard?: Pick<Clipboard, "writeText">}} | null;
    execCommand(command: string): boolean;
}

export type SuppliedCopy = (copy: () => void) => void;

const COPY_COMMAND = "copy";

export async function writeToPageClipboard(page: CopyingDocument, text: string, whileSupplyingText: SuppliedCopy): Promise<void> {
    const copyByEvent = (): void => whileSupplyingText(() => page.execCommand(COPY_COMMAND));
    const clipboard = page.defaultView?.navigator.clipboard;
    if (clipboard === undefined) copyByEvent();
    else await clipboard.writeText(text).catch(copyByEvent);
}
