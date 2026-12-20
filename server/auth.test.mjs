import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { clientIp, createAuth, createHostCheck, crossSite, hostOf } from "./auth.mjs";

/** A minimal stand-in for http.IncomingMessage: only what auth.mjs reads. */
const req = (ip, host, headers = {}) => ({ socket: { remoteAddress: ip }, headers: { host, ...headers } });
const phone = (headers = {}) => req("::ffff:192.168.0.50", "192.168.0.111:5050", headers);
const cookieOf = (setCookie) => setCookie.split(";")[0];

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "pcmon-auth-"));
  vi.useFakeTimers({ now: new Date("2026-12-19T12:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("who is local", () => {
  test("loopback with a localhost Host header is the PC itself", () => {
    const auth = createAuth(dir);
    expect(auth.identify(req("127.0.0.1", "localhost:5050"))).toEqual({ local: true });
    expect(auth.identify(req("::1", "[::1]:5050"))).toEqual({ local: true });
    expect(auth.identify(req("::ffff:127.0.0.1", "127.0.0.1:5050"))).toEqual({ local: true });
  });

  test("DNS rebinding: loopback socket but a foreign Host name is not local", () => {
    expect(createAuth(dir).identify(req("127.0.0.1", "evil.example:5050"))).toBeNull();
  });

  test("a LAN or Tailscale device is never local, even claiming Host: localhost", () => {
    const auth = createAuth(dir);
    expect(auth.identify(req("192.168.0.50", "localhost:5050"))).toBeNull();
    expect(auth.identify(req("100.111.117.35", "100.93.81.103:5050"))).toBeNull();
  });

  // Found on 2026-12-19: Tailscale Serve passes the device's Host header through and connects from 127.0.0.1,
  // so "Host: localhost" from any tailnet device looked like the PC itself.
  test("through Tailscale Serve, Host: localhost is still a remote device", () => {
    const auth = createAuth(dir);
    const served = (headers) => ({ ...req("127.0.0.1", "localhost", headers), viaTailscale: true });
    expect(auth.identify(served({ "x-forwarded-for": "100.111.117.35" }))).toBeNull();
    // Serve pointed by hand at the main port: no viaTailscale mark, but its headers give it away.
    expect(auth.identify(req("127.0.0.1", "localhost", { "x-forwarded-for": "100.111.117.35" }))).toBeNull();
    expect(auth.identify(req("127.0.0.1", "localhost:5050", { "tailscale-headers-info": "https://tailscale.com/s/serve-headers" }))).toBeNull();
    expect(auth.identify(req("127.0.0.1", "localhost", { "x-forwarded-proto": "https" }))).toBeNull();
  });

  test("the real address of a device behind Tailscale Serve comes from X-Forwarded-For", () => {
    const served = { ...req("127.0.0.1", "fleury-amd.tail7be203.ts.net", { "x-forwarded-for": "100.111.117.35" }), viaTailscale: true };
    expect(clientIp(served)).toBe("100.111.117.35");
    // On the main port the header is not trusted: anyone can send it.
    expect(clientIp(req("192.168.0.50", "x", { "x-forwarded-for": "100.1.1.1" }))).toBe("192.168.0.50");
  });
});

describe("origin check for actions", () => {
  test("no Origin (same-origin GET-style tools) passes; it must match the Host otherwise", () => {
    const auth = createAuth(dir);
    expect(auth.sameOrigin(phone())).toBe(true);
    expect(auth.sameOrigin(phone({ origin: "http://192.168.0.111:5050" }))).toBe(true);
    expect(auth.sameOrigin(phone({ origin: "http://evil.example" }))).toBe(false);
    expect(auth.sameOrigin(phone({ origin: "not a url" }))).toBe(false);
  });
});

describe("pairing", () => {
  test("happy path: code from the PC, cookie for the device, only the hash is stored", () => {
    const auth = createAuth(dir);
    const { code } = auth.startPairing();
    expect(code).toMatch(/^\d{6}$/);
    const r = auth.pair(phone(), code, "  Galaxy S24  ");
    expect(r.ok).toBe(true);
    expect(r.device.name).toBe("Galaxy S24");
    expect(r.cookie).toMatch(/HttpOnly; SameSite=Strict/);

    const who = auth.identify(phone({ cookie: cookieOf(r.cookie) }));
    expect(who?.device?.name).toBe("Galaxy S24");

    const key = cookieOf(r.cookie).split("=")[1];
    const saved = fs.readFileSync(path.join(dir, "devices.json"), "utf8");
    expect(saved).not.toContain(key);
    expect(JSON.parse(saved).devices[0].hash).toMatch(/^[0-9a-f]{64}$/);
  });

  test("pairing through Tailscale Serve records the device's real address and a Secure cookie", () => {
    const auth = createAuth(dir);
    const served = (headers = {}) => ({ ...req("127.0.0.1", "fleury-amd.tail7be203.ts.net", { "x-forwarded-for": "100.111.117.35", ...headers }), viaTailscale: true });
    const r = auth.pair(served(), auth.startPairing().code, "iPhone (Tela de Início)");
    expect(r.device.ip).toBe("100.111.117.35");
    expect(r.cookie).toMatch(/^__Host-pcm_key=[\w-]+; Path=\/; HttpOnly; Secure; SameSite=Strict;/);
    expect(r.cookie).not.toMatch(/Domain/i);
    expect(auth.identify(served({ cookie: cookieOf(r.cookie) }))?.device?.name).toBe("iPhone (Tela de Início)");
    const lan = auth.pair(phone(), auth.startPairing().code, "LAN").cookie;
    expect(lan).toMatch(/^pcm_key=/); // __Host- exige https: pelo http da rede de casa o navegador o recusaria
    expect(lan).not.toMatch(/Secure/);
  });

  test("a cookie from before the __Host- prefix still works, and the live one wins over a revoked one", () => {
    const auth = createAuth(dir);
    const served = (headers = {}) => ({ ...req("127.0.0.1", "pc.tail7be203.ts.net", { "x-forwarded-for": "100.111.117.35", ...headers }), viaTailscale: true });
    const old = auth.pair(served(), auth.startPairing().code, "antigo");
    const legacy = cookieOf(old.cookie).replace("__Host-", ""); // como a 1.8 gravava pelo https
    expect(auth.identify(served({ cookie: legacy }))?.device?.name).toBe("antigo");
    // pareou de novo sem desparear: o navegador manda os dois, o antigo (revogado) primeiro
    auth.revoke(old.device.id);
    const fresh = auth.pair(served(), auth.startPairing().code, "novo");
    expect(auth.identify(served({ cookie: `${legacy}; ${cookieOf(fresh.cookie)}` }))?.device?.name).toBe("novo");
  });

  test("unpairing clears the cookie; over https both names, with Secure", () => {
    const auth = createAuth(dir);
    expect(auth.clearCookies(phone())).toEqual(["pcm_key=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0"]);
    const viaTs = auth.clearCookies({ ...phone(), viaTailscale: true });
    expect(viaTs.map(cookieOf)).toEqual(["__Host-pcm_key=", "pcm_key="]);
    for (const c of viaTs) expect(c).toMatch(/Max-Age=0; Secure$/);
  });

  test("paired devices survive a server restart; a pending code does not", () => {
    const auth = createAuth(dir);
    const r = auth.pair(phone(), auth.startPairing().code, "Tablet");
    const { code } = auth.startPairing();

    const restarted = createAuth(dir);
    expect(restarted.list().map((d) => d.name)).toEqual(["Tablet"]);
    expect(restarted.list()[0]).not.toHaveProperty("hash");
    expect(restarted.identify(phone({ cookie: cookieOf(r.cookie) }))?.device?.name).toBe("Tablet");
    expect(restarted.pair(phone(), code, "B")).toMatchObject({ ok: false, status: 400 });
  });

  test("a code works once", () => {
    const auth = createAuth(dir);
    const { code } = auth.startPairing();
    expect(auth.pair(phone(), code, "A").ok).toBe(true);
    expect(auth.pair(phone(), code, "B")).toMatchObject({ ok: false, status: 400 });
  });

  test("a code expires after 5 minutes", () => {
    const auth = createAuth(dir);
    const { code } = auth.startPairing();
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(auth.pairingActive()).toBe(false);
    expect(auth.pair(phone(), code, "A")).toMatchObject({ ok: false, status: 400 });
  });

  test("five wrong codes cancel the pairing, even if the sixth is right", () => {
    const auth = createAuth(dir);
    const { code } = auth.startPairing();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) expect(auth.pair(phone(), wrong, "x")).toMatchObject({ status: 403, error: "Código incorreto." });
    expect(auth.pair(phone(), wrong, "x").error).toMatch(/Gere um novo/);
    expect(auth.pair(phone(), code, "x")).toMatchObject({ ok: false, status: 400 });
  });

  test("more than 10 tries a minute from one address are throttled", () => {
    const auth = createAuth(dir);
    auth.startPairing();
    for (let i = 0; i < 10; i++) auth.pair(req(`192.168.0.${60 + i}`, "h"), "", "x"); // other devices don't count
    auth.startPairing();
    for (let i = 0; i < 10; i++) expect(auth.pair(phone(), "", "x").status).not.toBe(429);
    expect(auth.pair(phone(), "", "x").status).toBe(429);
    vi.advanceTimersByTime(60_001);
    expect(auth.pair(phone(), "", "x").status).not.toBe(429);
  });

  test("revoking a device locks it out", () => {
    const auth = createAuth(dir);
    const r = auth.pair(phone(), auth.startPairing().code, "A");
    const withCookie = phone({ cookie: cookieOf(r.cookie) });
    expect(auth.revoke(r.device.id)).toBe(true);
    expect(auth.identify(withCookie)).toBeNull();
    expect(auth.revoke(r.device.id)).toBe(false);
  });

  test("a made-up or too short cookie is not a device", () => {
    const auth = createAuth(dir);
    auth.pair(phone(), auth.startPairing().code, "A");
    expect(auth.identify(phone({ cookie: "pcm_key=abc" }))).toBeNull();
    expect(auth.identify(phone({ cookie: `pcm_key=${"x".repeat(43)}` }))).toBeNull();
  });
});

describe("Host aceito (DNS rebinding)", () => {
  const check = (opts = {}) => createHostCheck({ hostname: "DESKTOP-ABC", addresses: () => ["127.0.0.1", "::1", "192.168.0.117", "100.87.240.64", "fe80::1"], extra: "", ...opts });
  const h = (host) => ({ headers: { host } });

  test("localhost, this PC's IPs and its name pass", () => {
    const ok = check();
    for (const host of ["localhost:5050", "127.0.0.1:5050", "[::1]:5050", "192.168.0.117:5050", "100.87.240.64", "[fe80::1]:5050",
      "desktop-abc:5050", "DESKTOP-ABC.local:5050", "desktop-abc.lan", "desktop-abc.home.arpa", "localhost.:5173"]) {
      expect(ok(h(host)), host).toBe(true);
    }
  });

  test("Tailscale names (*.ts.net) pass: MagicDNS and the secure address", () => {
    expect(check()(h("fleury-amd.tail7be203.ts.net"))).toBe(true);
    expect(check()(h("fleury-amd.tail7be203.ts.net:5050"))).toBe(true);
  });

  test("a rebinding name, another machine's IP or a look-alike name is refused", () => {
    const ok = check();
    for (const host of ["evil.example:5050", "192.168.0.50:5050", "desktop-abc.evil.example", "ts.net.evil.example",
      "localhost.evil.example", "", "[::2]:5050", "192.168.0.117.nip.io"]) {
      expect(ok(h(host)), host).toBe(false);
    }
    expect(ok({ headers: {} })).toBe(false);
  });

  test("PCMON_HOSTS adds names", () => {
    const ok = check({ extra: "meupc.casa, Outro.Nome." });
    expect(ok(h("meupc.casa:5050"))).toBe(true);
    expect(ok(h("outro.nome"))).toBe(true);
    expect(ok(h("terceiro.nome"))).toBe(false);
  });

  test("hostOf strips the port and the trailing dot", () => {
    expect(hostOf(h("PC.Local.:5050"))).toBe("pc.local");
    expect(hostOf(h("[::1]:5050"))).toBe("[::1]");
  });
});

describe("Sec-Fetch-Site", () => {
  const r = (site) => ({ headers: site == null ? {} : { "sec-fetch-site": site } });
  test("the page itself, a typed address and non-browser clients pass", () => {
    expect(crossSite(r("same-origin"))).toBe(false);
    expect(crossSite(r("none"))).toBe(false);
    expect(crossSite(r(undefined))).toBe(false); // a bandeja do Windows não manda
  });
  test("another site, even another port of this PC, is cross-site", () => {
    expect(crossSite(r("cross-site"))).toBe(true);
    expect(crossSite(r("same-site"))).toBe(true);
  });
});

describe("avisos no celular (inscrição de push por aparelho)", () => {
  const sub = { endpoint: "https://web.push.apple.com/QGuQ", keys: { p256dh: "BCVx", auth: "BTBZ" } };

  test("ligar guarda a inscrição no aparelho, sobrevive a reiniciar e a lista só diz se está ligada", () => {
    const auth = createAuth(dir);
    const { device } = auth.pair(phone(), auth.startPairing().code, "iPhone");
    expect(auth.setPush(device.id, sub)).toBe(true);
    const again = createAuth(dir);
    expect(again.pushTargets()).toEqual([{ id: device.id, name: "iPhone", push: sub }]);
    expect(again.list()[0].push).toBe(true);
    expect(JSON.stringify(again.list())).not.toContain("web.push.apple.com");
  });

  test("o mesmo navegador pareado de novo leva a inscrição: o registro antigo não avisa em dobro", () => {
    const auth = createAuth(dir);
    const old = auth.pair(phone(), auth.startPairing().code, "iPhone").device;
    const again = auth.pair(phone(), auth.startPairing().code, "iPhone").device;
    auth.setPush(old.id, sub);
    auth.setPush(again.id, sub);
    expect(auth.pushTargets().map((d) => d.id)).toEqual([again.id]);
  });

  test("desligar e revogar o aparelho tiram a inscrição", () => {
    const auth = createAuth(dir);
    const a = auth.pair(phone(), auth.startPairing().code, "A").device;
    const b = auth.pair(phone(), auth.startPairing().code, "B").device;
    auth.setPush(a.id, sub);
    auth.setPush(b.id, sub);
    auth.setPush(a.id, null);
    expect(auth.list().find((d) => d.id === a.id).push).toBe(false);
    auth.revoke(b.id);
    expect(auth.pushTargets()).toEqual([]);
    expect(auth.setPush("naoexiste", sub)).toBe(false);
  });
});

describe("renomear aparelho", () => {
  test("troca o nome, guarda no disco e devolve o anterior", () => {
    const auth = createAuth(dir);
    const { device } = auth.pair(phone(), auth.startPairing().code, "iPhone");
    expect(auth.rename(device.id, "  iPhone (Tela de Início)  ")).toEqual({ ok: true, before: "iPhone", name: "iPhone (Tela de Início)" });
    expect(createAuth(dir).list()[0].name).toBe("iPhone (Tela de Início)");
  });

  test("uma linha só, sem caracteres de controle, até 60 caracteres", () => {
    const auth = createAuth(dir);
    const { device } = auth.pair(phone(), auth.startPairing().code, "A");
    expect(auth.rename(device.id, "Celular\n\tda   sala\u0000").name).toBe("Celular da sala");
    expect(auth.rename(device.id, "x".repeat(80)).name).toHaveLength(60);
  });

  test("nome vazio ou aparelho inexistente são recusados", () => {
    const auth = createAuth(dir);
    const { device } = auth.pair(phone(), auth.startPairing().code, "A");
    expect(auth.rename(device.id, "   ")).toMatchObject({ ok: false, status: 400 });
    expect(auth.rename(device.id, undefined)).toMatchObject({ ok: false, status: 400 });
    expect(auth.rename("naoexiste", "B")).toMatchObject({ ok: false, status: 404 });
    expect(auth.list()[0].name).toBe("A");
  });

  test("o pareamento também limpa o nome sugerido", () => {
    const auth = createAuth(dir);
    expect(auth.pair(phone(), auth.startPairing().code, "Meu\ncelular").device.name).toBe("Meu celular");
    expect(auth.pair(phone(), auth.startPairing().code, "\n\t").device.name).toBe("Aparelho");
  });
});
