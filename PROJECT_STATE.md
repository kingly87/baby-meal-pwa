# PROJECT_STATE

## 2026-12-25 Qwen 文字日记测试接入（r41，本地隔离补丁，未发布）

- 用户决定选 Qwen3.8-27B，已在百炼北京地域取得100万免费 Token，并显示用完即停已开启。密钥由用户保管。代码固定模型、关闭深度思考、控制问句最多2个，不允许自动退回收费模型。用户选择生成并核对脱敏事实预览后才发请求；保留原本地模板和手工编辑，AI 失败、取消或换宝宝时不覆盖旧日记。
- 新增 AI 事实投影、客户端、独立私用 Worker 后端和部署文档。只提供必要时间、实餐名称/可解析记录份量、睡眠与已校验比较，排除原始 ID、宝宝姓名字段、生日、健康/私密/备注、照片；需家长检查自填食物名是否含个人信息。服务端采用固定模型、独立访问码、指定 origin、持久调用次数（UTC日3次/月60次/累计180次），仅存计数、不记录日记，不重试，不充值。模型输出检查时间、数量和问句，不能证明所有语义事实正确，家长仍需核对。
- 基于 GitHub feature/v2-growth-diary 的 f70032a 云端独立副本。北京时区执行 npm test 464/464、npm run check、Worker 语法检查及 git diff --check 通过；8项新增测试使用模拟接口。手机尺寸真实浏览器未完成：云端 Chromium 二进制不可用，官方下载返回403。实际百炼认证/文本质量、Cloudflare 部署与真实手机仍待用户进入私有账号配置密钥再验收。未操作原F盘/4184、未推送、未合并、未上线、未使用真实儿童数据。


## 2026-12-25 12–24月精选实用食谱（stage5，r40 隔离试用未发布）

- 用户批准先做当前 stage5 的实用、可追溯精选食谱，旧配方保留归档。V2 独立工作区完成；原工作树、真实宝宝资料及远端未修改。r39 完整回滚副本 .worktrees/baby-meal-pwa-v2-before-curated-recipes-20261225-0051；AGENTS.md 仅追加用户新决定，规格 docs/curated-stage5-recipes.md。
- 按逐道实际官方来源核对，新增23道（早餐8、NHS主餐8、亚洲家庭菜7，共17个不同主来源URL）。原780条配方 JSON 内容与r39备份的 SHA256 一致，旧stage5 120条/42组可切换查阅并保留原 ID、收藏、历史与实餐记录；整个目录803条/803个唯一ID。仅新增独立的3份 data 文件并追加导入，不重写旧配料。
- 来源审查实际打开23道对应页面：香港卫生署家庭健康服务6–24个月食谱指南03/2025中1–2岁段（中/英）、NHS各道12+具体食谱、HealthHub Month12与HPB 12–24月手册的具体页（乱码文字以原PDF页面截图核对）、UNICEF India 12+早餐文章。逐道核对食材、原制作份数与步骤；菜单例子没列克数的诚实标注，源家庭锅份与幼儿供给不同，幼儿调味/做法调整有说明；材料与步骤独立简明改写，并提供原始官方链接。
- 按已打开的 NHS 12月+、安全切配、食物禁忌、过敏指引和 FHS 食物安全段审查，适龄调整明示不额外添加盐糖、巴氏乳品、动物食品全熟/鱼肉去骨刺、硬圆食材软化切碎/豆压散、已知过敏原与包装成分核对、已耐受食材和成人坐直看护提示。修正肉熟度不依赖颜色、奶制品过敏排除别名、无添加盐糖熟豆及低盐包装核对等。此为公开来源核对/应用适龄改写与软件验证，**不是专业营养师审校、个体营养方案或喂养安全保证**。
- stage5 默认精选浏览，可切原有配方；每条展示来源与原制作份数（非幼儿单餐建议）、过敏原、实际材料、步骤与适龄调整。stage5 新菜单及换菜仅从满足精选标记、来源和餐次以及当前忌口/阶段筛选的配方选择，候选不足明示重复或报错，不回退旧未核对库。旧阶段不改。精选材料生成购物清单仅列参考食材、用量待确认，不把原方多人份加成购买或宝宝单餐总量。
- QA 与独立复验最终 npm.cmd test 456/456、npm.cmd run check、git diff --check 均通过。r40 Service Worker 已包含三个新增数据模块；协调者核对 V2 回环预览4184 HTTP200及r40。独立 Chrome 合成数据通过默认精选/来源、切旧120条42组、原收藏/旧实餐/购物、仅精选21餐含7早餐（合成忌口后19个不同菜式，正确透明提示重复）、换菜保留其他实际餐、全部精选排除后拒绝且不退旧库、购物参考用量提示、stage4 21餐及旧作息/日记回归、320/375px明暗视口、r40清理旧r39模拟缓存及离线读取新数据。未观察第三方外网请求或未捕获页面错误。
- 待用户真实体验及专业机构/营养师对具体幼儿状况的个体核对；未测试真机、真实家庭记录、实际进食/耐受或活跃旧SW热升级。程序当前精选 eligibility 根据显式stage5、精选标记、餐次与完整来源字段/HTTPS识别，本次23条均人工逐道复核；后续增加精选数据时建议对12–24月标记、必备材料/步骤、切配/软硬及过敏原字段和已核对官方来源域增加强制拒绝残缺数据的程序门槛，并将详情内耐受及标签提示进一步前移到默认菜单视图。两项是未来改进建议，本轮未实现，不虚称完成；原线上未发布。

## 2026-12-25 辅食食谱去重复与菜单多样性（r39，隔离试用未发布）

- 用户长期未用食谱，反馈大量重复。本轮在 V2 独立工作区按实用、多样优先优化，AGENTS.md 已追加用户最新产品决定，详细规格 docs/meals-dedup-redesign.md；原工作树、真实用户数据及远端不改动。
- 核实当前实际目录780条、780个唯一原 ID、409个同阶段显示菜式组；stage5的120个配方显示42道菜式。先筛选真实配方再归并，同名不同配料可展开完整配方、做法、原 ID 及原收藏/不喜欢操作；显示菜式与配方数、按菜式分页。保留原始目录内容（data/ 未修改）、ID、历史菜单和实际餐食，未新增或删除食谱。含“高铁”的原菜谱名提示营养未核对，仍展示现有配料，本轮不构成专业营养/过敏安全认证。
- 周菜单与换餐先筛当前阶段、绝对排除（原食材/类别/蛋白及显式名称、主食、蔬菜、过敏原字段）及餐次资格，再按显示名、核心菜式、相似主食/类别/做法、食材轮换与现有偏好选择；按组加权，避免重复ID凭数量增加推荐权重。必要时有限放宽多样性软条件、提示菜式不足与轮换偏好未满足，不能放宽阶段/忌口或跨餐次资格；换餐尽量选择真正不同菜式，候选为空明确不替换。
- 本目录 stage1/2/3/5 无已标注早餐，页面明确提供7天午晚餐（14餐），stage4有早餐标注的目录生成3餐（21餐）。若本阶段本有早餐但因排除项全部不合格，明确错误且不生成/保存菜单，不以“无早餐标注”冒充回退。
- Planner 的实际目录无排除条件下每一阶段30个固定随机种子，共150周模拟，均生成该阶段所支持的14/21餐，周内显示菜名与核心菜式均不重复。这是固定测试条件，不承诺任何偏好、排除、目录不足情况下无重复，也不是跨周历史自动去重。换餐与忌口等边界另有独立测试。
- QA 与独立审查最终 npm.cmd test 444/444、npm.cmd run check、git diff --check 均通过。Service Worker 缓存 r39；协调者核对 V2 回环预览4184 HTTP 200、r39与 planner 正常提供，原线上未发布。
- 独立 Chrome（合成数据）验证 stage5 42菜式/120个ID归并，分页、搜索先筛后组、原506收藏且刷新保留、跨阶段/全部和手指食物筛选；stage5 14餐及换餐前后14个不同显示名/核心菜式、其他实际餐食/旧ID保留；stage4 21餐含7早餐严格资格与忌口，早餐全部被排除时明确报错且不写新菜单；320/375px明暗视口无横向溢出、模拟旧r38缓存清理与无关缓存保留、离线菜单和收藏均通过，无外网请求/未捕获页面错误。
- 尚未覆盖真实用户/真实手机及活跃旧SW热升级；目录既有名称、食材和婴幼儿适用性并未进行专业营养审核，本轮仅优化原目录展示和菜单选择，不作新增营养、医疗或过敏安全断言。后续按用户实际做饭与菜单使用反馈迭代。

## 2026-12-25 日常记录实际发生时间可编辑（r38 隔离试用，未发布）

- 按用户反馈，记录页“编辑”奶量、喝水和其他日常数值/计数记录统一增加发生日期时间字段；预填原 occurredAt 的本地时间，可改过去日期、跨日，按本机时区转换为 ISO。未改时间时保留原秒和毫秒。空、不合法日历时间、本地不存在的时刻及未来时间明确拒绝，保存失败保留编辑框。未改变初次快速记录、睡眠及作息规则。
- 按原 id 在事务中修正同一宝宝记录，校验记录所属及当前宝宝，保留 id/babyId/type/unit/createdAt 和未修改内容，不重复创建；实际发生时间用 occurredAt，不用保存时间或 createdAt。原记录历史排序、成长趋势和新日记生成均读取更新后的时间；旧保存日记不会因记录更正而自动改写，用户可重新生成并确认保存。
- 独立回滚备份（逐文件 SHA256 校验）：F:/codex/baby-meal-pwa/.worktrees/baby-meal-pwa-v2-before-record-time-20261225-003221-239753；Service Worker r38，旧缓存及测试断言同步。原始工作树、真实用户数据与远端不动；菜谱尚未明确具体需求，本轮未改。
- 验证：npm.cmd test 413/413、npm.cmd run check、git diff --check 通过。隔离 Chromium 375px 明色/320px 暗色均实测奶量时间预填 12/24 22:30，改 09:15 后记录排序及新日记正文正确、未来时间明确拒绝且弹框保留、旧日记生成前不变；跨日改 12/23 后刷新时刻正确、原记录 ID/createdAt 保留、总条数不增。单元测试另验证跨日趋势、无效日期、秒数保留和宝宝隔离。无页面错误或横向溢出，测试端口已关闭；未操作用户真实 4184 浏览器。

## 2026-12-25 日记阅读简化：移除独立统计卡（隔离试用，未发布）

- 按用户最新决定，日记书页不再显示“这一天的小记录”及奶量、睡眠、实际/勾选餐食统计卡；保留故事中有事实依据的自然叙事数字、日期/月龄、阅读/编辑、文风、保存与不覆盖原稿。成长页原有生活趋势、成长曲线及完整时间线不受影响。
- 未修改 facts.entries、facts.storyContext、已有记录、日记及备份结构；保留纯摘要计算及其测试，仅移除该卡片的阅读渲染及专属样式。仍为本地模板，无新增 AI API、模型调用、联网或费用。AGENTS.md 记录了本轮用户明确决定，优先于历史阶段“保留辅助摘要”的设计。
- 本轮文件回滚备份（SHA256 校验）在 F:/codex/baby-meal-pwa/.worktrees/baby-meal-pwa-v2-before-remove-summary-20261225-002149-157176；原始工作树、真实站点数据、远端不变；Service Worker r37，旧 r36 缓存测试同步。
- 验证：npm.cmd test 410/410、npm.cmd run check、git diff --check 通过；隔离 Chromium 合成数据 375px 明色及 320px 暗色确认无独立日记统计卡、其他成长趋势可见，真实合成奶量 123/77 毫升仍进入故事正文；生成前旧保存稿不变，编辑保存后 facts.entries 与 storyContext 完整、刷新后正文保留，无横向溢出或未捕获页面错误。未操作用户真实 4184 浏览器，仍待用户刷新确认。

## 2026-12-25 成长日记完整时间线叙事（阶段 1.2 隔离试用，未发布）

- V2 唯一工作区 F:/codex/baby-meal-pwa/.worktrees/baby-meal-pwa-v2-lab-20261224，完整阶段 1.1 回滚快照 .worktrees/baby-meal-pwa-v2-phase11-checkpoint-20261225-0005；原始仓库、真实用户数据及远端未修改。AGENTS.md 在阶段 1.1 下新增日期明确的用户最新叙事决定；详细规格 docs/v2-diary-timeline-story.md。
- 已在原 facts.entries 日切片之外新增可选 version:1 storyContext：实际时间线、真实已结束夜睡起止与完整时长、已开始且未结束睡眠只叙开始；跨午夜时区计算保留实际来源时间，不把零点边界当入睡或结束计时当独立确认的起床/醒来。日内睡眠摘要保持当天切片（不是完整夜睡），重叠或不可靠的来源避免虚构合计。合成事实与隐私测试双时区通过。
- 同一宝宝昨日结束的可靠夜睡记录按完整时长对比；第一笔有效奶量优先比较前7天内至少3个有可信首笔记录的日样本中位数（范围、样本数明确），缺可信近期记录时降级前一自然日第一笔奶量；缺失、重复、私密或不确定样本不冒充可比较记录。真实0毫升按记录表达，后续正值不冒充首次。任务勾选作为标记而非实际吃喝或睡眠，日期级事实不伪造时刻。
- 本地三文风按真实事件先后写入口语故事；保留实际时间、奶量、餐食和少量温和好奇疑问，不断言心情、健康、父母照料情况。私密标记及自由备注继续过滤；可选 storyContext 经过结构验证及最小化复制，随日记/新版备份保存；旧 V1/V2 无该字段的备份和既有正文保持兼容，不自动改写。阅读书页、摘要、草稿/显式保存及跨宝宝/日期/更新保护保留。
- QA 与独立审查最终全量 npm.cmd test 410/410、npm.cmd run check 和 git diff --check 均通过；最终 Service Worker 缓存 r36（曾测试 r35 后再升，避免试用期间缓存残留）。V2 回环预览 4184 由协调者确认 HTTP 200 和 r36，未正式发布。
- 隔离 Chrome 完整合成数据验收：时间线与真实夜睡完整10小时对昨多20分钟、首笔奶180ml较近期3个有效日中位数160ml多20ml、实际餐食、小睡起止及后续奶、两处自然疑问及无精确时刻的菜单勾选；本日事实摘要仍显示日切片9小时16分/275ml。旧日记、跨宝宝/双标签、明暗320/375px视口、备份上下文、离线读取通过，无外部网络请求及未捕获页面错误。历史样本不足降级昨日、私密/重叠省略另有独立验证。
- r36 最终增量 Chrome 验收：午夜00:00结束、当天睡眠切片为零时仍可叙完整2小时并保存，不误报无可用记录；正在进行中的睡眠只叙真实开始并可保存，不编造结束/时长，不误报无记录；模拟旧r35缓存清理且无关缓存保留、离线恢复纯叙事通过。未观察启动时序异常、外部请求或未捕获错误。
- 未覆盖真实手机、用户真实历史及实际活跃旧 SW 热升级（模拟旧缓存不是热升级）。审美、叙事节奏及日常价值仍由用户真实试用判断。仍为本地模板；未实现真正大模型、拍照/识图、插画、分享/PDF、小程序或变现，不宣称已上线。

## 2026-12-24 阶段 1.1 成长日记阅读版（隔离试用，未发布）

- V2 唯一开发目录仍为 F:/codex/baby-meal-pwa/.worktrees/baby-meal-pwa-v2-lab-20261224；原始仓库、原站点数据与 GitHub 远端未修改。上一阶段回滚快照保留于 .worktrees/baby-meal-pwa-v2-phase1-checkpoint-20261224-2351。规格见 docs/v2-diary-reading-redesign.md。
- 成长页日记默认阅读态，日期、往期入口、有效月龄、标题、正文、精简事实卡片；手工编辑与预览明确切换，文风和重新生成收纳，保存状态可见，无照片不展示大空白占位。原有 V2 日记/备份数据契约未改，已保存旧正文原样阅读，不自动重写。仅显式保存才写日记；原日期/跨宝宝/跨标签和更新/刷新草稿保护保留。
- 本地三文风按已确认记录分组、选择生活片段，减少逐条时间/开发用语；奶/水次数按记录表述，多个同类睡眠不声称合计或独立发生次数，标题和故事不推断成长变化、心情或健康。已确认新食物与实际餐食、菜单勾选分别表达；默认过滤私人事件及自由备注。无可用事实可手写。
- 摘要来自日记事实快照，去除重复来源，缺失不显示为零而保留真实零；奶量明确为已记录量。睡眠疑似重叠/时间缺失不做精确合计，多段短睡眠不误称总时长不足一分钟；同名实际餐食与菜单标记去重。月龄使用所选日和有效生日计算，月底及闰年采用当月最后一天封顶规则，出生前、无效/缺失生日不显示。
- 独立审查及 QA 终轮均 npm.cmd test 387/387、npm.cmd run check、git diff --check 通过；Service Worker 缓存 r34。此前阶段 0/1 的 377/377 为历史基线，不与本轮测试数混淆。
- 隔离 Chrome（4185，全新 profile 及合成记录）通过阅读默认态、长正文、三种文风、月龄、非私密摘要（奶 200 ml、记录睡眠 1 小时 42 分、实际/勾选餐食）、私密过滤、旧版日记原文、编辑/预览/保存/弃稿保护、多宝宝/真实双标签、320/375px 明暗色无横向溢出、有效操作控件至少 44px、V1/V2 备份恢复、旧 r33 模拟缓存清理/无关缓存保留以及离线读取；终轮未观察启动时序异常、未捕获错误或第三方外部请求。
- 局限：仍需用户确认实际审美与真实手机体验；未使用真实用户数据。SW 旧缓存测试为模拟旧缓存而非真实活跃旧 worker 更新。无真实 AI 模型、照片/识图、插画、分享/PDF、孕期、云同步、小程序及变现。本阶段仅优化本地模板和阅读体验，未正式发布。

## 2026-12-24 成长日记 MVP 隔离开发（未发布）

- 独立工作区基线为 GitHub main 的 c77a7ef，开发分支 feature/v2-growth-diary；原 F 盘仓库、旧版正在使用的站点数据和 GitHub 远端未改动。本轮仅阶段 0/1、本地模板；不上线、不推送、不使用真实宝宝记录。具体规格见 docs/v2-growth-diary-mvp.md。
- 已新增按宝宝与本地日期汇总事实、父母/宝宝/绘本三种本地日记模板，过滤排便、尿尿、反应和私密备注；自定义/改名作息任务默认私密。只记录已确认的实际事项；未来事项、未完成计划、未经确认的默认起床不进入事实。跨日结束的睡眠按本日时长切分。
- 已新增 growthDiaries 存储、每宝宝每日本地唯一日记、严格校验、V1 JSON 备份向上兼容和新版 JSON 恢复；IndexedDB schema 增至 2，与既有 appSettings.dataVersion 审计分开。新增被旧连接阻塞的升级提示和新版连接 versionchange 关闭。持久层在隔离 Chrome origin 使用模拟数据验证过 V1→V2、保留旧记录、同日更新、备份恢复、重置、刷新及旧连接被阻塞提示。
- 清洁基线 npm test 为 345/345。独立审查复验全量 npm.cmd test 377/377、npm.cmd run check 和 git diff --check 通过；最终 UI/PWA 专项 14/14 通过。代码审查确认手工日记可保存、生成不会自动覆盖已保存记录、未保存稿在重载/更新及跨宝宝切换时有保护。QA 最终复跑同为 377/377，check、diff check 通过。Service Worker 缓存修订 r33。
- Chrome 隔离真实浏览器验收（仅模拟数据）：V1 导入、真实记录筛选、默认私密过滤、编辑保存刷新、再生成及弃稿确认、防注入、320/375px 无横向溢出、320px 深色模式及 ≥44px 控件、多宝宝与真实双标签切换及回切未保存草稿、空白日手写、V2 备份新上下文恢复、离线刷新通过；未观察到外部请求及未捕获错误，测试服务已关闭。
- 新上下文 V2 备份恢复后曾有一次首次点击设置未显示；测试在导航增加可见性确认及一次重试后全流程通过，后续需持续观察启动时序。尚未覆盖真实手机设备、真实用户资料和未实现的 AI/拍照功能；上述结果不等于正式发布。
- 待正式部署前确保旧版数据备份完整、关闭同 origin 的旧页面、验证实际迁移；物理 IndexedDB 版本升高后不可直接用旧代码降级打开同一数据库。隔离测试服务可直接停止，现有旧版不受影响。照片、云端 AI、插画、分享/打印、微信小程序、广告和付费均不在本轮实现范围。

## 2026-10-18 深色模式生活趋势标签修复

- 生活趋势指标和时间范围的未选中按钮改为使用主题表面色；375px 深色模式下实测背景为 `rgb(50, 40, 35)`、文字为浅色 `rgb(255, 242, 231)`，选中状态保持强调色背景和白色文字。
- Service Worker 缓存修订升级为 `baby-growth-v1-20260720-r32`。
- `npm.cmd run check`、完整 `npm.cmd test` 和 `git diff --check origin/main..HEAD` 通过；隔离浏览器的 375px 深色模式验收无横向溢出（`scrollWidth` 与 `clientWidth` 均为 375）。

## 2026-10-14 最近记录与提醒统一排序

- “最近记录与提醒”已将日常记录、已结束睡眠、新食材观察和提醒合并为一条按业务时间倒序的时间线；相同时间按固定类型与 ID 稳定排序，无效时间保留并置于末尾。
- 日常记录使用 `occurredAt`，睡眠使用 `startAt`，新食材使用首次尝试 `date`，提醒无论是否完成均使用原定 `dueDate`；现有数据与备份结构无需迁移。
- Service Worker 缓存修订升级为 `baby-growth-v1-20260720-r31`。
- 自动化验证：`npm.cmd run check`、`npm.cmd test`（345 项）和任务范围 `git diff --check` 通过；375px 手机视口真实 UI 验收确认跨类型排序、完成旧提醒不跳顶、刷新顺序稳定且无文档级横向溢出。

## 2026-08-16 Actual-meal release preparation

- Service Worker cache revision is `baby-growth-v1-20260720-r30`; the application shell includes every JavaScript file under `src`, including `src/features/meals/actual-meal.js`.
- Automated Service Worker tests continue to verify app-owned obsolete-cache cleanup, current-cache-only reads, navigation network-first behavior, and asset cache-first behavior.
- Automated verification: `npm.cmd test` passed all 341 tests.
- Local browser acceptance at 375px and 320px found no document-level horizontal overflow and no visible form control below 44px high. Saving an unchecked actual meal kept its plan status unchanged; saving a checked actual meal changed the status to eaten; editing retained the planned recipe while updating the actual meal name, time, amount, and note.
- Additional isolated-origin browser acceptance restored a V1 backup containing current and historical `actualMeal` records, displayed the restored current record, kept historical actual-meal actions hidden before unlocking, and exposed edit/delete only after “修改记录”. Confirmed deletion removed only the actual-meal summary; deletion cancellation remains covered by automated behavior tests rather than a completed browser interaction.

## 2026-08-15 Rolling-menu mobile release

- Service Worker cache revision is `baby-growth-v1-20260720-r29`; the application shell includes every JavaScript file under `src`, including `src/features/growth/latest-summary.js`.
- Automated Service Worker tests verify app-owned obsolete-cache cleanup, current-cache-only reads, navigation network-first behavior, and asset cache-first behavior.
- Real `previewBackup` tests accept legacy natural-week menus, exact-date menus, and legacy schedule templates that retain `napToMealMinutes`.
- Automated verification: `npm.cmd test` passed all 307 tests.
- Manual browser acceptance at 375px confirmed a menu generated from 2026-08-15 through 2026-08-21 with 21 breakfast/lunch/dinner meals; growth cards showed the latest weight, height, and tooth values with dates; a nine-record timeline stayed within its 288px internally scrollable region and its native eight-option filter worked.
- Manual browser acceptance at both 375px and 320px found no page-level horizontal overflow in Settings, all checked controls remained at least 44px high, and the schedule dialog no longer contained `napToMealMinutes`.

## 2026-08-15 Final mobile acceptance fix

- Fixed the real browser menu-generation click path by capturing the clicked button before asynchronous preference loading.
- Service Worker cache revision is `baby-growth-v1-20260720-r28`.
- Verification: 282 automated tests passed. Manual browser acceptance at 375px confirmed 7 days x breakfast/lunch/dinner (21 meals), exact daily value/date labels, contained 14-day horizontal scrolling, and no page-level horizontal overflow.

## 2026-08-15 三餐菜单与历史发布准备

- 自动化测试已覆盖每日早餐、午餐、晚餐三餐菜单，以及历史菜单需确认后才可编辑。
- 自动化测试已覆盖每日趋势图展示精确每日数值，并区分缺失值与真实零值。
- 备份校验继续接受未包含 `mealType` 的旧菜单；显式 `mealType` 仅接受 `breakfast`、`lunch`、`dinner`。菜单起始日和每日日期必须是真实存在的日历日期，餐次 ID 与名称不能为空白。
- 畸形菜单日期项或餐次项会统一报告 `weeklyMenus` 字段无效，不会暴露原生类型错误。
- Service Worker 缓存版本升级为 `baby-growth-v1-20260720-r27`，应用壳自动测试确认包含全部 `src` JavaScript 文件；激活时仅清理本应用前缀的旧缓存并保留其他应用缓存，离线读取仅访问当前应用缓存。
- 自动验证：281 项测试全部通过；浏览器手工验收尚未进行。

## 2026-08-14 中文菜谱搜索与睡眠选项修复

- 菜谱搜索会等待中文输入法完成组词后再筛选，避免输入框在拼音组合期间被重新渲染。
- 离开菜谱页后会丢弃尚未执行的搜索刷新，避免干扰记录页的睡眠类型选择。
- Service Worker 缓存版本升级为 `baby-growth-v1-20260720-r26`。
- 验证：220 项自动化测试通过；浏览器实测“南瓜”中文搜索和夜间睡眠选择通过。

## 2026-08-12 Weight decimal input fix

- Weight entry now uses a 0.01 kg step, so values such as 12.55 are accepted; height remains at 0.1 cm precision.
- Service Worker cache revision is `baby-growth-v1-20260720-r25`.
- Verification: 218 automated tests passed; syntax check and `git diff --check` passed.

## 2026-08-12 通知调度与备份恢复并发保护

- 通知发送在每次发送前和异步发送后验证当前刷新及调度代次；过期任务不会继续发送后续通知，也不会写回提醒 ID。
- 覆盖导入和首次引导恢复在替换存储前立即取消旧刷新、定时器与焦点调度；恢复备份中的提醒 ID 后才重新允许调度。
- 覆盖导入会在新 Store 完成刷新提交后才恢复通知；导入失败会显式重建原有调度。关闭通知会先使在途调度失效，重新开启时显式恢复一次。
- 备份已完成替换后若提醒同步或页面刷新失败，应用保持暂停并移除旧页面全部操作，只显示可访问的安全重载入口。
- Service Worker 缓存版本升级为 `baby-growth-v1-20260720-r24`。
- 自动化验证结果为 217 项全部通过；`npm.cmd run check` 与 `git diff --check` 通过。

更新时间：2026-07-20

## 已完成并验证

- V1 已按新项目方式重写，为无框架、无运行依赖的静态 PWA。
- 本地数据层使用 IndexedDB，并提供内存实现用于测试。
- 已实现多宝宝、每日动态作息、当前/下一事项、日常与睡眠记录、成长时间线和曲线。
- 已实现 600 道食谱、7 天菜单、安全过滤、替换、收藏、偏好、新食物观察和购物清单。
- 已实现 JSON 备份导出、校验导入、全量清除、Service Worker 离线缓存和通知权限状态。
- 自动化测试命令为 `npm.cmd test`；2026-07-20 最近一次运行结果为 46 项全部通过。
- 已完成浏览器手工验收：首次建档、当前事项推进、生成 14 餐菜单、快速记录与时间线展示。

## 明确边界

- 不包含照片功能、旧版本数据迁移、账号、云同步、支付或商业化能力。
- 后台通知为浏览器能力范围内的尽力提醒，不是可靠的系统闹钟。
- 数据只保存在当前浏览器；跨设备需要手动导出/导入备份。

## 发布状态

- 开发分支：`feature/v1-rewrite`
- 已修复跨日任务污染，并加强备份语义校验、餐次状态和购物清单重复生成处理。
- 已补齐作息事项手动调整/保留后续时间、记录编辑删除与睡眠流程、新食物反应、提醒管理和通知调度、时间线事件及 PWA 更新确认。
- 第二轮审查提出的严格备份校验、睡眠管理、提醒调度和独立缓存版本问题已修复；最终复核无 Critical 或 Important。
- 合并与 GitHub 推送状态：已合并到 `main`，并于 2026-07-20 推送到 GitHub。

## 2026-07-23 移动端与睡眠联动优化

- 夜间睡眠结束会作为当天起床锚点：例如 07:00 起床后，早间喝奶调整为 07:20，并按作息规则顺延后续未锁定事项。
- 午间小睡结束后，下一项可用辅食按模板中的间隔调整；默认间隔为 120 分钟。
- 新增睡眠记录、补记、编辑、删除及跨日期调整都会原子恢复并重放受影响日期的作息锚点。
- 今日事项主操作精简为“完成”和“更多操作”；其他处理方式收纳到可访问的模态操作框。
- 睡眠计时区每个状态只展示一个主操作，补记睡眠作为次级入口。
- 菜单与食谱只在展示层隐藏“·搭配数字”，并补充食材用量、主食、质地、阶段和独立状态标签。
- Service Worker 缓存版本升级为 `baby-growth-v1-r4`。
- 自动化验证命令为 `npm.cmd test`；本阶段最新结果为 82 项全部通过，`npm.cmd run check` 与 `git diff --check` 通过。

## 2026-08-12 V2 食谱浏览

- 食谱库支持阶段、关键词、咀嚼入门/进阶和手指食物组合筛选。
- 咀嚼食谱可用原生 `details` 展开配料克数、步骤、入口尺寸、软硬度测试、过敏原、替换建议、餐次和保存信息。
- 旧食谱缺少扩展字段时显示“待补充”，不推断安全、过敏原或进食方式信息。
- 320px 宽度下筛选控件与详情区域改为单列，卡片长文本不会造成横向溢出。
- Service Worker 缓存版本升级为 `baby-growth-v1-20260720-r10`。
- 食谱库初始仅渲染当前筛选结果的前 24 道，并可逐批加载更多；筛选状态在应用刷新后保留。
- 收藏和“不喜欢”通过目录查表保留数字或字符串食谱 ID 的真实类型，V2 字符串 ID 可正常持久化。
- Service Worker 缓存版本升级为 `baby-growth-v1-20260720-r11`。

## 2026-08-11 V2 恢复优先引导

- 空数据库首次启动不会预写 `appSettings.dataVersion`，会先提供 V1 JSON 备份恢复入口，再提供新建宝宝表单。
- 已有宝宝的数据在启动时通过 V2 审计并写入 `dataVersion: 2`，同时保留有效的当前宝宝选择并跳过首次引导。
- V1 备份可在首次引导中原子恢复；成功后进入原宝宝首页并显示恢复宝宝数与记录数，失败会显示错误、清空文件输入且不部分写入。
- 若数据已完整恢复但首页启动失败，引导层会保留并显示持久状态，全部表单控件会锁定，程序化提交也会被阻止，避免混入新宝宝或重复导入。
- 新建宝宝流程继续可用，并与恢复流程共享主应用启动逻辑。
- Service Worker 缓存版本升级为 `baby-growth-v1-20260720-r7`。
- 自动化验证结果为 101 项全部通过，`npm.cmd run check` 与 `git diff --check` 通过。

## 2026-08-12 V2 便便与尿尿快捷记录

- 今日页和记录页均提供独立的“记录便便”“记录尿尿”一键入口，写入当前宝宝的 `dailyRecords`，每次默认记录 1 次。
- 新记录仅使用 `stool` 与 `urine` 两种类型；旧 `toilet`/`stool` 数据不改写，尿尿不会混入旧排便数据。
- 快捷写入期间按钮会锁定，失败时显示可见错误；今日页原有喝奶、喝水与睡眠入口继续保留。
- 320px 手机布局下五个快捷入口按三列换行，保持统一触控尺寸。
- 便便和尿尿记录可编辑发生时间、正整数次数及备注；保存失败时编辑框保持打开并显示错误。
- 编辑保存期间会锁定提交、取消和背景关闭路径，避免看似取消但后台仍写入；失败后恢复取消能力。
- Service Worker 缓存版本升级为 `baby-growth-v1-20260720-r15`。
- 生活趋势已接入当前宝宝的本地记录：默认显示 7 天睡眠，可切换奶量、便便、尿尿以及 7/14/30 天；记录或睡眠变更后刷新，切换宝宝和导入备份时重置选择。
- 日常记录或睡眠存储区读取失败时，五个主页面仍会渲染；记录页与成长趋势会明确显示数据暂不可用，不把空列表冒充真实的零记录。
- 睡眠存储读取失败时，今日睡眠显示“暂不可用”，真实零记录仍显示 `0.0 小时`；记录错误态不再同时显示“还没有记录”。
- 渲染复用 AppStore 已加载的宝宝、任务和周菜单，避免一次刷新重复读取；除日常记录和睡眠外的关键存储失败会终止渲染，饮食排除规则不会被伪装为空。
- 同一刷新周期由单一快照协调 AppStore、页面渲染与通知调度；`appSettings`、提醒及其他存储在该轮最多读取一次。
- 并发刷新使用代次与宝宝 ID 双重校验，过期快照及过期错误不会渲染或调度提醒；每轮使用隔离 AppStore，避免交错读取污染共享状态。
- 导入备份后会原地清空并重载已通知任务 ID，不会把旧备份前的 ID 写回新数据。
- 趋势选择在切换、删除宝宝及导入备份后重置；Service Worker 缓存版本升级为 `baby-growth-v1-20260720-r21`。
- 自动化验证结果为 207 项全部通过，`npm.cmd run check` 与 `git diff --check` 通过。
## 2026-12-25 Qwen 私用日记 r41 接入测试

- V2 独立 worktree 的 AI 接入变更已落地，原 V1、远程 main 和正式 PWA 没有变更或推送。
- Cloudflare Workers Free 私用测试后端与 SQLite Durable Object 限额已部署；百炼 API Key 由用户直接通过 Wrangler Secret 输入，独立访问码已加密保存在本机。两个 secret 名称已验证，未授权请求返回 HTTP 403；密钥均不进源码、文档及备份。
- 百炼北京 qwen3.8-27b，免费额度用完即停；用户主动确认脱敏数据后才发送。真实调用均为虚构事实，首次复杂测试 422（事实校验拒绝），第二次简化时间线 200；改良提示词、整小时数字校验及新增场景拒绝测试后，第三次完整虚构时间线 200（3.45 秒），保留时间、180ml、10个小时、2小时15分钟、与昨天相差30分钟。部分修饰永久存在模型推断风险，家长仍需审阅；不保证全部语义正确。
- 本机 465 项自动测试全通过，语法及 diff 检查通过。4184 已提供 r41；尚未完成真实手机界面验收、用户真实数据生成和正式上线。每日限制按 UTC 日期计数（北京时间 08:00 重置），3 次真实测试已用完当前 UTC 日的 3 次私用网关额度；不能通过重建 Worker 绕过计数。日记仍可手写或本地生成。
