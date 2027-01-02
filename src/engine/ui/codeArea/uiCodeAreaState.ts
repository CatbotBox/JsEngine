import {Component} from "../../core";
import type {CodeRange} from "./codeEditing";
import {CodeLayout} from "./codeLayout";
import type {CodeSearch} from "./uiCodeArea";

export const NO_CARET = -1;
export const NO_VERSION = -1;
export const NO_RANGES: readonly CodeRange[] = [];

export class UiCodeAreaState extends Component {
    public readonly layout = new CodeLayout();
    public shownVersion = NO_VERSION;
    public matches: readonly CodeRange[] = NO_RANGES;
    public matchedSearch: CodeSearch | undefined = undefined;
    public brackets: readonly CodeRange[] = NO_RANGES;
    public goalColumn = 0;
    public goalCaret = NO_CARET;
    public revealedCaret = NO_CARET;
    public firstShownLine = 0;
    public shownLines = 0;
    public shownLeft = 0;
    public shownColumns = 0;
}
