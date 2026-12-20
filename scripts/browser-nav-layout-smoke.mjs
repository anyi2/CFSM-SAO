import { createRequire } from "node:module";
import { realpathSync } from "node:fs";

const playwrightBin = process.env.PLAYWRIGHT_BIN;
if (!playwrightBin) throw new Error("PLAYWRIGHT_BIN 未设置：请先安装 Playwright CLI");
const playwrightCli = realpathSync(playwrightBin);
const requirePlaywright = createRequire(playwrightCli);
const { chromium } = requirePlaywright("./index.js");

const baseUrl = process.env.NAV_LAYOUT_URL || "http://127.0.0.1:5173/";
const viewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "tablet", width: 768, height: 900 },
  { name: "compact-tablet", width: 640, height: 900 },
  { name: "mobile", width: 390, height: 844 },
  { name: "small-mobile", width: 320, height: 740 },
];
const failures = [];
const browser = await chromium.launch({ headless: true });

try {
  for (const viewport of viewports) {
    const page = await browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
      deviceScaleFactor: 1,
    });
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    const url = new URL(baseUrl);
    url.searchParams.set("mock", "1");
    url.searchParams.set("nodes", "12");
    await page.goto(url.toString(), { waitUntil: "domcontentloaded" });

    try {
      await page.locator(".floating-controls-trigger").waitFor({
        state: "visible",
        timeout: 20_000,
      });
      await page.getByRole("button", { name: "连接诊断" }).waitFor({
        state: "visible",
        timeout: 5_000,
      });
    } catch {
      failures.push(`${viewport.name}: 首页导航/浮动快捷按钮未正常挂载`);
      await page.close();
      continue;
    }

    const geometry = await page.evaluate(() => {
      const actions = document.querySelector(".mao-top-nav-actions");
      const trigger = document.querySelector(".floating-controls-trigger");
      if (!actions || !trigger) return null;
      const actionRect = actions.getBoundingClientRect();
      const triggerRect = trigger.getBoundingClientRect();
      return {
        actionRight: Math.round(actionRect.right * 100) / 100,
        triggerLeft: Math.round(triggerRect.left * 100) / 100,
        gap: Math.round((triggerRect.left - actionRect.right) * 100) / 100,
        viewportWidth: window.innerWidth,
      };
    });

    if (!geometry) {
      failures.push(`${viewport.name}: 无法读取导航布局边界`);
    } else if (geometry.gap < 6) {
      failures.push(
        `${viewport.name}: 连接诊断与折叠按钮间距不足（${geometry.gap}px）`,
      );
    }

    if (pageErrors.length) {
      failures.push(`${viewport.name}: 页面运行异常：${pageErrors.join(" | ")}`);
    }

    console.log(
      `[nav-layout] ${viewport.name}: gap=${geometry?.gap ?? "n/a"}px, viewport=${viewport.width}px`,
    );
    await page.close();
  }
} finally {
  await browser.close();
}

if (failures.length) {
  for (const failure of failures) console.error(`[nav-layout] FAIL: ${failure}`);
  process.exit(1);
}

console.log("[nav-layout] OK");
