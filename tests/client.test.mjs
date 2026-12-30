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
  dpApprovalRequired: false,
  securityApprovalRequired: true,
  ownerApprovalRequired: null,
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
    ["dpApprovalRequired", "DPApprovalRequired"],
    ["securityApprovalRequired", "SecurityApprovalRequired"],
    ["ownerApprovalRequired", "OwnerApprovalRequired"],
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

test("cache TTL starts after success, expires at five minutes and is not renewed by a hit", async (t) => {
  let now = 1_000;
  t.mock.method(Date, "now", () => now);
  const reading = Promise.withResolvers();
  const body = Promise.withResolvers();
  let calls = 0;
  const client = createApiCatalogClient("/api/v1", async () =>
    ++calls === 1
      ? {
          ok: true,
          json: () => {
            reading.resolve();
            return body.promise;
          },
        }
      : Response.json(responses[0]),
  );

  const first = client.resources();
  await reading.promise;
  now += 60_000;
  body.resolve(responses[0]);
  assert.deepEqual(await first, responses[0]);
  now += 5 * 60_000 - 1;
  assert.deepEqual(await client.resources(), responses[0]);
  assert.equal(calls, 1);
  now += 1;
  assert.deepEqual(await client.resources(), responses[0]);
  assert.equal(calls, 2);
});

test("each client owns its cache, including clients with the same base URL", async () => {
  const fetched = [];
  const fetcher = async (url) => {
    fetched.push(url);
    return Response.json(responses[0]);
  };
  for (const base of ["/one/api/v1", "/one/api/v1/", "/two/api/v1"]) {
    const client = createApiCatalogClient(base, fetcher);
    await client.resources();
    await client.resources();
  }
  assert.deepEqual(fetched, [
    "/one/api/v1/resources",
    "/one/api/v1/resources",
    "/two/api/v1/resources",
  ]);
});

test("cache holds 32 entries and evicts the least recently used entry", async () => {
  let calls = 0;
  const client = createApiCatalogClient("/api/v1", async () => {
    calls++;
    return Response.json(responses[2]);
  });
  const lookup = (index) => client.permissions("example", { q: String(index) });
  for (let index = 0; index < 32; index++) await lookup(index);
  await lookup(0);
  assert.equal(calls, 32);
  await lookup(32);
  await lookup(0);
  assert.equal(calls, 33);
  await lookup(1);
  assert.equal(calls, 34);
});

test("cache keys normalize equivalent queries and isolate routes, resources, details and filters", async () => {
  const fetched = [];
  const routeFixtures = new Map([
    ["resources", responses[0]],
    ["categories", responses[1]],
    ["permissions", responses[2]],
    ["families", responses[4]],
  ]);
  const client = createApiCatalogClient("/api/v1", async (url) => {
    fetched.push(url);
    const route = url.split("?")[0].split("/").at(-1);
    return Response.json(routeFixtures.get(route) ?? responses[3]);
  });
  const permissions = (query) => client.permissions("example", query);
  const queries = [
    [() => client.resources(), 0],
    [() => client.categories("example"), 1],
    [() => permissions(), 2],
    [() => client.permissions("other"), 2],
    [() => client.detail("example", "Example.Read"), 3],
    [() => client.detail("example", "Example.Write"), 3],
    [() => client.families("example"), 4],
    [() => client.families("example", "Example"), 4],
    [() => permissions({ q: "read" }), 2],
    [() => permissions({ category: "example" }), 2],
    [() => permissions({ family: "Example" }), 2],
    [() => permissions({ permissionType: "Application" }), 2],
    [() => permissions({ adminConsentRequired: false }), 2],
    [() => permissions({ showDisabled: true }), 2],
    [() => permissions({ q: "read", permissionType: "Application" }), 2],
  ];
  for (const [index, [query, fixture]] of queries.entries()) {
    assert.deepEqual(await query(), responses[fixture]);
    assert.deepEqual(await query(), responses[fixture]);
    assert.equal(fetched.length, index + 1);
  }
  await permissions({ q: "" });
  await permissions({ showDisabled: false });
  await permissions({ q: "", showDisabled: false });
  await permissions({ permissionType: "Application", q: "read" });
  assert.equal(fetched.length, queries.length);
  assert.ok(fetched.some((url) => url.endsWith("?adminConsentRequired=false")));
});

test("cache retains a ready empty result and checks again after not-imported", async () => {
  const notImported = { dataState: "not-imported", source: null, items: [] };
  const empty = {
    ...metadata,
    permissionCount: 0,
    definitionCount: 0,
    items: [],
  };
  let calls = 0;
  const client = createApiCatalogClient("/api/v1", async () =>
    Response.json(++calls === 1 ? { ...empty, ...notImported } : empty),
  );
  assert.deepEqual(await client.permissions("example"), {
    ...empty,
    ...notImported,
  });
  assert.deepEqual(await client.permissions("example"), empty);
  assert.deepEqual(await client.permissions("example"), empty);
  assert.equal(calls, 2);
});

test("failed network, HTTP, JSON and validation attempts can retry the same query", async () => {
  const attempts = [
    () => {
      throw new TypeError("Offline");
    },
    () => Response.json({ message: "Unavailable" }, { status: 503 }),
    () => new Response("<html>Login</html>"),
    () => Response.json({ ...responses[0], source: {} }),
    () => Response.json(responses[0]),
  ];
  let calls = 0;
  const client = createApiCatalogClient("/api/v1", async () =>
    attempts[calls++](),
  );
  await assert.rejects(client.resources(), /Offline/);
  await assert.rejects(client.resources(), { status: 503 });
  await assert.rejects(client.resources(), /Invalid catalog API response/);
  await assert.rejects(client.resources(), /Invalid catalog API response/);
  assert.deepEqual(await client.resources(), responses[0]);
  assert.deepEqual(await client.resources(), responses[0]);
  assert.equal(calls, attempts.length);
});

test("an already aborted signal rejects even when a cache entry is available", async () => {
  let calls = 0;
  const client = createApiCatalogClient("/api/v1", async () => {
    calls++;
    return Response.json(responses[0]);
  });
  await client.resources();
  await assert.rejects(client.resources(AbortSignal.abort()), {
    name: "AbortError",
  });
  assert.deepEqual(await client.resources(), responses[0]);
  assert.equal(calls, 1);
});

test("canceling one pending request leaves another request for the same key independent", async () => {
  const pending = [Promise.withResolvers(), Promise.withResolvers()];
  const signals = [];
  const client = createApiCatalogClient("/api/v1", async (_url, { signal }) => {
    signals.push(signal);
    return pending[signals.length - 1].promise;
  });
  const first = new AbortController();
  const second = new AbortController();
  const canceled = client.resources(first.signal);
  const other = client.resources(second.signal);
  assert.deepEqual(signals, [first.signal, second.signal]);
  const rejected = assert.rejects(canceled, { name: "AbortError" });
  first.abort();
  pending[0].resolve(Response.json(responses[0]));
  await rejected;
  pending[1].resolve(Response.json(responses[0]));
  assert.deepEqual(await other, responses[0]);
  assert.deepEqual(await client.resources(), responses[0]);
  assert.equal(signals.length, 2);
});

for (const evict of [false, true]) {
  test(`an older response cannot replace a newer cached result${evict ? " after eviction" : ""}`, async () => {
    const earlier = Promise.withResolvers();
    const later = Promise.withResolvers();
    const payload = (fileName) => ({
      ...responses[2],
      source: { ...source, fileName },
    });
    let calls = 0;
    const client = createApiCatalogClient("/api/v1", async () => {
      calls++;
      if (calls === 1) return earlier.promise;
      if (calls === 2) return later.promise;
      return Response.json(payload("fresh.json"));
    });
    const olderRequest = client.permissions("example");
    const newerRequest = client.permissions("example");
    later.resolve(Response.json(payload("newer.json")));
    assert.deepEqual(await newerRequest, payload("newer.json"));
    if (evict) {
      for (let index = 0; index < 32; index++) {
        await client.permissions("example", { q: String(index) });
      }
    }
    earlier.resolve(Response.json(payload("older.json")));
    assert.deepEqual(await olderRequest, payload("older.json"));
    assert.deepEqual(
      await client.permissions("example"),
      payload(evict ? "fresh.json" : "newer.json"),
    );
    assert.equal(calls, evict ? 35 : 2);
  });
}

test("cached detail snapshots isolate caller changes to nested definitions", async () => {
  let calls = 0;
  const client = createApiCatalogClient("/api/v1", async () => {
    calls++;
    return Response.json(responses[3]);
  });
  const lookup = () => client.detail("example", "Example.Read");
  const first = await lookup();
  first.source.fileName = "changed.json";
  first.item.definitions[0].description = "changed";
  const hit = await lookup();
  assert.deepEqual(hit, responses[3]);
  hit.allDefinitions[0].title = "changed";
  hit.item.visibleTypes.pop();
  assert.deepEqual(await lookup(), responses[3]);
  assert.equal(calls, 1);
});

test("cancellation during body reading skips the cache and allows a retry", async () => {
  const abort = new AbortController();
  let calls = 0;
  const client = createApiCatalogClient("/api/v1", async () => {
    if (++calls > 1) return Response.json(responses[0]);
    return {
      ok: true,
      json: async () => {
        abort.abort();
        return {};
      },
    };
  });
  await assert.rejects(client.resources(abort.signal), { name: "AbortError" });
  assert.deepEqual(await client.resources(), responses[0]);
  assert.deepEqual(await client.resources(), responses[0]);
  assert.equal(calls, 2);
});
