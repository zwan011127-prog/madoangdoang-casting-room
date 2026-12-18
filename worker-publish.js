/**
 * 共享图库 · 发布代理（Cloudflare Worker）
 *
 * 作用：库存页把整理好的 shared-data.js 内容发到这里，
 * Worker 用服务端保存的 GitHub Token 写回仓库，前端全程接触不到 Token。
 *
 * 需要两个环境变量（在 Cloudflare Workers 后台 Settings > Variables 里添加，类型选 Secret）：
 *   GITHUB_TOKEN  GitHub 个人访问令牌，需要能读写该仓库的 Contents 权限
 *   RELEASE_KEY   自定义发布口令，前端设置里要填同一个值
 *
 * 可选环境变量：
 *   ALLOWED_ORIGIN  允许的来源，例如 https://zwan011127-prog.github.io
 *                   留空则允许任意来源（仍受 RELEASE_KEY 保护）
 *
 * 仓库信息写在下面，如需换仓库改这两行即可。
 */
const OWNER = "zwan011127-prog";
const REPO = "madoangdoang-casting-room";
const BRANCH = "main";
const FILE_PATH = "shared-data.js";
const MAX_BYTES = 8 * 1024 * 1024; // 8MB，够了，也避免被滥用

const API = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${FILE_PATH}`;

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status: status || 200,
    headers: Object.assign(
      { "Content-Type": "application/json; charset=utf-8" },
      headers || {}
    ),
  });
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = env.ALLOWED_ORIGIN;
  const allow = allowed
    ? origin === allowed ? origin : ""
    : origin || "*";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, X-Release-Key",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

// Worker 运行时没有 Buffer，手动把 UTF-8 转 base64
function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const part = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode.apply(null, part);
  }
  return btoa(binary);
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }
    if (request.method !== "POST") {
      return json({ ok: false, error: "仅支持 POST 请求" }, 405, cors);
    }

    // 1. 校验发布口令
    const expected = env.RELEASE_KEY;
    if (!expected) {
      return json({ ok: false, error: "服务端未配置 RELEASE_KEY" }, 500, cors);
    }
    const supplied = request.headers.get("X-Release-Key") || "";
    if (supplied !== expected) {
      return json({ ok: false, error: "发布口令不正确" }, 401, cors);
    }
    if (!env.GITHUB_TOKEN) {
      return json({ ok: false, error: "服务端未配置 GITHUB_TOKEN" }, 500, cors);
    }

    // 2. 读取并校验内容
    let body;
    try {
      body = await request.json();
    } catch (e) {
      return json({ ok: false, error: "请求格式错误" }, 400, cors);
    }
    const content = body && body.content;
    if (typeof content !== "string" || content.length > MAX_BYTES) {
      return json({ ok: false, error: "内容为空或过大" }, 400, cors);
    }
    if (content.indexOf("window.SHARED_GALLERY") === -1) {
      return json({ ok: false, error: "内容不是有效的共享图库文件" }, 400, cors);
    }

    const ghHeaders = {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "casting-room-publish-worker",
      "X-GitHub-Api-Version": "2022-11-28",
    };

    // 3. 先取当前文件的 sha（更新必须带 sha，首次创建则不需要）
    let sha = null;
    try {
      const cur = await fetch(`${API}?ref=${BRANCH}`, { headers: ghHeaders });
      if (cur.status === 200) {
        const info = await cur.json();
        sha = info.sha;
      } else if (cur.status !== 404) {
        const detail = await cur.text();
        return json(
          { ok: false, error: `读取现有文件失败（${cur.status}）：${detail.slice(0, 200)}` },
          502,
          cors
        );
      }
    } catch (e) {
      return json({ ok: false, error: "无法连接 GitHub：" + e.message }, 502, cors);
    }

    // 4. 写回仓库
    const payload = {
      message: "更新共享图库数据（库存页一键发布）",
      content: utf8ToBase64(content),
      branch: BRANCH,
    };
    if (sha) payload.sha = sha;

    let result;
    try {
      const put = await fetch(API, {
        method: "PUT",
        headers: Object.assign({ "Content-Type": "application/json" }, ghHeaders),
        body: JSON.stringify(payload),
      });
      result = await put.json();
      if (!put.ok) {
        return json(
          { ok: false, error: `写入 GitHub 失败（${put.status}）：${(result.message || "").slice(0, 200)}` },
          502,
          cors
        );
      }
    } catch (e) {
      return json({ ok: false, error: "发布失败：" + e.message }, 502, cors);
    }

    return json(
      {
        ok: true,
        commit: result.commit && result.commit.sha ? result.commit.sha.slice(0, 7) : "",
        message: "已发布，等待网站自动更新后刷新前端即可看到。",
      },
      200,
      cors
    );
  },
};
