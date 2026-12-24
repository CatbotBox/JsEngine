import {Component, Resource} from "@jsengine/engine/core";
import type {PrefabAsset} from "@jsengine/engine/scene";
import {RunFeature} from "./runPlan";
import type {RunPlan, SectionPlace} from "./runPlan";

export class RunView extends Component {
    public widthUnits = 48;
    public heightUnits = 27;
    public trackUnits = 48;
    public shownUnits = 27;
    public isStrip = false;
}

export class RunSection extends Component {
    public heading = "";
    public heightUnits = 20;
    public gapUnits = 1.4;
    public textWidthUnits = 16;
}

export class RunStage extends Component {
    public heading = "";
    public feature = RunFeature.None;
}

export class RunParts extends Component {
    public board: PrefabAsset | undefined = undefined;
    public lift: PrefabAsset | undefined = undefined;
    public crate: PrefabAsset | undefined = undefined;
    public ball: PrefabAsset | undefined = undefined;
    public capsule: PrefabAsset | undefined = undefined;
}

export class RunPiece extends Component {
    public section = "";
    public takesNumbers = false;
    public isPlate = false;
}

export class RunPeg extends Component {
}

export class Marble extends Component {
    public secondsAtRest = 0;
}

export class LooseThing extends Component {
    public homeX = 0;
    public homeY = 0;
    public homeAngle = 0;
    public secondsAway = 0;
}

export class MarbleLift extends Component {
    public lowest = 0;
    public highest = 0;
}

export interface ViewEdges {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
    readonly isStrip: boolean;
}

export class MarbleRun extends Resource {
    private _plan: RunPlan | undefined;
    private _sections: readonly SectionPlace[] = [];
    private _view: ViewEdges | undefined;
    private _revision = 0;

    public get plan(): RunPlan | undefined {
        return this._plan;
    }

    public get sections(): readonly SectionPlace[] {
        return this._sections;
    }

    public get view(): ViewEdges | undefined {
        return this._view;
    }

    public get revision(): number {
        return this._revision;
    }

    public show(view: ViewEdges, sections: readonly SectionPlace[]): void {
        this._view = view;
        this._sections = sections;
    }

    public lay(plan: RunPlan): void {
        this._plan = plan;
        this._revision++;
    }
}
