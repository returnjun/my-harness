# My Harness 本地学习站

这里是 `my-harness` 的本地学习站点，包含 Java Agent Harness 运行机制、插件示例与部署教程。站点使用原生 HTML、CSS 和 JavaScript。

## 目录结构

```text
my-harness.localhost/
├── index.html              # 首页、运行时示意和部署入口
├── docs.html               # 使用教程：启动、控制台、插件与案例接入
├── assets/
│   ├── css/style.css       # 响应式视觉系统
│   ├── js/main.js          # 导航交互
│   └── images/             # 控制台和案例截图
├── deploy/nginx.conf       # 站点 Nginx 配置
├── Dockerfile              # 静态站点容器
└── docker-compose.yml      # 学习站 + Harness 一键组合部署
```

## 本地预览

在项目根目录运行以下命令，然后访问 <http://my-harness.localhost:8091/>。

```bash
python3 -m http.server 8091 --bind 127.0.0.1 --directory docs/my-harness.localhost
```

站点首页、[使用教程](docs.html)、[运行时说明](runtime.html) 和 [实战教程](document/index.html) 均可独立访问。修改章节源文件后，可在 `document` 目录运行 `python3 build.py` 重新生成章节页面和站点地图。

## Docker 启动

在项目根目录构建本地镜像并启动站点与控制台。

```bash
docker build -t my-harness:latest .
docker compose -f docs/my-harness.localhost/docker-compose.yml up -d
```

访问 <http://my-harness.localhost:8091/> 阅读教程，打开 <http://127.0.0.1:8090/> 使用控制台。模型服务可在控制台设置中配置。`deploy/my-harness.localhost.conf` 是独立 Nginx 站点示例，启用 HTTPS 时需要自行提供对应的证书和密钥。

## 本地 JAR

使用 JDK 17 和 Maven，在项目根目录运行以下命令。

```bash
mvn clean package -DskipTests
bash docs/my-harness.localhost/scripts/start-local-jar.sh
```

脚本默认使用 `my-harness-app/target/my-harness-app.jar`，也可以通过 `JAR_PATH` 指定其他路径。使用 H2 文件库时，请保持启动目录一致。

## 外部示例

2D Weekend Mall 和 MySQL 管理后台是独立应用，本目录不包含这些服务的源码或镜像。商城部署脚本使用 Docker 的 host 网络，请先确认本地环境支持该模式。在项目根目录构建 `my-harness:latest`，再设置 `MALL_IMAGE` 指向自行准备的本地商城镜像，按需设置 `MALL_SERVICE_TOKEN`。脚本会替换同名容器，已有容器须先自行确认可替换。

```bash
bash docs/my-harness.localhost/scripts/deploy-standard.sh
```

使用控制台的插件管理页面安装项目内的 `plugins/mall-weekend-assistant.jar`，检查服务地址和令牌。接入步骤见 [商城案例](docs.html#mall) 和 [MySQL 案例](docs.html#mysql)。

## 插件开发与 AI Prompt

`docs.html` 的插件开发教程内置了 4 组提示词：

1. 需求拆解：生成插件边界、工具清单、风险等级和配置项。
2. 骨架生成：生成 Maven、plugin.yaml、SPI 声明和生命周期类。
3. 工具实现：生成输入校验、异常分类、HTTP 超时与日志脱敏。
4. 安装验证：生成打包、install/run 命令和 Agent 调试用例。

## 声明

[原站版权声明](NOTICE.txt)
