import {NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Component, ComponentCtor, EntityCommandBuffer, EntityQuery} from "@jsengine/engine/core";
import {Input, resolveInputActions} from "@jsengine/engine/input";
import type {ResolvedInputActions} from "@jsengine/engine/input";
import {EulerAngles, LocalRotation, turnEulerAngles} from "@jsengine/engine/translation";
import {AmbientLight, DirectionalLight, PointLight} from "@jsengine/engine/rendering/3d";
import {Demo3dSession, NO_SHOWCASE_LIGHT, sessionOf} from "./session";
import {Demo3dConfig} from "./config";
import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, requirePrefabSpawner} from "./worldAccess";

const LIGHTING_CONTROLS_PRIORITY = -10;
const NO_TURN_RAD = 0;
const NEXT_INDEX_STEP = 1;

const LightingAction = {
    RotateSunUp: "rotateSunUp",
    RotateSunDown: "rotateSunDown",
    RotateSunLeft: "rotateSunLeft",
    RotateSunRight: "rotateSunRight",
    ToggleLights: "toggleLights",
    ToggleLamp: "toggleLamp",
    CycleShowcaseLight: "cycleShowcaseLight",
} as const;

function setEnabledStateOf<IncSpec extends readonly ComponentCtor<Component>[]>(query: EntityQuery<IncSpec>, enabled: boolean, buffer: EntityCommandBuffer): void {
    query.stream({}, ENTITIES_INCLUDING_DISABLED).consume(({entity}) => buffer.setEnabledState(entity, enabled));
}

export class Demo3dLightingControlsSystem extends System {
    private _suns = this.createEntityQuery([DirectionalLight, EulerAngles, LocalRotation]);
    private _directionalLights = this.createEntityQuery([DirectionalLight]);
    private _ambientLights = this.createEntityQuery([AmbientLight]);
    private _pointLights = this.createEntityQuery([PointLight]);
    private _actions!: ResolvedInputActions<typeof LightingAction>;

    override priority(): number {
        return LIGHTING_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(Demo3dConfig);
        this.requireResourceForUpdate(Demo3dSession);
        this._actions = resolveInputActions(this.world, LightingAction);
    }

    onUpdate(): void {
        const input = this.world.resources.get(Input);
        const actions = this._actions;
        const stepRad = this.config().sunRotateStepRad;
        for (const event of input.events) {
            if (event.type !== "keyDown") continue;
            if (input.isActionEvent(event, actions.RotateSunUp)) this.rotateSun(stepRad, NO_TURN_RAD);
            if (input.isActionEvent(event, actions.RotateSunDown)) this.rotateSun(-stepRad, NO_TURN_RAD);
            if (input.isActionEvent(event, actions.RotateSunLeft)) this.rotateSun(NO_TURN_RAD, -stepRad);
            if (input.isActionEvent(event, actions.RotateSunRight)) this.rotateSun(NO_TURN_RAD, stepRad);
        }
        if (input.actionPressed(actions.ToggleLights)) this.toggleLights();
        if (input.actionPressed(actions.ToggleLamp)) this.toggleLamp();
        if (input.actionPressed(actions.CycleShowcaseLight)) this.cycleShowcaseLight();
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
        const session = sessionOf(this.world);
        session.lightsOn = !session.lightsOn;
        this.applyLightEnabledState(session);
    }

    private toggleLamp(): void {
        const session = sessionOf(this.world);
        session.lampOn = !session.lampOn;
        this.applyLightEnabledState(session);
    }

    private cycleShowcaseLight(): void {
        const session = sessionOf(this.world);
        const buffer = commandBufferOf(this.world);
        if (session.showcaseLight !== NULL_ENTITY && this.world.entityManager.exists(session.showcaseLight)) buffer.destroyEntity(session.showcaseLight);
        session.showcaseLight = NULL_ENTITY;
        const prefabs = this.config().showcaseLights;
        const next = session.showcaseLightIndex + NEXT_INDEX_STEP;
        session.showcaseLightIndex = next < prefabs.length ? next : NO_SHOWCASE_LIGHT;
        const prefab = prefabs[session.showcaseLightIndex];
        if (prefab !== undefined) session.showcaseLight = requirePrefabSpawner(this.world).spawn(buffer, prefab).root;
    }

    private applyLightEnabledState(session: Demo3dSession): void {
        const buffer = commandBufferOf(this.world);
        setEnabledStateOf(this._directionalLights, session.lightsOn, buffer);
        setEnabledStateOf(this._ambientLights, session.lightsOn, buffer);
        setEnabledStateOf(this._pointLights, session.lightsOn && session.lampOn, buffer);
    }
}
