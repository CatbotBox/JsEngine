import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {addPoints, Scorer, ScorerSystem} from "../generated/blueprints/scorer";

const NO_POINTS = 0;

export class Scoreboard extends Component {
    public awarded = 0;
    public raised = 0;
    public reported = 0;
}

export class ScoreboardSystem extends System {
    private readonly _boards = this.createEntityQuery([Scoreboard, Scorer]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [ScorerSystem];
    }

    onUpdate(): void {
        this._boards.stream({write: {board: Scoreboard}}, {includeEntity: true}).forEach(({board, entity}) => {
            if (board.awarded !== NO_POINTS) board.reported = addPoints(this.world, entity, board.awarded);
            if (board.raised !== NO_POINTS) Scorer.raiseScored(this.world, entity, board.raised);
            board.awarded = NO_POINTS;
            board.raised = NO_POINTS;
        });
    }
}
