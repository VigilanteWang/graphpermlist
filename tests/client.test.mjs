import test from "node:test";
import assert from "node:assert/strict";
import { createApiCatalogClient, CatalogApiError } from "@graph/api-client";

const source = {
  fileName: "example.json",
  sha256: "a".repeat(64),
  classificationVersion: "v1",
  excludedRscCount: 0,
  importedAt: "2026-11-30T00:00:00.000Z",
};
const definition = {
  id: "00000000-0000-4000-8000-000000000001",
  isEnabled: true,
  permissionType: "Application",
  title: "Read",
  description: "Read example",
  adminConsentRequired: true,
  DPApprovalRequired: false,
  securityApprovalRequired: true,
  OwnerApprovalRequired: null,
};
const row = {
  resourceId: "example",
  value: "Example.Read",
  category: "example",
  family: "Example",
  visibleTypes: ["Application"],
  definitions: [definition],
};
const metadata = { dataState: "ready", source };
const counts = { permissionCount: 1, definitionCount: 1 };
const responses = [
  {
    ...metadata,
    items: [
      {
        ...counts,
        resourceId: "example",
        displayName: "Example",
        browseMode: "family",
        totalDefinitionCount: 1,
        source,
      },
    ],
  },
  {
    ...metadata,
    ...counts,
    items: [
      {
        ...counts,
        category: "example",
        displayName: "Example",
        description: "Example",
      },
    ],
  },
  { ...metadata, ...counts, items: [row] },
  { ...metadata, item: row, allDefinitions: [definition] },
  { ...metadata, items: [{ category: "example", family: "Example" }] },
];

test("client encodes route segments and false filters without sending credentials", async () => {
  const calls = [];
  const client = createApiCatalogClient(
    "https://catalog.example/api/v1/",
    async (url, init) => {
      calls.push({ url, init });
      return Response.json(responses[calls.length - 1]);
    },
  );
  const abort = new AbortController();
  await client.resources(abort.signal);
  await client.categories("id", { showDisabled: false });
  await client.permissions("id", {
    permissionType: "Application",
    adminConsentRequired: false,
  });
  await client.detail("id", "Test/Scope.Read", { q: "read & write" });
  await client.families("id", "a b", abort.signal);
  assert.equal(calls[0].url, "https://catalog.example/api/v1/resources");
  assert.equal(calls[0].init.signal, abort.signal);
  assert.equal(calls[0].init.credentials, "omit");
  assert.match(calls[1].url, /showDisabled=false$/);
  assert.match(
    calls[2].url,
    /permissionType=Application&adminConsentRequired=false$/,
  );
  assert.match(calls[3].url, /Test%2FScope.Read\?q=read\+%26\+write$/);
  assert.equal(
    calls[4].url,
    "https://catalog.example/api/v1/resources/id/families?category=a+b",
  );
  assert.equal(calls[4].init.signal, abort.signal);
});

test("client preserves Nest HTTP errors and rejects network errors", async () => {
  const client = createApiCatalogClient("/api/v1", async () =>
    Response.json(
      { statusCode: 400, message: ["Invalid boolean"], error: "Bad Request" },
      { status: 400 },
    ),
  );
  await assert.rejects(
    client.resources(),
    (err) =>
      err instanceof CatalogApiError &&
      err.status === 400 &&
      err.message === "Invalid boolean",
  );
  const textClient = createApiCatalogClient(
    "/api/v1",
    async () =>
      new Response("Unavailable", {
        status: 503,
        statusText: "Service Unavailable",
      }),
  );
  await assert.rejects(textClient.resources(), (err) => err.status === 503);
  const offline = createApiCatalogClient("/api/v1", async () => {
    throw new TypeError("Offline");
  });
  await assert.rejects(offline.resources(), /Offline/);
});

test("client keeps HTTP status when an intermediary sends malformed JSON errors", async () => {
  for (const body of [null, {}, [], { message: 42 }, { message: [] }]) {
    const client = createApiCatalogClient("/api/v1", async () =>
      Response.json(body, { status: 502, statusText: "Bad Gateway" }),
    );
    await assert.rejects(
      client.resources(),
      (err) =>
        err instanceof CatalogApiError &&
        err.status === 502 &&
        err.message === "Bad Gateway",
    );
  }
});

test("client preserves generated source metadata without adding an import time", async () => {
  const { importedAt, ...file } = source;
  const generatedSource = { ...file, generatedAt: importedAt };
  const response = {
    ...responses[0],
    source: generatedSource,
    items: [{ ...responses[0].items[0], source: generatedSource }],
  };
  const client = createApiCatalogClient("/api/v1", async () =>
    Response.json(response),
  );
  assert.deepEqual(await client.resources(), response);
});

test("a missing family route reports its error without querying permissions", async () => {
  const calls = [];
  const familyUrl = "/api/v1/resources/test/families";
  const message = `Cannot GET ${familyUrl}`;
  const client = createApiCatalogClient("/api/v1", async (url) => {
    calls.push(url);
    return Response.json(
      { statusCode: 404, message, error: "Not Found" },
      { status: 404 },
    );
  });
  await assert.rejects(client.families("test"), { status: 404, message });
  assert.deepEqual(calls, [familyUrl]);
});

test("client checks success bodies for every query and nested definition", async () => {
  const calls = [
    (client) => client.resources(),
    (client) => client.categories("example"),
    (client) => client.permissions("example"),
    (client) => client.detail("example", "Example.Read"),
    (client) => client.families("example"),
  ];
  for (const [index, call] of calls.entries()) {
    const valid = responses[index];
    const client = createApiCatalogClient("/api/v1", async () =>
      Response.json(valid),
    );
    assert.deepEqual(await call(client), valid);
    for (const invalid of [null, [], {}, { ...valid, source: {} }]) {
      const bad = createApiCatalogClient("/api/v1", async () =>
        Response.json(invalid),
      );
      await assert.rejects(call(bad), /Invalid catalog API response/);
    }
  }
  const invalid = structuredClone(responses[3]);
  invalid.allDefinitions[0].isEnabled = "true";
  await assert.rejects(
    createApiCatalogClient("/api/v1", async () =>
      Response.json(invalid),
    ).detail("example", "Example.Read"),
    /Invalid catalog API response/,
  );
  for (const [field, wrongCase] of [
    ["DPApprovalRequired", "dpApprovalRequired"],
    ["securityApprovalRequired", "SecurityApprovalRequired"],
    ["OwnerApprovalRequired", "ownerApprovalRequired"],
  ]) {
    for (const value of [undefined, 0, "false"]) {
      const payload = structuredClone(responses[3]);
      const [entry] = payload.allDefinitions;
      if (value === undefined) entry[wrongCase] = entry[field];
      entry[field] = value;
      const client = createApiCatalogClient("/api/v1", async () =>
        Response.json(payload),
      );
      await assert.rejects(
        client.detail("example", "Example.Read"),
        /Invalid catalog API response/,
      );
    }
  }
  const empty = { dataState: "not-imported", source: null, items: [] };
  assert.deepEqual(
    await createApiCatalogClient("/api/v1", async () =>
      Response.json(empty),
    ).resources(),
    empty,
  );
});

test("client reports malformed success JSON and preserves cancellation", async () => {
  const invalid = createApiCatalogClient(
    "/api/v1",
    async () => new Response("<html>Login</html>"),
  );
  await assert.rejects(invalid.resources(), /Invalid catalog API response/);
  const abort = new AbortController();
  const error = new DOMException("Aborted", "AbortError");
  const client = createApiCatalogClient("/api/v1", async () => {
    abort.abort();
    return {
      ok: true,
      json: async () => {
        throw error;
      },
    };
  });
  await assert.rejects(
    client.resources(abort.signal),
    (value) => value === error,
  );
});
