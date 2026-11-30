# 数据与隐私 / Data and privacy

- 书签：扩展读取并管理专属 Yiu's tab 文件夹，显示其中的网站，并在用户开启同步后同步该文件夹。无关书签不作为扩展网站列表同步。
- 本地数据：外观设置、排序、图片和缓存保存在扩展本地存储中。
- 图标请求：未配置网站默认只显示首字母，不主动请求图标。用户选择“网站图标”或“质量最佳”时，扩展访问该网站、其 HTML/Web App Manifest 声明的图标资源，以及 Google 产品的官方 `gstatic.com` 品牌图标；选择第三方图标服务时，向配置的接口发送域名或网址；选择 App Store 时向 Apple 请求匹配结果和图片。请求不携带浏览器 Cookie 或账号凭据。
- WebDAV：默认关闭。启用后，书签网址、配置和图片发送到用户指定的服务器。账号和应用密码不进入配置备份、同步日志或云端配置；如选择记住凭据，则使用 AES-GCM 加密，密钥以不可导出的 CryptoKey 单独保存在 IndexedDB，密文单独保存在扩展本地存储。
- 备份：导出的 JSON 包含网站列表、配置和图片，用户自行保管。
- 权限：`bookmarks` 用于专属书签文件夹；`storage` 用于本地配置；`alarms` 用于后台同步；`offscreen` 用于观察系统主题。默认仅授权 Google 图标、Favicon.im 和 Apple App Store 三个固定服务；任意网站图标访问与自定义 WebDAV 使用可选主机权限，在用户操作时按需请求。
- 本项目未设置开发者自有的遥测、广告或数据收集端点。

The extension stores configuration and artwork locally. Unconfigured websites do not trigger network icon acquisition. External requests are limited to user-requested icon acquisition, official artwork for recognized Google products, and user-configured WebDAV synchronization. Icon requests omit browser cookies and credentials. WebDAV is disabled by default, and credentials are excluded from exported and cloud configuration. Remembered credentials are encrypted with AES-GCM using a separate non-extractable key stored in IndexedDB. Backups contain website information and images. Local icon and sync diagnostics contain hosts, stages, status codes and timestamps but no credentials or full request URLs. No developer-operated analytics or telemetry endpoint is configured.
