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
