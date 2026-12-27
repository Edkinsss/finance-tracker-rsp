#!/usr/bin/env bash
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$(dirname "$0")"
./scripts/lab4.sh demo
result=$?
if [ "$result" = 0 ]; then
  open 'http://127.0.0.1:8080/api/v1/health'
else
  echo 'Запуск не завершён. Ошибка указана выше.'
fi
read -r -p 'Нажмите Enter, чтобы закрыть окно...'
exit "$result"
