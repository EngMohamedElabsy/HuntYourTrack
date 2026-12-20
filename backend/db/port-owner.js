'use strict';
/**
 * Who is holding a port, and what to say about it.
 *
 * The start can already tell that something answered the database port and did not answer as a
 * database. That leaves the reader with a command to run, and a command is work. This module does
 * the check itself: it names the process and its pid when the kernel lets this user see them, asks
 * Docker when the holder is a published port, and names the proxy processes that are running when
 * nothing is listening at all (a redirect rule, which has no listener to show).
 *
 * It is deliberately careful about one thing: it stops a process only when that process is this
 * checkout's own server, started from this directory. A database, a tunnel, another project's dev
 * server or a proxy is named and left alone. Killing a stranger's process to get a port back is how
 * a laptop loses work it cannot recover.
 */
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const PROXY_NAMES = /^(clash|mihomo|clash-meta|clash-verge|sing-box|v2ray|xray|trojan|naive|hysteria|tun2socks)$/i;

/** Run a command and give back what it said, with a timeout. A missing binary is an answer too. */
function run(file, args, timeoutMs = 2500) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 1 << 20 }, (error, stdout) => {
      resolve({ ok: !error, stdout: String(stdout || ''), error });
    });
  });
}

/**
 * The listeners in one `ss -ltnp` line.
 *
 *   LISTEN 0 4096 127.0.0.1:3306 0.0.0.0:* users:(("node",pid=2593,fd=22))
 *
 * A port held by another user's process prints the same line without `users:`, because only root
 * may see those. That absence is information, not a failure: it means the holder is not this user.
 */
function parseSs(text) {
  const entries = [];
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    const users = line.match(/users:\(\((.*)\)\)/);
    if (!users) {
      entries.push({ name: '', pid: null });
      continue;
    }
    let matched = false;
    for (const match of users[1].matchAll(/"([^"]+)",pid=(\d+)/g)) {
      entries.push({ name: match[1], pid: Number(match[2]) });
      matched = true;
    }
    if (!matched) entries.push({ name: '', pid: null });
  }
  return entries;
}

/** Is a TCP port listening, straight from the kernel's table? No process information, no root. */
function listeningInProcNet(port) {
  const wanted = Number(port);
  for (const file of ['/proc/net/tcp', '/proc/net/tcp6']) {
    let text = '';
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      continue;
    }
    for (const line of text.split('\n').slice(1)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 4) continue;
      const local = parts[1];
      const state = parts[3];
      const portHex = local.split(':')[1];
      if (state === '0A' && Number.parseInt(portHex, 16) === wanted) return true;
    }
  }
  return false;
}

/** Everything listening on a TCP port, with the process when this user may see it. */
async function listening(port) {
  const ss = await run('ss', ['-ltnpH', `sport = :${port}`]);
  if (ss.ok) {
    const entries = parseSs(ss.stdout);
    if (entries.length) return { listening: true, entries, via: 'ss' };
  }
  return { listening: listeningInProcNet(port), entries: [], via: 'proc' };
}

/** The first entry that names a process, or null when the holder is another user's. */
function ownerOf(held) {
  if (!held || !held.listening) return null;
  return (held.entries || []).find((entry) => entry && entry.pid) || null;
}

/** What to call the holder in a sentence, when it can be named at all. */
function ownerLabel(held) {
  const owner = ownerOf(held);
  if (owner) return `${owner.name} (pid ${owner.pid})`;
  if (held && held.listening) return 'a process this user cannot see, so it belongs to another user or to root';
  return '';
}

/**
 * The containers Docker publishes this port from.
 *
 * A published port on 127.0.0.1 is served by Docker's userland proxy, which accepts the connection
 * and then closes it when the container behind it is not running. The container is the thing the
 * reader needs named, and `docker ps` is the only place that knows it.
 */
function parseDockerPs(text) {
  const rows = [];
  for (const line of String(text || '').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [container, state, service, project] = trimmed.split('|');
    if (!container) continue;
    rows.push({ container, state: state || '', service: service || '', project: project || '' });
  }
  return rows;
}

async function dockerPublish(port) {
  const format = '{{.Names}}|{{.State}}|{{.Label "com.docker.compose.service"}}|{{.Label "com.docker.compose.project"}}';
  /* -a, because the container that matters here is the one that is NOT running: a stopped
     container still holds its published port, through docker-proxy, and `docker ps` without -a
     would hide exactly the case this is looking for. */
  const result = await run('docker', ['ps', '-a', '--filter', `publish=${port}`, '--format', format], 3000);
  return result.ok ? parseDockerPs(result.stdout) : [];
}

/** Proxy and tunnel processes that are running, which is what a redirect rule has instead of a listener. */
async function proxyProcesses() {
  const result = await run('pgrep', ['-af', 'clash|mihomo|sing-box|v2ray|xray|hysteria|tun2socks'], 2000);
  if (!result.ok) return [];
  const found = [];
  for (const line of result.stdout.split('\n')) {
    const match = line.trim().match(/^(\d+)\s+(.*)$/);
    if (!match) continue;
    const pid = Number(match[1]);
    if (pid === process.pid) continue;
    const command = match[2];
    const name = path.basename(command.split(/\s+/)[0] || '');
    if (!PROXY_NAMES.test(name)) continue;
    found.push({ pid, name, command });
  }
  return found;
}

/** The command line of a process, or empty when this user may not read it. */
function cmdlineOf(pid) {
  try {
    return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').split('\0').join(' ').trim();
  } catch (err) {
    return '';
  }
}

function cwdOf(pid) {
  try {
    return fs.readlinkSync(`/proc/${pid}/cwd`);
  } catch (err) {
    return '';
  }
}

/**
 * Is this process this checkout's own server? Only a process whose command line runs
 * backend/server.js and whose working directory is this repository, or whose command line names this
 * repository's server.js, counts. A different checkout, a different script and another user's node
 * are all "not ours".
 */
function isOurServer(pid) {
  if (!pid) return false;
  const command = cmdlineOf(pid);
  if (!command.includes('backend/server.js')) return false;
  const cwd = cwdOf(pid);
  return (cwd && path.resolve(cwd) === path.resolve(ROOT))
    || command.includes(path.join(ROOT, 'backend', 'server.js'));
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return false;
  }
}

/** Ask a process to stop, then insist. Only ever called for this checkout's own server. */
async function stopProcess(pid) {
  try {
    process.kill(pid, 'SIGTERM');
  } catch (err) {
    return 'gone';
  }
  for (let waited = 0; waited < 2000; waited += 100) {
    if (!alive(pid)) return 'stopped';
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  try {
    process.kill(pid, 'SIGKILL');
  } catch (err) {
    return 'gone';
  }
  /* A process that has just been killed can still answer kill(pid, 0) for a moment, and a zombie
     answers it for as long as its parent is alive. Waiting here is what keeps the message honest. */
  for (let waited = 0; waited < 500; waited += 50) {
    if (!alive(pid)) return 'killed';
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  return 'refused';
}

/**
 * The port, investigated, in the lines a failed start should print.
 *
 * @param {number} port
 * @param {{allowStop?: boolean}} [options] allowStop is true for a database port, where a stale
 *        server of this checkout may legitimately be holding it. The site port never stops anything.
 * @returns {Promise<{lines: string[], stopped: boolean, name: string, pid: number|null}>}
 */
async function investigatePort(port, options = {}) {
  const allowStop = options.allowStop !== false;
  const lines = [];
  const held = await listening(port);
  const owner = ownerOf(held);
  const containers = await dockerPublish(port);

  if (!held.listening && !containers.length) {
    lines.push(`Nothing is listening on ${port}, yet the connection was accepted and closed: something is rewriting it before it reaches the port.`);
    const proxies = await proxyProcesses();
    if (proxies.length) {
      lines.push(`Proxy processes running: ${proxies.map((entry) => `${entry.name} (pid ${entry.pid})`).join(', ')}. Exclude 127.0.0.1 and ::1 from it, or stop it for a minute.`);
    } else {
      lines.push('Look for a REDIRECT rule in the NAT OUTPUT chain: sudo iptables -t nat -S OUTPUT (nftables: sudo nft list ruleset).');
    }
    return { lines, stopped: false, name: '', pid: null };
  }

  if (owner) {
    lines.push(`${port} is held by ${owner.name} (pid ${owner.pid}).`);
    if (isOurServer(owner.pid)) {
      if (allowStop) {
        const outcome = await stopProcess(owner.pid);
        /* The port is the fact that matters, not whether the pid still answers: a process that has
           just been killed, or a zombie whose parent has not reaped it, answers kill(pid, 0) while
           holding nothing at all. */
        const still = await listening(port);
        if (!still.listening) {
          lines.push(`That is this checkout's own server, left running by an earlier start. Stopped it (pid ${owner.pid}); the connection is being tried again.`);
          return { lines, stopped: true, name: owner.name, pid: owner.pid };
        }
        lines.push(`That is this checkout's own server (pid ${owner.pid}), and it still holds the port after SIGTERM and SIGKILL (${outcome}). Stop it yourself and start again.`);
      } else {
        lines.push(`That is this checkout's own server, left running by an earlier start.`);
      }
    } else if (PROXY_NAMES.test(owner.name)) {
      lines.push('That is a proxy or tunnel. Exclude 127.0.0.1 and ::1 from it (or stop it for a minute) and start again. Nothing here stops it for you.');
    } else {
      lines.push('That is not this checkout\'s server, so it is left alone. A database, a tunnel or another project\'s server is not stopped to get a port back.');
    }
  } else if (held.listening) {
    lines.push(`${port} is listening, and the holder is not visible to this user: it belongs to another user, usually root.`);
  }

  for (const container of containers) {
    const where = container.service ? `${container.container} (${container.service})` : container.container;
    const logs = container.service ? `docker compose logs ${container.service}` : `docker logs ${container.container}`;
    const start = container.service ? `docker compose up -d ${container.service}` : `docker start ${container.container}`;
    if (container.state === 'running') {
      /* A running container whose port is published and which is not answering: the publish is up,
         the port inside is not open yet. That is a database still starting, or one that died inside
         a container that stayed up. */
      lines.push(`Docker publishes ${port} from ${where}, and that container is running but has not opened the port yet. Its log says why: ${logs}`);
    } else {
      lines.push(`Docker publishes ${port} from ${where}, and that container is ${container.state || 'not running'}. A stopped container releases its published port, so if this port still answers, something else is holding it. Start it anyway: ${start}`);
    }
  }
  if (!containers.length && owner && owner.name === 'docker-proxy') {
    lines.push('docker-proxy is holding the port with no container behind it. Start the stack: docker compose up -d mysql mongodb');
  }

  return { lines, stopped: false, name: owner ? owner.name : '', pid: owner ? owner.pid : null };
}

module.exports = {
  ROOT,
  run,
  parseSs,
  parseDockerPs,
  listeningInProcNet,
  listening,
  ownerOf,
  ownerLabel,
  dockerPublish,
  proxyProcesses,
  cmdlineOf,
  cwdOf,
  isOurServer,
  stopProcess,
  investigatePort,
};
