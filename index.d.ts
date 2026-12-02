import type { ApplicationFunction, Probot } from "probot";

export * from "probot";

export function createAzureFunction(
  app: ApplicationFunction,
  options: { probot: Probot },
): (
  request: {
    headers: { get(name: string): string | null };
    text(): Promise<string>;
  },
  context: unknown,
) => Promise<
  | { status: 200; jsonBody: { ok: true } }
  | { status: 400; jsonBody: { error: string } }
>;
