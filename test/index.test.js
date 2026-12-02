import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import azureFunctions from "@azure/functions";
import { jest } from "@jest/globals";
import nock from "nock";
import * as probotExports from "probot";

import * as adapter from "../index.js";
import app from "./fixtures/app.js";

const { HttpRequest, HttpResponse, InvocationContext } = azureFunctions;
const { createAzureFunction, Probot, ProbotOctokit } = adapter;
const payload = readFileSync(
  new URL("./fixtures/push.json", import.meta.url),
  "utf8",
);
const signature = `sha256=${createHmac("sha256", "webhooksecret123")
  .update(payload)
  .digest("hex")}`;
const validHeaders = {
  "X-GitHub-Delivery": "eventid123",
  "X-GitHub-Event": "push",
  "X-Hub-Signature-256": signature,
};

function createRequest(headers = validHeaders) {
  return new HttpRequest({
    method: "POST",
    url: "http://localhost/api/probot",
    headers,
    body: { string: payload },
  });
}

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

    const result = await fn(createRequest(), new InvocationContext());
    expect(result).toStrictEqual({ status: 200, jsonBody: { ok: true } });
    const response = new HttpResponse(result);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(JSON.parse(await response.text())).toStrictEqual({ ok: true });
    expect(mock.isDone()).toBe(true);
  });

  test("waits for Probot initialization on the first request", async () => {
    await probot.ready();
    let finishInitialization;
    const initialization = new Promise((resolve) => {
      finishInitialization = resolve;
    });
    const coldProbot = new Probot({
      githubToken: "test",
      secret: "webhooksecret123",
      getLog: async () => {
        await initialization;
        return probot.log;
      },
    });
    const fn = createAzureFunction(() => {}, { probot: coldProbot });

    const result = fn(createRequest(), new InvocationContext());
    finishInitialization();
    await expect(result).resolves.toStrictEqual({
      status: 200,
      jsonBody: { ok: true },
    });
  });

  test("waits for asynchronous app loading once across concurrent requests", async () => {
    await probot.ready();
    const verifyAndReceive = jest.spyOn(probot.webhooks, "verifyAndReceive");
    const onPush = jest.fn();
    let finishLoading;
    let reportStarted;
    const loading = new Promise((resolve) => {
      finishLoading = resolve;
    });
    const started = new Promise((resolve) => {
      reportStarted = resolve;
    });
    const loadApp = jest.fn(async (app) => {
      reportStarted();
      await loading;
      app.on("push", onPush);
    });
    const fn = createAzureFunction(loadApp, { probot });

    const requests = [
      fn(createRequest(), new InvocationContext()),
      fn(createRequest(), new InvocationContext()),
    ];
    await started;
    await new Promise((resolve) => setImmediate(resolve));
    const callsBeforeLoading = verifyAndReceive.mock.calls.length;
    finishLoading();
    const results = await Promise.all(requests);

    expect(callsBeforeLoading).toBe(0);
    expect(loadApp).toHaveBeenCalledTimes(1);
    expect(verifyAndReceive).toHaveBeenCalledTimes(2);
    expect(onPush).toHaveBeenCalledTimes(2);
    expect(results).toStrictEqual([
      { status: 200, jsonBody: { ok: true } },
      { status: 200, jsonBody: { ok: true } },
    ]);
  });

  test("logs and propagates an app loading failure without retrying", async () => {
    await probot.ready();
    const logError = jest.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("App failed to load");
    const loadApp = jest.fn(async () => {
      throw error;
    });

    try {
      const fn = createAzureFunction(loadApp, { probot });
      await new Promise((resolve) => setImmediate(resolve));

      expect(logError).toHaveBeenCalledWith(
        "Failed to load Probot application",
        error,
      );
      await expect(fn(createRequest(), new InvocationContext())).rejects.toBe(
        error,
      );
      await expect(fn(createRequest(), new InvocationContext())).rejects.toBe(
        error,
      );
      expect(loadApp).toHaveBeenCalledTimes(1);
    } finally {
      logError.mockRestore();
    }
  });

  test.each([
    [
      { "X-GitHub-Event": "push", "X-Hub-Signature-256": signature },
      "X-GitHub-Delivery",
    ],
    [
      { "X-GitHub-Delivery": "eventid123", "X-Hub-Signature-256": signature },
      "X-GitHub-Event",
    ],
    [
      { "X-GitHub-Delivery": "eventid123", "X-GitHub-Event": "push" },
      "X-Hub-Signature-256",
    ],
    [{ ...validHeaders, "X-GitHub-Delivery": "" }, "X-GitHub-Delivery"],
    [{}, "X-GitHub-Delivery, X-GitHub-Event, X-Hub-Signature-256"],
  ])(
    "returns a JSON error for missing headers (%s)",
    async (headers, missing) => {
      await probot.ready();
      const verifyAndReceive = jest.spyOn(probot.webhooks, "verifyAndReceive");
      const fn = createAzureFunction(() => {}, { probot });

      const result = await fn(createRequest(headers), new InvocationContext());
      const response = new HttpResponse(result);
      expect(response.status).toBe(400);
      expect(response.headers.get("content-type")).toBe("application/json");
      expect(JSON.parse(await response.text())).toStrictEqual({
        error: `Missing required headers: ${missing}`,
      });
      expect(verifyAndReceive).not.toHaveBeenCalled();
    },
  );

  test("rejects a webhook with an invalid signature", async () => {
    const fn = createAzureFunction(app, { probot });
    const request = createRequest({
      ...validHeaders,
      "X-Hub-Signature-256": "sha256=invalid",
    });

    await expect(fn(request, new InvocationContext())).rejects.toThrow(
      "signature does not match",
    );
  });
});
