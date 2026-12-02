import azureFunction from "./azure-function.js";

export * from "probot";

/**
 * @param {import('probot').ApplicationFunction} app
 * @param { { probot: import('probot').Probot } } options
 * @returns {(request: {headers: {get(name: string): string | null}, text(): Promise<string>}, context: unknown) => Promise<{status: number, body: string}>}
 */
export function createAzureFunction(app, { probot }) {
  // load app once outside of the function to prevent double
  // event handlers in case of container reuse
  probot.load(app);
  return azureFunction.bind(null, probot);
}
