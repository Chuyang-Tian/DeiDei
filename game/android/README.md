# 叠叠 Android 离线测试版 v0.6

用 Android WebView 载入本地页面，在 Web Worker 中通过 [Pyodide 0.27.7](https://github.com/pyodide/pyodide/tree/0.27.7) 运行原项目的 Python 规则与单人会话。支持建档、教程、单人对局和图鉴。好友联机保留在菜单第二项，尚未连接服务器。未申请网络权限。

![移动 Chromium 触控牌桌](touch.png)

## 相对 v0.2 的更新

准备页可选简单、标准、困难，默认标准。本机记住上次选择，再来一局沿用当前难度。简单随机选择合法招式，标准根据双方资源和上一拍调整攻防，困难使用原规则引擎试算组合，参考最近六拍识别出招习惯。每拍在玩家选择前锁定对手出招。教程维持原脚本。

大厅和擂台使用两段本地合成的原创循环音乐。进入后台暂停播放，音乐和操作音效可以分别调节。

![单人难度选择](difficulty.png)

## 构建与验证

已在 macOS 上使用 Node 24、Python 3、JDK 21、Android SDK Platform 34 和 Build Tools 35.0.0 构建。脚本使用 bash、patch 和 zip，默认 SDK 位于 ~/Library/Android/sdk，可通过 ANDROID_HOME 指定。以下命令从仓库根目录开始。

```sh
npm --prefix game/desktop ci
npm --prefix game/desktop run build
cd game/android
npm ci
bash build.sh
# 以下测试需要本机 Chrome
node tests/bridge.cjs
node tests/ui.cjs
node tests/interrupt.cjs
node tests/audio.cjs
node tests/difficulty.cjs
# 依次测试三档，每档对标准和随机策略各 300 局
for level in 0 1 2; do python3 tests/duel.py 300 "$level"; done
```

生成的 out/DeiDei.apk 使用本机生成的测试密钥。请保留 out/test.jks 以便覆盖安装，不要提交密钥。包名为 cn.deidei.androidtest。最低安装版本为 Android 9，建议使用新版系统 WebView。

## 维护边界

prepare.sh 在临时目录复制前端源文件并应用 mobile.patch，接入 TouchDeck.tsx、触屏返回逻辑和按需轮询。基于上游 01f6bc0，桌面源码变更时需重新检查补丁上下文。bridge.js 复用 profile.cjs 中的校验函数，损坏档案经确认后先备份再重建。退出或进程终止后不保留当前对局。

联机需另行实现 desktop.online、配置房间服务和网络权限并验证真实连接。图标使用本次绘制的矢量牌面。上游素材与署名见 [CREDITS](../../CREDITS.md)，Pyodide 及随附组件沿用各自许可。本次未发布安装包。
