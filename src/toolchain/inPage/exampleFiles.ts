export type ExampleFilesDocument = Readonly<Record<string, string>>;

export function exampleFilesDocument(files: Readonly<Record<string, Uint8Array>>): ExampleFilesDocument {
    return Object.fromEntries(Object.entries(files).map(([path, bytes]) => [path, Buffer.from(bytes).toString("base64")]));
}

export function exampleFilesOf(document: ExampleFilesDocument): Record<string, Uint8Array<ArrayBuffer>> {
    return Object.fromEntries(Object.entries(document).map(([path, text]) => [path, Uint8Array.from(atob(text), letter => letter.charCodeAt(0))]));
}
