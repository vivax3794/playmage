#!/usr/bin/env bash
# Makes a Maven repository of one XMage release's jars, so the proxy builds against exactly what that server runs.
#
#   scripts/xmage-repo.sh <xmage home> <build label> [repository]
#
# <xmage home> is an unpacked release (the launcher's xmage/ folder: mage-client/, mage-server/). Every jar in
# mage-client/lib and the server's deck plugins becomes org.mage.release:<jar name>:<build label>, and
# org.mage.release:xmage:<build label> (a pom) depends on all of them. The label names the build, not the version:
# forks that keep XMage's version number while their code differs need labels of their own.
# The repository defaults to proxy/.xmage/repo. Build with: mvn package -Dxmage.build=<build label>
set -euo pipefail

home=${1:?usage: xmage-repo.sh <xmage home> <build label> [repository]}
label=${2:?usage: xmage-repo.sh <xmage home> <build label> [repository]}
repo=${3:-"$(cd "$(dirname "$0")/.." && pwd)/.xmage/repo"}
group=org/mage/release

jars=("$home"/mage-client/lib/*.jar "$home"/mage-server/plugins/mage-deck-*.jar)
[ -e "${jars[0]}" ] || { echo "no jars under $home/mage-client/lib" >&2; exit 1; }

pom() {
  cat <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>org.mage.release</groupId>
  <artifactId>$1</artifactId>
  <version>$label</version>
  <packaging>$2</packaging>
$3
</project>
EOF
}

dependencies="  <dependencies>"
for jar in "${jars[@]}"; do
  name=$(basename "$jar" .jar)
  dir="$repo/$group/$name/$label"
  mkdir -p "$dir"
  cp "$jar" "$dir/$name-$label.jar"
  pom "$name" jar "" > "$dir/$name-$label.pom"
  dependencies+="
    <dependency><groupId>org.mage.release</groupId><artifactId>$name</artifactId><version>$label</version></dependency>"
done
dependencies+="
  </dependencies>"

mkdir -p "$repo/$group/xmage/$label"
pom xmage pom "$dependencies" > "$repo/$group/xmage/$label/xmage-$label.pom"
echo "${#jars[@]} jars from $home as org.mage.release:*:$label in $repo"
