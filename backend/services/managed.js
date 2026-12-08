'use strict';
/**
 * The services this process started, and only those.
 *
 * A control that offers to restart a database it cannot touch is worse than no button: it reports
 * a restart that never happened. So the manager holds the child handle for every service it
 * spawned itself, and it refuses everything else by name. What it did not start, it does not
 * restart, and it says so.
 *
 * Supervision is off unless the operator asks for it: HYT_SUPERVISED_SERVICES names the services
 * (comma separated) and HYT_<NAME>_COMMAND gives the command line for each, for example
 *   HYT_SUPERVISED_SERVICES=mongodb
 *   HYT_MONGODB_COMMAND=/opt/mongodb/bin/mongod --dbpath /var/lib/mongo --port 27017
 */
const { spawn } = require('child_process');

const children = new Map();

class NotManagedError extends Error {
  constructor(service, reason) {
    super(reason);
    this.name = 'NotManagedError';
    this.service = service;
  }
}

/** the services this process was told to supervise, from the environment, read at call time */
function supervisedNames() {
  return String(process.env.HYT_SUPERVISED_SERVICES || '')
    .split(',')
    .map((name) => name.trim().toLowerCase())
    .filter(Boolean);
}

function commandFor(service) {
  const key = `HYT_${service.toUpperCase()}_COMMAND`;
  return String(process.env[key] || '').trim();
}

/** one line, so the record can be read later without the whole environment */
function describe(service) {
  const command = commandFor(service);
  if (!command) return { service, managed: false, running: false, reason: 'no command is configured for this service' };
  const entry = children.get(service);
  if (!entry) {
    return { service, managed: supervisedNames().includes(service), running: false, pid: null, since: null };
  }
  return {
    service,
    managed: true,
    running: entry.child.exitCode === null && !entry.child.killed,
    pid: entry.child.pid,
    since: entry.startedAt,
    command,
  };
}

function spawnService(service) {
  const command = commandFor(service);
  if (!command) {
    throw new NotManagedError(service, `this server has no command configured for ${service}, so it did not start it and cannot control it`);
  }
  const [bin, ...args] = command.split(' ').filter(Boolean);
  const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], detached: false });
  const entry = { child, startedAt: new Date().toISOString(), output: [] };
  const keep = (chunk) => {
    entry.output.push(String(chunk).slice(0, 400));
    if (entry.output.length > 20) entry.output.shift();
  };
  if (child.stdout) child.stdout.on('data', keep);
  if (child.stderr) child.stderr.on('data', keep);
  child.on('exit', () => { entry.exitedAt = new Date().toISOString(); });
  children.set(service, entry);
  return entry;
}

/** start every supervised service that is not running yet */
function startSupervised() {
  const started = [];
  for (const service of supervisedNames()) {
    const current = describe(service);
    if (current.running) continue;
    try {
      spawnService(service);
      started.push(service);
    } catch (err) {
      // a service that will not start must not take the API down with it: the card reports it
      console.error(`[services] ${service} did not start: ${err.message}`);
    }
  }
  return started;
}

function requireManaged(service) {
  const state = describe(service);
  if (!state.managed) {
    throw new NotManagedError(
      service,
      `this server did not start ${service}, so it cannot ${state.running === false ? 'control' : 'control'} it: ${state.reason || 'the process belongs to something else'}`
    );
  }
  return state;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function stop(service) {
  const state = requireManaged(service);
  const entry = children.get(service);
  if (!entry) return { service, stopped: true, alreadyStopped: true, pid: state.pid || null };
  const child = entry.child;
  if (child.exitCode !== null) return { service, stopped: true, alreadyStopped: true, pid: child.pid };
  const exited = new Promise((resolve) => child.once('exit', () => resolve(true)));
  child.kill('SIGTERM');
  const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch (err) { /* already gone */ } }, 8000);
  await exited;
  clearTimeout(timer);
  children.delete(service);
  return { service, stopped: true, alreadyStopped: false, pid: child.pid };
}

async function restart(service) {
  requireManaged(service);
  const stopped = await stop(service);
  await wait(300);
  const entry = spawnService(service);
  return { service, restarted: true, pid: entry.child.pid, previousPid: stopped.pid || null, startedAt: entry.startedAt };
}

module.exports = { describe, startSupervised, stop, restart, requireManaged, supervisedNames, NotManagedError, children };
