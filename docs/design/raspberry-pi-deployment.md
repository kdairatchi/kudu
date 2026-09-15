# Raspberry Pi 4 deployment

Bulwrk on a Raspberry Pi 4 requires a 64-bit Raspberry Pi OS installation and
the ARM64 Linux package. The existing x64 package remains available for desktop
Linux machines.

Build on the Pi (recommended for native modules):

```sh
npm ci
npm run package:linux:arm64
```

Install the generated Debian package locally:

```sh
sudo apt install ./dist/Bulwrk-*-arm64.deb
```

The package is a desktop application. On Raspberry Pi OS with the default
desktop, launch **Bulwrk** from the application menu or add it to the desktop
session's autostart entries. Do not run the Electron UI as root.

An autostart template is provided at
`deploy/raspberry-pi/Bulwrk.desktop`. Install it for the desktop user with:

```sh
mkdir -p ~/.config/autostart
cp deploy/raspberry-pi/Bulwrk.desktop ~/.config/autostart/
chmod 0644 ~/.config/autostart/Bulwrk.desktop
```

Adjust the `Exec` path if the package installs the binary under a different
name. The desktop session user must be able to read the Gori socket.

Create `/etc/bulwrk/network.env` with mode `0640`:

```ini
BULWRK_GORI_SOCKET=/run/gori/observations.sock
BULWRK_GORI_VERSION=1.0.0
```

If Bulwrk is launched from a desktop autostart entry, load these variables in
that entry or the desktop session environment. The main process reads them only
at startup.

The resulting ARM64 AppImage or Debian package includes the Electron renderer
and main process. Building on the Pi ensures `better-sqlite3` is rebuilt for the
Pi's architecture. Cross-building from x64 requires an ARM64 toolchain and a
separate native dependency rebuild.

Configure Gori locally:

```sh
export BULWRK_GORI_SOCKET=/run/gori/observations.sock
export BULWRK_GORI_VERSION=1.0.0
```

Tailscale SSH is suitable for administration. Tailscale is not used as a
substitute for the local Gori socket; it only provides the management path.

From an administrator workstation, the normal setup path is:

```sh
tailscale ssh pi@<pi-name>
scp dist/Bulwrk-*-arm64.deb pi@<pi-name>:/tmp/
ssh pi@<pi-name> 'sudo apt install /tmp/Bulwrk-*-arm64.deb'
```

After Gori is running, send a producer fixture as a smoke test from the Pi or
an administrator checkout:

```sh
BULWRK_GORI_SOCKET=/run/gori/observations.sock \
  npm run gori:fixture-smoke -- /path/to/network_observation.jsonl
```

The command sends only the supplied JSONL fixture and exits when the socket
closes. It does not capture packets or modify Gori.

Verify the Pi is 64-bit before installation:

```sh
getconf LONG_BIT
uname -m
```

Expected output is `64` and `aarch64`. A 32-bit OS requires reinstalling
Raspberry Pi OS 64-bit; it cannot run this ARM64 package.
