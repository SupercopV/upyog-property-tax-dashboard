import { useState, useEffect, useRef, useMemo } from "react";
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell, CartesianGrid } from "recharts";
import { GoogleGenerativeAI } from "@google/generative-ai";

// ─── EMBEDDED DATA ────────────────────────────────────────────────────────────
// We compute everything from this inline dataset (replace with your import in local dev)
const RAW_DATA_SUMMARY = {
  Delhi:     { total: 93,  approved: 51, rejected: 24, pending: 18, collection: 241690.43, annual_tax: 408171.9  },
  Ahmedabad: { total: 108, approved: 61, rejected: 20, pending: 27, collection: 186939.53, annual_tax: 330391.99 },
  Pune:      { total: 86,  approved: 50, rejected: 16, pending: 20, collection: 174694.62, annual_tax: 320780.84 },
  Jaipur:    { total: 100, approved: 60, rejected: 19, pending: 21, collection: 144489.97, annual_tax: 251544.80 },
  Hyderabad: { total: 91,  approved: 61, rejected: 13, pending: 17, collection: 199489.55, annual_tax: 293421.48 },
  Mumbai:    { total: 106, approved: 67, rejected: 14, pending: 25, collection: 358745.91, annual_tax: 587468.78 },
  Kolkata:   { total: 106, approved: 68, rejected: 20, pending: 18, collection: 225127.18, annual_tax: 358355.85 },
  Bengaluru: { total: 101, approved: 62, rejected: 18, pending: 21, collection: 253904.98, annual_tax: 426540.91 },
  Chennai:   { total: 100, approved: 64, rejected: 18, pending: 18, collection: 230060.29, annual_tax: 355847.65 },
  Lucknow:   { total: 109, approved: 66, rejected: 23, pending: 20, collection: 165026.74, annual_tax: 268970.33 },
};

const CITIES = Object.keys(RAW_DATA_SUMMARY);

// Build full AI context string
const AI_CONTEXT = `
You are an AI assistant for UPYOG, India's urban governance platform. 
You have access to property tax data for 10 Indian cities (1000 total records).

City-wise summary data:
${CITIES.map(c => {
  const d = RAW_DATA_SUMMARY[c];
  const approvalPct = ((d.approved / d.total) * 100).toFixed(1);
  return `${c}: total=${d.total}, approved=${d.approved} (${approvalPct}%), rejected=${d.rejected}, pending=${d.pending}, collection=₹${d.collection.toFixed(2)}, annual_tax_demand=₹${d.annual_tax.toFixed(2)}`;
}).join('\n')}

Overall totals:
- Total properties: 1000
- Total approved: ${CITIES.reduce((s,c) => s + RAW_DATA_SUMMARY[c].approved, 0)}
- Total rejected: ${CITIES.reduce((s,c) => s + RAW_DATA_SUMMARY[c].rejected, 0)}
- Total pending: ${CITIES.reduce((s,c) => s + RAW_DATA_SUMMARY[c].pending, 0)}
- Total collection: ₹${CITIES.reduce((s,c) => s + RAW_DATA_SUMMARY[c].collection, 0).toFixed(2)}

Highest collection city: Mumbai (₹358,745.91)
Lowest collection city: Jaipur (₹144,489.97)

Answer questions concisely and accurately based on this data. Format numbers with Indian currency (₹) and commas where appropriate.
`;

// ─── HELPERS ──────────────────────────────────────────────────────────────────
const fmt = (n) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n);
const fmtCurrency = (n) => "₹" + new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n);

// ─── CHART COLORS ─────────────────────────────────────────────────────────────
const CITY_COLORS = [
  "#FF6B35","#F7C59F","#EFEFD0","#004E89","#1A936F",
  "#C6E0F5","#88498F","#FF8C42","#2EC4B6","#E71D36"
];

// ─── KPI CARD ─────────────────────────────────────────────────────────────────
function KpiCard({ label, value, sub, accent, icon }) {
  return (
    <div style={{
      background: "#111827",
      border: `1px solid ${accent}33`,
      borderRadius: 16,
      padding: "24px 28px",
      position: "relative",
      overflow: "hidden",
      flex: 1,
      minWidth: 200,
    }}>
      <div style={{
        position: "absolute", top: 0, right: 0,
        width: 80, height: 80,
        background: `radial-gradient(circle at top right, ${accent}22, transparent 70%)`,
      }} />
      <div style={{ fontSize: 28, marginBottom: 8 }}>{icon}</div>
      <div style={{ color: "#9CA3AF", fontSize: 12, fontFamily: "'Space Mono', monospace", letterSpacing: 1, textTransform: "uppercase", marginBottom: 6 }}>{label}</div>
      <div style={{ color: accent, fontSize: 30, fontWeight: 700, fontFamily: "'Sora', sans-serif", lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ color: "#6B7280", fontSize: 11, marginTop: 6, fontFamily: "'Space Mono', monospace" }}>{sub}</div>}
    </div>
  );
}

// ─── CHAT BUBBLE ──────────────────────────────────────────────────────────────
function ChatBubble({ msg }) {
  const isUser = msg.role === "user";
  return (
    <div style={{ display: "flex", justifyContent: isUser ? "flex-end" : "flex-start", marginBottom: 12 }}>
      {!isUser && (
        <div style={{
          width: 28, height: 28, borderRadius: "50%", background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: 14, marginRight: 8, flexShrink: 0, marginTop: 4,
        }}>🏛</div>
      )}
      <div style={{
        maxWidth: "78%",
        background: isUser ? "linear-gradient(135deg,#6366f1,#4f46e5)" : "#1F2937",
        color: "#F9FAFB",
        borderRadius: isUser ? "18px 4px 18px 18px" : "4px 18px 18px 18px",
        padding: "10px 14px",
        fontSize: 13.5,
        lineHeight: 1.55,
        fontFamily: "'Inter', sans-serif",
        border: isUser ? "none" : "1px solid #374151",
        whiteSpace: "pre-wrap",
      }}>{msg.content}</div>
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
export default function App() {
  const [selectedCity, setSelectedCity] = useState("All Cities");
  const [chatMessages, setChatMessages] = useState([
    { role: "assistant", content: "Namaste! 🏛 I'm your UPYOG data assistant. Ask me anything about property tax records across the 10 cities — collections, approvals, rejections, comparisons, and more." }
  ]);
  const [inputVal, setInputVal] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  // ── Computed KPIs ──
  const stats = useMemo(() => {
    if (selectedCity === "All Cities") {
      return {
        total: CITIES.reduce((s, c) => s + RAW_DATA_SUMMARY[c].total, 0),
        approved: CITIES.reduce((s, c) => s + RAW_DATA_SUMMARY[c].approved, 0),
        rejected: CITIES.reduce((s, c) => s + RAW_DATA_SUMMARY[c].rejected, 0),
        pending: CITIES.reduce((s, c) => s + RAW_DATA_SUMMARY[c].pending, 0),
        collection: CITIES.reduce((s, c) => s + RAW_DATA_SUMMARY[c].collection, 0),
      };
    }
    return RAW_DATA_SUMMARY[selectedCity];
  }, [selectedCity]);

  // ── Bar chart data ──
  const barData = CITIES.map(c => ({
    city: c.slice(0, 3).toUpperCase(),
    fullCity: c,
    Collection: Math.round(RAW_DATA_SUMMARY[c].collection),
    Approved: RAW_DATA_SUMMARY[c].approved,
    Rejected: RAW_DATA_SUMMARY[c].rejected,
    Pending: RAW_DATA_SUMMARY[c].pending,
  }));

  // ── Pie data ──
  const pieData = CITIES.map((c, i) => ({
    name: c,
    value: RAW_DATA_SUMMARY[c].total,
    color: CITY_COLORS[i],
  }));

  // ── AI Chat (Gemini) ──
  const sendMessage = async () => {
    const q = inputVal.trim();
    if (!q || isLoading) return;
    setInputVal("");
    const newMessages = [...chatMessages, { role: "user", content: q }];
    setChatMessages(newMessages);
    setIsLoading(true);

    try {
      const genAI = new GoogleGenerativeAI(import.meta.env.VITE_GEMINI_KEY);
      const model = genAI.getGenerativeModel({
        model: "gemini-2.0-flash",
        systemInstruction: AI_CONTEXT,
      });

      // Build history — all messages except the latest user message
      // Gemini requires history to start with a 'user' message, so skip leading assistant messages
      const prevMessages = newMessages.slice(0, -1);
      const firstUserIdx = prevMessages.findIndex(m => m.role === "user");
      const trimmed = firstUserIdx === -1 ? [] : prevMessages.slice(firstUserIdx);
      const history = trimmed.map(m => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

      const chat = model.startChat({ history });
      const result = await chat.sendMessage(q);
      const reply = result.response.text();

      setChatMessages(prev => [...prev, { role: "assistant", content: reply }]);
    } catch (err) {
      setChatMessages(prev => [...prev, { role: "assistant", content: "⚠️ Error: " + err.message }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKey = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } };

  // ── Custom tooltip for bar chart ──
  const CollectionTooltip = ({ active, payload, label }) => {
    if (!active || !payload?.length) return null;
    const city = CITIES.find(c => c.slice(0,3).toUpperCase() === label) || label;
    return (
      <div style={{ background: "#1F2937", border: "1px solid #374151", borderRadius: 10, padding: "10px 14px", fontSize: 12 }}>
        <div style={{ color: "#F9FAFB", fontWeight: 700, marginBottom: 4 }}>{city}</div>
        {payload.map((p, i) => (
          <div key={i} style={{ color: p.color }}>
            {p.name}: {p.name === "Collection" ? fmtCurrency(p.value) : p.value}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div style={{
      minHeight: "100vh",
      background: "#030712",
      color: "#F9FAFB",
      fontFamily: "'Inter', sans-serif",
    }}>
      {/* Google Fonts */}
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Sora:wght@400;600;700;800&family=Space+Mono:wght@400;700&family=Inter:wght@400;500;600&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: #111827; }
        ::-webkit-scrollbar-thumb { background: #374151; border-radius: 4px; }
        select option { background: #1F2937; }
        @keyframes pulse-dot { 0%,80%,100% { opacity:0; transform:scale(0.8); } 40% { opacity:1; transform:scale(1); } }
      `}</style>

      {/* ── HEADER ── */}
      <div style={{
        background: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0f172a 100%)",
        borderBottom: "1px solid #1E3A5F",
        padding: "20px 32px",
        display: "flex", alignItems: "center", justifyContent: "space-between",
      }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 4 }}>
            <div style={{
              background: "linear-gradient(135deg,#6366f1,#8b5cf6)",
              borderRadius: 10, padding: "6px 10px", fontSize: 18,
            }}>🏙</div>
            <span style={{ fontFamily: "'Sora', sans-serif", fontWeight: 800, fontSize: 22, letterSpacing: -0.5 }}>
              UPYOG <span style={{ color: "#818CF8" }}>Analytics</span>
            </span>
          </div>
          <div style={{ color: "#6B7280", fontSize: 12, fontFamily: "'Space Mono', monospace" }}>
            Property Tax Intelligence · 10 Cities · 1,000 Records
          </div>
        </div>

        {/* Tenant Filter */}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ color: "#9CA3AF", fontSize: 12, fontFamily: "'Space Mono', monospace" }}>CITY FILTER</span>
          <select
            value={selectedCity}
            onChange={e => setSelectedCity(e.target.value)}
            style={{
              background: "#1F2937", border: "1px solid #374151", color: "#F9FAFB",
              borderRadius: 10, padding: "8px 14px", fontSize: 14,
              fontFamily: "'Sora', sans-serif", cursor: "pointer", outline: "none",
              appearance: "none",
            }}
          >
            <option>All Cities</option>
            {CITIES.map(c => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>

      <div style={{ maxWidth: 1400, margin: "0 auto", padding: "28px 24px" }}>

        {/* ── KPI CARDS ── */}
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 28 }}>
          <KpiCard
            label="Total Registered"
            value={fmt(stats.total)}
            sub={`Properties across ${selectedCity === "All Cities" ? "all 10 cities" : selectedCity}`}
            accent="#60A5FA"
            icon="🏘"
          />
          <KpiCard
            label="Approved"
            value={fmt(stats.approved)}
            sub={`${((stats.approved / stats.total) * 100).toFixed(1)}% approval rate`}
            accent="#34D399"
            icon="✅"
          />
          <KpiCard
            label="Rejected"
            value={fmt(stats.rejected)}
            sub={`${((stats.rejected / stats.total) * 100).toFixed(1)}% rejection rate`}
            accent="#F87171"
            icon="❌"
          />
          <KpiCard
            label="Total Collection"
            value={fmtCurrency(stats.collection)}
            sub={`Pending: ${fmt(stats.pending)} properties`}
            accent="#FBBF24"
            icon="💰"
          />
        </div>

        {/* ── CHARTS + CHAT ROW ── */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 20 }}>

          {/* Bar Chart — Collection per city */}
          <div style={{
            background: "#111827", border: "1px solid #1F2937",
            borderRadius: 16, padding: "20px 16px",
          }}>
            <div style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: 14, marginBottom: 16, color: "#E5E7EB" }}>
              💸 Total Collection per City
            </div>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={barData} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" />
                <XAxis dataKey="city" tick={{ fill: "#9CA3AF", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#9CA3AF", fontSize: 10 }} axisLine={false} tickLine={false}
                  tickFormatter={v => "₹" + (v >= 1000 ? (v/1000).toFixed(0)+"K" : v)} />
                <Tooltip content={<CollectionTooltip />} />
                <Bar dataKey="Collection" radius={[6,6,0,0]}>
                  {barData.map((_, i) => <Cell key={i} fill={CITY_COLORS[i]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Grouped Bar — Status breakdown */}
          <div style={{
            background: "#111827", border: "1px solid #1F2937",
            borderRadius: 16, padding: "20px 16px",
          }}>
            <div style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: 14, marginBottom: 16, color: "#E5E7EB" }}>
              📊 Status Breakdown per City
            </div>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={barData} margin={{ top: 4, right: 4, bottom: 4, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1F2937" />
                <XAxis dataKey="city" tick={{ fill: "#9CA3AF", fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "#9CA3AF", fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip content={<CollectionTooltip />} />
                <Legend wrapperStyle={{ fontSize: 11, color: "#9CA3AF" }} />
                <Bar dataKey="Approved" fill="#34D399" radius={[4,4,0,0]} />
                <Bar dataKey="Rejected" fill="#F87171" radius={[4,4,0,0]} />
                <Bar dataKey="Pending" fill="#FBBF24" radius={[4,4,0,0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* ── PIE + AI CHAT ROW ── */}
        <div style={{ display: "grid", gridTemplateColumns: "340px 1fr", gap: 20 }}>

          {/* Pie Chart — Property share */}
          <div style={{
            background: "#111827", border: "1px solid #1F2937",
            borderRadius: 16, padding: "20px 16px",
          }}>
            <div style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: 14, marginBottom: 12, color: "#E5E7EB" }}>
              🌐 Property Share by City
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={pieData} dataKey="value" cx="50%" cy="50%" outerRadius={80} innerRadius={42}>
                  {pieData.map((entry, i) => <Cell key={i} fill={entry.color} />)}
                </Pie>
                <Tooltip formatter={(v, n) => [v + " properties", n]} contentStyle={{ background: "#1F2937", border: "1px solid #374151", borderRadius: 8, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", marginTop: 8 }}>
              {pieData.map((d, i) => (
                <div key={i} style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10, color: "#9CA3AF" }}>
                  <div style={{ width: 8, height: 8, borderRadius: 2, background: d.color, flexShrink: 0 }} />
                  {d.name.slice(0,3)}
                </div>
              ))}
            </div>
          </div>

          {/* AI Chat */}
          <div style={{
            background: "#111827", border: "1px solid #1F2937",
            borderRadius: 16, display: "flex", flexDirection: "column", overflow: "hidden",
          }}>
            <div style={{
              padding: "14px 20px", borderBottom: "1px solid #1F2937",
              display: "flex", alignItems: "center", gap: 10,
              background: "linear-gradient(135deg,#1e1b4b,#111827)",
            }}>
              <div style={{ background: "linear-gradient(135deg,#6366f1,#8b5cf6)", borderRadius: "50%", width: 32, height: 32, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>🏛</div>
              <div>
                <div style={{ fontFamily: "'Sora', sans-serif", fontWeight: 700, fontSize: 14 }}>UPYOG AI Assistant</div>
                <div style={{ color: "#34D399", fontSize: 10, fontFamily: "'Space Mono', monospace" }}>● ONLINE · Powered by Gemini</div>
              </div>
              <div style={{ marginLeft: "auto", fontSize: 11, color: "#6B7280", fontFamily: "'Space Mono', monospace" }}>
                Try: "Which city has highest collection?"
              </div>
            </div>

            {/* Messages */}
            <div style={{ flex: 1, overflowY: "auto", padding: "16px 20px", minHeight: 240, maxHeight: 320 }}>
              {chatMessages.map((m, i) => <ChatBubble key={i} msg={m} />)}
              {isLoading && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, color: "#6B7280", fontSize: 13 }}>
                  <div style={{ display: "flex", gap: 3 }}>
                    {[0,1,2].map(i => (
                      <div key={i} style={{
                        width: 6, height: 6, borderRadius: "50%", background: "#818CF8",
                        animation: `pulse-dot 1.4s ease-in-out ${i * 0.16}s infinite`,
                      }} />
                    ))}
                  </div>
                  <span>Thinking...</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Input */}
            <div style={{ padding: "12px 16px", borderTop: "1px solid #1F2937", display: "flex", gap: 8 }}>
              <input
                value={inputVal}
                onChange={e => setInputVal(e.target.value)}
                onKeyDown={handleKey}
                placeholder="Ask about property data..."
                style={{
                  flex: 1, background: "#1F2937", border: "1px solid #374151", borderRadius: 10,
                  color: "#F9FAFB", padding: "10px 14px", fontSize: 13, outline: "none",
                  fontFamily: "'Inter', sans-serif",
                }}
              />
              <button
                onClick={sendMessage}
                disabled={isLoading || !inputVal.trim()}
                style={{
                  background: isLoading || !inputVal.trim() ? "#374151" : "linear-gradient(135deg,#6366f1,#4f46e5)",
                  border: "none", borderRadius: 10, padding: "10px 18px",
                  color: "#F9FAFB", cursor: isLoading || !inputVal.trim() ? "default" : "pointer",
                  fontSize: 13, fontWeight: 600, fontFamily: "'Sora', sans-serif",
                  transition: "opacity 0.2s",
                }}
              >
                Send →
              </button>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div style={{ marginTop: 24, textAlign: "center", color: "#374151", fontSize: 11, fontFamily: "'Space Mono', monospace" }}>
          UPYOG MULTI-TENANT PLATFORM · PROPERTY TAX ANALYTICS · 2026 · INTERN ASSESSMENT
        </div>
      </div>
    </div>
  );
}
