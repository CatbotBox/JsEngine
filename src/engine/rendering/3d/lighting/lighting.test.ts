import {describe, expect, test} from "../../../testing/harness";
import {MemoryPlatform} from "../../../testing/memoryPlatform";
import {World} from "../../../core/world";
import {LocalToWorldSystem} from "../../../translation/localToWorldSystem";
import {LocalToWorld} from "../../../translation/localToWorld";
import {LocalPosition} from "../../../translation/localPosition";
import {LocalRotation} from "../../../translation/localRotation";
import {LocalScale} from "../../../translation/localScale";
import {Quaternions} from "../../../math/quaternions";
import {Color} from "../../color";
import {Vec} from "../../../math/types/vec";
import {DirectionalLight} from "./directionalLight";
import {PointLight} from "./pointLight";
import {AmbientLight} from "./ambientLight";
import {SpotLight, WIDEST_SPOT_CONE_ANGLE} from "./spotLight";
import {SphereAreaLight} from "./sphereAreaLight";
import {TubeAreaLight} from "./tubeAreaLight";
import {RectAreaLight} from "./rectAreaLight";
import {HemisphereLight} from "./hemisphereLight";
import {
    LIGHT_CASTS_NO_SHADOWS,
    LIGHT_CASTS_SHADOWS,
    LIGHT_KIND_DIRECTIONAL,
    LIGHT_KIND_POINT,
    LIGHT_KIND_RECT,
    LIGHT_KIND_SPHERE,
    LIGHT_KIND_SPOT,
    LIGHT_KIND_TUBE,
    SceneLights,
} from "./sceneLights";
import {SceneLightsGatherSystem} from "./sceneLightsGatherSystem";

function makeWorld() {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(LocalToWorldSystem);
    world.getOrCreateSystem(SceneLightsGatherSystem);
    const tick = (n = 4) => {
        for (let i = 0; i < n; i++) world.step();
    };
    return {world, em: world.entityManager, tick, lights: () => world.resources.get(SceneLights)};
}

function rgbAt(array: Float32Array, index: number): number[] {
    return rounded([array[index * 3], array[index * 3 + 1], array[index * 3 + 2]]);
}

function rounded(values: readonly number[]): number[] {
    return values.map(value => Math.round(value * 1000) / 1000 + 0);
}

function kindsOf(scene: SceneLights): number[] {
    return Array.from(scene.kind.subarray(0, scene.count));
}

function rotationAbout(x: number, y: number, z: number, angle: number): LocalRotation {
    const q = Quaternions.qFromAxisAngle(Vec.alloc3(x, y, z), angle);
    return new LocalRotation(Vec.x(q), Vec.y(q), Vec.z(q), Vec.w(q));
}

const QUARTER_TURN = Math.PI / 2;
const SPOT_RANGE = 9;
const WIDE_SPOT_RANGE = 11;
const INNER_CONE = 0.3;
const OUTER_CONE = 0.5;
const MANY_LIGHTS = 20;

describe("light components", () => {
    test("colours are masked to 24 bits, and intensity, ranges and sizes cannot go negative", () => {
        const sun = new DirectionalLight(0x1FF8040 as Color, -3);
        expect([sun.color, sun.intensity]).toEqual([Color.hex("#ff8040"), 0]);
        expect([new PointLight(-1).range, new SphereAreaLight(5, -1).radius]).toEqual([0, 0]);
        const tube = new TubeAreaLight(5, -2, -1), rect = new RectAreaLight(5, -2, -1);
        expect([tube.length, tube.radius, rect.width, rect.height]).toEqual([0, 0, 0, 0]);
    });

    test("spot cone angles are clamped to between straight ahead and a right angle", () => {
        const spot = new SpotLight(-1, -0.5, 4);
        expect([spot.range, spot.innerConeAngle, spot.outerConeAngle]).toEqual([0, 0, WIDEST_SPOT_CONE_ANGLE]);
        const defaults = new SpotLight();
        expect(defaults.innerConeAngle).toBeLessThan(defaults.outerConeAngle);
    });

    test("only directional lights cast shadows by default, and ambient light is a dim white", () => {
        expect([new DirectionalLight(), new PointLight(), new SpotLight(), new SphereAreaLight(), new TubeAreaLight(), new RectAreaLight()].map(light => light.castsShadows))
            .toEqual([true, false, false, false, false, false]);
        const ambient = new AmbientLight();
        expect([ambient.color, ...rounded([ambient.intensity])]).toEqual([Color.hex("#ffffff"), 0.2]);
    });

    test("a light writes its colour as 0..1 scaled by its intensity; a hemisphere light its sky, which is its colour, and its ground", () => {
        const out = new Float32Array(9);
        new PointLight(5, Color.hex("#ff8000"), 0.5).writeScaledRgb(out, 3);
        const hemisphere = new HemisphereLight(0x1FF0000 as Color, 0x10000FF as Color, 0.5);
        expect([hemisphere.skyColor, hemisphere.color, hemisphere.groundColor]).toEqual([Color.hex("#ff0000"), Color.hex("#ff0000"), Color.hex("#0000ff")]);
        hemisphere.writeScaledGroundRgb(out, 6);
        expect([rgbAt(out, 0), rgbAt(out, 1), rgbAt(out, 2)]).toEqual([[0, 0, 0], [0.5, 0.251, 0], [0, 0, 0.5]]);
        hemisphere.skyColor = Color.hex("#00ff00");
        hemisphere.writeScaledRgb(out, 0);
        expect([hemisphere.color, rgbAt(out, 0)]).toEqual([Color.hex("#00ff00"), [0, 0.5, 0]]);
    });
});

describe("SceneLightsGatherSystem", () => {
    test("the list is rebuilt every frame and unlit without lights; lights without a transform are left out", () => {
        const {em, tick, lights} = makeWorld();
        em.createEntity("loose", [new DirectionalLight(), new PointLight(), new SpotLight(), new SphereAreaLight(), new TubeAreaLight(), new RectAreaLight(), new HemisphereLight()]);
        tick();
        const scene = lights();
        expect([scene.count, scene.hasAnyLight, Array.from(scene.ambient)]).toEqual([0, false, [0, 0, 0]]);

        const sun = em.createEntity("sun", [new LocalToWorld(), new DirectionalLight()]);
        const lamp = em.createEntity("lamp", [new LocalToWorld(), new PointLight()]);
        tick();
        expect([kindsOf(scene), scene.hasAnyLight]).toEqual([[LIGHT_KIND_DIRECTIONAL, LIGHT_KIND_POINT], true]);
        em.destroyEntity(sun);
        tick();
        expect(kindsOf(scene)).toEqual([LIGHT_KIND_POINT]);
        em.destroyEntity(lamp);
        tick();
        expect([scene.count, scene.hasAnyLight]).toEqual([0, false]);
    });

    test("a directional light shines along its entity's +Z, normalized despite scale; a point light carries position, scaled colour and range", () => {
        const {em, tick, lights} = makeWorld();
        em.createEntity("sun", [new LocalToWorld(), new LocalPosition(), new LocalScale(3, 3, 3), rotationAbout(0, 1, 0, QUARTER_TURN), new DirectionalLight(Color.hex("#00ff00"), 2)]);
        em.createEntity("lamp", [new LocalToWorld(), new LocalPosition(1, 2, 3), new PointLight(7, Color.hex("#0000ff"), 0.5)]);
        tick();
        const scene = lights();
        expect([rgbAt(scene.direction, 0), rgbAt(scene.color, 0)]).toEqual([[1, 0, 0], [0, 2, 0]]);
        expect([rgbAt(scene.position, 1), rgbAt(scene.color, 1), scene.range[1]]).toEqual([[1, 2, 3], [0, 0, 0.5], 7]);
    });

    test("ambient lights accumulate and count as lighting without taking a slot", () => {
        const {em, tick, lights} = makeWorld();
        em.createEntity("a", [new AmbientLight(Color.hex("#ffffff"), 0.25)]);
        em.createEntity("b", [new AmbientLight(Color.hex("#ff0000"), 0.5)]);
        tick();
        expect([lights().count, lights().hasAnyLight, rgbAt(lights().ambient, 0)]).toEqual([0, true, [0.75, 0.25, 0.25]]);
    });

    test("growing past the initial capacity keeps every light and its extra data", () => {
        const {em, tick, lights} = makeWorld();
        for (let i = 0; i < MANY_LIGHTS; i++) em.createEntity(`tube${i}`, [new LocalToWorld(), new LocalPosition(i, 0, 0), new TubeAreaLight(i + 1, (i + 1) * 2, 0.1)]);
        tick();
        const scene = lights();
        expect(scene.capacity).toBeGreaterThan(MANY_LIGHTS - 1);
        const stored = Array.from({length: scene.count}, (_, i) => [scene.kind[i], scene.position[i * 3], scene.range[i], scene.extentX[i]]).sort((a, b) => a[1] - b[1]);
        expect(stored).toEqual(Array.from({length: MANY_LIGHTS}, (_, i) => [LIGHT_KIND_TUBE, i, i + 1, i + 1]));
    });

    test("a spot light carries its position, its +Z as direction and its cone cosines; an inner cone wider than the outer one is clipped to it", () => {
        const {em, tick, lights} = makeWorld();
        em.createEntity("spot", [new LocalToWorld(), new LocalPosition(1, 2, 3), rotationAbout(0, 1, 0, QUARTER_TURN), new SpotLight(SPOT_RANGE, INNER_CONE, OUTER_CONE, Color.hex("#ff0000"), 2)]);
        em.createEntity("wide", [new LocalToWorld(), new LocalPosition(), new SpotLight(WIDE_SPOT_RANGE, OUTER_CONE * 2, OUTER_CONE)]);
        tick();
        const scene = lights(), ranges = Array.from(scene.range.subarray(0, scene.count));
        const spot = ranges.indexOf(SPOT_RANGE), wide = ranges.indexOf(WIDE_SPOT_RANGE);
        expect(kindsOf(scene)).toEqual([LIGHT_KIND_SPOT, LIGHT_KIND_SPOT]);
        expect([rgbAt(scene.position, spot), rgbAt(scene.direction, spot), rgbAt(scene.color, spot)]).toEqual([[1, 2, 3], [1, 0, 0], [2, 0, 0]]);
        expect(scene.coneCosInner[spot]).toBeCloseTo(Math.cos(INNER_CONE), 6);
        expect(scene.coneCosOuter[spot]).toBeCloseTo(Math.cos(OUTER_CONE), 6);
        expect(scene.coneCosInner[wide]).toBe(scene.coneCosOuter[wide]);
    });

    test("sphere, tube and rect lights carry position, range and sizes, as half extents along their local axes and unscaled by the entity", () => {
        const {em, tick, lights} = makeWorld();
        em.createEntity("bulb", [new LocalToWorld(), new LocalPosition(0, 1, 0), new SphereAreaLight(6, 0.4)]);
        em.createEntity("tube", [new LocalToWorld(), new LocalPosition(2, 0, 0), new LocalScale(3, 3, 3), rotationAbout(0, 1, 0, QUARTER_TURN), new TubeAreaLight(7, 3, 0.1)]);
        em.createEntity("panel", [new LocalToWorld(), new LocalPosition(0, 3, 0), rotationAbout(0, 1, 0, QUARTER_TURN), new RectAreaLight(5, 2, 1)]);
        tick();
        const scene = lights(), [bulb, tube, panel] = [LIGHT_KIND_SPHERE, LIGHT_KIND_TUBE, LIGHT_KIND_RECT].map(kind => kindsOf(scene).indexOf(kind));
        expect([rgbAt(scene.position, bulb), ...rounded([scene.range[bulb], scene.radius[bulb]])]).toEqual([[0, 1, 0], 6, 0.4]);
        expect([rgbAt(scene.position, tube), rgbAt(scene.axisX, tube), ...rounded([scene.range[tube], scene.extentX[tube], scene.radius[tube]])]).toEqual([[2, 0, 0], [0, 0, -1], 7, 1.5, 0.1]);
        expect([rgbAt(scene.position, panel), rgbAt(scene.direction, panel), rgbAt(scene.axisX, panel), rgbAt(scene.axisY, panel)]).toEqual([[0, 3, 0], [1, 0, 0], [0, 0, -1], [0, 1, 0]]);
        expect([scene.extentX[panel], scene.extentY[panel]]).toEqual([1, 0.5]);
    });

    test("a hemisphere light takes no slot: its mean joins the ambient, its gradient follows the entity's up axis, and both go when it does", () => {
        const {em, tick, lights} = makeWorld();
        em.createEntity("ambient", [new AmbientLight(Color.hex("#ffffff"), 0.1)]);
        const sky = em.createEntity("sky", [new LocalToWorld(), new LocalPosition(), rotationAbout(1, 0, 0, QUARTER_TURN), new HemisphereLight(Color.hex("#ff0000"), Color.hex("#0000ff"), 1)]);
        tick();
        const scene = lights();
        expect([scene.count, scene.hasAnyLight, scene.hasHemisphere, rgbAt(scene.ambient, 0)]).toEqual([0, true, true, [0.6, 0.1, 0.6]]);
        expect(rounded(Array.from(scene.hemisphereGradient))).toEqual([0, 0, 0.5, 0, 0, 0, 0, 0, -0.5]);

        em.destroyEntity(sky);
        tick();
        expect([scene.hasAnyLight, scene.hasHemisphere, rgbAt(scene.ambient, 0)]).toEqual([true, false, [0.1, 0.1, 0.1]]);
        expect(Array.from(scene.hemisphereGradient)).toEqual(Array(9).fill(0));
    });

    test("the gather copies each light's flag into SceneLights by kind, and a regather replaces it", () => {
        const {em, tick, lights} = makeWorld();
        const sun = new DirectionalLight();
        const lamp = Object.assign(new PointLight(), {castsShadows: true});
        em.createEntity("sun", [new LocalToWorld(), sun]);
        em.createEntity("lamp", [new LocalToWorld(), new LocalPosition(1, 0, 0), lamp]);
        em.createEntity("spot", [new LocalToWorld(), new SpotLight()]);
        em.createEntity("sphere", [new LocalToWorld(), Object.assign(new SphereAreaLight(), {castsShadows: true})]);
        em.createEntity("tube", [new LocalToWorld(), new TubeAreaLight()]);
        em.createEntity("rect", [new LocalToWorld(), Object.assign(new RectAreaLight(), {castsShadows: true})]);
        tick();
        const flags = (scene: SceneLights) => Array.from({length: scene.count}, (_, i) => [scene.kind[i], scene.castsShadows[i]]);
        expect(flags(lights())).toEqual([
            [LIGHT_KIND_DIRECTIONAL, LIGHT_CASTS_SHADOWS], [LIGHT_KIND_POINT, LIGHT_CASTS_SHADOWS], [LIGHT_KIND_SPOT, LIGHT_CASTS_NO_SHADOWS],
            [LIGHT_KIND_SPHERE, LIGHT_CASTS_SHADOWS], [LIGHT_KIND_TUBE, LIGHT_CASTS_NO_SHADOWS], [LIGHT_KIND_RECT, LIGHT_CASTS_SHADOWS],
        ]);
        sun.castsShadows = false;
        lamp.castsShadows = false;
        tick();
        expect(flags(lights()).slice(0, 2)).toEqual([[LIGHT_KIND_DIRECTIONAL, LIGHT_CASTS_NO_SHADOWS], [LIGHT_KIND_POINT, LIGHT_CASTS_NO_SHADOWS]]);
    });
});
