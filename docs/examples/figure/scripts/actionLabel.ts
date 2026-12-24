import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiText} from "@jsengine/engine/ui";

const GLOW_SECONDS = 0.25;
const LIT = {box: TextColor.packedRgb(0xffcf3a), text: TextColor.packedRgb(0x241636)};
const UNLIT = {box: TextColor.packedRgb(0x4a3a8c), text: TextColor.packedRgb(0xfaf6f0)};

export class ActionLabel extends Component {
    public action = "";
    public secondsLit = 0;
}

export class ActionReadingSystem extends System {
    private readonly _labels = this.createEntityQuery([ActionLabel]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input), seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._labels.stream({write: {label: ActionLabel}}).forEach(({label}) => {
            const action = input.action(label.action);
            const isActive = input.actionHeld(action) || input.actionPressed(action);
            label.secondsLit = isActive ? GLOW_SECONDS : Math.max(0, label.secondsLit - seconds);
        });
    }
}

export class ActionShowingSystem extends System {
    private readonly _labels = this.createEntityQuery([ActionLabel, UiBox, UiText]);

    onUpdate(): void {
        this._labels.stream({read: {label: ActionLabel}, write: {box: UiBox, text: UiText}}).forEach(({label, box, text}) => {
            const colours = label.secondsLit > 0 ? LIT : UNLIT;
            box.background = colours.box;
            text.foreground = colours.text;
        });
    }
}
