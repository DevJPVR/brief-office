"use strict";

// Starts the connector when this user signs in. Only files and settings of the
// user are touched, so no administrator password is needed.

const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const LABEL = "com.claw3d.building";
const RUN_KEY = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const FLAG = "--segundo-plano";

const xml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const plistFile = () => path.join(os.homedir(), "Library", "LaunchAgents", `${LABEL}.plist`);

const macPlist = ({ node, script, log }) => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${xml(node)}</string><string>${xml(script)}</string><string>${FLAG}</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
</dict></plist>
`;

const quoted = (text) => `'${text.replace(/'/g, "''")}'`;
/** Windows PowerShell only reads accents in paths when the file starts with this mark. */
const windowsScript = ({ node, script }) =>
  `\uFEFFStart-Process -WindowStyle Hidden -FilePath ${quoted(node)} -ArgumentList ${quoted(`"${script}" ${FLAG}`)}\r\n`;
const windowsArguments = (file) => ["-NoProfile", "-ExecutionPolicy", "Bypass", "-WindowStyle", "Hidden", "-File", file];

/** Sets it to start with the computer, and starts it now. */
function installAutostart({ dir, node, script }) {
  if (process.platform === "darwin") {
    const file = plistFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, macPlist({ node, script, log: path.join(dir, "erros.log") }));
    const domain = `gui/${process.getuid?.()}`;
    try {
      execFileSync("launchctl", ["bootout", `${domain}/${LABEL}`], { stdio: "ignore" });
    } catch {
      // It was not installed before.
    }
    execFileSync("launchctl", ["bootstrap", domain, file], { stdio: "ignore" });
  } else if (process.platform === "win32") {
    const file = path.join(dir, "arrancar.ps1");
    fs.writeFileSync(file, windowsScript({ node, script }));
    const command = `powershell.exe ${windowsArguments(`"${file}"`).join(" ")}`;
    execFileSync("reg.exe", ["add", RUN_KEY, "/v", LABEL, "/t", "REG_SZ", "/d", command, "/f"], { stdio: "ignore" });
    execFileSync("powershell.exe", windowsArguments(file), { stdio: "ignore", windowsHide: true });
  } else {
    throw new Error("Only macOS and Windows are supported.");
  }
}

function removeAutostart() {
  if (process.platform === "darwin") fs.rmSync(plistFile(), { force: true });
  else if (process.platform === "win32") {
    try {
      execFileSync("reg.exe", ["delete", RUN_KEY, "/v", LABEL, "/f"], { stdio: "ignore", windowsHide: true });
    } catch {
      // Already gone.
    }
  }
}

const openPage = (url) =>
  process.platform === "win32"
    ? execFileSync("cmd.exe", ["/c", "start", "", url], { stdio: "ignore", windowsHide: true })
    : execFileSync("open", [url], { stdio: "ignore" });

module.exports = { FLAG, installAutostart, macPlist, openPage, removeAutostart, windowsScript };
