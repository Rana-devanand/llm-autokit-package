import type { ProviderName } from "./types.js";
/** Env var names checked for each provider, in priority order. */
export declare const ENV_KEYS: Record<ProviderName, string[]>;
export declare const PROVIDERS: ProviderName[];
/** Load a .env file into process.env (does not override existing vars). Returns true if loaded. */
export declare function loadEnv(path?: string): boolean;
/** Returns the API key for a provider from the environment, if any. */
export declare function getApiKey(provider: ProviderName): string | undefined;
/** Lists the providers that have an API key available in the environment. */
export declare function detectProviders(): ProviderName[];
/** Writes/updates KEY=value pairs in a .env file, preserving other lines. */
export declare function writeEnv(values: Record<string, string>, path?: string): string;
export declare function assertProvider(p: string): asserts p is ProviderName;
