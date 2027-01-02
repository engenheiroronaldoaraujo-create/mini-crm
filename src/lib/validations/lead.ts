import { z } from 'zod'

export const leadStatusSchema = z.enum(['new', 'contacted', 'negotiation', 'followup', 'closed', 'lost'])

export const leadSchema = z.object({
  name: z.string().min(1, 'Nome é obrigatório'),
  email: z.string().email('Email inválido').or(z.literal('')),
  phone: z.string().min(10, 'Telefone inválido').or(z.literal('')),
  company: z.string().min(1, 'Empresa é obrigatória'),
  role: z.string().min(1, 'Cargo é obrigatório'),
  status: leadStatusSchema.default('new'),
  source: z.string().min(1, 'Origem é obrigatória'),
  value: z.coerce.number().min(0, 'Valor não pode ser negativo').default(0),
  observacao: z.string().max(2000, 'Máximo de 2000 caracteres').optional().nullable(),
  cidade: z.string().max(300).optional().nullable(),
  segmento: z.string().max(300).optional().nullable(),
  site: z.string().max(500).optional().nullable(),
  lost_reason: z.string().max(80).optional().nullable(),
  expected_close_date: z.string().optional().nullable(),
  assigned_to: z.string().optional().nullable(),
  campaign_id: z.string().max(200).optional().nullable(),
  campaign_name: z.string().max(300).optional().nullable(),
  ad_id: z.string().max(200).optional().nullable(),
  ad_title: z.string().max(500).optional().nullable(),
})

export const leadUpdateSchema = leadSchema.partial().extend({
  id: z.string().uuid(),
})

export type LeadFormData = z.infer<typeof leadSchema>
export type LeadUpdateData = z.infer<typeof leadUpdateSchema>

