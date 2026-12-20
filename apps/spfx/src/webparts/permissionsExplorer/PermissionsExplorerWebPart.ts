/** 在 SharePoint 页面启动目录 Web Part，管理当前实例的 React root、选源配置和导航偏好键。 */
import * as React from "react";
import { createRoot, type Root } from "react-dom/client";
import { BaseClientSideWebPart } from "@microsoft/sp-webpart-base";
import {
  PropertyPaneTextField,
  type IPropertyPaneConfiguration,
} from "@microsoft/sp-property-pane";
import type { IReadonlyTheme } from "@microsoft/sp-component-base";
import {
  SharePointCatalogHost,
  type SharePointFileReader,
} from "../../catalog/SharePointCatalogHost";
import { makeNavPreferenceKey } from "../../catalog/navPreference";
import { createSharePointFileReader } from "../../catalog/sharePointFileReader";

/** Web Part 的可配置属性；未设置选源文件时使用 apiBaseUrl 直接连接目录 API。 */
export interface IPermissionsExplorerWebPartProps {
  apiBaseUrl: string;
  catalogConfigPath?: string;
}

/** 页面上的单个目录实例，独立维护 React root、读取入口、主题和导航偏好键。 */
export default class PermissionsExplorerWebPart extends BaseClientSideWebPart<IPermissionsExplorerWebPartProps> {
  private _root: Root | undefined;
  private _readFile: SharePointFileReader | undefined;
  private _themeMode: "light" | "dark" = "light";
  private _navPreferenceKey: string | undefined;

  /** SPFx 的实例初始化入口，首次渲染前准备当前用户和实例专用的导航偏好键。 */
  protected override async onInit(): Promise<void> {
    await super.onInit();
    const user = this.context.pageContext.user;
    this._navPreferenceKey = await makeNavPreferenceKey(
      user?.loginName,
      this.context.instanceId,
      user?.isAnonymousGuestUser !== false,
    );
  }

  /** 渲染当前配置，配置变更时重新挂载宿主以取消旧请求并隔离 client。 */
  public render(): void {
    if (!this._root) this._root = createRoot(this.domElement);
    if (!this._readFile)
      this._readFile = createSharePointFileReader(
        this.context.spHttpClient,
        this.context.pageContext.web.absoluteUrl,
      );
    this._root.render(
      React.createElement(SharePointCatalogHost, {
        key: JSON.stringify([
          this.properties.catalogConfigPath?.trim()
            ? ""
            : this.properties.apiBaseUrl,
          this.properties.catalogConfigPath,
        ]),
        webUrl: this.context.pageContext.web.absoluteUrl,
        apiBaseUrl: this.properties.apiBaseUrl,
        catalogConfigPath: this.properties.catalogConfigPath,
        readFile: this._readFile,
        themeMode: this._themeMode,
        navPreferenceKey: this._navPreferenceKey,
      }),
    );
  }

  /** 实例销毁时卸载组件，由 React effect 和共享查询 Hook 取消所有等待。 */
  protected onDispose(): void {
    this._root?.unmount();
    this._root = undefined;
    this._readFile = undefined;
  }

  /** 主题变更时保留 client 和目录状态，并即时更新当前界面。 */
  protected onThemeChanged(theme: IReadonlyTheme | undefined): void {
    this._themeMode = theme?.isInverted ? "dark" : "light";
    if (this._root) this.render();
  }

  /** 页面编辑者的属性面板。数据源由文件指定，浏览目录时不提供选源开关。 */
  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    return {
      pages: [
        {
          groups: [
            {
              groupName: "Catalog configuration",
              groupFields: [
                PropertyPaneTextField("catalogConfigPath", {
                  label:
                    "Catalog configuration path (optional, relative to this web or server-relative)",
                }),
                PropertyPaneTextField("apiBaseUrl", {
                  label:
                    "API base URL (including /api/v1; used when configuration path is empty)",
                }),
              ],
            },
          ],
        },
      ],
    };
  }
}
