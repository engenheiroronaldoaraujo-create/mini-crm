import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatPhone(value: string): string {
  const numbers = value.replace(/\D/g, '')
  if (numbers.length <= 10) {
    return numbers.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '')
  }
  return numbers.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '')
}

export function formatBRL(value: number | string | null | undefined): string {
  const num = typeof value === 'string' ? parseFloat(value) : value ?? 0
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(isNaN(num) ? 0 : num)
}

export function formatUSD(value: number | string | null | undefined): string {
  const num = typeof value === 'string' ? parseFloat(value) : value ?? 0
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 4,
  }).format(isNaN(num) ? 0 : num)
}

// Máscara de moeda para input: "12345" -> "123,45"
export function maskBRLInput(digits: string): string {
  const cents = parseInt(digits.replace(/\D/g, '') || '0', 10)
  return (cents / 100).toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

// "1.234,56" -> 1234.56
export function brlMaskToNumber(masked: string): number {
  const digits = masked.replace(/\D/g, '')
  return parseInt(digits || '0', 10) / 100
}

// Normaliza texto para busca: sem acento e em minúsculas.
export function normalizar(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
}

// Chaves de deduplicação — e-mail preserva letras/@; telefone fica só dígitos.
export function chaveEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLocaleLowerCase('pt-BR')
}

export function chaveTelefone(telefone: string | null | undefined): string {
  return (telefone ?? '').replace(/\D/g, '')
}

