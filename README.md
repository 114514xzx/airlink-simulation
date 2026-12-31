<h1 align="center">
  <a name="airlink-top" id="airlink-top"></a>
  <img src="./assets/readme/airlink.svg" width="48" alt="Airlink 标志" valign="middle" />
  翼路智联 Airlink
</h1>

<p align="center">
  <a href="./src/City.jsx" title="查看 React 仿真界面"><img src="./assets/readme/react.svg" alt="React 仿真界面源码" /></a>
  <a href="./src/cityMap.js" title="查看 Leaflet 地图绘制"><img src="./assets/readme/leaflet.svg" alt="Leaflet 地图源码" /></a>
  <a href="./src/pressureScene.js" title="查看 Three.js 风压模型"><img src="./assets/readme/three.svg" alt="Three.js 风压场景源码" /></a>
  <a href="./vite.config.js" title="查看 Vite 单文件构建"><img src="./assets/readme/vite.svg" alt="Vite 构建配置" /></a>
</p>

<p align="center">
  <a href="https://github.com/114514xzx/airlink-simulation/archive/refs/heads/main.zip"><strong>下载 ZIP</strong></a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="./docs/guide.md">使用指南</a> ·
  <a href="./docs/simulation.md">仿真原理</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="./assets/readme/handoff.svg" />
    <img src="./assets/readme/handoff.gif" width="100%" alt="昙石驿站的三架橙色接替机提前出发。蓝色载货机离开车顶后，接替机降落，三个机位重新补满。" />
  </picture>
  <br />
  <sub>昙石驿站交接轨迹，变速播放 · <a href="./assets/readme/handoff.svg">静态图</a> · <a href="./assets/readme/handover.png">仿真界面</a></sub>
</p>

## 为什么货车不用开到每一站？

在闽侯四站示例中，货车离昙石驿站还有 **1.2 公里** 时，车顶无人机就能带货直飞驿站，货车可以继续沿规划路线行驶。

- **驿站提前接车。** 三架接替机（橙色）先飞向预计会合点。系统每个模拟秒根据车速、前方路况和风况更新一次预测。
- **车顶三机送货。** 进入射程后，三架载货机（蓝色）各带一件货，同时飞向同一驿站。接替机靠近货车、确认机位空出后同步降落。
- **驿站分户配送。** 载货机留站补电，随后各送一户，再返站充电。货车带着接替机继续为下一站送货，最后返回集运中心。

## 功能一览

<table>
<tr>
<td width="50%" valign="top">

### 布站与算路

<a href="./assets/readme/plan.png"><img src="./assets/readme/plan.png" width="100%" alt="闽侯示例地图上，环线从集运中心出发，蓝色虚线连接放飞点与四座驿站。" /></a>

自选集运中心和驿站，调整放飞射程。一段路可以覆盖多站。所有站都在中心射程内时，货车原地放飞。

</td>
<td width="50%" valign="top">

### 会合预测

<a href="./assets/readme/jam.png"><img src="./assets/readme/jam.png" width="100%" alt="拥堵场景中，货车前方路段标红，交通面板更新预计会合时间和距离。" /></a>

选一段路限速，或切换畅通、缓行和拥堵。暂停在同一时刻，对比接替机还要飞多远、多久能接到车。

</td>
</tr>
<tr>
<td width="50%" valign="top">

### 交接与签收

<a href="./assets/readme/handover.png"><img src="./assets/readme/handover.png" width="100%" alt="昙石驿站的橙色三机正在降落，蓝色三机已离车，车顶暂时空出三个机位。" /></a>

观察车顶机位从 3 变成 0，再回到 3。点开驿站，查看每户对应的无人机、剩余电量和签收时间。

</td>
<td width="50%" valign="top">

### 三机风压

<a href="./assets/readme/xflow.png"><img src="./assets/readme/xflow.png" width="100%" alt="XFlow 原算例的三架无人机以颜色显示机身静压，底部曲线对应三个机位。" /></a>

旋转三维模型，对比前中、左后、右后三处的机身压差。调风向看实时估算，或逐帧回看 XFlow 原算例。

</td>
</tr>
</table>

## 快速开始

### 直接运行离线示例

1. [下载项目 ZIP](https://github.com/114514xzx/airlink-simulation/archive/refs/heads/main.zip) 并解压，用 Chrome 或 Edge 打开根目录的 **`index.html`**。无需安装依赖或填写地图 Key。
2. 首次打开时点 **跳过设置**，再点 **开始仿真**。默认示例有 1 辆货车、4 座驿站、15 架无人机和 12 户模拟住户。
3. 看到「三机接车中」时暂停，进入 **交通路况 → 交接预测**。切换「畅通」和「拥堵」，观察预计会合时间怎样变化。

### 在自己的城市布站

先安装 Node.js 24。Windows 用户可以双击 **`启动地图服务.cmd`** 并保持窗口开启。也可以在项目根目录运行以下命令，打开终端显示的本机地址。

```sh
node tools/tencent.cjs
```

在 **设置 → 地图服务** 选择腾讯地图或高德地图，填写对应的 Key，点「保存并重载」。进入 **驿站与路线**，设置集运中心并添加驿站，点「自动算路」生成回场路线。[查看地图配置与故障处理 →](./docs/guide.md#地图服务)

## 数据与隐私

- **仿真范围**　住户、交通变化和飞行过程由软件模拟。实时风压按 XFlow 样本插值估算，只用于比较趋势，不能据此判断实际飞行安全。
- **本机配置**　布点和外观保存在当前浏览器。地图凭据以明文保存在本机，请勿分享 `map-settings.local.json` 或 `.env.local`。
- **联网请求**　在线底图、地点搜索和驾车规划使用所选地图服务。点击「当地风况」会将模拟货车所在位置发送给 [Open-Meteo](https://open-meteo.com/) 获取模型风速和风向。

离线地图与动图底图来自 [© OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)（[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)）、[OpenFreeMap](https://openfreemap.org/) 和 [© OpenMapTiles](https://openmaptiles.org/)。天气数据按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。

[使用指南](./docs/guide.md) · [算路、交接与 XFlow 方法](./docs/simulation.md) · [开发与验证](./docs/development.md) · [第三方许可](./THIRD_PARTY_NOTICES.txt) · [反馈问题](https://github.com/114514xzx/airlink-simulation/issues)

<a href="#airlink-top" title="返回顶部"><img src="./assets/readme/return.svg" width="100%" alt="返回顶部" /></a>
