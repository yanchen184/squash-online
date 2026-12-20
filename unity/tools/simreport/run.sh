#!/usr/bin/env bash
# Compiles Assets/Scripts/Sim, Assets/Scripts/Control and Game/Roster.cs, Json.cs, StateJson.cs, Predictor.cs with this Program.cs using the dotnet and Roslyn bundled with Unity, then runs it.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
ed="${UNITY_EDITOR_DATA:-/c/Program Files/Unity/Hub/Editor/6000.3.4f1/Editor/Data}"
dotnet="$ed/NetCoreRuntime/dotnet.exe"
fw="$(ls -d "$ed/NetCoreRuntime/shared/Microsoft.NETCore.App/"* | head -1)"
out="$here/bin"
mkdir -p "$out"
refs=()
for r in System.Runtime System.Console System.Collections System.Linq System.Private.CoreLib; do refs+=("-r:$(cygpath -w "$fw/$r.dll")"); done
srcs=()
shopt -s nullglob
for f in "$here"/*.cs "$here"/../../Assets/Scripts/Sim/*.cs "$here"/../../Assets/Scripts/Control/*.cs "$here"/../../Assets/Scripts/Game/Roster.cs "$here"/../../Assets/Scripts/Game/Json.cs "$here"/../../Assets/Scripts/Game/StateJson.cs "$here"/../../Assets/Scripts/Game/Predictor.cs; do srcs+=("$(cygpath -w "$f")"); done
"$dotnet" "$(cygpath -w "$ed/DotNetSdkRoslyn/csc.dll")" -nologo -noconfig -nostdlib -langversion:9 -optimize \
  "${refs[@]}" -out:"$(cygpath -w "$out/simreport.dll")" "${srcs[@]}"
ver="$(basename "$fw")"
printf '{"runtimeOptions":{"tfm":"net6.0","framework":{"name":"Microsoft.NETCore.App","version":"%s"}}}' "$ver" > "$out/simreport.runtimeconfig.json"
"$dotnet" "$(cygpath -w "$out/simreport.dll")" "$@"
