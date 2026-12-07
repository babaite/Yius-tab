# 数据与隐私 / Data and privacy

- **书签。** 扩展只读取并管理专属的 Yiu's tab 书签文件夹，并把它作为网站列表；无关书签不会进入网站列表或同步。  
  **Bookmarks.** The extension reads and manages only its dedicated “Yiu's tab” bookmark folder and treats it as the site list. Unrelated bookmarks are never included or synced.
- **本地数据。** 外观设置、排序、图片和缓存保存在扩展本地存储中。  
  **Local data.** Appearance settings, ordering, artwork, and caches live in the extension's local storage.
- **图标请求。** 未配置网站默认只显示首字母。选择「网站图标」或「质量最佳」时，扩展访问该网站及其 HTML / Web App Manifest 声明的图标，以及 Google 产品的官方 `gstatic.com` 图标；选择第三方服务时，向配置的接口发送域名或网址；选择 App Store 时向 Apple 请求匹配结果和图片。请求不携带浏览器 Cookie 或账号凭据。  
  **Icon requests.** Unconfigured sites show a colored letter by default. When you choose “Website icon” or “Best quality”, the extension visits the site and the icons declared in its HTML / Web App Manifest, plus official `gstatic.com` artwork for recognized Google products. Third-party sources receive the domain or URL; App Store lookups go to Apple. Requests carry no browser cookies or account credentials.
- **WebDAV。** 默认关闭。启用后，书签网址、配置和图片会发送到你指定的服务器。账号与应用密码不进入配置备份、同步日志或云端配置；选择记住凭据时，使用 AES-GCM 加密，密钥以不可导出的 CryptoKey 单独保存在 IndexedDB，密文单独保存在扩展本地存储。  
  **WebDAV.** Disabled by default. When enabled, bookmark URLs, configuration, and artwork are sent to the server you specify. Credentials are excluded from backups, sync logs, and cloud configuration. Remembered credentials are encrypted with AES-GCM using a separate non-extractable CryptoKey in IndexedDB; the ciphertext lives in local storage.
- **备份。** 导出的 JSON 包含网站列表、配置和图片，由你自行保管。  
  **Backups.** Exported JSON contains your sites, configuration, and images, and is yours to keep.
- **权限。** `bookmarks` 读取专属文件夹，`storage` 保存本地配置，`alarms` 驱动后台同步，`offscreen` 观察系统主题。默认只授权 Google 图标、Favicon.im 和 Apple App Store 三个固定服务；其余网站图标和自定义 WebDAV 在使用时按需请求。  
  **Permissions.** `bookmarks` for the dedicated folder, `storage` for local configuration, `alarms` for background sync, and `offscreen` for observing the system theme. Only Google icons, Favicon.im, and the Apple App Store are granted up front; other sites and custom WebDAV hosts are requested on demand.
- **遥测。** 本项目没有开发者自有的遥测、广告或数据收集端点。  
  **Telemetry.** This project operates no analytics, advertising, or data-collection endpoint.
