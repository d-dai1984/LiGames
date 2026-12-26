---
name: li-game-covers
description: 为 Li Games 或类似游戏大厅设计、批量更新统一风格的游戏封面。适用于从玩法、游戏注册表、截图或文字提炼代表性角色和配色，制作完整场景的推荐位或渐变底的立体游戏小卡，搭配 Figma 可编辑标题。
---

# 游戏大厅封面

把每款游戏浓缩为一个看得清的动作。画面无字，标题和控件在 Figma 内可编辑。Li Games 的设计与发布分窗口处理。需要更新已有封面或读取待发布设计时，先看项目根目录的 `docs/game-covers.json` 和[交接方式](references/handoff.md)。项目中的 `skills/li-game-covers/` 保存这套规则，若有新版本优先用项目版。

## 读游戏和版式

- 先看目标画板、参考图和现有组件，记录卡宽高、圆角、文字位置、外部信息区和标题属性。以当前画板的命名和尺寸为准。Li Games 的已验证节点、用色和裁切见 [封面样例](references/li-games.md)。
- 在 Li Games 工程根目录运行 `node <技能目录>/scripts/games.mjs`，或传入 registry.ts 的绝对路径。脚本通过项目里的 TypeScript 静态读取可玩游戏，输出 ID、标题、玩法、标签和已有截图路径。若工程不可用或格式变化，读取用户提供的玩法、卡片和现有素材。没有截图也可设计。仅在游戏身份或核心玩法无法判断时追问。
- 对照 ID 和画面核对标题。优先使用用户选定的展示名，尤其留意简称与注册名的区别。对比同排卡片，避免同种角色、同一物件与相同构图反复出现。

## 区分推荐位与小卡

Li Games 推荐位采用完整场景。用玩家动作串联主角、环境和目标，让画面延伸至四边。主角在中右，左下保留有景深的阴影区域，文字、图标和开玩入口后加。每张单独出图，约 2.5:1，预留裁切空间。按[推荐位规则](references/li-games.md)组装，不对场景使用小卡的渐变裁切函数。小卡沿用右侧立体主体和左侧文字，以下无字主体提示词适用于小卡。

## 从玩法提炼画面

为每款先写一行「展示名 / 玩家动作 → 关键瞬间 / 主体 / 辅助物 / 暗底、中间色、亮色」。从原画辨认角色轮廓、标志色及道具，选择与主体明度或色相拉开距离的底色。没有原画时从玩法和环境推导，注明是设计设想。每张聚焦一个主体组合，加一至两个讲清动作的线索。相似游戏优先从机制上分开，例如喊叫用张嘴与麦克风，跳远用腾空火轮。

复用合适的无字素材。需要新图时，在目标 Figma 文件用图像生成工具制作独立无字主体。按工具要求处理积分与告知。保留原图节点供后续裁切。单张推荐位优先使用高清独图，批量小卡可共用等格图集。先检查格数、顺序、角色、边缘和实际分辨率，图集错位时按实际边界裁切。避免在一次生成中绘制界面、中文、按钮或整张卡片。

推荐位提示词，按游戏调整视角和动作：

> Edge-to-edge panoramic game key art, 2.5:1 landscape. [Character and signature action] at center-right, [goal or obstacle] in the distance across [distinctive setting]. A continuous scene with foreground, middle ground, and horizon. Sculpted, expressive characters and painterly depth, warm rim light. Keep the lower left quietly shaded for the game information. Allow vertical cropping. No typography, labels, buttons, logo or interface.

小卡提示词，按具体动作替换方括号：

> Single compact 3D game key art vignette of [subject performing action], [signature prop], readable silhouette, three-quarter view facing slightly left, polished collectible toy materials, soft upper-left key light, [accent] rim light and a few action sparks. Center the group on a seamless charcoal ground fading to transparency. Leave clear air around the entire silhouette. No landscape, frame, lettering, logo or interface.

## 在 Figma 组装

1. 在目标文件建立会话，沿用 Figma 插件的设计和组件工作流。按类型复用母版，保留文字属性、本地变量和字体。推荐位分为场景、遮罩、左下介绍和操作区。小卡分为底色渐变、右侧「主视觉」矩形和左侧标题。试稿用独立实例或副本。单款更新注意母版与实例的继承关系，避免影响其他游戏。
2. 新游戏从对应母版创建实例。先加载字体，读取实例实际属性键（含 # 后缀），用 setProperties 填入展示名和副标题。标准卡按语义换两行，每行约 2–3 个汉字，左侧约 38% 留给文字。推荐位标题尽量一行。超长标题先调整断行或使用已有短名，检查可读性；切勿默默截字。标题已入图时，外部信息区可单列玩法和模式以免重复。
3. 仅对标准小卡使用[渐变与裁切函数](scripts/apply-cover-art.js)。在 use_figma 的同一段脚本中传入小卡、当前文件的图像哈希、归一化裁切和三色，收集返回的节点 ID。函数覆盖底色和主视觉填充，只在新稿或明确要求更新的目标上使用。透明图无需提亮暗部时可移除 LIGHTEN 层。
4. 检查属性回读、文字层真实字体、裁切框、标题和主体间距。以封面板和大厅实际缩略尺寸检查有无串格、暗边、重名、遮挡或主体混淆。只修正有问题的部分。返回封面与预览链接、数量、编辑入口和素材分辨率限制。重跑时根据目标和已有节点核对结果，避免重复创建或盲目重试生成。
