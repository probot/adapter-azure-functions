/**
 * @param {import('probot').Probot} probot
 * @param {import('@azure/functions').HttpRequest} request
 * @param {import('@azure/functions').InvocationContext} context
 * @returns {Promise<{status: 200, jsonBody: {ok: true}} | {status: 400, jsonBody: {error: string}}>}
 */
export default async function azureFunction(probot, request, context) {
  const id = request.headers.get("X-GitHub-Delivery");
  const name = request.headers.get("X-GitHub-Event");
  const signature = request.headers.get("X-Hub-Signature-256");

  const missingHeaders = [];
  if (!id) missingHeaders.push("X-GitHub-Delivery");
  if (!name) missingHeaders.push("X-GitHub-Event");
  if (!signature) missingHeaders.push("X-Hub-Signature-256");

  if (missingHeaders.length > 0) {
    return {
      status: 400,
      jsonBody: {
        error: `Missing required headers: ${missingHeaders.join(", ")}`,
      },
    };
  }

  await probot.webhooks.verifyAndReceive({
    id,
    name,
    signature,
    payload: await request.text(),
  });

  return {
    status: 200,
    jsonBody: { ok: true },
  };
}
