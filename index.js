import azureFunction from "./azure-function.js";

export * from "probot";

/**
 * @param {import('probot').ApplicationFunction} app
 * @param { { probot: import('probot').Probot } } options
 * @returns {(request: {headers: {get(name: string): string | null}, text(): Promise<string>}, context: unknown) => Promise<{status: 200, jsonBody: {ok: true}} | {status: 400, jsonBody: {error: string}}>}
 */
export function createAzureFunction(app, { probot }) {
  // load app once outside of the function to prevent double
  // event handlers in case of container reuse
  const appLoaded = probot.load(app);
  appLoaded.catch((error) => {
    console.error("Failed to load Probot application", error);
  });

  return async (request, context) => {
    await appLoaded;
    return azureFunction(probot, request, context);
  };
}
