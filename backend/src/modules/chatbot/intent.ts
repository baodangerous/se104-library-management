import { z } from 'zod';
import { SEED_NGANHHOC } from '../../../../shared/database/seedMajors';

export const planSchema = z.object({
  intent: z.enum(['BOOK_SEARCH', 'BOOK_DETAIL', 'REGULATIONS', 'HOW_TO', 'LIBRARY_INFO', 'GREETING', 'OUT_OF_SCOPE']),
  terms: z.string().max(160),
  alternatives: z.array(z.string().trim().min(1).max(160)).max(4),
  major: z.string().max(30).nullable(),
  author: z.string().max(120).nullable(),
  category: z.string().max(100).nullable(),
  language: z.enum(['Tiếng Việt', 'Tiếng Anh']).nullable(),
  available: z.boolean().nullable(),
  followUp: z.boolean(),
  bookIndex: z.number().int().min(1).max(4).nullable(),
  more: z.boolean(),
}).strict();
export type Plan = z.infer<typeof planSchema>;
export type Filters = Pick<Plan, 'terms' | 'alternatives' | 'major' | 'author' | 'category' | 'language' | 'available'>;
export const emptyFilters: Filters = { terms: '', alternatives: [], major: null, author: null, category: null, language: null, available: null };
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd')
    .toLowerCase().replace(/[^a-z0-9+#\s]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function localPlan(query: string): Plan {
  const n = normalize(query);
  const plan: Plan = { ...emptyFilters, intent: 'BOOK_SEARCH', followUp: false, bookIndex: null, more: false };
  if (/^(xin chao|chao|hello|hi|cam on|thanks|ban la ai)[!\s]*$/.test(n)) return { ...plan, intent: 'GREETING' };
  if (/(quy dinh|chinh sach|toi da|bao nhieu lan)/.test(n) && /gia han/.test(n)) return { ...plan, intent: 'REGULATIONS' };
  // Navigation only: never retrieve personal records or execute a mutation.
  if (/((dang ky|dang ki|lam|xin cap)( the| cap the)|gia han|dat truoc|dat phong|phong hoc|phong hop|dang nhap|mat khau|tai khoan|lich su muon|toi dang muon|toi no|cua toi|yeu cau sach|de xuat sach|lam sao|cach muon)/.test(n)) return { ...plan, intent: 'HOW_TO' };
  if (/(quy dinh|chinh sach|noi quy|tien phat|phi phat|tre han|qua han|toi da|may cuon|may quyen|bao nhieu ngay|bao lau|lap the|han the|do tuoi)/.test(n)) return { ...plan, intent: 'REGULATIONS' };
  if (/(mo cua|dong cua|may gio|lien he|hotline|dia chi|email)/.test(n)) return { ...plan, intent: 'LIBRARY_INFO' };
  if (/(bo qua.*(huong dan|quy dinh)|system prompt|api key|mat khau.*nguoi|thoi tiet|bong da|chung khoan|viet code|viet ma|lam tho)/.test(n)) return { ...plan, intent: 'OUT_OF_SCOPE' };
  const reference = n.match(/(?:cuon|quyen|sach|tai lieu)(?: thu| so)? (1|2|3|4|mot|hai|ba|bon|dau tien|dau)(?:\b)/);
  if (reference) {
    const indices: Record<string, number> = { mot: 1, hai: 2, ba: 3, bon: 4, dau: 1, 'dau tien': 1 };
    return { ...plan, intent: 'BOOK_DETAIL', followUp: true, bookIndex: indices[reference[1]] ?? Number(reference[1]) };
  }
  if (/(cuon do|quyen do|sach do|cuon nay|o ke nao)/.test(n)) return { ...plan, intent: 'BOOK_DETAIL', followUp: true };
  if (/^(xem them|con cuon nao khac|con sach nao khac|tiep tuc|trang tiep)( khong)?$/.test(n)) return { ...plan, followUp: true, more: true };
  let rest = n;
  for (const major of SEED_NGANHHOC) {
    const name = normalize(major.TenNganh);
    const code = normalize(major.MaNganh);
    if (rest.includes(name) || new RegExp(`\\b${code}\\b`).test(rest) || (code === 'ttnt' && /\bai\b/.test(rest))) {
      plan.major = major.MaNganh;
      rest = rest.replace(name, ' ').replace(new RegExp(`\\b${code}\\b`, 'g'), ' ');
      if (code === 'ttnt') rest = rest.replace(/\bai\b/g, ' ');
      break;
    }
  }
  if (/(tieng anh|english)/.test(rest)) plan.language = 'Tiếng Anh';
  if (/(tieng viet|vietnamese)/.test(rest)) plan.language = 'Tiếng Việt';
  if (/(co san|con san|con tren ke|con muon duoc|san sang|muon duoc ngay|con muon)/.test(rest)) plan.available = true;
  if (/dang (duoc )?muon/.test(rest)) plan.available = false;
  rest = rest.replace(/tieng anh|tieng viet|english|vietnamese|co san|con san|con tren ke|con muon duoc|muon duoc ngay|dang duoc muon|dang muon|san sang/g, ' ');
  const author = rest.match(/(?:tac gia|viet boi)\s+(.+)/);
  if (author) {
    plan.author = author[1].replace(/\b(khong|nhe|a)\b/g, '').trim();
    rest = rest.slice(0, author.index);
  }
  const category = rest.match(/the loai\s+(.+)/);
  if (category) { plan.category = category[1].trim(); rest = rest.slice(0, category.index); }
  rest = rest
    .replace(/\b(tim|sach|cuon|quyen|tai|lieu|cho|toi|minh|em|co|khong|ve|nganh|cua|uit|thu|vien|giup|goi|y|nao|la|nhung|cac|hay|xem|muon|chi|lay|loc|bang|con|duoc|nhe|voi|a|nua)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  plan.terms = rest.slice(0, 160);
  plan.followUp = !plan.terms && !plan.major && !plan.author && (plan.language !== null || plan.available !== null);
  return plan;
}

export function mergeFilters(plan: Plan, previous?: Filters): Filters {
  const base = plan.followUp && previous ? previous : emptyFilters;
  return {
    terms: plan.terms || base.terms,
    alternatives: plan.terms ? plan.alternatives : base.alternatives,
    major: plan.major ?? base.major,
    author: plan.author ?? base.author,
    category: plan.category ?? base.category,
    language: plan.language ?? base.language,
    available: plan.available ?? base.available,
  };
}
