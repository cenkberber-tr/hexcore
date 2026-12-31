/** The version as shown to people. The dev app says so: its number is still that of the last release. */
export const versionLabel = (version: string, dev: boolean = import.meta.env.DEV): string => (dev ? `${version} TEST` : version);
