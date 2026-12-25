import { ImageResponse } from "next/og"

export const runtime = "edge"
export const alt = "Fluana — AI Chat & Voice CRM"
export const size = { width: 1200, height: 630 }
export const contentType = "image/png"

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#0A1B33",
          color: "white",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 18,
            fontSize: 110,
            fontWeight: 800,
            letterSpacing: -3,
          }}
        >
          <span>fluana</span>
        </div>
        <div
          style={{
            marginTop: 18,
            width: 420,
            height: 10,
            borderRadius: 999,
            background:
              "linear-gradient(90deg,#7C3AED 0%,#EC4899 55%,#FB923C 100%)",
          }}
        />
        <div
          style={{
            marginTop: 34,
            fontSize: 34,
            letterSpacing: 8,
            color: "#A8BBD6",
          }}
        >
          AI CHAT &amp; VOICE CRM
        </div>
        <div style={{ marginTop: 22, fontSize: 26, color: "#E2E8F0" }}>
          Sua empresa responde em segundos — no WhatsApp e no telefone.
        </div>
      </div>
    ),
    { ...size }
  )
}
