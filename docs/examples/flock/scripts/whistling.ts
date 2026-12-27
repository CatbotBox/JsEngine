import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {Color} from "@jsengine/engine/rendering";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {LocalPosition} from "@jsengine/engine/translation";
import {PointerInWorld, PointerInWorldSystem} from "./pointerInWorld";
import {Afraid, Wandering} from "./sheep";

const HEARING_UNITS = 20;
const AFRAID_TINT = Color.hex("#ffffff");
const TAME_TINT = Color.hex("#ffb347");

export class WhistlingSystem extends System {
    private readonly _sheep = this.createEntityQuery([Wandering, LocalPosition, Sprite]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [PointerInWorldSystem];
    }

    onUpdate(): void {
        if (!this.world.resources.get(Input).buttonPressed(PointerButton.Left)) return;
        const pointer = this.world.resources.get(PointerInWorld);
        const commands = commandBufferOf(this.world);
        this._sheep.stream({read: {position: LocalPosition}, write: {sprite: Sprite}}, {includeEntity: true}).forEach(({entity, position, sprite}) => {
            if (Math.hypot(position.x - pointer.x, position.y - pointer.y) > HEARING_UNITS) return;
            if (this.world.entityManager.hasComponent(entity, Afraid)) {
                commands.removeComponent(entity, Afraid);
                sprite.tint = TAME_TINT;
            } else {
                commands.addComponent(entity, new Afraid());
                sprite.tint = AFRAID_TINT;
            }
        });
    }
}
