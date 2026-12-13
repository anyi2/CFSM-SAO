import { useState } from "react";
import { Activity, AlertTriangle, CheckCircle2, Download, Wifi, WifiOff } from "lucide-react";
import { useNodeOnlineSummaries, useNodeStoreStatus } from "@/hooks/useNode";

function formatTime(value: number): string {
  if (!value) return "尚无记录";
  return new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(value);
}

function formatAge(value: number): string {
  if (!value) return "尚未收到";
  const seconds = Math.max(0, Math.floor((Date.now() - value) / 1000));
  if (seconds < 60) return seconds + " 秒前";
  if (seconds < 3600) return Math.floor(seconds / 60) + " 分钟前";
  return Math.floor(seconds / 3600) + " 小时前";
}

export function ConnectionDiagnostics() {
  const [open, setOpen] = useState(false);
  const status = useNodeStoreStatus(true);
  const nodes = useNodeOnlineSummaries();
  const online = nodes.filter((node) => node.online === true).length;
  const offline = nodes.filter((node) => node.online === false).length;
  const unknown = nodes.length - online - offline;
  const apiState = !status.hydrated ? "等待首次同步" : status.failureStreak > 0 ? "请求失败（连续 " + status.failureStreak + " 次）" : status.partial ? "部分站点异常（" + status.failedSiteCount + " 个）" : "正常";
  const realtimeState = status.realtimeSessionExpired ? "已达到时限并暂停" : status.realtimeConnected ? "WebSocket 已连接" : "未连接（使用 REST 数据兜底）";

  const exportDiagnostics = () => {
    const report = {
      schema: "anyi2-cfsm-sao-diagnostics/v1",
      generatedAt: new Date().toISOString(),
      privacy: "汇总诊断；不含节点 UUID、IP、站点 URL、JWT、Cookie 或原始响应。",
      api: {
        state: apiState,
        failureStreak: status.failureStreak,
        partial: status.partial,
        failedSiteCount: status.failedSiteCount,
        lastAttemptAt: status.lastSyncAttemptAt ? new Date(status.lastSyncAttemptAt).toISOString() : null,
        lastSuccessAt: status.lastSuccessfulSyncAt ? new Date(status.lastSuccessfulSyncAt).toISOString() : null,
        lastFailureAt: status.lastApiFailureAt ? new Date(status.lastApiFailureAt).toISOString() : null
      },
      realtime: {
        state: realtimeState,
        lastSampleAt: status.lastRealtimeSampleAt ? new Date(status.lastRealtimeSampleAt).toISOString() : null
      },
      nodes: { total: nodes.length, online, offline, unknown }
    };
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "anyi2-cfsm-diagnostics-" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const healthy = status.hydrated && status.failureStreak === 0 && !status.partial;
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label="连接诊断" title="连接诊断" className="inline-flex h-9 items-center gap-2 rounded-lg border border-(--border-subtle) bg-(--surface) px-3 text-xs text-(--text-secondary) transition hover:bg-(--hover-bg)">
        {healthy ? <Activity size={14} /> : <AlertTriangle size={14} />}
        <span className="hidden sm:inline">连接诊断</span>
        <span className={"h-1.5 w-1.5 rounded-full " + (healthy ? "bg-emerald-500" : "bg-amber-500")} />
      </button>
      {open && (
        <section className="absolute right-0 top-11 z-50 w-[min(92vw,360px)] rounded-xl border border-(--border-subtle) bg-(--surface) p-4 shadow-2xl" aria-label="连接诊断详情">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-(--text-primary)">连接诊断中心</h2>
            <span className="text-[10px] text-(--text-tertiary)">本地实时状态</span>
          </div>
          <div className="space-y-3 text-xs">
            <div className="flex items-start gap-2">
              {status.failureStreak > 0 || status.partial ? <AlertTriangle size={15} className="mt-0.5 text-amber-500" /> : <CheckCircle2 size={15} className="mt-0.5 text-emerald-500" />}
              <div className="min-w-0 flex-1">
                <div className="font-medium text-(--text-primary)">API 数据同步</div>
                <div className="mt-0.5 text-(--text-secondary)">{apiState}</div>
                <div className="mt-1 text-(--text-tertiary)">最近成功：{formatTime(status.lastSuccessfulSyncAt)}</div>
                {status.lastApiFailureAt > 0 && <div className="text-(--text-tertiary)">最近失败：{formatTime(status.lastApiFailureAt)}</div>}
              </div>
            </div>
            <div className="flex items-start gap-2">
              {status.realtimeConnected ? <Wifi size={15} className="mt-0.5 text-emerald-500" /> : <WifiOff size={15} className="mt-0.5 text-(--text-tertiary)" />}
              <div className="min-w-0 flex-1">
                <div className="font-medium text-(--text-primary)">实时推送</div>
                <div className="mt-0.5 text-(--text-secondary)">{realtimeState}</div>
                <div className="mt-1 text-(--text-tertiary)">最后有效样本：{formatAge(status.lastRealtimeSampleAt)}</div>
              </div>
            </div>
            <div>
              <div className="font-medium text-(--text-primary)">节点在线概况</div>
              <div className="mt-0.5 text-(--text-secondary)">共 {nodes.length} 台 · 在线 {online} · 离线 {offline}{unknown > 0 ? " · 未知 " + unknown : ""}</div>
              <div className="mt-1 text-(--text-tertiary)">优先采用后端在线标记；缺少标记时按最后上报时间 5 分钟阈值推导。</div>
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between border-t border-(--border-subtle) pt-3">
            <span className="text-[10px] text-(--text-tertiary)">导出内容已脱敏</span>
            <button type="button" onClick={exportDiagnostics} className="inline-flex items-center gap-1.5 rounded-md bg-(--surface-elev) px-3 py-2 text-xs font-medium text-(--text-primary) hover:bg-(--hover-bg)">
              <Download size={13} /> 导出诊断 JSON
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
