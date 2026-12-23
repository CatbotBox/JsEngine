import {Component} from "../../core";
import type {TextEditing} from "../text/textEditing";

export class UiTextFieldState extends Component {
    public editing: TextEditing | undefined = undefined;
    public caretIndex = 0;
    public anchorIndex = 0;
    public scrollUnits = 0;
    public syncedText = "";
    public committedText = "";
    public preedit = "";
    public preeditCaret = 0;
    public unfocusedText = "";
}
