import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { JsonCatalogClient } from "@graph/json-client";
import { ExplorerShell } from "@graph/ui";

export const client = new JsonCatalogClient((file, signal) =>
  fetch(`/catalog-json-files/${file}`, {
    signal,
    cache: "no-store",
    redirect: "error",
  }),
);

const root = document.getElementById("root");
if (!root) throw new Error("Missing JSON test host root.");
createRoot(root).render(
  createElement(ExplorerShell, {
    client,
    hostLabel: "JSON test host",
    viewportLayout: true,
  }),
);
