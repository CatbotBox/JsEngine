import {Resource} from "../core";

export type LaunchParameterTaken = (name: string) => void;

const NO_PARAMETERS: ReadonlyMap<string, string> = new Map();

function staysInTheLaunch(): void {
}

export class LaunchParameters extends Resource {
    private readonly _values: Map<string, string>;

    public constructor(values: ReadonlyMap<string, string> = NO_PARAMETERS, private readonly _onTaken: LaunchParameterTaken = staysInTheLaunch) {
        super();
        this._values = new Map(values);
    }

    public static fromQuery(query: string, onTaken?: LaunchParameterTaken): LaunchParameters {
        const values = new Map<string, string>();
        new URLSearchParams(query).forEach((value, name) => {
            if (!values.has(name)) values.set(name, value);
        });
        return new LaunchParameters(values, onTaken);
    }

    public get(name: string): string | undefined {
        return this._values.get(name);
    }

    public take(name: string): string | undefined {
        const value = this._values.get(name);
        if (this._values.delete(name)) this._onTaken(name);
        return value;
    }
}
