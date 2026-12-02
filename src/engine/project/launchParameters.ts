import {Resource} from "../core";

const NO_PARAMETERS: ReadonlyMap<string, string> = new Map();

export class LaunchParameters extends Resource {
    public constructor(private readonly _values: ReadonlyMap<string, string> = NO_PARAMETERS) {
        super();
    }

    public static fromQuery(query: string): LaunchParameters {
        const values = new Map<string, string>();
        new URLSearchParams(query).forEach((value, name) => {
            if (!values.has(name)) values.set(name, value);
        });
        return new LaunchParameters(values);
    }

    public get(name: string): string | undefined {
        return this._values.get(name);
    }
}
