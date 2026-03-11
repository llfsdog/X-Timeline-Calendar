# JSZip 本地文件说明

本扩展使用 JSZip 在后台将选中图片打包为 ZIP。因 Manifest V3 的 CSP 不允许远程 CDN，需将 JSZip 放在本地。

## 获取 jszip.min.js

**方式一（推荐）**  
在浏览器中打开下方链接，右键“另存为”到本目录，保存为 `jszip.min.js`：

- https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js

**方式二**  
若已安装 Node.js，在项目根目录执行：

```bash
npm init -y
npm install jszip
cp node_modules/jszip/dist/jszip.min.js lib/jszip.min.js
```

完成后确认存在 `lib/jszip.min.js`，再重新加载扩展即可。
