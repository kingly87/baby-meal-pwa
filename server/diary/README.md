# 小小日子私用 AI 日记中转（部署说明）
先确认北京 qwen3.8-27b 的免费额度用完即停已生效，最好将 API Key 模型访问权限限制为该模型。不要在浏览器、聊天、Git或备份中保存 API Key。只使用 Cloudflare Workers Free，若提示购买或升级，停止。
部署前确认 Cloudflare 及百炼的数据规则，测试只用模拟数据；家长确认后才发送脱敏时间线。
1. 登录自己的 Cloudflare 账户，准备 Workers Free（不要升级）。
2. 仅在主人明确授权上线后，在此目录使用官方 Wrangler CLI（安装前核对来源，限流 binding 要求 4.36.0 或更新版本）。设置 `APP_ORIGINS` 为实际 PWA origin 和测试 origin，禁止开放任意 origin。先阅读下方加固上线核对表。此版本未配置密钥、限流 binding 时会拒绝生成。
3. `npx wrangler secret put DASHSCOPE_API_KEY`，在交互输入中自行粘贴百炼密钥。
4. 生成独立高熵日记访问码（24–200字符），执行 `npx wrangler secret put DIARY_ACCESS_TOKEN`，在交互输入中填访问码。不要将百炼密钥作为访问码。加固版本还需单独的 `RATE_LIMIT_KEY_SECRET`，见下方；切勿把三个密钥混用。
5. 打开隔离 PWA 成长日记 → 文风与更多 → AI 服务设置，输入 Worker 的 HTTPS 地址（结尾 /api/diary）和独立访问码。点击 AI 生成日记，确认脱敏预览。生成草稿不自动保存，失败不会覆盖原稿。
6. 先用虚构数据核实中文正文、时间/数字、免费额度扣减和用完即停。代码端每 UTC 日3次、月60次、累计180次（含失败）硬限制，不自动重试；额度满后本地模板及手写仍可用。实际免费额度依上游为准。服务端仅保存用量计数，不记录请求/响应；上游数据规则需独立核实。
7. 仅用户确认后发布，撤回可关闭 Worker、轮换访问码/API Key；APP 本地资料不受影响。

## 防滥用加固（本地验证，未部署）

- 请求必须命中允许的 origin 与支持的 API 路线（文字日记 `/api/diary`，以及阶段二新识图路线 `/api/moment-description`）。浏览器预检只允许 POST，不计 AI 次数；CORS **不是鉴权**，脚本可伪造 Origin。合格路径的 POST 先检查 Cloudflare Workers Rate Limiting binding，后检查 24–200 字符的 Bearer 访问码、JSON 类型、各路线请求限制和数据结构，再预留原有持久额度（UTC 日3、月60、累计180次，失败同样占用已预留次数）。
- 配置为每个 Cloudflare 位置、每个来源地址 12 次 / 60 秒的近似限流。仅取边缘提供的 `CF-Connecting-IP`，不使用可由客户端写入的 `X-Forwarded-For`。使用独立服务端 secret 作 HMAC-SHA256，只把带前缀的摘要键交给短期限流 binding；不把原 IP、摘要、请求体、访问码或上游密钥保存到本应用数据库及日志。摘要仍属于伪匿名标识，不宣称完全匿名，Cloudflare 自身如何处理元数据应以官方政策为准。
- 限流拒绝返回 HTTP 429 / `rate_limited` 与 `Retry-After: 60`。绑定、secret、边缘 IP 缺失或限流调用异常均 HTTP 503 / `rate_limit_unavailable`，不调用 AI、不消耗持久额度；客户端不重试。额度耗尽 `quota`、上游限流 `provider_limit` 分别提示。应用仍可离线日记与手写。
- 此阈值并非全球硬上限：Cloudflare 地点间计数隔离、同地点近似同步；蜂窝网络/代理/NAT 共享 IP 可能让家长短暂一同被限速，分散地址、代理或其他 Worker 子请求可能改变实际来源键。来源 IP 不作认证，一直要求访问码；持久的家庭总调用额度仍是独立硬保护。
- 限流发生在 Worker **已经被调用后**，无法防止公网攻击者先消耗 Workers Free 请求次数（官方目前 100,000 次/UTC 日、按账号共享）。Free 不应自动升级，攻击可能令当天 AI 不可用；并不能宣称具备 DDoS 绝对防护或费用绝对安全。公网 AI 暂不提供其他用户，独立私用访问码不分享。

### 上线前核对（需要授权；本次未执行）

1. 确认 Workers 仍为 Free、百炼 qwen3.8-27b 免费用完即停，且账户能使用上述 Rate Limiting binding，不提示购买或升级。已核对官方 [限流绑定](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) 的 API/TOML 写法与 Wrangler 版本要求；[Workers 定价](https://developers.cloudflare.com/workers/platform/pricing/) 没有单列该绑定收费，本次没有进入账户或实际部署验证 Free 兼容性。若不明确则保留原线上、停止部署。确认 namespace_id 在此账户中唯一。
2. 由主人生成独立至少 32 字符的随机 HMAC secret（建议 32 随机字节编码成十六进制），名为 `RATE_LIMIT_KEY_SECRET`。值只录入 Cloudflare secret，禁止加入网页、日志、仓库及备份。不要使用 API Key 或访问码充当此 secret。
3. 保留现运行版本、原 DO 额度状态及原密钥，不重建对象、不重置额度。经过授权再检查现有和新 secret、binding、部署预览是否就绪。注意官方 [Secrets](https://developers.cloudflare.com/workers/configuration/secrets/) 文档说明普通 `wrangler secret put` 会立即部署一个新版本；不要在未获上线授权时运行。现有 Worker 的新版本须按计划一起更新代码和绑定，记录可撤回的上一版本。当前 `workers_dev=true` 保留原服务地址，明确 `preview_urls=false` 不新增版本/预览 URL（参见 [Wrangler 配置](https://developers.cloudflare.com/workers/wrangler/configuration/)）。
4. 仅使用非儿童真实资料的模拟事实、小量合法请求验收，确认原授权方式、错误类型、额度、端侧不自动覆盖旧稿、回退模板正常，不对现网做压测。若有不支持的绑定或合法请求被错拒，停止、回滚上个版本，不绕开访问码和额度限制。

### 免费聚合监测建议（未启用额外日志或告警）

保持 `observability.enabled=false`，避免默认调用日志采集 IP/请求元数据。上线经确认后可在账户 Workers & Pages → 对应 Worker → Metrics 查看 [官方聚合调用与状态指标](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/)，按 HTTP 响应状态筛选请求数、观察 403/429/503/5xx 的异常升高及免费额度接近上限的迹象。这里的 429 总数包含不同原因，不应直接当攻击数量；准确区分 `rate_limited` / `quota` / `provider_limit` 可后续评估无用户标识的聚合计数，只输出固定错误类别与数量，禁止原始请求、IP、摘要键、访问码或日记内容，确认免费和隐私后才启用。短时 403/429 不是已确认受攻击，暂时停用 AI 即可让日常离线功能继续使用；若访问码/API Key 确认泄露，授权后轮换相应凭据，不能仅靠限流。


## 阶段二：随手拍识图（r53）

- 新路线 `POST /api/moment-description` 与原文字日记路线严格分开；原文字日记提示词和调用参数不变。识图 prompt 版本 `moment-v1` 固定在源码，后续优化单独保留版本。
- 识图仅接收用户明确确认的一张 JPEG 压缩副本（最长边 1280 像素、最多 512 KiB）；只接收 `category: "memory" | "meal"` 和 Base64 数据 URL，不允许外部图片 URL、额外字段、私密或健康类别。客户端先去除 Canvas 自动附带的 ICC 色彩配置，随后与 Worker 双端检查 JPEG 结构，拒绝其余 EXIF、XMP、ICC、注释、缩略图及图片尾部额外数据；这不是完整匿名化或图片语义审查，照片可见内容仍可能透露隐私。
- 调用仍使用北京 `qwen3.8-27b`、官方 OpenAI 兼容视觉接口 `image_url`，固定模型、关闭思考、最多 240 输出 token、不重试。模型仅提出可编辑的可见事实文字，不能辨认身份、转录敏感文字、猜测吃过多少、行为/关系/时间或给健康判断；响应结构及明显指令、联系方式、标签、医疗判断接受最低限度校验；结果仍可能有误，必须由家长确认才进入时间线，不自动写日记。
- 识图与文字日记使用同一 Bearer 访问码、HMAC IP 近似限流、同一个 `family` Durable Object 额度（UTC 日3、月60、累计180；失败占用已预留次数）。图片路由独立限制请求体约700 KiB，文字日记仍保持30KB。启用 DIARY_UNLIMITED_PRIVATE_TEST=true 时，文字与识图均不计应用硬额度；仍保留访问码、单 IP 防滥用限流与上游免费额度用完即停。不创建另一额度对象，不因新增路线绕开免费预算。
- 不记录或保存图片、识图正文、访问码等请求/响应数据到 Worker 自有存储和日志；上游和中转服务的实际数据处理政策仍需核对。用户不授权图片时不上传。
- r53 使用合成图片完成上游真实验收，不使用真实儿童资料；手工随手记照常可用。仅在主人授权部署、加固检查和额度核验通过后，另用合成图片验收上游与回滚路径。勿擅自开通或收费。
- 官方文档（2026-12-25 核对）：[模型支持能力](https://help.aliyun.com/zh/model-studio/qwen3-8-27b/)、[通义千问视觉 OpenAI 兼容接口](https://help.aliyun.com/zh/model-studio/qwen-vl-compatible-with-openai)、[视觉理解/Base64 参数](https://help.aliyun.com/zh/model-studio/vision)、[多模态结构化输出](https://help.aliyun.com/zh/model-studio/qwen-structured-output)。
