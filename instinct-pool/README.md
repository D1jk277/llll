# 直觉台球 · 自有服务器部署说明

服务器包包含手机网页、双人房间服务、自动化测试和自检程序。解压后在包含 server.js 的目录运行命令。需要 Node.js 20 或以上，已使用 Node.js 24 验证。无需执行 npm install，无需数据库。

## 从旧版更新到 1.2

新版增加第一人称、全景、全屏、三维球手和联机擦巧克动作。俯视和三维共用六个袋口的开口位置与物理判定。三维渲染库在 public/three.js 内，许可证附在文件末尾。客户端需要 WebGL，无法启用时自动切换俯视。

等当前房间打完后，备份现有程序和自定义配置。将新版解压至单独目录，按下面的步骤用空闲端口试跑，再将原服务指向新版或替换旧程序文件。保留原域名、环境变量和反向代理设置。需要一起更新 server.js、public 目录及其余程序文件。重启原来的 Node 进程，双方重新打开游戏。若使用 CDN，请同步刷新静态文件缓存。

## 先在服务器上试跑

在一个终端启动服务。以下命令适用于 Linux，默认端口是 8787，指定 HOST 可让它只接受本机请求。

~~~bash
HOST=127.0.0.1 PORT=8787 node server.js
~~~

在另一个终端进入相同目录，运行下面两条命令。第一条会在临时端口运行独立测试。第二条会连接刚才启动的服务，模拟两台设备开房、换杆、擦巧克、出杆和换手，随后关闭测试房间。

~~~bash
node --test
node check.js http://127.0.0.1:8787/
~~~

完成试跑后，按 Ctrl+C 停止前台服务，再配置常驻进程。Windows 可在 PowerShell 里先执行 `$env:HOST="127.0.0.1"`，然后执行 `node server.js`。直接运行 `node server.js` 默认监听所有 IPv4 网卡，适合可信局域网测试。请勿在公网明文传输玩家的座位凭证。

## 使用 Linux 或宝塔面板常驻运行

已有 Node 项目管理器时，工作目录选解压后的项目目录，启动文件填 `server.js`，启动命令填 `node server.js`，设环境变量 `HOST=127.0.0.1` 和 `PORT=8787`，只开一个进程。面板启用反向代理时，按下文核对域名、端口和响应缓冲。不要同时启用另一个进程管理器。

使用 systemd 时，将解压后的内容放到 `/opt/instinct-pool/`，使 `/opt/instinct-pool/server.js` 存在。示例服务使用临时低权限用户，需要项目目录可遍历、文件可读，Node 安装在系统 PATH 内。若路径不同，请同步修改 deploy/instinct-pool.service 中的工作目录和启动命令。

~~~bash
cd /opt/instinct-pool
sudo install -m 644 deploy/instinct-pool.service /etc/systemd/system/instinct-pool.service
sudo systemctl daemon-reload
sudo systemctl enable --now instinct-pool
sudo systemctl status instinct-pool --no-pager
node check.js
~~~

## 接到已有 HTTPS 网站

在同一台服务器上，打开该域名现有 Nginx 的 HTTPS server 配置。保留现有证书和域名设置。**不要公开整个解压目录**，只让 Nginx 代理到 Node 服务。

- 独立域名如 `https://pool.example.com/`，复制 deploy/nginx-location.conf 的 location 块到 server 内。如果已有同路径的 location，请合并配置。
- 共用网站如 `https://example.com/pool/`，将示例中的 `location ^~ / {` 改为 `location ^~ /pool/ {`。保留 proxy_pass 末尾的斜杠，用于去掉路径前缀。发给玩家的地址也要以斜杠结尾。
- 使用其他端口时，同时修改 Node 的 PORT、Nginx 的 proxy_pass 和本机自检地址。外部玩家只需访问网站的 HTTPS 端口。

~~~bash
sudo nginx -t && sudo systemctl reload nginx
node check.js https://pool.example.com/
~~~

把上面的示例网址换成实际游戏首页，子路径形式如 `node check.js https://example.com/pool/`。请用最终 HTTPS 地址，检查程序不会跟随重定向。看到五行“通过”就代表网页和两人实时联机流程已跑通。自检默认 30 秒超时，失败时会返回非零退出码。

## 玩家怎么进入

房主用手机浏览器打开游戏首页，点顶部模式 → 联机对战 → 创建房间，复制邀请链接给好友。好友可打开链接加入，也可在相同游戏首页输入六位房间号。安卓应用的联机菜单支持粘贴网址后在浏览器打开。应用内的“创建局域网房间”只用于同一个 Wi-Fi。

## 排查和维护

- 查看状态可用 `curl -fsS http://127.0.0.1:8787/health`，正常时返回 `{"ok":true}`。查看日志可用 `sudo journalctl -u instinct-pool -n 80 --no-pager`。
- 主页正常但建房返回 403 时，检查代理是否保留了原始 Host 和端口。若返回 404，检查子路径和末尾斜杠。
- 双方进房后没有实时更新时，检查 Nginx 或 CDN 对 `api/stream` 的响应缓冲、缓存和压缩。服务通过持续的 HTTP 响应逐行发送 JSON，每 10 秒发一次心跳。无需 WebSocket 配置。
- 只运行一个 Node 进程。房间保存在内存中，短暂断线保留座位约 2 分钟，重启、更新都会结束当前对局。更新前等玩家打完，再替换项目文件并执行 `sudo systemctl restart instinct-pool`，最后重新自检。
- 适合好友约战。未进行大规模并发压测。对外开放时建议在现有网关限制建房和加入房间的请求频率，避免影响正常的转杆同步请求。
