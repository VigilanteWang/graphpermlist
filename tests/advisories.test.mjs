import assert from "node:assert/strict";
import test from "node:test";
import { compare, findings } from "../scripts/check-advisories.mjs";

const path = "node_modules/sample";
const packages = { [path]: { version: "1.0.0" } };
function report(severity = "moderate") {
  return {
    auditReportVersion: 2,
    metadata: { vulnerabilities: { total: 2 } },
    vulnerabilities: {
      parent: { nodes: ["node_modules/parent"], via: ["sample"] },
      sample: {
        nodes: [path],
        via: [
          {
            severity,
            url: "https://github.com/advisories/GHSA-test-1234-5678",
          },
        ],
      },
    },
  };
}

test("audit compares direct advisories by scope, severity and locked installation", () => {
  const current = findings(report(), packages);
  assert.deepEqual(
    [...current],
    ["GHSA-test-1234-5678 moderate node_modules/sample@1.0.0"],
  );
  assert.deepEqual(compare(current, current), {
    known: [...current],
    added: [],
    removed: [],
  });
  assert.deepEqual(compare(current, new Set()).added, [...current]);
  assert.deepEqual(compare(new Set(), current).removed, [...current]);
  assert.equal(
    compare(findings(report("high"), packages), current).added.length,
    1,
  );
  assert.equal(
    compare(findings(report(), { [path]: { version: "1.1.0" } }), current).added
      .length,
    1,
  );
});

test("audit fails closed on registry errors, incomplete reports or missing lock entries", () => {
  assert.throws(() => findings({ error: "unavailable" }, packages));
  assert.throws(() => findings(report(), {}));
  assert.throws(() => findings({ ...report(), vulnerabilities: {} }, packages));
  const invalid = report();
  invalid.vulnerabilities.sample.via = ["parent"];
  assert.throws(() => findings(invalid, packages));
});
