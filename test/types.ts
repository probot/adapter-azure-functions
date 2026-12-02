import { app } from "@azure/functions";
import { createAzureFunction, createProbot, Probot } from "../index.js";

const probot = createProbot();
const handler = createAzureFunction(
  (app: Probot) => {
    app.on("issues.opened", async () => {});
  },
  { probot },
);

app.http("probot", {
  handler,
});

handler({ headers: { get: () => null }, text: async () => "" }, undefined).then(
  (response) => {
    if (response.status === 200) {
      const success: true = response.jsonBody.ok;
      return success;
    }
    const error: string = response.jsonBody.error;
    return error;
  },
);

// @ts-expect-error The adapter requires a Probot instance.
createAzureFunction(() => {}, { probot: {} });
