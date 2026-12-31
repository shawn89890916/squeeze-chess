# Squeeze Chess (`chess.navopath.com`)

创新中国象棋与国际象棋网页对战平台，基于 Cloudflare Workers + Durable Objects 构建。

## 支持玩法
- **常规 (`standard`)**：传统标准规则（王车易位、过路兵、逼和、禁照面）
- **挤压 (`squeeze`)**：每隔数步推板前移挤压一列，挤出棋盘即出局
- **坍塌 (`collapse`)**：每隔数步边列连同棋子下陷出局
- **轰炸 (`bomb`)**：每隔数步随机轰炸标记区域
- **迷雾 (`fog`)**：仅见己方视野，默认「杀气心跳」预警（不泄露攻击源坐标），吃将/王即胜
- **自定义 (`custom`)**：自由组合玩法、间隔步数、方向与时间限制

## 子网页路由
- `/` — 大厅（双棋种入口、模式直达、规则与历史棋谱）
- `/<game>` — `xiangqi` / `chess` 默认配置页
- `/<game>/<mode>` — `standard` / `squeeze` / `collapse` / `bomb` / `fog` / `custom`
- `/<game>/room/<id>` — 好友联机房间（支持请求悔棋与计时器）
- `/<game>/rules` · `/<game>/rules/<mode>` — 真实棋盘动态演示规则页
- `/<game>/history` — 本机历史棋谱与动态复盘

## 构建与测试
```bash
node scripts/unpack.mjs
node scripts/apply-fog.mjs
node scripts/apply-v2.mjs
node scripts/apply-v3.mjs
node scripts/apply-v4.mjs
node scripts/apply-v5.mjs
node scripts/apply-v6.mjs
node scripts/apply-v7.mjs
node scripts/pack.mjs
```

```bash
node tests/fog.test.mjs
node tests/v2.test.mjs
node tests/v3.test.mjs
node tests/v4.test.mjs
node tests/v5.test.mjs
node tests/v6.test.mjs
```

## 部署
```bash
npx wrangler deploy
```

### 迷雾 AI

两套模型分别预测候选落点被攻击的概率。对局中只把视野、允许的将军提示、己方走法和公开开局交给搜索线程。训练时用完整棋局生成标签。每种棋用 360 局训练，另用 60 局验证，误差和权重保存在 data 目录。该指标衡量风险预测，不等同于胜率。

在上面的 apply-v7 之后、pack 之前运行以下步骤。保留现有权重时跳过前两行。

```bash
node scripts/fog/train.mjs xiangqi > data/xiangqi.json
node scripts/fog/train.mjs chess > data/chess.json
node scripts/fog/apply.mjs
node scripts/pack.mjs
node tests/fog-model.test.mjs
node tests/v7.test.mjs
```

与旧版换先对局需本地有完整的基线提交 59eaeb2。参数依次是棋种、起始开局编号、开局数、每步搜索节点数及可选基线版本。每盘先走四步同种子的随机安全着法，交换先后手，三次重复或 84 步仍未分胜负的单列为 limit。该对比固定搜索节点，未模拟设备计时。

```bash
node scripts/fog/match.mjs xiangqi 10 6 4096
node scripts/fog/match.mjs chess 10 6 4096
```

### 迷雾应将

在迷雾 AI 脚本之后、打包之前执行 `node scripts/fog/upgrade.mjs`。应将策略只读取当前可见局面、历史观察和允许的预警。可见攻击优先排除未解将着法，隐藏攻击用条件概率模型比较攻击方向，并结合推演局面评估防守。能直接取胜时优先取胜。组合模式遇到轰炸或缩圈结算，仍交给逐局面推演。

以下命令从模拟棋局重新拟合隐藏攻击来源的权重。使用仓库已有权重时可跳过。重新拟合后从未注入应将策略的页面执行升级脚本。

```bash
for game in xiangqi chess; do
  node scripts/fog/train-defence.mjs "$game" 12000 1500 | node scripts/fog/fit-defence.mjs > "data/$game-defence.json"
done
node scripts/fog/upgrade.mjs
node scripts/pack.mjs
node tests/fog-defence.test.mjs
```

用下列命令重放独立的应将测试，参数依次为棋种、起始种子、种子数、每步搜索节点预算。每个种子至多取一个有安全应对且不能直接吃王的局面。完整棋盘只用于生成局面和事后评分，成功代表走完后己方将王未受攻。

```bash
node scripts/fog/check-bench.mjs xiangqi 2300 300 2048
node scripts/fog/check-bench.mjs chess 2300 300 2048
```


## 独立游戏链接与持久联机房间
- `/<game>/ai/<variant>` 与 `/<game>/local/<variant>` 可直接进入人机与同机，返回上一页回到玩法设置；重新加载使用当前玩法的默认设置。
- 旧的 `/party/<id>` 邀请链接跳转到 `/room/<id>`。
- 新建好友联机时使用 `/room/<6位数字邀请码>（保留前导0）` 邀请，后台根据当前对局进入中国象棋或国际象棋；双方换游戏后，房间身份、邀请链接和消息仍保留。
- `/<game>/party/<id>` 是实际对局地址，服务端 `POST /p/<id>` 在同一个独立 Match Durable Object 中保存双方身份、棋局与房间消息。旧 `/r/<id>`、`/w/<id>` 与局域网模式不变。
- 双方都可提议新对局，待另一方明确同意才切换；拒绝或撤回保留当前棋局。未入座时可直接调整。自定义组合、现有重赛/悔棋/认输和计时规则沿用原引擎。
- 房间的消息记录最多 100 条，单条最多 180 字；不泄露入座密钥。持续使用时刷新保存期限，30 天无状态变更后自动清理。对局结束后仍能发消息。
- 大厅与游戏设置页均支持粘贴6位邀请码或完整邀请链接；创建时服务端原子检查号码冲突并重试，入座密钥独立于邀请码。刷新恢复同一入座身份。
- 新旧协议共享原 Worker 和 Match 绑定，不需新建云资源或执行迁移。

回归：
```bash
node scripts/pack.mjs
node tests/party.test.mjs
node tests/short-room.test.mjs
node tests/party-ui.test.mjs
# 在具有 Playwright 与 Chromium 的开发机执行双浏览器测试：
node tests/party-browser.test.mjs
```
