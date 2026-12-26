# 艺用解剖 · Anatomy Studio

[在线体验](https://anatomyzone.cn/) · [模型与插图来源](site/credits.txt) · [Credits in English](site/credits-en.txt)

面向绘画和造型学习的交互式 3D 人体图谱。可以在同一视角对照骨骼与肌肉，或拖动角度滑块，观察抬臂、屈膝和前臂旋转时的形体变化。

An interactive 3D anatomy atlas for artists. Compare bones and muscles, explore shoulder, knee and forearm motion, and export labeled views. Switch to English with **EN** in the top right.

![艺用解剖的全身对照视图，左侧显示肌肉，右侧显示骨骼](preview.jpg)

## 本地运行

安装 Node.js 22 或更新版本，在终端执行以下命令。无需安装 npm 依赖，也无需构建。

```sh
git clone https://github.com/OliverMaker66/AnatomyStudio.git
cd AnatomyStudio
node server.cjs
```

在支持 WebGL 2 和 DecompressionStream 的浏览器中打开 [http://127.0.0.1:48128/](http://127.0.0.1:48128/)。Windows 用户也可以双击 **启动网站.cmd**。按 Ctrl+C 停止服务。

## 试一试

- 按 **/** 搜索「三角肌」或「femur」，点击结果定位结构。拖动旋转，滚轮缩放，按 **R** 重置视角。
- 切换到「肩胛运动」，在前举与侧举之间切换，观察同一角度下肌肉轮廓的变化。
- 切换写实、素描或扁平模式，调整标注后点击「保存图片」导出 PNG。

本项目用于艺术参考。运动轨迹和软组织变形是教学近似，结构名称与标注位置未经医学审校，不适用于临床判断。

## 源码与部署

| 路径 | 内容 |
| --- | --- |
| `site/index.html`、`site/app.js` | 页面入口、场景与交互 |
| `site/model.js`、`site/body-rig.js`、`site/motion.js` | 模型加载、姿势计算与动作控制 |
| `site/asset-data.js`、`site/assets/manifest.js` | 按需加载、解压和数据布局 |
| `site/assets/*.pack` | 预计算的模型和运动数据 |
| `server.cjs` | 仅监听本机的开发服务器 |

将 `site/` 目录的内容放入静态网站根目录即可部署。保留目录结构，使用 HTTP 或 HTTPS 访问。请将 `.pack` 作为二进制原样发送，浏览器会自行解压。不要给这些文件设置 `Content-Encoding: gzip`。

仓库包含前端源码和运行所需的数据，不包含离线解算工程、访问统计服务或访客数据。

## 许可与署名

- 本项目原创程序代码采用 [MIT 许可](LICENSE)。
- 解剖模型改编自 [Z-Anatomy](https://github.com/Z-Anatomy/Models-of-human-anatomy)（Gauthier Kervyn）和 [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/)（Kousaku Okubo，DBCLS）。改编模型、由其生成的解剖数据、缩略图、上方预览图及导出图按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 共享。再分发时请保留署名、来源、许可和修改说明。原始数据文件名与压缩包的映射见 [manifest.js](site/assets/manifest.js)。
- Three.js 与 OrbitControls 保留 [Three.js 许可](site/vendor/THREE-LICENSE.txt)。XPBD 相关代码保留 [PositionBasedDynamics 许可](site/vendor/PositionBasedDynamics-LICENSE.txt)。
- 其他素材的来源、改动和参考资料详见[中文制作说明](site/credits.txt)及 [English credits](site/credits-en.txt)。代码的 MIT 许可不覆盖模型、图像及第三方素材。
