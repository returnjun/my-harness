#!/bin/bash
# 常驻启动 My Harness standalone 服务（8090）
# 用法: ./scripts/start-standalone.sh
cd "$(dirname "$0")/.."
PID=$(lsof -nP -tiTCP:8090 -sTCP:LISTEN 2>/dev/null)
if [ -n "$PID" ]; then echo "8090 已被占用 (pid=$PID)，先停止"; kill -9 $PID; sleep 2; fi
# 关键：不从 target/ 直接运行 —— JVM 对 jar 惰性加载（memory-map），
# mvn clean package 期间 jar 被删/替换会导致运行中服务 ClassNotFound 崩溃。
# 统一复制到 deploy/ 稳定路径后启动。
mkdir -p deploy
cp my-harness-app/target/my-harness-app.jar deploy/my-harness-app.jar
nohup java -jar deploy/my-harness-app.jar \
  --spring.profiles.active=standalone --server.port=8090 \
  > /tmp/my-harness-standalone.log 2>&1 &
echo "已启动 pid=$! ，日志 /tmp/my-harness-standalone.log"
