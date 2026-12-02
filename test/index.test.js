import { readFileSync } from "node:fs";
import azureFunctions from "@azure/functions";
import nock from "nock";
import * as probotExports from "probot";

import * as adapter from "../index.js";
import app from "./fixtures/app.js";

const { HttpRequest, InvocationContext } = azureFunctions;
const { createAzureFunction, Probot, ProbotOctokit } = adapter;
const payload = readFileSync(
  new URL("./fixtures/push.json", import.meta.url),
  "utf8",
);

nock.disableNetConnect();

describe("@probot/adapter-azure-functions", () => {
  let probot;

  beforeEach(() => {
    probot = new Probot({
      githubToken: "test",
      Octokit: ProbotOctokit.defaults({
        retry: { enabled: false },
        throttle: { enabled: false },
      }),
      secret: "webhooksecret123",
    });
  });

  test("re-exports Probot and exposes the v4 handler under its new name", () => {
    for (const [name, value] of Object.entries(probotExports)) {
      expect(adapter[name]).toBe(value);
    }
    expect(adapter.createAzureFunction).toBeInstanceOf(Function);
    expect(adapter).not.toHaveProperty("createAzureFunctionV4");
  });

  test("handles a signed Azure Functions v4 webhook", async () => {
    const fn = createAzureFunction(app, { probot });
    const mock = nock("https://api.github.com")
      .post(
        "/repos/probot/adapter-azure-functions/commits/headcommitsha123/comments",
        { body: "Hello from test/fixtures/app.js" },
      )
      .reply(201, {});
    const signature = await probot.webhooks.sign(payload);
    const request = new HttpRequest({
      method: "POST",
      url: "http://localhost/api/probot",
      headers: {
        "x-github-delivery": "eventid123",
        "x-github-event": "push",
        "x-hub-signature-256": signature,
      },
      body: { string: payload },
    });

    await expect(fn(request, new InvocationContext())).resolves.toStrictEqual({
      status: 200,
      body: "ok",
    });
    expect(mock.isDone()).toBe(true);
  });

  test("rejects a webhook with an invalid signature", async () => {
    const fn = createAzureFunction(app, { probot });
    const request = new HttpRequest({
      method: "POST",
      url: "http://localhost/api/probot",
      headers: {
        "x-github-delivery": "eventid123",
        "x-github-event": "push",
        "x-hub-signature-256": "sha256=invalid",
      },
      body: { string: payload },
    });

    await expect(fn(request, new InvocationContext())).rejects.toThrow();
  });
});
