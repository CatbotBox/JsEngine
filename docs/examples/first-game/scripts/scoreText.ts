import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {UiText} from "@jsengine/engine/ui";
import {CoinCollectingSystem, Score} from "./coins";

export class ScoreText extends Component {
}

export class ScoreTextSystem extends System {
    private readonly _texts = this.createEntityQuery([ScoreText, UiText]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [CoinCollectingSystem];
    }

    onUpdate(): void {
        const score = this.world.resources.getOrCreate(Score);
        this._texts.stream({write: {label: UiText}}).forEach(({label}) => {
            const text = `Score: ${score.points}`;
            if (label.text !== text) label.text = text;
        });
    }
}
