# 翼路智联 · 车机协同仿真平台

如使用压缩包，请先解压，再用 Chrome 或 Edge 双击打开根目录的 **`index.html`**。`dist/index.html` 是相同的独立网页，带到赛场时任选一个 HTML 文件复制即可。地形、街道、字体、车辆和 3D 巡查都在文件中。在线更新街道路网和导入当地风况需要联网。

## 一分钟答辩演示

1. 点击右上角全屏，将底部播放速度改为 **2×**。保持初始车流 1,850 辆/h、东南风 4.5 m/s，点击「开始仿真」。这一轮大约需要 29 秒。
2. 货车从 72 km/h 减速至 9 km/h 后低速跟车，U-01 从移动的货车起飞。点击地图右下角的 **「3D 巡查」**，将镜头从斜视切到俯视，对比拥堵车道与对向车道。需要停留讲解时，点底部「暂停仿真」。暂停时也可切换镜头和调整车流。讲解完恢复拥堵参数，再点「继续仿真」。
3. 点「返回地图」或按 Esc 可提前收起大图。巡查结束后画面自动关闭。确认拥堵并放飞后，地图切回全局视野，展示 U-02、U-03 分赴汤院村和梧桐下村。点击 T-01 可查看实时位置、车速及回收目标，点击无人机可查看状态和航程，右上角可查看任务日志。
4. 点击播放键旁的回转箭头回到起点，进入「交通路况」选择「畅通」。再次启动，货车直接通过。也可以在启动前改换监测路段。
5. 有时间再展示强风。恢复默认参数，进入「低空风场」选择「强风」，开始仿真。货车继续跟车，无人机暂缓放飞。切回「常风」恢复巡查。在配送途中切换强风会召回在空机组，风速下降且仍在放飞路段时补送未完成任务，错过放飞窗口则转由公路运输。

「自动调度」关闭后，需在地图提示中分别确认巡查与配送。等待确认时货车继续前进，驶过监测点仍未派出巡查机时将跳过巡查。需要停留讲解时可暂停仿真。底部回转箭头保留参数重新开始，右侧「重置」恢复默认参数并清空本轮记录。支持滚轮、拖动、地图缩放按钮、地点菜单和方向键。按电脑横屏答辩场景设计，建议使用 1366×768 或 1920×1080。

「图层」里的「在线街道」会先显示内置路网，再更新视野内的矢量数据。离线、超时或服务拒绝请求时仍可查看街道。恢复网络后，先选「山地地形」再选「在线街道」即可重试。

## 现场解释范围

- 福州闽江沿线地形、河流、村庄和道路依据公开地理数据绘制。G70 路线做了简化，货车位置、配送点与任务均为情景设定。图标大小和车辆密度便于投屏辨认，不按实地比例。
- 货车速度由路况与车辆加减速决定。非拥堵稳定车速设为 60–72 km/h，驶出影响路段后巡航 72 km/h。解堵不会直接触发进站。每架无人机完成任务或被召回后，按自身位置、风况、飞行速度和货车沿 G70 的预计行程寻找入口前首个可会合点。路线上闪动的圆点表示预计会合位置。抵达预判点后还需与货车实际相遇，才进入随车降落。
- 返航中每 5 个模拟秒更新预判，车流、监测路段或风况改变时在下一仿真步立即重算。能追上的机优先追车，赶不上的机前往竹岐。若入口前所有机都能追上，自动取消进站。到达入口时若仍有未能会合或尚未完成投送的机，才驶入服务区，进场后减速停车。编队与详情按每架机显示回收目标和距离。
- 演示两种决策时，先保持默认参数运行到「两处物资均已送达」，暂停并把流量改为 1,050 辆/h、风向调成西北风、风速保留 4.5 m/s。恢复后可观察 U-02 赴竹岐、U-03 追车。随即把西北风调到 9.9 m/s，两机均能追上，货车继续巡航。使用 1× 便于讲解。
- [闽侯县县域综合交通专项规划](https://www.minhou.gov.cn/xjwz/zwgk/fgwj/zfbwj/202412/P020241216559811003203.pdf#page=40)记载了竹岐服务区与 G70、金水湖的相对位置。地图在金水湖附近标出服务区，具体入口、内部车道、停放位置和无人机回收均为示意，没有实际导航或作业用途。地图自动保持货车可见，手动拖动后可点「恢复全局视野」重新启用。演示在回收完成时定格末帧。随车起降只作为软件仿真假设，未做实车验证。
- 3D 画面是基于所选监测路段中心线的模拟机载视角。镜头运动与巡查机起飞、飞行、扫描同步。监测方向的车速与密度由流量参数驱动，对向车流用于参照。车辆、道路设施、植被和水面为程序化建模，镜头范围及车辆运动时间经过演示缩放。画面没有接入实拍视频，也未进行逐车实测。浏览器支持 WebGL 2 时采用完整场景，否则使用简化的软件渲染。
- 车流滑块驱动分段速度、车流表现和派单触发。低于 1,000 辆/h 为畅通，1,000 至不足 1,600 为缓行，达到 1,600 时触发拥堵响应。路况未经交通平台实况校核。
- 1× 对应每秒 24 秒模拟时间。计时显示模拟分、秒。横向飞行按曲线路径积分，巡查及配送基础空速分别设为 19 和 16 m/s，沿路径叠加来风的切向分量，地速下限取 3 m/s。风向按来向给出，箭头标示吹去的方向。默认采用均匀风，粒子用于表达方向与强弱。
- 在「低空风场」点「当地风况」可将所选监测路段附近的 [Open-Meteo](https://open-meteo.com/en/docs) 当前 10 米模型风导入场景，显示当地时间（月日与时分，UTC+8）。请求使用场景坐标，与使用者的位置无关。请求失败保留原参数。手动调节风速或风向即可切回自定义风况。
- 10 m/s 是可复现的演示阈值。航线不校核空域、障碍物、地形净空、能耗和飞行许可。页面演示调度逻辑，不连接无人机设备。车顶三机气动干扰研究依旧以独立的 XFlow 算例为依据，本程序没有调用求解器或使用其载荷结果推导放飞条件。

## 项目维护

开发环境使用 Node.js 24。在当前目录执行 `npm ci`、`npm run dev`，通过终端给出的地址预览。开发模板为 `src/index.html`。运行 `npm test` 验证调度逻辑，`npm run build` 同步生成根目录和 `dist/` 中的两个独立网页，请勿直接修改生成文件。若更新第三方依赖，请先执行 `node tools/notices.cjs` 再构建。

- 执行 `npm ci --prefix tools` 后，可用 `node tools/entry-check.cjs` 在 Chrome 断网模式下检查两个入口的打开、刷新、地图加载、开始和暂停仿真。

- `src/engine.js` 管理货车沿道路弧长行驶、随车起降、返航追踪、气象投影和调度条件。调整参数时可先看 defaults、limit、jamLimit。
- `src/map.js` 管理 Leaflet 图层、车流、风场与巡查扫描。坐标由 zoom 12 的 Web Mercator 瓦片换算为经纬度。
- `src/streets.js` 渲染路网。离线数据 `assets/streets.json` 由 `node tools/streets.mjs` 从地形工具缓存的 88 块 zoom 14 矢量数据生成。用 `node tools/street-check.cjs` 验证联网、断网、HTTP 403 和拦截图片四种情况。
- `src/ScoutView.jsx`、`src/scoutScene.js`、`src/scoutCanvas.js` 管理巡查窗口、Three.js 场景和软件渲染。用 `node tools/scout-check.cjs` 检查巡查至配送的切换，用 `node tools/scout-flow.cjs` 检查车流和强风联动，加 `--software` 可检查无 WebGL 场景。
- `src/main.jsx` 组织仿真视图，`src/controls.jsx` 用 Motion 的 HTML 元素、原生范围输入与对话框组合控件。顶栏采用一体式胶囊，外框与选中背景两端均为半圆，内边距 4px，选中背景滑动用时 0.2 秒，方向键与 Home、End 可切换视图。面板、涟漪按钮、数字和入场过渡使用 `src/magicui/`，针对离线样式和动态参数做了适配。
- 在「交通路况」中悬停曲线查看车流与模拟车速，点击曲线可设定流量。拖动「车机编队」左侧的手柄可调整显示顺序，或用空格选中、方向键移动、空格放下。提示出现时可撤销，调度顺序保持不变。用 `node tools/motion-check.cjs` 检查这些交互、菜单和对话框。
- `assets/` 包含可直接编译的地形、路网、图标模型渲染及字体子集。构建时不需要 Python、Blender、外部地图服务或原始 CFD 文件。
- `tools/` 包含可选的资源生成与浏览器检查脚本。要运行页面验收，可执行 `npm ci --prefix tools`，再用已安装 Chrome 的电脑执行 `node tools/verify.cjs`。另有 `node tools/desktop-check.cjs`（顶栏、跟车、主线巡航和服务区回收）、`node tools/recovery-check.cjs`（Edge 分机决策、取消进站、行驶中回收）、`node tools/check.cjs 1440x900 1920x1080`、`node tools/online.cjs` 和 `node tools/interaction.cjs`。请在构建结束后执行，以免测试刷新时文件被重新生成。
- 如需重建素材，`tools/vehicles.py` 使用 Python 3.11 和 bpy 4.3，`tools/fonts.py` 使用 fonttools、brotli 和 tools 的字体包，`tools/terrain.py` 使用 Python 3.12、NumPy、SciPy、Pillow、Shapely 与 mapbox-vector-tile。重建地形需联网并在 tools 下创建 cache 目录。预制地图已经包含在 assets 中。

## 数据与组件来源

- [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)（ODbL），[OpenFreeMap](https://openfreemap.org/quick_start/) 与 [© OpenMapTiles](https://openmaptiles.org/)。在线及离线街道图均使用 OpenFreeMap 提供的矢量数据。内置路网及地名数据按 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) 提供，原始矢量瓦片以 Base64 编码保存在 `assets/streets.json` 的 `tiles` 字段中。
- [Mapzen Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/)，2026-12-24 访问。Global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey.
- [Open-Meteo](https://open-meteo.com/) 模型天气数据，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 标注，导入后风速保留一位小数。
- 界面使用 [Magic UI](https://github.com/magicuidesign/magicui/tree/3b75c0bc973ffd6d9b04701d5801f1dfe702e59a/apps/www/registry/magicui)、[Motion](https://github.com/motiondivision/motion)、[dnd kit](https://github.com/clauderic/dnd-kit)、[Sonner](https://github.com/emilkowalski/sonner)、[Recharts](https://github.com/recharts/recharts)。Leaflet 和 Three.js 分别负责地图和三维场景。Lucide 静态 SVG 图标、Manrope 与 Noto Sans SC 字体及依赖许可见 `THIRD_PARTY_NOTICES.txt`，请保留说明。

