import {Component} from "../../core";
import type {PrefabAsset} from "../../scene/prefabAsset";
import {MenuButtonComponent} from "../../ui/gameMenu/menuButtonComponent";
import {MenuCue} from "../../ui/gameMenu/menuCues";

export const NameMenuAction = {
    Save: "save",
    Cancel: "cancel",
    Letter: "letter",
    Space: "space",
    Delete: "delete",
} as const;

export type NameMenuAction = typeof NameMenuAction[keyof typeof NameMenuAction];

export const NameMenuTextRole = {
    Heading: "heading",
    Note: "note",
} as const;

export type NameMenuTextRole = typeof NameMenuTextRole[keyof typeof NameMenuTextRole];

export const NO_CHARACTER = "";

export class NameMenuButton extends MenuButtonComponent {
    public action: NameMenuAction = NameMenuAction.Save;
    public override cue: MenuCue = MenuCue.None;
    public character = NO_CHARACTER;
}

export class NameMenuField extends Component {
}

export class NameMenuText extends Component {
    public role: NameMenuTextRole = NameMenuTextRole.Heading;
}

export class NameMenuLetters extends Component {
    public letterPrefab: PrefabAsset | undefined = undefined;
    public columnGap = 0;
    public space = "Space";
    public delete = "Delete";
}
