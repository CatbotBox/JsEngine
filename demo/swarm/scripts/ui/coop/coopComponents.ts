import {Component} from "@jsengine/engine/core";
import {SWARM_CATEGORY} from "../../componentConventions";

export const SwarmCoopAction = {
    Join: "join",
    Host: "host",
    Back: "back",
    Cancel: "cancel",
    Ok: "ok",
} as const;

export type SwarmCoopAction = typeof SwarmCoopAction[keyof typeof SwarmCoopAction];

export const SwarmCoopView = {
    Join: "join",
    Busy: "busy",
    Notice: "notice",
} as const;

export type SwarmCoopView = typeof SwarmCoopView[keyof typeof SwarmCoopView];

export const SwarmCoopTextRole = {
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

export type SwarmCoopTextRole = typeof SwarmCoopTextRole[keyof typeof SwarmCoopTextRole];

export class SwarmCoopMenu extends Component {
    public static readonly category = SWARM_CATEGORY;
}

export class SwarmCoopPanel extends Component {
    public static readonly category = SWARM_CATEGORY;

    public view: SwarmCoopView = SwarmCoopView.Join;
}

export class SwarmCoopButton extends Component {
    public static readonly category = SWARM_CATEGORY;

    public action: SwarmCoopAction = SwarmCoopAction.Join;
}

export class SwarmCoopText extends Component {
    public static readonly category = SWARM_CATEGORY;

    public role: SwarmCoopTextRole = SwarmCoopTextRole.Recent;
}

export class SwarmCoopAddress extends Component {
    public static readonly category = SWARM_CATEGORY;
}
