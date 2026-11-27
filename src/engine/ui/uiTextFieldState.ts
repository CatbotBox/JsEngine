import {Component} from "../core";
import {TextEditing} from "./text/textEditing";

export class UiTextFieldState extends Component {
    public readonly editing = new TextEditing();
    public caretColumn = 0;
    public anchorColumn = 0;
    public scrollColumns = 0;
    public syncedText = "";
    public committedText = "";
    public preedit = "";
    public preeditCaret = 0;
}
