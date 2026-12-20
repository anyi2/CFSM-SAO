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

async function waitForCollapsed(page, label) {
  try {
    await page.waitForFunction(
      () => document.querySelector(".floating-controls-trigger")?.getAttribute("aria-expanded") === "false",
      null,
      { timeout: 3_000 },
    );
  } catch {
    failures.push(`${label}: 操作后快捷栏未自动收起`);
  }
}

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
    url.searchParams.set("admin", "1");
    url.searchParams.set("nodes", "12");
    await page.goto(url.toString(), { waitUntil: "domcontentloaded" });

    const trigger = page.locator(".floating-controls-trigger");
    const diagnostics = page.getByRole("button", { name: "连接诊断" });
    try {
      await trigger.waitFor({ state: "visible", timeout: 20_000 });
      await diagnostics.waitFor({ state: "visible", timeout: 5_000 });
    } catch {
      failures.push(`${viewport.name}: 首页导航/快捷按钮未正常挂载`);
      await page.close();
      continue;
    }

    const geometry = await page.evaluate(() => {
      const diagnostics = document.querySelector('button[aria-label="连接诊断"]');
      const trigger = document.querySelector(".floating-controls-trigger");
      const actionGroup = document.querySelector(".mao-top-nav-actions");
      if (!diagnostics || !trigger || !actionGroup) return null;
      const diagnosticRect = diagnostics.getBoundingClientRect();
      const triggerRect = trigger.getBoundingClientRect();
      const groupRect = actionGroup.getBoundingClientRect();
      return {
        gap: Math.round((triggerRect.left - diagnosticRect.right) * 100) / 100,
        diagnosticsRight: Math.round(diagnosticRect.right * 100) / 100,
        triggerLeft: Math.round(triggerRect.left * 100) / 100,
        groupRight: Math.round(groupRect.right * 100) / 100,
        groupLeft: Math.round(groupRect.left * 100) / 100,
        triggerRight: Math.round(triggerRect.right * 100) / 100,
        brandRight: Math.round(document.querySelector(".mao-nav-brand-left").getBoundingClientRect().right * 100) / 100,
        viewportWidth: window.innerWidth,
      };
    });

    if (!geometry) {
      failures.push(`${viewport.name}: 无法读取导航控件边界`);
    } else if (geometry.gap < 6) {
      failures.push(
        `${viewport.name}: 诊断入口与折叠按钮发生重叠/间距不足（${geometry.gap}px）`,
      );
    } else if (geometry.triggerRight > viewport.width + 1 || geometry.groupRight > viewport.width + 1) {
      failures.push(`${viewport.name}: 顶部操作区超出视口右边界`);
    } else if (geometry.groupLeft < geometry.brandRight) {
      failures.push(`${viewport.name}: 站点标题区与顶部操作区发生重叠`);
    }

    await trigger.click();
    try {
      await page.waitForFunction(
        () =>
          document.querySelector(".floating-controls-trigger")?.getAttribute("aria-expanded") === "true" &&
          !document.querySelector('button[aria-label="连接诊断"]'),
        null,
        { timeout: 3_000 },
      );
    } catch {
      failures.push(`${viewport.name}: 展开快捷栏后未让出诊断入口位置`);
    }

    const viewButton = page.getByRole("button", { name: "切换卡片视图" });
    try {
      await viewButton.click({ timeout: 3_000 });
      await waitForCollapsed(page, `${viewport.name}/选择视图`);
      await diagnostics.waitFor({ state: "visible", timeout: 3_000 });
    } catch {
      failures.push(`${viewport.name}: 无法执行视图快捷操作或恢复诊断入口`);
    }

    await trigger.click();
    await page.locator("main").click({ position: { x: 8, y: 90 } });
    await waitForCollapsed(page, `${viewport.name}/点击外部`);

    await trigger.click();
    await page.keyboard.press("Escape");
    await waitForCollapsed(page, `${viewport.name}/Escape`);

    await trigger.click();
    const paletteButton = page.getByRole("button", { name: "卡片配色" });
    try {
      await paletteButton.click({ timeout: 3_000 });
      await page.locator(".metric-color-picker:not([hidden])").waitFor({
        state: "visible",
        timeout: 3_000,
      });
      await page.locator("main").click({ position: { x: 8, y: 90 } });
      await waitForCollapsed(page, `${viewport.name}/关闭配色面板`);
    } catch {
      failures.push(`${viewport.name}: 配色面板打开/外部点击自动收起异常`);
    }

    if (pageErrors.length) {
      failures.push(`${viewport.name}: 页面运行异常：${pageErrors.join(" | ")}`);
    }

    console.log(
      `[nav-layout] ${viewport.name}: gap=${geometry?.gap ?? "n/a"}px; selection, outside-click and Escape collapse checked`,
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
