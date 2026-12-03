export function corComAlpha(cor: string, alpha: string): string {
  return /^#[0-9A-Fa-f]{6}$/.test(cor) ? `${cor}${alpha}` : `${cor}33`
}

export function estiloTag(cor: string) {
  return {
    backgroundColor: corComAlpha(cor, "1A"),
    borderColor: corComAlpha(cor, "66"),
    color: cor,
  }
}
