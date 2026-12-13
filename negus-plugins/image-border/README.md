# 增加边框

网页入口是「自制插件 → 增加边框」，也可使用 `?view=border`。图片在浏览器本地处理并下载。

在普通对话发图并请助手加白边，助手用 `image_border` 处理同一张附件，对话自动展示成品。点开图片可预览和下载原图。无需再次上传，也无需保存到项目。独立的项目 MCP 调用原样支持项目文件编号，通过 `file_read` 读取项目成品。

独立处理可在此目录使用 Node.js 和 @napi-rs/canvas，免启动 Negus。以下命令将 input.jpg 处理为 output.jpg，已有同名文件时停止写入。

```sh
node --input-type=module <<'JS'
import { readFile, writeFile } from 'node:fs/promises';
import { borderOutput } from './backend/index.mjs';
const result = await borderOutput(await readFile('input.jpg'), {}, 'input.jpg');
await writeFile('output.jpg', result.bytes, { flag: 'wx' });
JS
```

网页与助手均使用 `shared/border.mjs` 中的 `renderBorderedImage`，共用裁剪、白边、旋转、细节和编码参数。后端使用 `@napi-rs/canvas` 适配本机画布。如果 macOS 阻止加载原生模块，先用 Negus 服务实际运行的 Node 验证，再检查 Node 与原生模块的签名。

从安装目录使用服务所用的 Node 运行 `node --test negus-plugins/image-border/test/chat-mcp.test.mjs`。测试使用合成图和临时目录，覆盖对话附件导入、真实 MCP 调用以及预览与下载同一份成品。
