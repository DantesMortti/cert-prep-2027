# 🎯 2027 方案 A 双证通关系统（软考高项 · 第4版 + CDGA 数据治理）

[![Deploy Web PWA](https://github.com/DantesMortti/cert-prep-2027/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/DantesMortti/cert-prep-2027/actions/workflows/deploy-pages.yml)
[![Build Android APK](https://github.com/DantesMortti/cert-prep-2027/actions/workflows/build-android-apk.yml/badge.svg)](https://github.com/DantesMortti/cert-prep-2027/actions/workflows/build-android-apk.yml)

专为金融科技 / 银行软件研发与质量测试从业者打造的 **2027 年“上半年软考高级（信息系统项目管理师·第4版）+ 下半年 CDGA（数据治理工程师·DAMA-DMBOK2）”** 从头到尾备考总纲与**手机安卓 App ↔ 电脑 Web/桌面端双向云同步刷题系统**。

---

## 🚀 三端入口与快速安装

1. **🌐 在线 Web / 电脑桌面端 PWA（免安装即开即用）**：
   * 直接访问：**https://dantesmortti.github.io/cert-prep-2027/**
   * 在电脑 Edge / Chrome 浏览器打开后，点击地址栏右侧的 **“安装应用”** 图标（或页面内【云同步】→【一键安装为电脑桌面端应用】），即可固定到桌面与任务栏，断网亦可离线运行。
2. **📱 安卓手机原生 App（晚间护眼刷题专版）**：
   * 前往 **[GitHub Releases 最新版本页面](https://github.com/DantesMortti/cert-prep-2027/releases/latest)** 下载 **`CertPrep2027-Android-v1.2.apk`** 安装到手机。
   * 内置完整 **699 道双证精校题库（高项 591 题 = 374 道 2023–2026 精校真题 + 142 道第 4 版高阶情境/重难点计算模拟题 + 75 道 2027 标准押题预测密卷；CDGA 108 题）**，晚间 20:00 后自动开启**深色护眼模式（Slate Night Theme）**与底部单手拇指导航。
3. **💻 Windows 本地一键启动**：
   * 克隆仓库后双击根目录下的 `启动本地桌面端.bat` 即可在本地 `http://localhost:8765` 运行。

---

## 🧠 培训专家级五大核心功能

* **双证一体无缝切换**：顶部一键切换 `📘 软考高项 (5月)` 与 `📗 CDGA (9月)`，自带考期倒计时与分模块掌握度诊断条。
* **🌙 晚间 15 题微刷闯关**：专为工作日睡前 15–20 分钟手机单手刷题设计，按 **60% 未做新题 + 40% 待复习错题** 智能混排，刷完自动触发云同步。
* **🔥 3 连对错题毕业制**：告别死水错题本——答错自动归零入库，必须在不同轮次**连续答对 3 次**才正式“毕业”，精准焊死薄弱考点。
* **⏱️ 全真限时模考舱**：严格还原高项（75 题 / 150 分钟 / 45 分及格）与 CDGA（100 题 / 100 分钟 / 60 分及格）考场标准，交卷即时出分并将未答对题纳入错题本。
* **🗂️ 随身速记闪卡 + 📅 45 周全景打卡路线**：涵盖高项 49 个过程、8 大绩效域、计算公式、大型银行研发项目 2400 字论文首尾背诵卡，以及 CDGA 六大 10 分核心章语境卡与双证防混对比卡（如高项国标 DCMM 五级 vs DAMA DMMA 六级）。

---

## ☁️ 手机 ↔ 电脑 双向无损云同步（私有加密 Gist）

本仓库为公开库，**切勿将任何 Token 提交进代码**。本系统采用无服务器的 **GitHub Secret Gist 私有云同步机制**：

1. 登录你的 GitHub → `Settings` → `Developer settings` → `Personal access tokens` → `Tokens (classic)` → 生成一个**仅勾选 `gist` 权限**的 Token。
2. 在**电脑端**与**手机安卓 App 端**底部打开 `【云同步】` 页签，各粘贴一次该 Token（仅保存在设备本地 `localStorage`）。
3. 系统会自动发现你账号下的 `cert_prep_2027_sync.json` 私有 Gist，采用 **CRDT 时间戳 + 并集无损合并算法**，即使手机与电脑离线各自刷题，联网后也会自动合并做题记录、错题熟练度、每日打卡天数与 45 周路线勾选状态，绝不互相覆盖！

---

## 📚 2027 方案 A 核心备考文档库（`docs/`）

* **[2027 方案 A（高项 + CDGA）全年 45 周通关总纲](./docs/2027_Scheme_A_Master_Plan.md)**
* **[大型商业银行软件研发项目高项论文模板与 2020–2026 真题全集](./docs/Gaoxiang_Thesis_Templates.md)**
* **[CDGA（DAMA-DMBOK2）全 17 章权重攻略与 60 分必过宝典](./docs/CDGA_DMBOK2_Core_Guide.md)**

---

## 📄 开源协议

本项目基于 [MIT License](./LICENSE) 开源分享，祝 2027 年一战双证通关！

