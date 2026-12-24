# 小小日子私用 AI 日记中转（部署说明）
先确认北京 qwen3.8-27b 的免费额度用完即停已生效，最好将 API Key 模型访问权限限制为该模型。不要在浏览器、聊天、Git或备份中保存 API Key。只使用 Cloudflare Workers Free，若提示购买或升级，停止。
部署前确认 Cloudflare 及百炼的数据规则，测试只用模拟数据；家长确认后才发送脱敏时间线。
1. 登录自己的 Cloudflare 账户，准备 Workers Free（不要升级）。
2. 在此目录使用官方 Wrangler CLI（安装前核对来源），运行 `npx wrangler login` 和 `npx wrangler deploy`。设置 `APP_ORIGINS` 为实际 PWA origin 和测试 origin。禁止开放任意 origin。首次部署无密钥时所有生成请求都失败。
3. `npx wrangler secret put DASHSCOPE_API_KEY`，在交互输入中自行粘贴百炼密钥。
4. 生成独立高熵日记访问码（至少24字符），执行 `npx wrangler secret put DIARY_ACCESS_TOKEN`，在交互输入中填访问码。不要将百炼密钥作为访问码。
5. 打开隔离 PWA 成长日记 → 文风与更多 → AI 服务设置，输入 Worker 的 HTTPS 地址（结尾 /api/diary）和独立访问码。点击 AI 生成日记，确认脱敏预览。生成草稿不自动保存，失败不会覆盖原稿。
6. 先用虚构数据核实中文正文、时间/数字、免费额度扣减和用完即停。代码端每 UTC 日3次、月60次、累计180次（含失败）硬限制，不自动重试；额度满后本地模板及手写仍可用。实际免费额度依上游为准。服务端仅保存用量计数，不记录请求/响应；上游数据规则需独立核实。
7. 仅用户确认后发布，撤回可关闭 Worker、轮换访问码/API Key；APP 本地资料不受影响。
