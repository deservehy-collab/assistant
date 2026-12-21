# 个人助手

一个零第三方框架的 Android 个人效率小工具：原生 WebView 壳 + 纯前端单页应用，数据全部保存在本机。

## 下载安装

- **APK 下载**：[个人助手.apk](https://github.com/deservehy-collab/assistant/raw/main/%E4%B8%AA%E4%BA%BA%E5%8A%A9%E6%89%8B.apk)
- 也可以在 [Releases](https://github.com/deservehy-collab/assistant/releases) 页面下载带版本号的安装包
- 系统要求：Android 10（API 29）及以上；首次启动请允许通知权限（用于任务提醒和通知栏常驻）

## 功能

- **今天**：按时段问候、今日进度、天气（默认杭州，可按当前位置更新）、迷你月历、今日任务 / 日程、倒数日摘要
- **任务**：标题支持换行、日期与时间、重复规则（每天 / 每个工作日 / 每周 / 每月）、置顶、拖拽排序、标记「没完成」
- **笔记**：纯文本笔记、关键词搜索、置顶、拖拽排序
- **日历**：农历、节日与放假安排，按日查看日程和任务；倒数日
- **提醒**：
  - 任务到点系统通知（支持 10 分钟后提醒）
  - 倒数日提前一天提醒
  - 通知栏常驻今日未完成任务，类似 12306 / 闹钟的常驻状态通知，不可划掉，全部完成后自动消失
- **工具**：
  - 链接收件箱：从分享文案中提取链接或正文，一键存为笔记 / 待办
  - 视频去水印：支持抖音、B 站，解析无水印直链并下载到 `下载/个人助手/`
  - 图片去水印：抖音图文链接解析无水印图片，保存到相册
- **菜单**：提醒开关、按当前位置更新天气、备份到文件 / 从备份恢复

## 技术栈

### Android 原生层（Java）

- 单 Activity + WebView 壳，无第三方 SDK
- `@JavascriptInterface` 桥接（`PAApp`）：闹钟同步、常驻通知、位置、文件选择、视频/图片下载、链接解析
- `AlarmManager` 精确闹钟 + `BroadcastReceiver`（含开机恢复）
- `NotificationManager` 通知渠道 / 常驻通知
- `MediaStore` 保存视频、图片与备份文件到系统下载或相册目录
- `HttpURLConnection` 直接调用抖音、B 站公开接口解析无水印直链

### 前端（WebView 内）

- 原生 HTML + CSS + JavaScript，无框架、无构建工具
- 单页应用，hash 路由，localStorage 持久化（key：`pa.data.v1`）
- 唯一第三方库：`vendor/lunar.js`（lunar-javascript 1.7.8，农历 / 节气）

### 构建与调试

- 不走 Gradle，直接使用 Android SDK 命令行工具链：`aapt2`、`javac`（JDK 17，source 8）、`d8`、`zipalign`、`apksigner`
- Node.js 零依赖本地预览服务（8000 端口，不缓存）

## 目录结构

```
assistant/
├─ index.html / style.css / app.js   前端页面、样式与业务逻辑
├─ vendor/lunar.js                   农历库
├─ server.js                         本地预览服务（默认 8000 端口）
├─ 个人助手.apk                       已构建的安装包
├─ dev.bat / preview.bat             Windows 快捷脚本
└─ android/
   ├─ AndroidManifest.xml
   ├─ build.sh                       一键构建脚本
   ├─ res/                           图标与资源
   └─ src/com/deserve/assistant/     Java 源码
      ├─ MainActivity.java           WebView 容器与 JS 桥接
      ├─ LinkParser.java             抖音 / B 站直链解析
      ├─ Alarms.java / AlarmReceiver.java / BootReceiver.java   提醒闹钟
      └─ Notifications.java          通知与常驻通知
```

## 本地运行与构建

### 浏览器预览

```bash
node server.js
# 打开 http://localhost:8000
```

### 构建 APK

需要：Android SDK（`platforms/android-34`、`build-tools/34.0.0`）、JDK 17、Git Bash（Windows）。构建前按本机路径修改 `android/build.sh` 顶部的 `SDK` 和 `JDK` 变量。

```bash
bash android/build.sh
# 产物：android/out/assistant.apk
```

### 安装到设备

```bash
adb install -r android/out/assistant.apk
adb shell am start -n com.deserve.assistant/.MainActivity
```

Windows 下也可以直接双击 `dev.bat`（构建并安装到已连接的 USB 设备）。

## 版本

当前版本：**2026.12.20**（versionCode 20261220），首个公开版本。

## 说明

- 数据全部保存在本机 WebView 的 localStorage 中，不会上传到任何服务器。
- 仅在解析 / 下载视频图片和更新天气时联网。
