import {Component} from "../../core";
import {MenuCue} from "./menuCues";

export abstract class MenuButtonComponent extends Component {
    public abstract action: string;
    public cue: MenuCue = MenuCue.Confirm;
}
