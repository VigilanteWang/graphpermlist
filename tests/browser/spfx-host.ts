// Load the production AMD module. Only the SharePoint page runtime and its
// externals are supplied here. Each instance runs the packaged Web Part class.
import React from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";

type Properties = { apiBaseUrl: string; catalogConfigPath?: string };
interface Instance {
  properties: Properties;
  domElement: HTMLElement;
  context: object;
  render(): void;
  onDispose(): void;
  onThemeChanged(theme: { isInverted: boolean }): void;
}
type WebPartConstructor = new () => Instance;
const instances = new Map<string, Instance>();
const reads: {
  id: string;
  path: string;
  cache?: string;
  credentials?: string;
  redirect?: string;
  signal?: AbortSignal | null;
}[] = [];
const v1 = {};
const externals: Record<string, unknown> = {
  react: React,
  "react-dom": ReactDOM,
  "react-dom/client": ReactDOMClient,
  "@microsoft/sp-webpart-base": { BaseClientSideWebPart: function () {} },
  "@microsoft/sp-property-pane": {
    PropertyPaneTextField: (name: string) => ({ name }),
  },
  "@microsoft/sp-http": { SPHttpClient: { configurations: { v1 } } },
};
let WebPart: WebPartConstructor;
let delayed:
  { path: string; promise: Promise<void>; release: () => void } | undefined;
Object.assign(window, {
  define(
    _id: string,
    dependencies: string[],
    factory: (...args: unknown[]) => { default: WebPartConstructor },
  ) {
    WebPart = factory(
      ...dependencies.map((name) => {
        if (!(name in externals))
          throw new Error("Unknown SPFx external: " + name);
        return externals[name];
      }),
    ).default;
  },
});
const script = document.createElement("script");
script.src = "/stage4-web-part.js";
const harness = {
  mount(id: string, properties: Properties) {
    let part = instances.get(id);
    if (!part) {
      part = new WebPart();
      part.domElement = document.createElement("section");
      part.domElement.id = id;
      document.body.append(part.domElement);
      part.context = {
        pageContext: {
          web: { absoluteUrl: location.origin + "/sites/catalog" },
        },
        spHttpClient: {
          async get(url: string, configuration: unknown, options: RequestInit) {
            if (configuration !== v1)
              throw new Error("Missing SPHttpClient v1 configuration.");
            const path = new URL(url).pathname;
            reads.push({
              id,
              path,
              cache: options.cache,
              credentials: options.credentials,
              redirect: options.redirect,
              signal: options.signal,
            });
            const pause = delayed?.path === path ? delayed : undefined;
            // Simulate a delayed transport that ignores cancellation, once requested.
            const result = await fetch(
              url,
              pause ? { ...options, signal: undefined } : options,
            );
            if (pause) await pause.promise;
            return result;
          },
        },
      };
      instances.set(id, part);
    }
    part.properties = properties;
    part.render();
  },
  theme(id: string) {
    instances.get(id)!.onThemeChanged({ isInverted: true });
  },
  dispose(id: string) {
    const part = instances.get(id)!;
    part.onDispose();
    instances.delete(id);
  },
  reads() {
    return reads.map(({ signal, ...options }) => ({
      ...options,
      aborted: signal?.aborted,
    }));
  },
  delay(path: string) {
    let release!: () => void;
    const promise = new Promise<void>((resolve) => {
      release = resolve;
    });
    delayed = { path, promise, release };
  },
  resume() {
    delayed?.release();
    delayed = undefined;
  },
};
declare global {
  interface Window {
    spfx: typeof harness;
  }
}
script.onload = () => {
  window.spfx = harness;
};
document.head.append(script);
