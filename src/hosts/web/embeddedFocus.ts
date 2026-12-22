const FOCUS_EVENT = "focus";

export interface FocusDocument {
    readonly activeElement: unknown;
    hasFocus(): boolean;
}

export interface FocusView {
    readonly document: FocusDocument;
    readonly parent: unknown;
    addEventListener(type: typeof FOCUS_EVENT, listener: () => void): void;
    removeEventListener(type: typeof FOCUS_EVENT, listener: () => void): void;
}

export interface FocusContainer {
    contains(element: unknown): boolean;
}

export function focusIsInEmbeddingPage(view: Pick<FocusView, "document" | "parent">): boolean {
    return view.parent !== view && !view.document.hasFocus();
}

export function focusGameWithPage(view: FocusView, container: FocusContainer, focusGame: () => void): () => void {
    const pageFocused = (): void => {
        if (!container.contains(view.document.activeElement)) focusGame();
    };
    view.addEventListener(FOCUS_EVENT, pageFocused);
    return () => view.removeEventListener(FOCUS_EVENT, pageFocused);
}
