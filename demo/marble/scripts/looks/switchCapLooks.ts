import type {Entity} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";
import {FloorSwitch, SwitchButton} from "../pieceComponents";
import {SwitchCapPart} from "./lookComponents";
import {PieceLookSystem} from "./pieceLookSystem";

const RELEASED = 0;
const PRESSED = 1;
const CAP_ROWS = {write: {part: SwitchCapPart, position: LocalPosition}};
const BUTTON_ROWS = {write: {position: LocalPosition}};
const WITH_ENTITIES = {includeEntity: true} as const;

export class SwitchCapLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([SwitchCapPart, LocalPosition]);
    private readonly buttons = this.createEntityQuery([SwitchButton, LocalPosition]);
    private readonly buttonHeights = new Map<Entity, number>();

    protected animate(): void {
        this.buttonHeights.clear();
        this.parts.stream(CAP_ROWS).consume(this.press);
        this.buttons.stream(BUTTON_ROWS, WITH_ENTITIES).consume(({entity, position}) => {
            position.y = this.buttonHeights.get(entity) ?? position.y;
        });
    }

    private readonly press = ({part, position}: {part: SwitchCapPart; position: LocalPosition}): void => {
        const entities = this.world.entityManager, pressed = entities.getComponent<FloorSwitch>(part.floorSwitch, FloorSwitch)?.pressed === true;
        const {pressMs, restYUnits, pressedYUnits} = this.looks.switchCap, step = this.deltaMs / pressMs;
        part.pressedFraction = pressed ? Math.min(PRESSED, part.pressedFraction + step) : Math.max(RELEASED, part.pressedFraction - step);
        position.y = part.floorYUnits + restYUnits + (pressedYUnits - restYUnits) * part.pressedFraction;
        this.buttonHeights.set(part.owner, position.y - (entities.getComponent<LocalPosition>(part.floorSwitch, LocalPosition)?.y ?? 0));
    };
}
