/** Makes the installers in the browser, with the person's one-time code already inside. */

// The official Node.js, checked against the hashes published at nodejs.org/dist.
const NODE = {
  version: "26.15.1",
  "darwin-arm64": "61736b6519adcc3142aba5a7cffe0763cd750f96b58a27ea4c95f109d9fe6515",
  "darwin-x64": "e03baed9ebdf74d98987bff133984d3546458ace517fe6669c6e995ff0c61a32",
  "win-arm64": "149eaec8839d431e279706dd85edb1d3405571a1f70b40cea217ee6500929ba4",
  "win-x64": "b1ace379282a421fdd144e7b4b6870bec23daba268f8919e3405b307d7c5500e",
};

/** Both go into a script, so nothing but plain addresses and codes is let through. */
const check = (origin: string, code: string) => {
  if (!/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin) || !/^[\w-]+$/.test(code)) throw new Error("Invalid installer data.");
};

export const macInstaller = (origin: string, code: string) => {
  check(origin, code);
  return `#!/bin/sh
# Instala o programa que mostra os teus agentes no predio.
# Fica tudo em ~/.claw3d-building e nao pede a palavra-passe do Mac.
fail() { printf '\\nNao foi possivel instalar: %s\\n' "$1"; exit 1; }
umask 077
DIR="$HOME/.claw3d-building"
NODE="$DIR/node-${NODE.version}"
mkdir -p "$DIR" || fail "nao consegui criar a pasta."
if [ "$(uname -m)" = arm64 ]; then
  ARCH=darwin-arm64; SUM=${NODE["darwin-arm64"]}
else
  ARCH=darwin-x64; SUM=${NODE["darwin-x64"]}
fi
if [ ! -x "$NODE" ]; then
  TMP="$(mktemp -d)" || fail "sem espaco no disco."
  trap 'rm -rf "$TMP"' EXIT
  echo "A descarregar o Node.js oficial (cerca de 60 MB)..."
  curl -fL --progress-bar "https://nodejs.org/dist/v${NODE.version}/node-v${NODE.version}-$ARCH.tar.gz" -o "$TMP/node.tar.gz" || fail "verifica a internet e tenta de novo."
  echo "$SUM  $TMP/node.tar.gz" | shasum -a 256 -c - >/dev/null || fail "o ficheiro descarregado nao e o oficial."
  tar -xzf "$TMP/node.tar.gz" -C "$TMP" "node-v${NODE.version}-$ARCH/bin/node" || fail "nao consegui abrir o ficheiro."
  mv "$TMP/node-v${NODE.version}-$ARCH/bin/node" "$NODE" || fail "nao consegui copiar o ficheiro."
fi
echo "A ligar ao predio..."
curl -fsSL "${origin}/connect.cjs" -o "$DIR/connect.cjs" || fail "nao consegui contactar o predio."
"$NODE" "$DIR/connect.cjs" --instalar "${origin}" "${code}" || fail "ve a mensagem acima."
`;
};

export const windowsInstaller = (origin: string, code: string) => {
  check(origin, code);
  return `@echo off
rem Instala o programa que mostra os teus agentes no predio.
rem Fica tudo em %USERPROFILE%\\.claw3d-building e nao precisa de administrador.
setlocal
chcp 65001 >nul
title Instalar os meus agentes
set "DIR=%USERPROFILE%\\.claw3d-building"
set "NODE=%DIR%\\node-${NODE.version}.exe"
set "ARCH=win-x64"
set "SUM=${NODE["win-x64"]}"
if /i "%PROCESSOR_ARCHITECTURE%"=="ARM64" (
  set "ARCH=win-arm64"
  set "SUM=${NODE["win-arm64"]}"
)
if not exist "%DIR%" mkdir "%DIR%"
if exist "%NODE%" goto connect
echo A descarregar o Node.js oficial (cerca de 100 MB)...
curl.exe -fL --progress-bar "https://nodejs.org/dist/v${NODE.version}/%ARCH%/node.exe" -o "%NODE%.tmp" || goto failed
certutil -hashfile "%NODE%.tmp" SHA256 | findstr /i "%SUM%" >nul || goto failed
move /y "%NODE%.tmp" "%NODE%" >nul || goto failed
:connect
echo A ligar ao predio...
curl.exe -fsSL "${origin}/connect.cjs" -o "%DIR%\\connect.cjs" || goto failed
"%NODE%" "%DIR%\\connect.cjs" --instalar "${origin}" "${code}" || goto failed
pause
exit /b 0
:failed
echo.
echo Nao foi possivel instalar. Verifica a internet e descarrega outra vez o instalador no site.
if exist "%NODE%.tmp" del "%NODE%.tmp"
pause
exit /b 1
`.replace(/\n/g, "\r\n");
};

const crc32 = (bytes: Uint8Array) => {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
};

/** A zip with one file marked as a program, which a plain download cannot be on a Mac. */
export const zipProgram = (name: string, text: string) => {
  const encoder = new TextEncoder();
  const [file, data] = [encoder.encode(name), encoder.encode(text)];
  const common = new DataView(new ArrayBuffer(26));
  common.setUint16(0, 20, true); // Version needed.
  common.setUint16(8, 0x21, true); // 1 January 1980: the format needs some date.
  common.setUint32(10, crc32(data), true);
  common.setUint32(14, data.length, true);
  common.setUint32(18, data.length, true);
  common.setUint16(22, file.length, true);
  const shared = new Uint8Array(common.buffer);
  const central = new DataView(new ArrayBuffer(46));
  central.setUint32(0, 0x02014b50, true);
  central.setUint16(4, (3 << 8) | 20, true); // Made on Unix, so the permissions below count.
  new Uint8Array(central.buffer).set(shared, 6);
  central.setUint32(38, (0o100755 << 16) >>> 0, true);
  const offset = 30 + file.length + data.length;
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, 1, true);
  end.setUint16(10, 1, true);
  end.setUint32(12, 46 + file.length, true);
  end.setUint32(16, offset, true);
  return new Blob([new Uint8Array([0x50, 0x4b, 3, 4]), shared, file, data, central.buffer, file, end.buffer], { type: "application/zip" });
};

export type System = "mac" | "windows";
export const makeInstaller = (system: System, origin: string, code: string): { name: string; file: Blob } =>
  system === "mac"
    ? { name: "Instalar agentes.zip", file: zipProgram("Instalar agentes.command", macInstaller(origin, code)) }
    : { name: "Instalar agentes.cmd", file: new Blob([windowsInstaller(origin, code)], { type: "application/octet-stream" }) };
