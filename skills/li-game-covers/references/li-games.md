# Li Games 已验证样例

[原大厅](https://www.figma.com/design/IQY8gA9SxZvzQOYbsBX9G5/Untitled?node-id=18-2) · [风格参考](https://www.figma.com/design/IQY8gA9SxZvzQOYbsBX9G5/Untitled?node-id=1-3) · [封面板](https://www.figma.com/design/IQY8gA9SxZvzQOYbsBX9G5/Untitled?node-id=34-49) · [大厅副本](https://www.figma.com/design/IQY8gA9SxZvzQOYbsBX9G5/Untitled?node-id=35-65)

只在用户指定该项目时使用以上文件。节点可能更新，先核对 ID、类型和父层。参考图取中间一排横卡的渐变、主体和文字关系。大厅沿用车机 2880 × 1620 的五列栅格，左右边距 120、列距 32。

| 类型 | 母版 ID | 尺寸与半径 | 主视觉 x / 宽 / 高 | Noto Sans SC 字号 / 行高 |
|---|---|---|---|---|
| 推荐位 | 34:52 | 1304 × 520，R40 | 0 / 1304 / 520 | 左距 52，底距 40，Black 64/80，Medium 30/42，间隔 4 |
| 标准卡 | 34:63 | 502.4 × 283，R32 | 152 / 366 / 283 | 左距 32，Black 48/55，按语义换行 |

## 推荐位规则

[推荐位母版](https://www.figma.com/design/IQY8gA9SxZvzQOYbsBX9G5/Untitled?node-id=34-52) 的「场景原画」铺满卡面。「场景遮罩」独立压暗左下角。原画 37:97 与 37:98 各为 1792 × 768，满宽取景，顶部对齐。新图按角色位置微调，单独从场景裁切角色头像到 84 × 84 的「游戏图标」。用实例属性设置标题、副标题、显示副标题、玩法、模式和按钮文字，默认「点击开玩」。游戏信息栏宽 534，按钮 184 × 76。模式文案控制在约 9 个汉字以内，检查与按钮的间隔。

大厅双卡轮播行 35:75 的左右按钮各 84 × 84，在两张卡片的最外侧。相对行左上角分别位于 (-102, 218) 与 (2658, 218)，行关闭裁切。仅更新轮播内容时保留现有控件。按钮为静态设计，代码负责交互。

## 小卡与原图集

小卡母版以分贝动物园为默认内容。无字原画 32:46 是 1024 × 1536 位图，2 列 × 4 行。首行保留两款推荐游戏原先的无字主体，当前推荐位使用独立场景。下表三色和脚本仅用于小卡。

| 顺序 | 游戏 ID | 标题分行 | 识别线索 | 暗底 / 中间色 / 亮色 |
|---|---|---|---|---|
| 1 | tank-battle | 梦想坦克世界 | 红色履带坦克、猫驾驶员开炮 | 18213D / 204ABC / 0085FF |
| 2 | angry-lizi | 愤怒的理子 | 棕帽理子、弹弓与木块 | 102F30 / 00735A / 00AC69 |
| 3 | decibel-zoo | 分贝 / 动物园 | 土拨鼠大喊、麦克风和声波 | 102B42 / 006485 / 00B9DD |
| 4 | voice-jump | 声浪 / 跳跳乐 | 墨镜土拨鼠、火轮腾空跨过奶酪 | 401E28 / B83E1E / FC7B0F |
| 5 | gesture-christmas-tree | 手势 / 圣诞树 | 发光圣诞树、礼盒 | 122F2A / 086644 / 4CA125 |
| 6 | galaxy-particles | 星河 / 粒子 | 星群旋涡、亮星爆发 | 281846 / 6625B0 / B334FA |
| 7 | midnight-billiards | 午夜 / 台球 | 黑八、白球与球杆 | 0C2D32 / 00675D / 03BA85 |
| 8 | skywhale | 云端 / 鲸落 | 赤狐在蓝鲸背上飞跃云海 | 262453 / 4444A7 / F5759E |

按上表从 0 开始编号 i。归一化裁切用源图尺寸计算，不用画布缩放后的节点尺寸。新图应按实际构图调整。下例供同一文件的标准卡使用，先确认页面与目标空位，加载 Noto Sans SC Black，核验母版和原画，再与脚本函数置于同一次调用。

```js
const i = 7
const h = 0.25
const w = h * (1536 / 1024) * (366 / 283)
const crop = [(i % 2) * 0.5 + (0.5-w)/2, Math.floor(i/2)*0.25 + (0.25-h)/2, w, h]
// card 是新实例，hash 取自当前源图 IMAGE 填充
const key = Object.keys(card.componentProperties).find(k => k.startsWith("标题#"))
if (!key) throw Error("缺少标题属性")
card.setProperties({[key]: "云端\n鲸落"})
const changed = applyCoverArt(card, hash, crop, ["262453","4444A7","F5759E"])
```

单独图像如与目标矩形等比例可用 [0, 0, 1, 1]。不同宽高比应先按主体位置做等比裁切。渐变参数是三个不带 # 的十六进制色值。主视觉填充从底层到顶层依次是底色、图片、暗部着色、左侧衔接渐变。
