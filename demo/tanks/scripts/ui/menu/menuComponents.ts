import {Component} from "@jsengine/engine/core";
import {TANKS_CATEGORY} from "../../components";

export const TanksMenuAction = {
    Play: "play",
    Difficulty: "difficulty",
    Resume: "resume",
    RestartStage: "restartStage",
    Retry: "retry",
    QuitToTitle: "quitToTitle",
    QuitGame: "quitGame",
} as const;

export type TanksMenuAction = typeof TanksMenuAction[keyof typeof TanksMenuAction];

export class TanksMenu extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksMenuButton extends Component {
    public static readonly category = TANKS_CATEGORY;

    public action: TanksMenuAction = TanksMenuAction.Play;
}

export class TanksMenuHeading extends Component {
    public static readonly category = TANKS_CATEGORY;
}

export class TanksMenuNote extends Component {
    public static readonly category = TANKS_CATEGORY;
}
