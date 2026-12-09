# FUEN ATLAS

《茉莉花之炯》角色斐恩的中文官方周边静态图鉴。站长通过 Decap CMS 维护 JSON 数据与图片。

## 1. 目录与数据

- `data/series.json`：柄图系列数组，`order` 越小越靠前。
- `data/goods.json`：谷子数组，`series` 保存对应系列的 `slug`。`price` 与 `price_currency` 分别保存官方定价金额和币种（JPY、CNY、HKD），`sales_method`、`price_unit` 记录销售方式与每件／每抽／每盒／每套的计价单位，`price_note` 为可选定价说明；旧数据缺少这些字段时按 JPY、单领、每件显示。
- `data/site.json`：Help 页的站长信息、联系方式和版权声明，以及后台右上角的显示 ID 与头像。
- `data/guide.json`：Help 页结构化说明板块与独立 QA 条目，可在 CMS 中新增、删除和排序。
- `data/ss.json`：SS 文章、来源、制品图片及日中对应段落，目录与两种对照视图由前台自动生成，不设置章节层级。文章可用 `locked` 启用统一视觉锁，`lock.passwordHash` 保存阅读密码的 SHA-256 摘要；这是防剧透门槛，不提供真正的数据保密。
- `data/news.json`：News 页更新记录，包含日期、分类、摘要和可选详细说明，前台按日期倒序展示。
- `data/meta.json`：部署时根据谷子与系列数据的最近 Git 修改时间自动生成，无需手工维护。
- `data/image-manifest.json`：构建时生成的本地 WebP 衍生图清单，源仓库不包含该文件，前台缺少清单时自动使用原图。
- `js/filter.js`：材质拆分与 `filterGoods(allData, filters)` 纯函数。
- `js/render.js`：`renderImage`、响应式图片、卡片与详情渲染；`CARD_FIELDS` 集中控制卡面字段。
- `js/image-loader.js`：首屏加载、提前 1.5 屏加载与解码、当前视口优先及空闲后台预取。
- `assets/img/uploads/`：CMS 原图，保持原路径和原始质量；`assets/img/derived/` 只存在于构建产物中。
- `functions/oauth/`：腾讯云 SCF 的 GitHub OAuth 授权函数。

前台使用 `#/home`、`#/ss`、`#/collection`、`#/wishlist`、`#/special`、`#/sound`、`#/news`、`#/help` 八个一级地址；原标题页已删除，旧标题页、图鉴、仓库、设置及 SS 文章地址会自动映射到新地址。移动端底部快捷入口为 Home、SS、Special、Sound。

图鉴、SS 和图片清单请求使用相同 URL 与 `cache: "no-cache"`，通过 ETag 检查更新，不再附加时间戳。COS 上传时为 JSON 设置 `no-cache`；带内容哈希的衍生图使用一年 `immutable` 缓存，固定路径的默认立绘与原图不使用该策略。

### 访客本地记录与备份

- `js/storage.js` 保存仓库和心愿单，个人列表数据结构保持不变。
- `js/prices.js` 使用独立存储键保存访客自行填写的人民币单价和数量，并负责跨标签页同步。
- `js/backup.js` 与 `js/archive.js` 导出包含个人列表、金额数量、Nickname、Slogan、标题连接样式和声音设置的 ZIP 备份；自定义照片默认包含，背景音乐与菜单语音由访客选择是否纳入。旧版 JSON、无金额、无 Nickname 备份、纯数字金额记录及旧六槽位语音备份均可导入。
- 金额为空时不参与合计，取消入库或移出心愿单会清除对应金额数量。所有访客记录与媒体仅保存在当前浏览器，不会上传服务器。
- Nickname、标题连接样式和图鉴页 Slogan 统一在 Special 页维护；Slogan 留空时显示默认日文。
- 清空个人数据会清除仓库、心愿单、金额、数量、Nickname、Slogan、标题连接样式和 SS 阅读解锁状态，但保留显示模式与声音设置。收藏卡照片、背景音乐和菜单语音由访客另行勾选是否删除，默认保留。SS 解锁状态不进入备份。
- `js/theme.js` 管理浅色和深色两种显示模式，旧跟随系统偏好按当前系统效果迁移；快捷按钮在移动端位于顶栏、桌面端位于右下悬浮组，Help 不再保留显示模式模块。
- `js/site-background.js` 负责全站横竖屏主视觉背景的加载、解码和备用图片；背景固定并按原比例覆盖视口，移动端顶部对齐并裁底，桌面端右上对齐，在高度不足时仅放大到补足视口并从左侧裁切。`js/page-loader.js` 在首次打开及八个一级页面切换时只显示透明 Logo 层，加载时隐藏页面组件但始终保留固定背景，完成后 Logo 渐隐、页面同步渐显；最短停留和渐变均为 0.5 秒，深色模式使用反色 Logo，菜单语音在新页面开始露出时播放。
- `js/screenshot.js` 仅在访客填写了自定义 Slogan 时将其导出到标题与分隔线之间，空白时不保留占位；前台暂时隐藏倒序和前往底部按钮，返回顶部逻辑继续保留。
- `js/ss.js` 提供 SS 目录深链接、逐句与上下对照、制品图片浮层及统一密码视觉锁；解锁状态持久保存在当前浏览器，清空个人数据时同步移除。桌面卡片支持内部滚动与原页展开，目录使用左侧点轨和悬停面板；移动端使用左侧抽屉目录，并通过全屏阅读器查看溢出内容。
- `js/local-media.js` 使用 IndexedDB 保存自定义照片、背景音乐和按 Home、SS、Collection、Wishlist、Special、Sound、News、Help 命名的菜单语音；旧标题页语音保留为不绑定页面的历史记录，旧槽位自动对应到上述页面。`js/sound.js` 管理每次完整刷新默认关闭的全站声音总开关及独立音量、菜单语音开关。
- `js/audio-engine.js` 复用同一个 AudioContext，通过 GainNode 控制背景音乐与菜单语音音量，兼容不支持直接设置 `HTMLMediaElement.volume` 的 iOS 浏览器；菜单语音复用同一播放器，首次用户交互时才初始化音频上下文。
- `js/music.js` 管理本地背景音乐导入、播放／暂停、音量与移除，选择或替换后立即尝试播放；刷新后保留文件但不自动播放。`js/menu-voice.js` 管理八个页面语音、空页面随机回退和实际菜单跳转播放。
- `js/profile-photo.js` 管理档案页照片裁剪与恢复默认，收藏卡仅在档案页展示和编辑。

## 2. GitHub Actions 构建与发布

工作流位于 `.github/workflows/deploy.yml`。`build` 作业先组装包含全部原图的 `dist/`，再使用 Sharp 生成 WebP 衍生图和清单，COS 与 GitHub Pages 分别发布同一份产物。公开产物只包含 `index.html`、`CNAME`、`favicon.png`、`assets/`、`css/`、`js/`、`data/` 和 `admin/`；`assets/audio/` 不发布，COS 发布成功后会清理旧音频。

本地构建需要 Node.js 22：

```bash
npm ci
npm run build
```

`dist/` 和 `node_modules/` 不提交到仓库。图片构建失败时工作流会给出警告并继续发布原图版本，不会把优化失败当作优化成功。

### COS

1. 在腾讯云创建 COS 存储桶，开启“静态网站”，首页设为 `index.html`。存储桶需允许公开读取、私有写入。
2. 建议在访问管理（CAM）创建仅拥有目标存储桶所需权限的子用户 API 密钥，不要使用主账号密钥。
3. 在 GitHub 仓库进入 **Settings → Secrets and variables → Actions → New repository secret**，依次添加：
   - `TENCENT_CLOUD_SECRET_ID`：腾讯云 API 密钥 SecretId。
   - `TENCENT_CLOUD_SECRET_KEY`：腾讯云 API 密钥 SecretKey。
   - `COS_BUCKET`：完整存储桶名，例如 `your-bucket-1250000000`。
   - `COS_REGION`：存储桶地域，例如 `ap-guangzhou`。
4. 推送 `main` 分支后，Actions 会读取 COS 文件列表，仅上传新增或内容变化的文件，未变化文件直接跳过；也可在 Actions 页手动运行。临时网络错误会退避重试，整个上传步骤最长运行 20 分钟。
5. 直接使用 COS 默认静态网站域名通常不要求为该域名另行备案；若绑定中国大陆自定义域名与 CDN，需按腾讯云要求完成 ICP 备案后再接入。

### GitHub Pages

在仓库 **Settings → Pages → Build and deployment** 中将 Source 设为 **GitHub Actions**。`deploy-pages` 作业会发布构建产物，而不是直接发布源分支；源分支中的图片仍保持原始 PNG/JPG/WebP。

## 3. 腾讯云 SCF OAuth 部署

1. 在腾讯云云函数（SCF）新建 **Node.js 18 或更高版本** 的空白函数，将 `functions/oauth/index.js` 与 `package.json` 上传。函数不依赖第三方 npm 包。
2. 配置环境变量：
   - `GITHUB_CLIENT_ID`：GitHub OAuth App 的 Client ID。
   - `GITHUB_CLIENT_SECRET`：GitHub OAuth App 的 Client Secret，仅保存在云函数环境变量中。
   - `GITHUB_CALLBACK_URL`：完整回调地址，例如 `https://service-xxx.ap-guangzhou.apigw.tencentcs.com/release/callback`。
   - `SITE_ORIGIN`：CMS 站点源，例如 `https://your-bucket-1250000000.cos-website.ap-guangzhou.myqcloud.com`，不要带末尾斜杠。
3. 创建 API 网关触发器，将 `/auth` 与 `/callback` 两个 GET 路径都指向此函数，并开启响应集成，使函数返回的 302、Cookie 与 HTML 能原样传给浏览器。
4. 验证 `https://网关根地址/auth` 会跳转 GitHub。若网关切分路径后函数收到的 `path` 不含 `/callback`，代码也会根据 `code` 参数识别回调。
5. 切勿在日志中记录 Client Secret、授权码或访问令牌。

## 4. GitHub OAuth App

在 GitHub 进入 **Settings → Developer settings → OAuth Apps → New OAuth App**：

- **Application name**：任意可识别名称，例如 `Finn Catalog CMS`。
- **Homepage URL**：填写 CMS 所在站点地址。
- **Authorization callback URL**：必须与云函数环境变量 `GITHUB_CALLBACK_URL` 完全一致，包括协议、域名、路径与大小写。

创建后把 Client ID 和新生成的 Client Secret 写入 SCF 环境变量。Decap 的 `base_url` 是网关根地址，`auth_endpoint: auth` 会访问其 `/auth` 路径。

## 5. 日常维护

### 后台条目导航与搜索

- `admin/editor.js` 在 Decap 原生列表控件上提供单条目编辑、筛选、左侧拖动排序、复制新建、谷子分组及 SS 段落折叠；保存值仍写回原有 JSON 数组，不增加或嵌套数据字段。
- 顶栏依次提供仪表盘、搜索、内容和媒体，后台首页默认进入仪表盘。仪表盘与搜索使用独立页面而非弹窗，也可按 `Ctrl / Cmd + K` 搜索标题、制品名、ID、系列和来源。仪表盘包含数量、快速新增、最近编辑、收藏、待完善提示（含选填资料）和最近更新日期；最近编辑／查看记录可单独删除，不影响对应内容。
- 编辑谷子、SS、系列或 News 时，右侧自定义预览支持字段定位、段落定位、反向点击返回编辑区、跟随／自由滚动及桌面／移动宽度切换。
- 发布使用 Decap 顶栏原生按钮。收藏、最近编辑、编辑位置和本浏览器发布记录保存在 `localStorage`，不进入公开 JSON。News 与谷子日期使用 `datetime` 的纯日期模式，保存格式为 `YYYY-MM-DD`。
- 后台样式与预览样式分别位于 `admin/admin.css`、`admin/preview.css`，入口和预览注册位于 `admin/index.html`、`admin/admin.js`、`admin/previews.js`。

### 新增一条谷子

1. 打开 `/admin/` 并通过 GitHub 授权。
2. 进入 **谷子 → 谷子列表**，在列表中添加一项。
3. 填写名称、系列、类型、平台、年份、状态等字段；上传建议不低于 800×800px、单张不超过 5MB 的图片。
4. 保存并提交。CMS 会更新 `data/goods.json`，推送后由 GitHub Actions 自动生成衍生图并发布，无需手工转换或维护清单。

### 图片展示与高清导出

商品卡使用 360/640/960px WebP，系列封面使用 256px WebP，详情和 SS 图片按可用尺寸加载高质量大图。所有衍生图按原图内容哈希命名，保留透明通道、宽高比和 EXIF 方向，不放大低分辨率原图。图片进入视口前约 1.5 屏开始加载并解码，空闲时最多两张低优先级后台预取；省流或明显弱网时停止全量后台预取。

衍生图加载失败时依次回退原图和兜底图。截图导出优先使用最高可用的详情级 WebP（800/960/1200px，不使用卡片 640px 缩略图），加载失败时回退原图；导出文件以质量 0.95 编码为 WebP，浏览器不支持时自动回退 PNG。底部操作栏展示图片加载进度、原图回退、生成和编码状态，失败原因保持可见并允许重试。完整约束与验收标准见 `docs/image-optimization-requirements.md`。

### 替换兜底图

默认兜底为 `assets/img/fallback.svg`，同时提供 `assets/img/fallback.png`。替换 SVG 可直接保持文件名覆盖；若要改用 PNG，覆盖 PNG 后把 `js/render.js` 顶部的 `FALLBACK_IMAGE` 改为 `./assets/img/fallback.png`。建议保持 800×800px，浅金底并保留“图片待补”字样。

### 替换全站背景和 Logo

将终稿放入 `assets/img/` 并保持以下文件名，无需修改代码：

- `title-mobile.webp`：浅色模式移动端竖版背景，顶部对齐，按视口宽度等比缩放。
- `title-desktop.webp`：浅色模式桌面端横版背景，建议 1920×1080、500KB 以内，文字标题位于左侧留白区域。
- `title-mobile-night.webp`、`title-desktop-night.webp`：深色模式及加载失败时使用的对应备用背景。
- `fuen-atlas-logo.svg`：页面跳转时显示的临时 FUEN ATLAS 文字 Logo。替换时保持文件名，建议使用透明背景 SVG，并保持约 4:1 的宽高比，以免加载层布局发生变化。`index.html` 中的预加载路径和加载层图片路径均使用该文件。

Home 不再单独渲染首屏图片，标题与 Slogan 保持原横向位置，桌面端纵向居中、移动端位于首屏下方约三分之一区域，底部只保留可点击箭头。全站背景固定于视口，导航栏与页脚使用相同的半透明材质；短页面页脚贴近视口底部，页脚以下不留背景区域。

### 本地媒体与声音

网站不随包提供背景音乐或菜单语音。全站声音在每次完整刷新时强制关闭，访客主动开启后才尝试播放背景音乐并启用菜单语音；站内路由切换不重复关闭。访客在 Sound 页自行导入本地音频，文件仅写入当前浏览器的 IndexedDB，不会经过 CMS 或服务器；使用说明继续保留在 Help 页。背景音乐最大 40MB，单条菜单语音最大 10MB；实际可播放格式取决于访客浏览器。

收藏卡照片在档案页本地裁剪，原图最大 15MB，处理后的 WebP 图片保存在 IndexedDB。默认原图仍为 `assets/img/uploads/series-stand.png`，页面展示使用构建生成的 400px WebP，编辑时读取原图；衍生图失败会回退原图。恢复默认时会删除自定义图片，不删除默认素材。

新备份为 ZIP 格式，内含 `manifest.json` 与可选媒体文件。自定义照片默认包含，音频由访客在导出前勾选；导入旧版 JSON 时不要求媒体文件。媒体与当前设备重复时需确认后才会替换。

### 新增筛选维度

1. **CMS**：在 `admin/config.yml` 的谷子字段中新增字段，例如 `collection` 或 `shop_limit`。
2. **前端**：在 `index.html` 增加对应控件，在 `js/app.js` 的 `emptyFilters`、事件绑定与重置逻辑中接入；在 `js/filter.js` 的 `filterGoods` 中添加纯过滤判断。若维度可能为空，按现有字段方式在没有数据时隐藏控件。

### 新增柄图系列

直接在 CMS 的 **柄图系列 → 系列列表** 添加名称、slug、封面和排序权重即可。前台横滑条与谷子表单的系列选项会自动读取，无需修改前端代码。

## 8. 发布边界

公开浏览部分完全静态，无用户系统、订单或跨设备个人数据；收藏等轻量记录保存在浏览器 localStorage，照片和音频保存在 IndexedDB。只有站长使用 CMS 时需要 GitHub 授权。

2026-11-07：更新仓库、心愿单与备份功能。
<!-- 重新触发 GitHub Pages 部署 -->
