"use client";

import React, { useState } from "react";
import { useWarvis } from "@/components/WarvisProvider";

interface TimelineStep {
  agent: string;
  tool: string;
  status: string;
  detail: string;
}

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  timeline?: TimelineStep[];
  mode?: string;
}

export default function AsistenPage() {
  const { data, refresh, showToast } = useWarvis();
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [decidingId, setDecidingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Halo Pak Budi! Saya Warvis Orchestrator. Tanyakan kondisi toko, produk terlaris, atau minta saya meracik rencana belanja sesuai batas modal. Semua angka dihitung oleh kode deterministik dan perubahan permanen menunggu tombol Setujui.",
      timeline: [
        { agent: "Orchestrator", tool: "ready", status: "selesai", detail: "Terhubung dengan 4 agen spesialis." },
      ],
    },
  ]);

  const sendPrompt = async (textToSend?: string) => {
    const value = (textToSend ?? prompt).trim();
    if (!value) return;
    setMessages((prev) => [...prev, { role: "user", content: value }]);
    setPrompt("");
    setLoading(true);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: value }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal menjalankan agen");
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: json.reply,
          timeline: json.timeline,
          mode: json.mode,
        },
      ]);
      if (json.createdAction) {
        showToast("Usulan baru ditambahkan ke Surat Antrean!", "success");
      }
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Gagal menghubungi asisten", "error");
    } finally {
      setLoading(false);
    }
  };

  const handleDecision = async (actionId: string, decision: "disetujui" | "ditolak") => {
    setDecidingId(actionId);
    try {
      const res = await fetch("/api/approvals/decide", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ actionId, decision, actor: data.settings?.ownerName || "Pak Budi" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Gagal memproses");
      showToast(json.message, decision === "disetujui" ? "success" : "info");
      await refresh();
    } catch (e) {
      showToast(e instanceof Error ? e.message : "Error", "error");
    } finally {
      setDecidingId(null);
    }
  };

  const pendingList = data.pendingActions.filter((a) => a.status === "menunggu");

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Main Feature: Clean Enlarged Chat with Hedgie-style Peeking Warvis right on top of the composer */}
      <section className="lg:col-span-9 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden flex flex-col min-h-[calc(100vh-110px)]">
        {/* Clean Header */}
        <div className="px-5 py-3 bg-light-primary text-white border-b-2 border-light-primary flex items-center justify-between gap-3">
          <h1 className="font-headline text-[22px] font-extrabold tracking-tight text-light-secondary-container leading-tight">
            Asisten Warvis AI
          </h1>
        </div>

        {/* Clean Chat Stream */}
        <div className="flex-1 p-5 pb-2 flex flex-col gap-4 overflow-y-auto bg-[#F4F6FA] dark:bg-[#0B1120] pixel-grid-bg">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col gap-2 max-w-[85%] ${
                m.role === "user" ? "self-end items-end" : "self-start items-start"
              }`}
            >
              <div
                className={`p-3.5 rounded-md border-2 border-light-primary text-body-sm leading-relaxed pixel-shadow-sm ${
                  m.role === "user"
                    ? "bg-light-secondary-container text-light-on-secondary-container font-medium"
                    : "bg-white text-light-on-surface"
                }`}
              >
                {m.content}
              </div>
              {m.timeline && m.timeline.length > 0 && (
                <div className="w-full bg-light-primary text-white border-2 border-light-primary rounded-md p-3 flex flex-col gap-1.5">
                  <p className="font-mono text-[10px] text-light-secondary-container font-bold uppercase">
                    Tool-Call Timeline {m.mode === "deterministic_fallback" ? "• Deterministik Offline" : ""}
                  </p>
                  {m.timeline.map((step, sIdx) => (
                    <div key={sIdx} className="flex items-start gap-2 text-[11px]">
                      <span className="px-1.5 py-0.5 bg-light-primary-container text-light-secondary-container font-mono text-[10px] rounded-sm shrink-0">
                        {step.tool}
                      </span>
                      <div className="leading-snug">
                        <strong className="text-light-secondary-container">{step.agent}:</strong>{" "}
                        <span className="text-light-on-primary-container">{step.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="self-start p-3 bg-light-secondary-container/60 border-2 border-light-primary rounded-md font-mono text-[12px]">
              Orchestrator sedang memanggil agen spesialis...
            </div>
          )}
        </div>

        {/* Iconic Peeking Warvis integrated seamlessly right over the composer bar */}
        <div className="relative px-4 pt-2 pb-4 bg-light-surface-container-low pixel-grid-bg flex flex-col items-end">
          {/* Quick suggestion chips on left + peeking Warvis on right */}
          <div className="w-full flex flex-wrap items-end justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 pb-2">
              {[
                "Siapkan belanja 7 hari modal Rp 1.000.000",
                "Barang apa yang paling laris minggu ini?",
                "Rencana restock 5 hari modal 500rb",
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => sendPrompt(chip)}
                  className="px-2.5 py-1 bg-white border border-light-primary rounded-sm font-body text-[11px] hover:bg-light-secondary-container font-medium pixel-shadow-sm"
                >
                  {chip}
                </button>
              ))}
            </div>

            <img
              src="/images/mascots/peek-chat.png"
              alt="Warvis Mengintip"
              className="relative z-10 w-36 h-auto -mb-[2px] mr-4 object-contain select-none"
              style={{ imageRendering: "pixelated" }}
            />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt();
            }}
            className="relative z-20 w-full flex items-center gap-2 bg-white border-2 border-light-primary rounded-md p-1.5 pixel-shadow"
          >
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Tanya Warvis apa saja (mis. siapkan belanja 7 hari modal Rp 1.000.000)..."
              className="flex-1 px-3 py-2 bg-transparent font-body text-body-sm focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-10 h-10 shrink-0 rounded-sm bg-light-primary text-light-secondary-container border-2 border-light-primary flex items-center justify-center hover:bg-light-primary-container transition-colors"
              aria-label="Kirim pertanyaan"
            >
              <span className="material-symbols-outlined">arrow_forward</span>
            </button>
          </form>
        </div>
      </section>

      {/* Secondary Compact Panel: Surat Antrean */}
      <aside className="lg:col-span-3 bg-white border-2 border-light-primary rounded-md pixel-shadow overflow-hidden lg:sticky lg:top-16">
        <div className="px-3.5 py-2.5 bg-light-secondary-container border-b-2 border-light-primary flex items-center justify-between">
          <h2 className="font-headline text-[14px] font-bold text-light-on-secondary-container">
            Surat Antrean ({pendingList.length})
          </h2>
          <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 bg-light-primary text-light-secondary-container rounded-sm">
            HITL
          </span>
        </div>

        <div className="p-3 flex flex-col gap-2.5 max-h-[540px] overflow-y-auto">
          {pendingList.length === 0 ? (
            <div className="p-4 text-center bg-light-surface-container-low border border-dashed border-light-outline-variant rounded-md">
              <p className="font-label text-[11px] font-bold text-light-primary">
                Antrean kosong
              </p>
              <p className="font-body text-[10px] text-light-on-surface-variant mt-0.5">
                Minta rencana belanja di chat untuk membuat usulan.
              </p>
            </div>
          ) : (
            pendingList.map((act) => (
              <article
                key={act.id}
                className="p-2.5 bg-white dark:bg-[#0B1120] text-[#09111F] dark:text-[#F8FAFC] border-2 border-light-primary dark:border-[#334155] rounded-md flex flex-col gap-1.5"
              >
                <div className="flex items-start justify-between gap-1">
                  <h3 className="font-headline text-[12px] font-bold text-light-primary leading-snug">
                    {act.title}
                  </h3>
                  <span className="px-1 py-0.5 bg-light-primary text-light-secondary-container font-mono text-[9px] font-bold rounded-sm shrink-0">
                    {act.gate === "gerbang_1_belanja" ? "G1" : act.gate === "gerbang_2_intake" ? "G2" : "G3"}
                  </span>
                </div>
                <p className="font-body text-[11px] text-light-on-surface line-clamp-3">
                  {act.summary}
                </p>
                <div className="flex gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={decidingId === act.id}
                    onClick={() => handleDecision(act.id, "ditolak")}
                    className="flex-1 py-1 bg-white text-light-error border border-light-primary rounded-sm font-label text-[10px] font-bold dark:bg-red-950/40 dark:text-red-400 dark:border-red-500/50"
                  >
                    Tolak
                  </button>
                  <button
                    type="button"
                    disabled={decidingId === act.id}
                    onClick={() => handleDecision(act.id, "disetujui")}
                    className="flex-1 py-1 bg-light-secondary-container text-light-on-secondary-container border border-light-primary rounded-sm font-label text-[10px] font-bold"
                  >
                    Setujui
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
