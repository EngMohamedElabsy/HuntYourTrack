# When a proxy or VPN takes the database port

`npm start` stops with this, and the database is fine:

```
[mode] something is listening at 127.0.0.1:3306/huntyourtrack and closed the connection without
answering as MySQL (PROTOCOL_CONNECTION_LOST).
```

The sentence is literal. Something accepted the TCP connection and closed it before MySQL sent its
handshake. A MySQL server sends that handshake as soon as the socket opens, so a connection that is
accepted and then closed belongs to something in between. MongoDB on 27017 fails the same way, with
the same meaning.

`npm start` does not stop at that sentence. It looks at the port itself and prints the holder in the
same block: the process and its pid, or the container Docker publishes it from, or the proxy
processes that are running when nothing is listening at all. The commands below are the same check by
hand, for when that output is not in front of you.

## First, who holds the port

```bash
ss -ltnp 'sport = :3306'
ss -ltnp 'sport = :27017'
```

The `users:` column names the process and its pid. What it says decides the fix.

| `users:` shows | What it means | What to do |
| --- | --- | --- |
| `mysqld` or `mariadbd` | the database is there | the failure is the credentials, or the server closed the connection itself. Its error log says which. |
| `docker-proxy` | a published port whose container has not opened it yet | the start names the container and the command that shows its log. `docker compose up -d mysql` starts it if it is down; a stopped container releases its published port, so if the port still answers with no container running, something else holds it. The data is untouched either way. |
| a proxy process (`clash`, `mihomo`, `sing-box`, `v2ray`, ...) | the proxy is answering on the database port | exclude loopback, below |
| nothing at all | a firewall redirect is capturing the connection before it reaches the port | look for a REDIRECT rule in the NAT OUTPUT chain: `sudo iptables -t nat -S OUTPUT` (nftables: `sudo nft list ruleset`) |

The last row is the one that surprises people. With no listener on 3306, `ss` prints nothing, and the
connection is still accepted, because a rule rewrote its destination before it left the machine.

## The exclusion

There are two layers, and only one of them affects the database driver.

**The system proxy bypass list** covers programs that read the system proxy settings: browsers, npm,
the Docker CLI. Add `127.0.0.1`, `localhost` and `::1`. In Clash Verge Rev it is Settings, System
Proxy, Proxy Bypass (the list behind "Always use Default Bypass"). In Clash for Windows it is System
Proxy, Bypass. On Windows the default list already contains `localhost;127.*`; on Linux it is often
empty. Menu names move between versions, so match the setting by what it does, not by its label.

That list does not affect `mysql2`, `mongosh` or the `mysql` client. They open a TCP socket and do not
read proxy settings at all. If their connection is captured, the capture is at the network layer.

**The network layer** is TUN mode or a redirect rule. In mihomo and Clash Meta the TUN section has
`route-exclude-address` (a CIDR list) and `route-address`, whose default is `0.0.0.0/1`,
`128.0.0.0/1`, `::/1`, `8000::/1`. The kernel's local route normally keeps 127.0.0.1 off the tunnel
even though `0.0.0.0/1` covers that range, so loopback capture means the rule set was customised, not
that TUN mode is on. When it happens, either add `127.0.0.0/8` and `::1/128` to
`route-exclude-address`, or turn the TUN interface off while the database runs. Those key names are
mihomo's; check them against the version in front of you instead of assuming the menu is the same.

## The Docker daemon has its own proxy

A build that cannot resolve `docker.io/library/node:20-alpine`, or a pull that resets, is the daemon's
proxy, not your shell's. Its settings live in `daemon.json`:

```json
{
  "proxies": {
    "http-proxy": "http://127.0.0.1:7890",
    "https-proxy": "http://127.0.0.1:7890",
    "no-proxy": "127.0.0.0/8,localhost,::1"
  }
}
```

or in a systemd drop-in for `docker.service` with `HTTP_PROXY`, `HTTPS_PROXY` and `NO_PROXY`. Docker
documents both at <https://docs.docker.com/engine/daemon/proxy/>. After either, `sudo systemctl
restart docker`. `no-proxy` accepts CIDR, so `127.0.0.0/8` covers every loopback address.

An npm registry timeout is a third path and a different setting: `npm config get proxy` and
`npm config get https-proxy`. Registry traffic is supposed to go through the proxy; it failing is the
proxy being down or refusing the CONNECT, not a loopback problem.

## What not to do

Do not delete the volumes to fix this. The data is not the problem, and `docker compose down -v`
deletes the database the demo needs.

## Checking that it is fixed

`ss -ltnp 'sport = :3306'` shows `mysqld` or `docker-proxy`, and `npm start` prints `[mode] mysql
connected`. If the port looks free and the error persists, the redirect rule is still in place.
