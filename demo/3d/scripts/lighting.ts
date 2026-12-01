import {BeforeTranslationSystemGroup, commandBufferOf, ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Component, ComponentCtor, EntityCommandBuffer, EntityQuery} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {EulerAngles, LocalRotation, turnEulerAngles} from "@jsengine/engine/translation";
import {AmbientLight, DirectionalLight, PointLight} from "@jsengine/engine/rendering/3d";
import {PrefabSpawner} from "@jsengine/engine/scene";
import {Demo3dSession, Demo3dState, NO_SHOWCASE_LIGHT, sessionOf, stateOf} from "./session";
import {Demo3dConfig} from "./config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const LIGHTING_CONTROLS_PRIORITY = -10;
const NO_TURN_RAD = 0;
const NEXT_INDEX_STEP = 1;

function setEnabledStateOf<IncSpec extends readonly ComponentCtor<Component>[]>(query: EntityQuery<IncSpec>, enabled: boolean, buffer: EntityCommandBuffer): void {
    query.stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => buffer.setEnabledState(entity, enabled));
}

export class Demo3dLightingControlsSystem extends System {
    private _suns = this.createEntityQuery([DirectionalLight, EulerAngles, LocalRotation]);
    private _directionalLights = this.createEntityQuery([DirectionalLight]);
    private _ambientLights = this.createEntityQuery([AmbientLight]);
    private _pointLights = this.createEntityQuery([PointLight]);
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return LIGHTING_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo3dConfig);
        this.requireResourceForUpdate(Demo3dSession);
        this.requireResourceForUpdate(Demo3dState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const actions = this._actions;
        const stepRad = this.config().sunRotateStepRad;
        for (const event of input.events) {
            if (event.type !== "keyDown") continue;
            if (input.isActionEvent(event, actions.rotateSunUp)) this.rotateSun(stepRad, NO_TURN_RAD);
            if (input.isActionEvent(event, actions.rotateSunDown)) this.rotateSun(-stepRad, NO_TURN_RAD);
            if (input.isActionEvent(event, actions.rotateSunLeft)) this.rotateSun(NO_TURN_RAD, -stepRad);
            if (input.isActionEvent(event, actions.rotateSunRight)) this.rotateSun(NO_TURN_RAD, stepRad);
        }
        if (input.actionPressed(actions.toggleLights)) this.toggleLights();
        if (input.actionPressed(actions.toggleLamp)) this.toggleLamp();
        if (input.actionPressed(actions.cycleShowcaseLight)) this.cycleShowcaseLight();
    }

    private config(): Demo3dConfig {
        return this.world.resources.get(Demo3dConfig);
    }

    private rotateSun(pitchRad: number, yawRad: number): void {
        this._suns.stream({write: {euler: EulerAngles, rotation: LocalRotation}}, INCLUDING_DISABLED).consume(({euler, rotation}) => {
            turnEulerAngles(euler, rotation, pitchRad, yawRad);
        });
    }

    private toggleLights(): void {
        const state = stateOf(this.world);
        state.lightsOn = !state.lightsOn;
        this.applyLightEnabledState(state);
    }

    private toggleLamp(): void {
        const state = stateOf(this.world);
        state.lampOn = !state.lampOn;
        this.applyLightEnabledState(state);
    }

    private cycleShowcaseLight(): void {
        const session = sessionOf(this.world);
        const state = stateOf(this.world);
        const buffer = commandBufferOf(this.world);
        if (session.showcaseLight !== NULL_ENTITY && this.world.entityManager.exists(session.showcaseLight)) buffer.destroyEntity(session.showcaseLight);
        session.showcaseLight = NULL_ENTITY;
        const prefabs = this.config().showcaseLights;
        const next = state.showcaseLightIndex + NEXT_INDEX_STEP;
        state.showcaseLightIndex = next < prefabs.length ? next : NO_SHOWCASE_LIGHT;
        const prefab = prefabs[state.showcaseLightIndex];
        if (prefab !== undefined) session.showcaseLight = this.world.resources.get(PrefabSpawner).spawn(buffer, prefab).root;
    }

    private applyLightEnabledState(state: Demo3dState): void {
        const buffer = commandBufferOf(this.world);
        setEnabledStateOf(this._directionalLights, state.lightsOn, buffer);
        setEnabledStateOf(this._ambientLights, state.lightsOn, buffer);
        setEnabledStateOf(this._pointLights, state.lightsOn && state.lampOn, buffer);
    }
}
