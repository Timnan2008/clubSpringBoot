# 新版网站部署

本目录提供主站与预约系统的部署配置。主站、Nginx 和教师队列定时器配置来自现行服务。队列单元中的 `qpsw_mrbs_web_1` 是现行容器名；使用 Compose v2 时可在启动命令加入 `--compatibility` 保持该名称，或按实际容器名修改队列单元。所有 `docker compose` 命令也可使用独立的 `docker-compose` 执行。

1. 在仓库根目录执行 `npm ci && npm run build && ./mvnw -DskipTests package`。
2. 主站目录使用 `/opt/club-app`，JAR 名称为 `formal_club3.0.jar`。将 `club-app.env.example` 复制为服务器上的 `/opt/club-app/club-app.env` 并配置真实值，限制文件权限。初始化数据库和私有数据目录。
3. 将 `booking/` 完整复制到 `/opt/badminton-booking`。从 `.env.example` 创建 `.env`，填写不同的数据库密码。公开站点需要设置 `MRBS_URL_BASE=https://qpwflhsclub.com/booking`、主站登录地址和可从容器访问的 `CLUB_ACCOUNT_API`；主站端设置对应的 `club.booking.url`。
4. 在预约目录执行 `docker compose -p qpsw_mrbs -f compose.school.yml up -d`。预约端口只绑定 127.0.0.1，由 Nginx 转发。
5. 根据部署路径和域名调整 `systemd/`、`nginx/club-app.conf`。准备证书后使用 `nginx -t` 检查配置；安装 systemd 单元，执行 `systemctl daemon-reload`，启用 `club-app` 和 `club-teacher-queue.timer`。
6. 验证主站、登录、校园墙与 `/booking/`；同时确认教师队列定时器正常运行。重启后的 Spring Boot 启动可能超过 30 秒，应等待完整就绪检查。

## 更新已有主站

```sh
python3 deploy/deploy-main.py --host root@your-server --identity /path/to/private-key
```

脚本会读取当前线上 JAR 校验值，上传新 JAR、验证 SHA-256，备份旧 JAR 和私有文件，原子替换并等待就绪；失败时恢复旧版本。默认服务器路径同上。此脚本不更新数据库或预约容器；数据库备份与迁移须单独处理。备份目录仅服务器可读，不加入 Git。

### 优秀社长评选 · 作品压缩与在线预览

投稿在保存时会把原始文件压成 `$id.zip` 存起来，同时生成一份轻量预览：

- 图片（jpg/png）：等比缩到最长边 1440 px 的 JPEG 预览；
- 视频（mp4/mov）：服务器装了 ffmpeg 时转成 1280 宽的低码率 MP4，没有 ffmpeg 时回退到原视频；
- PDF：用 PDFBox 渲染成逐页 JPEG（`<id>-pages/1.jpg`……，最多 30 页），详情页像翻照片一样一页一页切换（按钮/方向键/点图翻页）；
- PPT/PPTX：需要服务器能调用 LibreOffice（`soffice --headless --convert-to pdf`）；在 Windows 上本机装了 PowerPoint 时也会自动走 PowerPoint COM。转成 PDF 后再逐页渲染成图片。服务器没有转换工具时仍可正常提交，只是详情页显示暂不支持在线预览；
- iMovie 工程（.iMovieMobile，本质是 zip）：读取 `iMovieMobileProject.plist` 的 `editList`，按时间线把视频片段（含剪切点）、图片停留段拼成一段 720p 预览并配上背景音乐；没有 ffmpeg 或解析失败时退回抽出里面最大的视频素材（素材是 MP4 时可直接使用）。第一次打开旧作品时才会生成，可能要等几十秒；
- 其余格式（exe 等）：只压缩存储，不生成预览。

作品卡片点社团名进入 `/page/club-exhibition/work/{id}`：视频进入即播放（有声自动播放被浏览器拦截时自动静音播放），PDF/PPT 显示逐页预览，点赞按钮就在详情页；点社团头像进入社团主页（可给社团点赞）。

页面里展示的是压缩预览；点「下载原文件」时才从 zip 里单独解压那一份，缓存到展览目录下的 extracted/。
在服务器上配置 ffmpeg 的命令或路径：环境变量 CLUB_EXHIBITION_FFMPEG（或 spring 配置 club.exhibition-ffmpeg），例如 /usr/bin/ffmpeg。
PPT 预览需要配置 LibreOffice：环境变量 CLUB_EXHIBITION_SOFFICE（或 spring 配置 club.exhibition-soffice），例如 /usr/bin/soffice；Debian/Ubuntu 可安装 `libreoffice-impress`（连同无头依赖）。PDF 预览不依赖外部程序。
管理员/评奖管理员可在管理区点「撤销投稿」删除某社团的作品（同时删除压缩包、预览、逐页图片和该作品的点赞）；管理员/评奖管理员也可以在投稿截止后的投票、结果阶段上传或替换社团作品，上传后直接发布（替换已有作品时保留该社团原有的点赞）。
学生在投票截止前可以取消自己已经投出的点赞（页面上的「取消点赞」），取消后可以重新点赞；每个学生账号同时仍然只能保留一票，评奖管理员按学号添加/撤销点赞的功能不变。

### 桌面客户端安装包

首页、页头和页脚共用 `/download/desktop`。安装包单独发布，更新主站 JAR 不会上传安装包。将通过测试的 Windows 构建产物 `QingpuWFL-Club-Setup-<版本>.exe` 暂存到服务器，核对 SHA-256 后再移入 `/opt/club-app/desktop/release/`。当前 Spring Boot 版本默认从该目录选择版本号最高的安装包。也可用 `CLUB_DESKTOP_INSTALLER` 指定其他目录或固定文件。

**兼容固定查找 1.1.5 的旧版主站**

旧版 JAR 找不到指定文件时会返回空白 404。需要继续运行该版本时，在官网 HTTPS 的 `server` 内引入 `include /etc/nginx/snippets/desktop-download-legacy.conf;`，片段来自 [nginx/desktop-download-legacy.conf](nginx/desktop-download-legacy.conf)。该配置只在下载接口返回 404 时读取备用安装包。首次启用前创建下面的软链接，确认 Nginx 用户可读，然后执行 `nginx -t && systemctl reload nginx`。

```sh
cd /opt/club-app/desktop || exit 1
installer=release/QingpuWFL-Club-Setup-1.2.5.exe  # 换成已校验的新版本
test -s "$installer" && sudo -u www-data test -r "$installer" &&
  ln -s "$installer" "setup-$$.tmp" &&
  mv -Tf "setup-$$.tmp" QingpuWFL-Club-Setup.exe
```

使用旧版主站期间，每次发布都要将软链接切换到新文件。发布后检查 `curl -fsSI https://qpwflhsclub.com/download/desktop` 的状态码、附件名和文件大小，并核对实际下载文件的 SHA-256。升级主站后，先从服务器直接请求 `http://127.0.0.1:8088/download/desktop`，确认 Spring Boot 独立返回正确的安装包，再移除上述 include 并检查、重载 Nginx。

预约源码修改后重新同步 `booking/school/` 并重启预约服务以清理 PHP 缓存。使用根目录构建的共享导航；`school/aero-shards/` 保留早期动画组件源码，其独立构建会覆盖同名导航包，应最后重新运行根目录 `npm run build`。
