export type Controller = { capture(): unknown; restore(record: unknown): void };
export declare const source: string;
export declare const pin: string;
export declare function create(host: HTMLElement): Controller;
