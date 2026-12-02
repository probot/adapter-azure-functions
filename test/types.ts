import { app } from "@azure/functions";
import { createAzureFunction, createProbot, Probot } from "../index.js";

const probot = createProbot();
app.http("probot", {
  handler: createAzureFunction(
    (app: Probot) => {
      app.on("issues.opened", async () => {});
    },
    { probot },
  ),
});

// @ts-expect-error The adapter requires a Probot instance.
createAzureFunction(() => {}, { probot: {} });
