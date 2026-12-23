import {LocalPosition} from "@jsengine/engine/translation";
import {ConveyorLookSystem} from "../conveyorLooks";
import {BeltRibsPart} from "./lookComponents";
import {PieceLookSystem} from "./pieceLookSystem";

const NOT_MOVED_UNITS = 0;
const RIB_ROWS = {read: {part: BeltRibsPart}, write: {position: LocalPosition}};

export class BeltLookSystem extends PieceLookSystem {
    protected readonly parts = this.createEntityQuery([BeltRibsPart, LocalPosition]);

    protected animate(): void {
        this.parts.stream(RIB_ROWS).consume(this.roll);
    }

    private readonly roll = ({part, position}: {part: Readonly<Omit<BeltRibsPart, "token">>; position: LocalPosition}): void => {
        const travelled = (this.world.tryGetSystem(ConveyorLookSystem)?.travelledUnits ?? NOT_MOVED_UNITS) % part.pitchUnits;
        position.x = part.homeX + part.forwardX * travelled;
        position.z = part.homeZ + part.forwardZ * travelled;
    };
}
