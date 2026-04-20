# SELF-REVIEW

**候选人：** farfetch8
**提交时间：** 2026-04-20
**仓库 URL：** https://github.com/farfetch8/interview-ai-fullstack-v1

## 完成情况

勾选已完成的模块，未完成的简述卡在哪里：

- [x] A 多租户 Auth（requireTenant 中间件 + login.jsx）
- [x] B Redis 计费（Lua 原子扣费 + seed）
- [x] C BullMQ 队列（Job Schema + Worker 4 阶段 + MongoDB 状态）
- [x] D WebSocket（WS 鉴权 + 事件推送 + dashboard.jsx 进度条）
- [x] E Docker（frontend/Dockerfile + 四服务 healthcheck / depends_on / volumes）

未完成说明：

> 无。主链路已跑通：登录 -> 余额查询 -> 提交任务 -> 4 阶段进度推送 -> 完成扣费后余额更新。

---

## 四个问题（必答，不限字数，写真实经历）

### 1. 追问过程

> 贴出你认为最有价值的一轮 AI 对话——你最初问了什么，AI 哪里回答得不够或有误，你怎么追问的，最终得到了什么结论？

原始 prompt：
「在生产级Express骨架上扩展5个模块 完成端到端Demo  完成登录模块（JWT）」。

第一轮回答只完成了代码实现思路，但我在虚拟机联调时出现 `Failed to fetch`，说明“代码完成”不等于“端到端完成”。我继续追问并贴日志，最终定位为前端容器环境变量仍是 `localhost`，浏览器实际在访问 `192.168.100.128`，导致跨机器地址错误。

最终结论：容器内 `NEXT_PUBLIC_BACKEND_URL` / `NEXT_PUBLIC_WS_URL` 必须改成虚拟机可访问地址 `192.168.100.128`，并重建 frontend 镜像后再验收。

---

### 2. 卡住的地方

> 你卡得最久的地方是什么？花了多长时间？期间走过哪些死路，最后怎么解开的？

我卡最久的是 Docker 联调阶段，约 30-40 分钟，主要有两段：

1) Windows 本机无法运行 Docker  
- 现象：`docker : 无法将“docker”项识别为 cmdlet...`  
- 死路：一直在 Windows 本机重试 compose 命令。  
- 解法：切到已安装 Docker 的虚拟机执行 compose。

2) 前端容器启动异常与接口不可达  
- 现象 A：`sh: next: Permission denied`，frontend 重启。  
- 现象 B：页面可打开但登录报 `Failed to fetch`。  
- 死路：误以为后端接口没起。  
- 解法：先清理前端依赖并重建镜像；随后用 `docker compose exec frontend sh -lc 'echo $NEXT_PUBLIC_BACKEND_URL; echo $NEXT_PUBLIC_WS_URL'` 直接读容器环境，发现是 `localhost`，改成 `192.168.100.128` 后恢复。

---

### 3. 架构延伸

> 现在 eventBus 是进程内通信，如果 backend 横向扩展到 3 个实例，WS 进度推送会在哪里失效？你会怎么改？

会失效在“事件源与连接不在同一实例”的场景。

当前 `eventBus` 是进程内内存事件，Worker 在实例 A 里 `emit(job:xxx)`，只有 A 进程能收到；如果用户 WebSocket 连接在实例 B，B 收不到事件，前端看不到进度更新。

改法：
1. 把进度事件改为跨实例消息总线（Redis Pub/Sub、Redis Streams、NATS、Kafka 均可）。  
2. Worker 统一发布 `job:{id}` 事件到总线。  
3. 各 backend 实例订阅并只向本机已连接且鉴权通过的 WS 客户端转发。  
4. 增加事件幂等字段（jobId + phase + seq）避免重复推送。  
5. 需要可追溯时，进度也落 Mongo（当前已有）并提供补拉接口。

---

### 4. 回头看

> 做完之后，你觉得这个设计里哪个决策值得质疑？如果让你重来，你会改什么？

我最想质疑的是：为了演示速度，登录做成“任意用户名直接签发 token”，这有助于考核链路集成，但弱化了真实安全边界。

如果重来我会做两点：
1. 保留 demo 登录，但把路由明确标注为 `demo-only`，避免被误用到生产。  
2. 增加最小安全闭环：固定测试用户白名单、短效 token、审计日志，避免“任何输入都可登录”带来的误解。

---

## Claude Code 使用证据

贴出你认为最关键的 3 条 prompt 原文（不是描述，是原文）：

**Prompt 1：**
```
在生产级Express骨架上扩展5个模块 完成端到端Demo  完成登录模块（JWT）
```

**Prompt 2：**
```
从 Windows 一键 SSH 到虚拟机并启动”的完整命令。
```

**Prompt 3：**
```
填写 SELF-REVIEW.md 后commit `https://github.com/farfetch8/interview-ai-fullstack-v1/blob/master`
```

---

## 已知 Bug / 未处理边界

- `frontend` 在 dev 模式下有 `pnpm: not found` 日志噪音，当前不阻塞运行，但建议统一包管理器并清理相关启动脚本来源。
- `docker-compose.yml` 的 `version` 字段会出现 obsolete 警告，不影响功能，建议后续移除保持配置清洁。
