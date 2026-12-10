#!/bin/zsh
# 用 Cocos Creator 3.8.8 命令行打包。用法：tools/build.sh web-mobile | wechatgame
PLATFORM=${1:-web-mobile}
P=$(cd "$(dirname "$0")/.." && pwd)
CC=/Applications/Cocos/Creator/3.8.8/CocosCreator.app/Contents/MacOS/CocosCreator
mkdir -p "$P/temp"
LOG="$P/temp/build-$PLATFORM.log"
if [ -f "$P/tools/build-$PLATFORM.json" ]; then
  OPTS="configPath=$P/tools/build-$PLATFORM.json"
else
  OPTS="platform=$PLATFORM;debug=false"
fi
"$CC" --project "$P" --build "$OPTS" > "$LOG" 2>&1
CODE=$?
echo "build $PLATFORM exit $CODE" | tee -a "$LOG"
echo "$CODE" > "$P/temp/build-$PLATFORM.exit"
