// Load the production AMD module. Only the SharePoint page runtime and its
// externals are supplied here. Each instance runs the packaged Web Part class.
import React from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";

type Properties = { apiBaseUrl: string; catalogConfigPath?: string };
export interface MountOptions {
  user?: { loginName?: string; isAnonymousGuestUser?: boolean } | null;
  instanceId?: string;
  width?: number;
}
interface Instance {
  properties: Properties;
  domElement: HTMLElement;
  context: object;
  onInit(): Promise<void>;
  render(): void;
  onDispose(): void;
  onThemeChanged(theme: { isInverted: boolean }): void;
}
type WebPartConstructor = new () => Instance;
const instances = new Map<string, Instance>();
const firstFrames = new Map<
  string,
  {
    expanded: string | null;
    width: number;
    transitionDuration: string;
    gridDuration: string;
    gridProperty: string;
  }
>();
const firstFrameObservers = new Map<string, MutationObserver>();
const navSelector = '[role="navigation"][aria-label="Resources"]';
const defaultUser = {
  loginName: "test-user-a@example.test",
  isAnonymousGuestUser: false,
};
const reads: {
  id: string;
  path: string;
  cache?: string;
  credentials?: string;
  redirect?: string;
  signal?: AbortSignal | null;
}[] = [];
const v1 = {};
// The production ES5 subclass calls its base as a function.
function BaseClientSideWebPart() {}
BaseClientSideWebPart.prototype.onInit = () => Promise.resolve();
const externals: Record<string, unknown> = {
  react: React,
  "react-dom": ReactDOM,
  "react-dom/client": ReactDOMClient,
  "@microsoft/sp-webpart-base": { BaseClientSideWebPart },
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
  async mount(id: string, properties: Properties, options?: MountOptions) {
    let part = instances.get(id);
    if (!part) {
      part = new WebPart();
      const container =
        document.getElementById(id) ?? document.createElement("section");
      container.id = id;
      if (options?.width !== undefined)
        container.style.width = `${options.width}px`;
      if (!container.isConnected) document.body.append(container);
      part.domElement = container;
      part.properties = properties;
      part.context = {
        instanceId: options ? options.instanceId : id,
        pageContext: {
          web: { absoluteUrl: location.origin + "/sites/catalog" },
          user:
            options?.user === null ? undefined : (options?.user ?? defaultUser),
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
      await part.onInit();
      instances.set(id, part);
      firstFrames.delete(id);
      const mountedPart = part;
      const observer = new MutationObserver(() => {
        if (!container.querySelector(navSelector)) return;
        observer.disconnect();
        firstFrameObservers.delete(id);
        requestAnimationFrame(() => {
          if (instances.get(id) !== mountedPart) return;
          const nav = container.querySelector(navSelector);
          if (!nav?.parentElement) return;
          const grid = getComputedStyle(nav.parentElement);
          firstFrames.set(id, {
            expanded:
              nav
                .querySelector("button[aria-expanded]")
                ?.getAttribute("aria-expanded") ?? null,
            width: Math.round(nav.getBoundingClientRect().width),
            transitionDuration: getComputedStyle(nav).transitionDuration,
            gridDuration: grid.transitionDuration,
            gridProperty: grid.transitionProperty,
          });
        });
      });
      firstFrameObservers.set(id, observer);
      observer.observe(container, { childList: true, subtree: true });
    }
    part.properties = properties;
    part.render();
  },
  firstFrame(id: string) {
    return firstFrames.get(id);
  },
  theme(id: string, isInverted = true) {
    instances.get(id)!.onThemeChanged({ isInverted });
  },
  dispose(id: string) {
    const part = instances.get(id)!;
    firstFrameObservers.get(id)?.disconnect();
    firstFrameObservers.delete(id);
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
