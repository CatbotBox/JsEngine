import {AfterPhysicsSystemGroup, ContactEvents} from "@jsengine/engine/physics";
import {Component, System} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {RenderMesh} from "@jsengine/engine/rendering/3d";
import {FallsAgain} from "./fallsAgain";

const FREE_COLOR = 0x8f7fd6;
const PRESSED_COLOR = 0x35d0a5;

export class Plate extends Component {
    public bodiesOnIt = 0;
}

export class PlateSystem extends System {
    private readonly _contacts =
        new ContactEvents(this, [Plate], {others: [FallsAgain]});
    private readonly _plates = this.createEntityQuery([Plate, RenderMesh]);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    onUpdate(): void {
        const {entered, exited} = this._contacts.update();
        for (let i = 0; i < entered.count; i++) {
            this.plateOf(entered.subjectAt(i)).bodiesOnIt++;
        }
        for (let i = 0; i < exited.count; i++) {
            this.plateOf(exited.subjectAt(i)).bodiesOnIt--;
        }
        this._plates.stream({read: {plate: Plate}, write: {mesh: RenderMesh}})
            .forEach(({plate, mesh}) => {
                mesh.color = plate.bodiesOnIt > 0 ? PRESSED_COLOR : FREE_COLOR;
            });
    }

    private plateOf(entity: Entity): Plate {
        return this.entityManager.getComponent<Plate>(entity, Plate)!;
    }
}
