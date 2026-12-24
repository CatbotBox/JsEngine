import {BeforeTranslationSystemGroup, commandBufferOf, System} from "@jsengine/engine/core";
import type {EntityCommandBuffer} from "@jsengine/engine/core";
import {HALF, Vec3} from "@jsengine/engine/math";
import {PhysicsBody} from "@jsengine/engine/physics";
import {Camera} from "@jsengine/engine/rendering";
import {FieldOfView, RenderMesh} from "@jsengine/engine/rendering/3d";
import {PrefabSpawner} from "@jsengine/engine/scene";
import type {PrefabAsset, SpawnedPrefab} from "@jsengine/engine/scene";
import {LocalPosition, LocalRotation, LocalScale} from "@jsengine/engine/translation";
import {LooseThing, MarbleLift, MarbleRun, RunParts, RunPiece, RunSection, RunStage, RunView} from "./marbleRun";
import type {ViewEdges} from "./marbleRun";
import {BOARD_THICKNESS, LIFT_WIDTH, OWN_NUMBERS, pageRunOf, RunFeature} from "./runPlan";
import type {Board, BoardLook, Loose, RunPlan, RunPoint, SectionPlace} from "./runPlan";
import {stripRunOf} from "./stripPlan";
import {turnTo} from "./turnTo";

const BOARD_DEPTH = 1.1;
const LOOKS: Readonly<Record<BoardLook, number>> = {rail: 0x8f7fd6, wall: 0x54439c, special: 0xffcf3a, plate: 0x8f7fd6};
const CRATE_COLORS = [0xffcf3a, 0xff8f4a];
const LONGER_SIDE_RAD = 0.5;
const SLIDER_FRICTION = 0.1;

export class RunBuildingSystem extends System {
    private readonly _views = this.createEntityQuery([RunView, LocalPosition]);
    private readonly _sections = this.createEntityQuery([RunSection, LocalPosition]);
    private readonly _stages = this.createEntityQuery([RunStage]);
    private readonly _parts = this.createEntityQuery([RunParts]);
    private readonly _pieces = this.createEntityQuery([RunPiece]);
    private readonly _cameras = this.createEntityQuery([Camera, FieldOfView, LocalPosition]);
    private _built = "";

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.world.resources.getOrCreate(MarbleRun);
        this.requireAnyForUpdate(this._views);
    }

    onUpdate(): void {
        const {view: {widthUnits, heightUnits, trackUnits, shownUnits, isStrip}, position: {x, y}} = this._views.getSingleton({view: RunView, position: LocalPosition});
        const run = this.world.resources.get(MarbleRun), parts = this._parts.tryGetSingleton({parts: RunParts})?.parts;
        const view: ViewEdges = {left: x - widthUnits * HALF, right: x - widthUnits * HALF + trackUnits, top: y + shownUnits * HALF, bottom: y - shownUnits * HALF, isStrip};
        const {left, right, top, bottom} = view, sections = this.sectionPlaces();
        this.look(x, y, widthUnits, heightUnits);
        run.show(view, sections);
        const wanted = JSON.stringify([left, right, isStrip ? [top, bottom] : [], isStrip, sections]);
        if (wanted === this._built || parts === undefined) return;
        this._built = wanted;
        const plan = isStrip ? stripRunOf(sections[0], view) : pageRunOf(sections, view);
        run.lay(plan);
        this.build(plan, parts);
    }

    private look(x: number, y: number, widthUnits: number, heightUnits: number): void {
        const distance = Math.max(widthUnits, heightUnits) * HALF / Math.tan(LONGER_SIDE_RAD * HALF), radians = Math.atan(heightUnits * HALF / distance) / HALF;
        this._cameras.stream({write: {fov: FieldOfView, position: LocalPosition}}).forEach(({fov, position}) => {
            fov.radians = radians;
            position.xyz = Vec3.alloc(x, y, -distance);
        });
    }

    private sectionPlaces(): readonly SectionPlace[] {
        const features = new Map<string, RunFeature>(), places: SectionPlace[] = [];
        this._stages.stream({read: {stage: RunStage}}).forEach(({stage: {heading, feature}}) => void features.set(heading, feature));
        this._sections.stream({read: {section: RunSection, position: LocalPosition}}).forEach(({section: {heading, heightUnits, gapUnits, textWidthUnits}, position: {x, y}}) => {
            places.push({name: heading, feature: features.get(heading) ?? RunFeature.None, top: y, gap: gapUnits, bottom: y - heightUnits, textLeft: x - textWidthUnits * HALF, textRight: x + textWidthUnits * HALF});
        });
        return places.sort((one, other) => other.top - one.top);
    }

    private build({boards, loose, lifts}: RunPlan, parts: Readonly<RunParts>): void {
        const commands = commandBufferOf(this.world);
        this._pieces.stream({}, {includeEntity: true}).forEach(({entity}) => commands.destroyEntity(entity));
        for (const board of boards) this.addBoard(commands, parts.board, board);
        loose.forEach((thing, index) => this.addLoose(commands, parts[thing.shape === "slider" ? "crate" : thing.shape], thing, CRATE_COLORS[index % CRATE_COLORS.length]));
        for (const {x, y, highest, angle, section} of lifts) {
            const lift = this.spawn(commands, parts.lift, {x, y}, angle, {x: LIFT_WIDTH, y: BOARD_THICKNESS, z: BOARD_DEPTH}, section, OWN_NUMBERS);
            if (lift !== undefined) Object.assign(lift.rootComponent(MarbleLift), {lowest: y, highest});
        }
    }

    private addBoard(commands: EntityCommandBuffer, prefab: PrefabAsset | undefined, {x, y, length, angle, look, section, takesNumbers}: Board): void {
        const board = this.spawn(commands, prefab, {x, y}, angle, {x: length, y: BOARD_THICKNESS, z: BOARD_DEPTH}, section, takesNumbers);
        if (board === undefined) return;
        board.rootComponent(RenderMesh).color = LOOKS[look];
        board.rootComponent(RunPiece).isPlate = look === "plate";
    }

    private addLoose(commands: EntityCommandBuffer, prefab: PrefabAsset | undefined, {shape, size, x, y, angle, section, takesNumbers}: Loose, color: number): void {
        const thing = this.spawn(commands, prefab, {x, y}, angle, {x: size, y: size, z: size}, section, takesNumbers);
        if (thing === undefined) return;
        Object.assign(thing.rootComponent(LooseThing), {homeX: x, homeY: y, homeAngle: angle});
        thing.rootComponent(RenderMesh).color = color;
        if (shape === "slider") thing.rootComponent(PhysicsBody).friction = SLIDER_FRICTION;
    }

    private spawn(commands: EntityCommandBuffer, prefab: PrefabAsset | undefined, {x, y}: RunPoint, angle: number, scale: {readonly x: number, readonly y: number, readonly z: number}, section: string, takesNumbers: boolean): SpawnedPrefab | undefined {
        if (prefab === undefined) return undefined;
        const piece = this.world.resources.get(PrefabSpawner).spawn(commands, prefab);
        piece.rootComponent(LocalPosition).xyz = Vec3.alloc(x, y, 0);
        piece.rootComponent(LocalScale).xyz = Vec3.alloc(scale.x, scale.y, scale.z);
        turnTo(piece.rootComponent(LocalRotation), angle);
        Object.assign(piece.rootComponent(RunPiece), {section, takesNumbers});
        return piece;
    }
}
