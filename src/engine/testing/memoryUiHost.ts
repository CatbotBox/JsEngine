import type {UiClipboardHost, UiHostMembers, UiTextInputHost, UiTextInputState} from "../ui/node/uiHost";
import type {UiPointerShape} from "../ui/input/uiPointerShape";

const WORLD_HANDLES_CLIPBOARD_KEYS = false;
const WRITTEN = true;

export interface MemoryUiHostOptions {
    readonly nativeClipboardEvents?: boolean;
}

export class MemoryUiHost implements UiHostMembers {
    public readonly writtenTexts: string[] = [];
    public readonly copyTexts: string[] = [];
    public readonly textInputStates: (UiTextInputState | null)[] = [];
    public readonly pointerShapes: UiPointerShape[] = [];
    public readonly clipboard: UiClipboardHost;
    public readonly textInput: UiTextInputHost = {
        setActive: state => {
            this.textInputStates.push(state);
        },
    };

    public constructor(options: MemoryUiHostOptions = {}) {
        this.clipboard = {
            nativeEvents: options.nativeClipboardEvents ?? WORLD_HANDLES_CLIPBOARD_KEYS,
            writeText: async text => {
                this.writtenTexts.push(text);
                return WRITTEN;
            },
            setCopyText: text => {
                this.copyTexts.push(text);
            },
        };
    }

    public pointerShape(shape: UiPointerShape): void {
        this.pointerShapes.push(shape);
    }
}
