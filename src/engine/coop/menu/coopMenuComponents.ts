import {Component} from "../../core";
import type {PrefabAsset} from "../../scene/prefabAsset";
import {MenuButtonComponent} from "../../ui/gameMenu/menuButtonComponent";
import {MenuCue} from "../../ui/gameMenu/menuCues";
import {ANY_HOSTED_MODE} from "../coopSession";

export const CoopMenuAction = {
    Join: "join",
    Host: "host",
    QuickPlay: "quickPlay",
    Back: "back",
    Cancel: "cancel",
    Ok: "ok",
} as const;

export type CoopMenuAction = typeof CoopMenuAction[keyof typeof CoopMenuAction];

export const CoopMenuView = {
    Join: "join",
    Busy: "busy",
    Notice: "notice",
} as const;

export type CoopMenuView = typeof CoopMenuView[keyof typeof CoopMenuView];

export const CoopMenuTextRole = {
    Recent: "recent",
    Problem: "problem",
    HostNote: "hostNote",
    QuickPlayNote: "quickPlayNote",
    Busy: "busy",
    NoticeHeading: "noticeHeading",
    NoticeMessage: "noticeMessage",
    Hint: "hint",
    QuickPlayHint: "quickPlayHint",
} as const;

export type CoopMenuTextRole = typeof CoopMenuTextRole[keyof typeof CoopMenuTextRole];

export type CoopMenuHintRole = typeof CoopMenuTextRole.Hint | typeof CoopMenuTextRole.QuickPlayHint;

export type CoopMenuWrittenRole = Exclude<CoopMenuTextRole, CoopMenuHintRole>;

export const NO_HOST_INPUT = "";

export class CoopMenuPlace extends Component {
    public prefab: PrefabAsset | undefined = undefined;
}

export class CoopMenuPanel extends Component {
    public view: CoopMenuView = CoopMenuView.Join;
}

export class CoopMenuText extends Component {
    public role: CoopMenuTextRole = CoopMenuTextRole.Recent;
}

export class CoopMenuAddress extends Component {
}

export class CoopMenuButton extends MenuButtonComponent {
    public action: CoopMenuAction = CoopMenuAction.Join;
    public override cue: MenuCue = MenuCue.None;
    public hostedMode = ANY_HOSTED_MODE;
    public hostInput = NO_HOST_INPUT;
}
