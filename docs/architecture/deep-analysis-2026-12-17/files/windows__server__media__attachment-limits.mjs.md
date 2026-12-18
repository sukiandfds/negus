# windows/server/media/attachment-limits.mjs

- 行数：4
- 概括：导出 maxUploadBytes、maxFiles、maxMcpBytes

## 导出

- `const maxUploadBytes` = 20 * 1024 * 1024;
- `const maxFiles` = 6;
- `const maxMcpBytes` = Math.ceil(maxUploadBytes / 3) * 4 + 1024 * 1024;

## 阅读备注

本文件由静态扫描生成基础记录；标注「重点阅读」的模块另有手工分析。
