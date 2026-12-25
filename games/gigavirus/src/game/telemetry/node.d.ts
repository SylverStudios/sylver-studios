// The one Node API build.ts uses at build time; the package has no @types/node.
declare module "node:child_process" {
  export function execSync(
    command: string,
    options: { encoding: "utf8"; stdio: Array<"ignore" | "pipe"> },
  ): string;
}
