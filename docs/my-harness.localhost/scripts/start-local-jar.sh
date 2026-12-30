#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
JAR_PATH="${JAR_PATH:-${SCRIPT_DIR}/../../../my-harness-app/target/my-harness-app.jar}"

if [[ ! -f "$JAR_PATH" ]]; then
  echo "未找到本地 JAR：$JAR_PATH"
  echo "请在项目根目录执行 mvn clean package -DskipTests，或通过 JAR_PATH 指定应用 JAR。"
  exit 1
fi

JAVA_BIN="java"
if [[ -x /usr/libexec/java_home ]]; then
  JAVA_HOME="$(/usr/libexec/java_home -v 17)"
  JAVA_BIN="$JAVA_HOME/bin/java"
fi

JAVA_VERSION="$("$JAVA_BIN" -version 2>&1 | head -1)"
if [[ "$JAVA_VERSION" != *'version "17'* ]]; then
  echo "请使用 JDK 17 启动；当前检测到：$JAVA_VERSION"
  exit 1
fi

exec "$JAVA_BIN" -jar "$JAR_PATH" --spring.profiles.active=standalone "$@"
