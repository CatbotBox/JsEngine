import {Component} from "../../core";
import {NO_COLUMN_WIDTH, SINGLE_LIST_COLUMN} from "./uiListColumns";
import {NO_ROW_INDEX} from "./uiRowIndex";
import {NO_TYPED_PREFIX} from "./uiTypeAhead";

export class UiListState extends Component {
    public revealRow = NO_ROW_INDEX;
    public typedPrefix = NO_TYPED_PREFIX;
    public typedAtMs = 0;
    public pendingPress = NO_ROW_INDEX;
    public doubleClickActivates = true;
    public columns = SINGLE_LIST_COLUMN;
    public columnWidth = NO_COLUMN_WIDTH;
}
