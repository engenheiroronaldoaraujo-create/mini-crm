import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto"

const ALGORITMO = "aes-256-gcm"

function chaveCriptografica(): Buffer {
  const segredo =
    process.env.SETTINGS_ENCRYPTION_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!segredo) {
    throw new Error(
      "SETTINGS_ENCRYPTION_KEY ou SUPABASE_SERVICE_KEY não configurada para criptografar segredos."
    )
  }
  return createHash("sha256")
    .update(`atendatop:settings:v1:${segredo}`)
    .digest()
}

export function criptografarSegredo(texto: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv(ALGORITMO, chaveCriptografica(), iv)
  const cifra = Buffer.concat([cipher.update(texto, "utf8"), cipher.final()])
  const tag = cipher.getAuthTag()
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${cifra.toString("base64")}`
}

export function descriptografarSegredo(valor: string | null | undefined): string | null {
  if (!valor) return null
  try {
    const [versao, ivB64, tagB64, cifraB64] = valor.split(":")
    if (versao !== "v1" || !ivB64 || !tagB64 || !cifraB64) return null
    const decipher = createDecipheriv(
      ALGORITMO,
      chaveCriptografica(),
      Buffer.from(ivB64, "base64")
    )
    decipher.setAuthTag(Buffer.from(tagB64, "base64"))
    const texto = Buffer.concat([
      decipher.update(Buffer.from(cifraB64, "base64")),
      decipher.final(),
    ])
    return texto.toString("utf8")
  } catch {
    return null
  }
}
