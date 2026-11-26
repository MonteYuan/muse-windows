# Muse for Windows

非官方桌面客户端，和 Mac 客户端一样的思路：

- 里面是网页版 https://muse.ai，登录和聊天跟网页版完全一样
- 外面加一层原生壳（Electron），才有了桌面应用的样子

Muse 本身归 Meta 所有，本项目只是一个打开 muse.ai 的桌面壳，不含任何官方代码。

## 功能（对标 Mac 版）

| Mac 版 | Windows 版 |
|---|---|
| 菜单栏图标 | 右下角托盘图标，点开有打开 Muse、快速聊天、退出 |
| Option+空格快速聊天 | Alt+空格 / Ctrl+Alt+M 呼出 480×640 小窗口，Esc 隐藏 |
| 悬浮按钮 | 托盘菜单可开/关，默认关（和 Mac 一样默认关） |
| 开机启动 | 托盘菜单可开/关 |
| 记住窗口大小位置 | 自动记住 |
| 关闭窗口不退出 | 点右上角关闭是收到托盘，托盘菜单选退出才是真退出 |
| 检查更新 | 托盘菜单打开 GitHub Releases 页 |

Mac 的按住 fn 键到处语音输入，Windows 上没有等价物，改用聊天框里的麦克风，或系统 Win+H 语音输入。

## 安装

1. 去右侧 Releases 或 Actions 里的 `muse-windows-installer` 下载 `Muse-Windows-Setup-1.0.0.exe`
2. 双击安装，一路下一步
3. 打开后用原来的 Muse 账号登录 muse.ai 即可

还有一个绿色免安装版 `Muse-Windows-Portable-1.0.0.exe`，双击就能用。

## 自己编译

```bash
python3 scripts/make-icon.py   # 生成图标，仓库里不存二进制图标
npm install
npm run dist
# 产物在 dist/ 里
```

需要 Windows 电脑，或 GitHub Actions 的 `windows-latest`。
