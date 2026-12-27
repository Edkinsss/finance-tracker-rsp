#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

IMAGE=finance-tracker-api:lab4
CONTAINER=finance-tracker-lab4
HOST_PORT=${HOST_PORT:-8080}
HTTP_PORT=${HTTP_PORT:-8080}

ensure_runtime() {
  if ! command -v docker >/dev/null 2>&1; then
    echo 'Docker не установлен. На этом Mac: brew install --formula docker colima docker-buildx'
    exit 1
  fi
  if ! docker info >/dev/null 2>&1; then
    if command -v colima >/dev/null 2>&1; then
      colima start --cpu 2 --memory 2 --disk 15 --vm-type vz
    else
      echo 'Запустите Docker Desktop и повторите команду.'
      exit 1
    fi
  fi
}

build() {
  docker build --tag "$IMAGE" .
}

start() {
  if docker container inspect "$CONTAINER" >/dev/null 2>&1; then
    label=$(docker inspect --format '{{index .Config.Labels "org.finance-tracker.lab"}}' "$CONTAINER")
    if [ "$label" != 4 ]; then
      echo "Имя $CONTAINER занято другим контейнером. Он оставлен без изменений."
      exit 1
    fi
    current_image=$(docker inspect --format '{{.Image}}' "$CONTAINER")
    wanted_image=$(docker image inspect --format '{{.Id}}' "$IMAGE")
    if [ "$current_image" = "$wanted_image" ]; then
      docker start "$CONTAINER" >/dev/null
      return
    fi
    # Replace only this lab's container when the application image changed.
    docker stop "$CONTAINER" >/dev/null
    docker rm "$CONTAINER" >/dev/null
  fi
  docker run --name "$CONTAINER" --label org.finance-tracker.lab=4 \
    --detach --publish "127.0.0.1:$HOST_PORT:$HTTP_PORT" \
    --env "HTTP_PORT=$HTTP_PORT" --env NODE_ENV=production \
    --env APP_NAME=finance-tracker-api "$IMAGE"
}

check() {
  for attempt in {1..30}; do
    if curl --fail --silent --max-time 2 "http://127.0.0.1:$HOST_PORT/api/v1/health"; then
      printf '\n'
      docker exec "$CONTAINER" node -e \
        "fetch('http://127.0.0.1:' + process.env.HTTP_PORT + '/api/v1/health').then(async r => {if (!r.ok) process.exit(1); console.log('Inside container:', await r.text())}).catch(() => process.exit(1))"
      return
    fi
    sleep 1
  done
  docker logs --tail 30 "$CONTAINER"
  echo 'Проверка /health не прошла.'
  return 1
}

case "${1:-demo}" in
  demo)
    ensure_runtime
    build
    start
    check
    echo "Откройте в браузере: http://127.0.0.1:$HOST_PORT/api/v1/health"
    ;;
  build) ensure_runtime; build ;;
  start) ensure_runtime; start; check ;;
  check) ensure_runtime; check ;;
  status)
    ensure_runtime
    docker ps --filter "name=^/$CONTAINER$"
    docker inspect --format '{{json .State.Health}}' "$CONTAINER"
    ;;
  logs) ensure_runtime; docker logs --tail 50 "$CONTAINER" ;;
  stop) ensure_runtime; docker stop "$CONTAINER" ;;
  remove)
    ensure_runtime
    label=$(docker inspect --format '{{index .Config.Labels "org.finance-tracker.lab"}}' "$CONTAINER")
    [ "$label" = 4 ] || { echo 'Это другой контейнер; удаление отменено.'; exit 1; }
    docker rm "$CONTAINER"
    ;;
  *) echo 'Использование: ./scripts/lab4.sh [demo|build|start|check|status|logs|stop|remove]'; exit 1 ;;
esac
