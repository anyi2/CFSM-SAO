// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 12, 12, 0);
const RELEASE_HTML =
  '<!doctype html><html><head>\n  <meta name="theme-version" content="SAO v2026.12.12" />\n  </head></html>';

// 模块有缓存：每条用例重新求值，等于刷新页面。
async function loadModule() {
  vi.resetModules();
  return import("@/services/versionCheck");
}

function reply(html: string, ok = true) {
  return { ok, text: async () => html } as unknown as Response;
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.innerHTML = "";
});

describe("theme version parsing", () => {
  it("reads the version out of the build meta, both on this page and in the release html", async () => {
    const { extractThemeVersionFromHtml, parseThemeVersionMeta, readCurrentThemeVersion } =
      await loadModule();

    expect(parseThemeVersionMeta("SAO v2026.12.11")).toBe("2026.12.11");
    expect(parseThemeVersionMeta("SAO")).toBeNull();
    expect(extractThemeVersionFromHtml(RELEASE_HTML)).toBe("2026.12.12");

    document.head.innerHTML = '<meta name="theme-version" content="SAO v2026.12.11" />';
    expect(readCurrentThemeVersion()).toBe("2026.12.11");
  });
});

describe("fetchLatestThemeVersion", () => {
  it("asks GitHub once, then serves the answer from the local cache for 12 hours", async () => {
    const fetchMock = vi.fn(async () => reply(RELEASE_HTML));
    vi.stubGlobal("fetch", fetchMock);
    // 旧版缓存存的是 WAOR 上游 SemVer，不能复用到 Anyi2 CalVer。
    window.localStorage.setItem(
      "cfsm-sao:theme-latest-version",
      JSON.stringify({ checkedAt: NOW, version: "2.8.5", ok: true }),
    );

    const first = await loadModule();
    expect(await first.fetchLatestThemeVersion(NOW)).toBe("2026.12.12");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://raw.githubusercontent.com/anyi2/CFSM-SAO/dist/index.html",
      expect.objectContaining({ cache: "no-store", signal: expect.any(AbortSignal) }),
    );

    // 刷新页面也不再查。
    const reloaded = await loadModule();
    expect(await reloaded.fetchLatestThemeVersion(NOW + 11 * HOUR)).toBe("2026.12.12");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await reloaded.fetchLatestThemeVersion(NOW + 13 * HOUR);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("backs off for an hour after a failure and keeps the last known version meanwhile", async () => {
    const fetchMock = vi.fn(async () => reply(RELEASE_HTML));
    vi.stubGlobal("fetch", fetchMock);
    const module = await loadModule();
    await module.fetchLatestThemeVersion(NOW);

    fetchMock.mockImplementation(async () => {
      throw new Error("offline");
    });
    expect(await module.fetchLatestThemeVersion(NOW + 13 * HOUR)).toBe("2026.12.12");
    expect(await module.fetchLatestThemeVersion(NOW + 13.5 * HOUR)).toBe("2026.12.12");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    await module.fetchLatestThemeVersion(NOW + 14.5 * HOUR);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
