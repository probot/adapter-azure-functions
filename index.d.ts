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
) => Promise<{ status: number; body: string }>;
