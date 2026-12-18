export type EditorAppDialogKind = "preferences" | "fileIcons" | "shortcuts" | "projectSettings" | "build" | "sceneChooser";

export class EditorAppDialogs {
    private readonly _requested = new Set<EditorAppDialogKind>();

    public request(kind: EditorAppDialogKind): void {
        this._requested.add(kind);
    }

    public take(kind: EditorAppDialogKind): boolean {
        return this._requested.delete(kind);
    }
}
