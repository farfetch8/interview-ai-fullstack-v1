const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const config = require('../config/config');
const eventBus = require('./eventBus');
const Job = require('../models/job.model');

/**
 * Attach WebSocket server to an existing HTTP server
 *
 * 候选人实现要求：
 * 1. 创建 WebSocket.Server({ server, path: '/ws/job' })（注意：路由通过 handleProtocols 或 URL 解析区分）
 *    实际 URL 格式：ws://host/ws/job/:jobId?token=<jwt>
 * 2. 在 connection 事件中：
 *    a. 解析 request.url，提取 jobId 和 token query 参数
 *    b. 用 jwt.verify(token, config.jwt.secret) 验证 token
 *    c. 查询 MongoDB 确认 job.tenantId === tokenPayload.tenantId（租户隔离）
 *    d. 验证失败则 ws.close(4001, 'Unauthorized')
 *    e. 验证成功则监听 eventBus 上的 `job:${jobId}` 事件，收到后 ws.send(JSON.stringify(event))
 *    f. 收到 progress === 100 的事件后，延迟 500ms 关闭连接
 * 3. 客户端断开时移除 eventBus 监听器（防止内存泄漏）
 *
 * @param {http.Server} server - Express HTTP server instance
 * @returns {WebSocket.Server}
 */
const attachWsServer = (server) => {
  const wss = new WebSocket.Server({ server });

  wss.on('connection', async (ws, request) => {
    const baseUrl = `http://${request.headers.host || 'localhost'}`;
    const parsed = new URL(request.url, baseUrl);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const isJobPath = segments.length === 3 && segments[0] === 'ws' && segments[1] === 'job';
    const jobId = isJobPath ? segments[2] : null;
    const token = parsed.searchParams.get('token');

    if (!jobId || !token) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    try {
      const payload = jwt.verify(token, config.jwt.secret);
      const job = await Job.findOne({ jobId, tenantId: payload.tenantId });
      if (!job) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      const listener = (event) => {
        if (ws.readyState !== WebSocket.OPEN) {
          return;
        }
        ws.send(JSON.stringify(event));
        if (event.progress === 100) {
          setTimeout(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.close(1000, 'Completed');
            }
          }, 500);
        }
      };

      eventBus.on(`job:${jobId}`, listener);
      ws.on('close', () => {
        eventBus.off(`job:${jobId}`, listener);
      });
    } catch (error) {
      ws.close(4001, 'Unauthorized');
    }
  });

  return wss;
};

module.exports = { attachWsServer };
