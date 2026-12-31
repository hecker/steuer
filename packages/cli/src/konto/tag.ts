const alsTag = (d: Date): string => d.toISOString().slice(0, 10);

export function istKalendertag(text: string): boolean {
  if (!/^(19|20|21)\d{2}-\d{2}-\d{2}$/.test(text)) return false;
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && alsTag(d) === text;
}

export const tagDanach = (tag: string): string => alsTag(new Date(Date.parse(`${tag}T00:00:00Z`) + 86_400_000));
