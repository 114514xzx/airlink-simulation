[← 翼路智联](../README.md) · [仿真原理](./simulation.md)

# 开发与验证

## 本地开发

在项目根目录使用 Node.js 24。以下命令只用于开发，运行内置演示可以直接打开根目录的 `index.html`。

```sh
npm ci
npm run dev
```

开发服务器会输出预览地址。需要真实地图服务时，先构建，再单独运行 `node tools/tencent.cjs`，使用它输出的本机地址。[配置地图服务](./guide.md#地图服务)

```sh
npm test
npm run build
```

[开发模板](../src/index.html) 由 Vite 构建为两个相同的单文件入口 `index.html` 和 `dist/index.html`。请修改源文件后重新构建。更新第三方依赖时，先执行 `node tools/notices.cjs`，并保留[第三方许可说明](../THIRD_PARTY_NOTICES.txt)。

## 浏览器验证

安装 Microsoft Edge，执行 `npm ci --prefix tools` 安装浏览器检查依赖。构建后在根目录运行所需脚本。输出的本地截图保存在 `qa/`。

| 检查场景 | 命令 |
| --- | --- |
| 离线入口、旧书签、刷新、播放和暂停 | `node tools/entry-check.cjs` |
| 引导返回、跳过、保存重试、机队退场、主页转场和减弱动效 | `node tools/oobe-check.cjs` |
| 地图来源、外观和设置交互 | `node tools/settings-check.cjs` |
| 同城交接和回场 | `node tools/city-check.cjs` |
| 清空重布、算路与回场 | `node tools/stations-check.cjs` |
| 风压模型的 WebGL 和软件渲染 | `node tools/pressure-check.cjs`、`node tools/pressure-check.cjs --software` |
| 布站列表、键盘菜单、侧栏与移动端 | `node tools/sidebar-check.cjs`、`node tools/interface-check.cjs` |
| 动效、触屏、数字滚动和快速调参 | `node tools/motion-check.cjs`、`node tools/animate-ui-check.cjs`、`node tools/number-flow-check.cjs` |

同城和布站脚本可加 `--sdk` 加载当前地图源的真实底图。默认检查用模拟响应覆盖正常驾车规划和配额不足时的回退。首次设置检查使用模拟地图服务。

## 代码与素材

- [应用入口](../src/main.jsx) 管理首次配置与仿真主页。[首次设置](../src/Welcome.jsx) 负责步骤、输入和保存，[转场](../src/finishMotion.js) 负责机队退场以及从按钮展开主页。
- [同城界面](../src/City.jsx) 连接[路线规划](../src/cityNetwork.js)、[调度](../src/cityEngine.js)和[地图绘制](../src/cityMap.js)。[基础计算](../src/engine.js)、[坐标转换](../src/trip.js)与[镜头](../src/camera.js)分别负责风向、地图位置和跟随取景。
- [通用控件](../src/controls.jsx) 复用 Motion、Radix UI、Animate UI 和本地 Magic UI 组件。顶栏可用方向键、Home 和 End 切换视图，侧栏分组支持 Enter 和空格。系统或应用开启「减弱动态效果」时，读数直接更新。
- [资源目录](../assets/) 包含路网、车辆、风压数据、图标和字体子集。日常构建无需 Python 或 Blender。可通过 `tools/city-data.py`、`tools/vehicles.py`、`tools/fonts.py` 分别重新生成街道数据、车辆图片和字体子集。
- 离线地图与天气数据的许可见[首页](../README.md#数据与隐私)。界面使用 [Magic UI](https://github.com/magicuidesign/magicui/tree/3b75c0bc973ffd6d9b04701d5801f1dfe702e59a/apps/www/registry/magicui)、[Animate UI](https://animate-ui.com/docs)、[Motion](https://github.com/motiondivision/motion)、[NumberFlow](https://github.com/barvian/number-flow)、[Sonner](https://github.com/emilkowalski/sonner) 和 [Recharts](https://github.com/recharts/recharts)。Leaflet 和 Three.js 分别负责地图与三维场景。Lucide、Manrope 和 Noto Sans SC 等许可见[第三方说明](../THIRD_PARTY_NOTICES.txt)。

## 重新导出风压数据

重新导出需要完整的原始 XFlow 工程和 Python 环境，包含 NumPy、h5py、hdf5plugin。将下列示例中的 `./DataCar` 替换为工程目录。先生成起飞数据，再用同一机身网格生成风向增量。

```sh
python tools/xflow-takeoff.py ./DataCar
python tools/xflow-wind.py ./DataCar
npm run build
node tools/pressure-check.cjs
node tools/pressure-check.cjs --software
```

## 分享前检查

仅分享构建结果和项目所需的公开素材。排除本机地图配置、环境变量文件、浏览器缓存、测试日志和原始仿真工程。使用示例数据生成文档截图，避免展示个人位置和密钥。
