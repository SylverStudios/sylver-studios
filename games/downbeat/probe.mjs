/* oxlint-disable */
// Temporary. Measures Chrome's launches on a CI machine.
import { spawn, execSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
const sh = (c) => { try { return execSync(c, { encoding: "utf8", shell: "/bin/bash" }).trim(); } catch (e) { return `failed ${e.message.slice(0, 80)}`; } };
const disk = () => readFileSync("/proc/diskstats", "utf8").split("\n").map((l) => l.trim().split(/\s+/)).filter((f) => /^(sd[a-z]|nvme\d+n\d+|vd[a-z])$/.test(f[2])).reduce((a, f) => ({ readMB: a.readMB + f[5] / 2048, busyMs: a.busyMs + +f[12] }), { readMB: 0, busyMs: 0 });
const pressure = (k) => { try { return +readFileSync(`/proc/pressure/${k}`, "utf8").match(/some.*total=(\d+)/)[1] / 1000; } catch { return NaN; } };
console.log("PROBE uptime", sh("cut -d' ' -f1 /proc/uptime"), "cpus", sh("nproc"), "load", sh("cut -d' ' -f1-3 /proc/loadavg"), sh("readlink -f $(which google-chrome)"), sh("du -sm /opt/google/chrome | cut -f1"), "MB");
async function launch(name) {
  const profile = await mkdtemp(join(tmpdir(), "probe-"));
  const d0 = disk(), io0 = pressure("io"), cpu0 = pressure("cpu"), t0 = performance.now();
  const chrome = spawn("google-chrome", ["--headless", "--no-sandbox", "--disable-background-networking", "--disable-default-apps", "--disable-sync", "--remote-debugging-port=0", "--enable-logging=stderr", "--v=0", `--user-data-dir=${profile}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const lines = []; let exit = null;
  chrome.on("exit", (c, s) => { exit = `${c}/${s} at ${Math.round(performance.now() - t0)}`; });
  chrome.stderr.setEncoding("utf8").on("data", (d) => { for (const l of d.split("\n").filter(Boolean)) lines.push(`${Math.round(performance.now() - t0)}ms ${l.slice(0, 150)}`); });
  let port = null, first = null;
  while (!port && !exit && performance.now() - t0 < 90000) { port = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null); if (!first && readdirSync(profile).length) first = Math.round(performance.now() - t0); await delay(10); }
  const ms = Math.round(performance.now() - t0), d1 = disk();
  let tab = null; if (port) { await (await fetch(`http://127.0.0.1:${parseInt(port, 10)}/json/list`)).json(); tab = Math.round(performance.now() - t0); }
  let stat = ""; try { const f = readFileSync(`/proc/${chrome.pid}/stat`, "utf8").split(") ")[1].split(" "); stat = `majflt ${f[9]} cpu ${(+f[11] + +f[12]) * 10}ms`; } catch {}
  console.log(`PROBE ${name} port ${port ? ms : "never"} ms, first profile file ${first}, tab list ${tab}, exit ${exit}, disk read ${(d1.readMB - d0.readMB).toFixed(0)} MB busy ${d1.busyMs - d0.busyMs} ms, io wait ${Math.round(pressure("io") - io0)} ms, cpu wait ${Math.round(pressure("cpu") - cpu0)} ms, ${stat}`);
  for (const l of lines.filter((x) => !x.includes("dbus")).slice(0, 8)) console.log("PROBE   ", l);
  if (chrome.exitCode === null) { const gone = new Promise((r) => chrome.once("exit", r)); chrome.kill(); await gone; }
  await rm(profile, { recursive: true, force: true, maxRetries: 8 });
}
for (const n of ["first", "second", "third"]) await launch(n);
sh("sync"); sh("echo 3 | sudo tee /proc/sys/vm/drop_caches");
await launch("after dropping the file cache");
