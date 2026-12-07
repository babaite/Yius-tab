# Yiu's tab

安静、轻快的 Chrome 新标签页，由你的书签驱动。

[English](README.md)

Yiu's tab 把书签文件夹变成一个干净的图标网格。没有账号、没有信息流、没有多余的东西——只有你已经收藏的网站，配上清晰的图标、拖动排序，以及跟随系统的深浅色主题。

![Yiu's tab](docs/screenshots/newtab-light.png)

## 它能做什么

- **书签就是一切。** 在书签管理器的「其他书签 → Yiu's tab」文件夹里添加网站，网格会自动跟随。
- **需要时才取图标。** 网站默认显示彩色首字母；选择「网站图标」或「质量最佳」后才会获取，并缓存到本机，下次直接呈现。
- **随手就能调。** 拖动排序；Option / Alt 点击图标调整外观；Option / Alt + Shift 点击空白处删除网站。
- **可选同步。** 通过 WebDAV 把同一个标签页带到每台设备。默认关闭，凭据不会离开你的电脑。
- **中文、English、日本語、한국어。**

## 安装

需要 Chrome 139 或更高版本。

1. 从 [Releases](../../releases/latest) 下载最新的 zip。
2. 解压后打开 `chrome://extensions`，开启开发者模式。
3. 点击「加载已解压的扩展程序」，选择解压后的文件夹。
4. 打开新标签页，在「其他书签 → Yiu's tab」文件夹里添加网站。

更新时覆盖原文件夹中的文件并点击重新加载。更换加载目录会生成新的扩展 ID，并丢失现有设置。

## 隐私

本地优先。只有你主动开启同步后才会上传数据，详见 [PRIVACY.md](PRIVACY.md)。

## 反馈

遇到问题或有想法？欢迎提 Issue。

## 来源

本项目基于 [Bliphome](https://github.com/folletto/Bliphome)（Erin Casali）改造并大幅重写。使用 [BSD-2-Clause](LICENSE) 许可证；第三方声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
