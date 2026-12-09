import {Component} from "@jsengine/engine/core";
import {TANKS_CATEGORY} from "../../components";

export const TanksCoopAction = {
    Join: "join",
    HostCoop: "hostCoop",
    HostVersus: "hostVersus",
    Back: "back",
    Cancel: "cancel",
    Ok: "ok",
} as const;

export type TanksCoopAction = typeof TanksCoopAction[keyof typeof TanksCoopAction];

export const TanksCoopView = {
    Join: "join",
    Busy: "busy",
    Notice: "notice",
} as const;

export type TanksCoopView = typeof TanksCoopView[keyof typeof TanksCoopView];

export const TanksCoopTextRole = {
    Recent: "recent",
    Problem: "problem",
    HostNote: "hostNote",
    JoinHint: "joinHint",
    Busy: "busy",
    BusyHint: "busyHint",
    NoticeHeading: "noticeHeading",
    NoticeMessage: "noticeMessage",
    NoticeHint: "noticeHint",
} as const;

export type TanksCoopTextRole = typeof TanksCoopTextRole[keyof typeof TanksCoopTextRole];

export class TanksCoopMenu extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksCoopPanel extends Component {
    public static readonly category = TANKS_CATEGORY;

    public view: TanksCoopView = TanksCoopView.Join;
}

export class TanksCoopButton extends Component {
    public static readonly category = TANKS_CATEGORY;

    public action: TanksCoopAction = TanksCoopAction.Join;
}

export class TanksCoopText extends Component {
    public static readonly category = TANKS_CATEGORY;

    public role: TanksCoopTextRole = TanksCoopTextRole.Recent;
}

export class TanksCoopAddress extends Component {
    public static readonly category = TANKS_CATEGORY;
}
