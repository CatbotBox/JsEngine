import {Component} from "@jsengine/engine/core";

export enum StageAction {
    PauseOrPlay = "pauseOrPlay",
    Step = "step",
    Slow = "slow",
    StartAgain = "startAgain",
    ResetControl = "resetControl",
    SwitchControl = "switchControl",
    FoldList = "foldList",
    ShowExampleWorld = "showExampleWorld",
    ShowPageWorld = "showPageWorld",
    ChooseGroup = "chooseGroup",
    PreviousEntity = "previousEntity",
    NextEntity = "nextEntity",
    FoldComponent = "foldComponent",
    BackToText = "backToText",
}

export class ExampleSlot extends Component {
    public project = "";
    public controls: readonly string[] = [];
    public alt = "";
    public picturePath = "";
}

export class StageButton extends Component {
    public action: StageAction = StageAction.PauseOrPlay;
    public subject = "";

    public static of(action: StageAction, subject = ""): StageButton {
        return Object.assign(new StageButton(), {action, subject});
    }
}

export class HoldsTouch extends Component {
}

export class DirectionButton extends Component {
    public action = "";

    public static of(action: string): DirectionButton {
        return Object.assign(new DirectionButton(), {action});
    }
}
